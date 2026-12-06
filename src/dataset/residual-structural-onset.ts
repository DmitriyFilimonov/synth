/**
 * Automatic pursuit/onset strategy для residual structural proposer.
 * Модуль не знает о WAV, dataset и native evaluator: он возвращает не более
 * 38 paired K1/K2 proposals, а весь поиск передаёт в общий work observer.
 */
import {
  createAtomOnsetScanWorkLedger,
  estimateAtomOnsetScanWork,
  estimateAtomShapeRefinementWork,
  estimateMeasuredAtomCandidateFitWork,
  fitMeasuredAtomCandidate,
  isBetterRawAtomCandidate,
  refineScannedAtomShape,
  scanAtomOnsets,
  type AtomOnsetBasis,
  type AtomOnsetScanWorkLedger,
  type FittedAtomCandidate,
} from './atom-onset-scan';
import { MAX_AMPLITUDE_16_BIT_WAV_ENCODED } from '../consts';
import type { PhaseModel } from '../synth';
import type { BoundedQuadratureProfile } from './bounded-quadrature';
import {
  buildPursuitDictionary,
  estimatePursuitDictionaryWork,
  type AtomDescription,
  type PursuitDictionaryWorkCategory,
} from './matching-pursuit';
import type {
  NativeStructuralParent,
  NativeStructuralProposal,
} from './native-structural-beam';
import { quantizeRaw } from './quadrature-refit';
import {
  estimateStructuralOnsetSlotWork,
  rankStructuralOnsetSlotSets,
  type StructuralOnsetSlotChoice,
} from './structural-onset-slots';
import { structuralShapeFromDescription } from './structural-onset-replay';
import { structuralAtomShapeKey } from './structural-atom';
import type { ResidualStructuralWorkCategory } from './residual-structural-proposer';

/**
 * Получает работу automatic onset search в общем ledger residual proposer.
 *
 * @param category - Общая категория residual proposer
 * @param count - Число N-проходов или scalar events в этой категории
 */
export type StructuralOnsetWorkObserver = (
  category: ResidualStructuralWorkCategory,
  count: number,
) => void;

/** Оценки категорий без модификации рабочего ledger. */
export type StructuralOnsetWorkEstimate = Partial<
  Record<ResidualStructuralWorkCategory, number>
>;

/**
 * Ограничивает raw-навигацию неизменяемым профилем 24/6/4/12/2.
 * Exact native evaluator продолжает использовать полный solver.
 */
export const STRUCTURAL_ONSET_NAVIGATION_PROFILE: BoundedQuadratureProfile =
  Object.freeze({
    gridSize1D: 24,
    gridSize2D: 6,
    refinementPasses: 4,
    goldenIterations: 12,
    maxSeeds: 2,
  });

/** Полный canonical вход automatic proposer. */
export interface StructuralOnsetInput {
  parent: NativeStructuralParent;
  target: Int16Array;
  phaseModel: PhaseModel;
  usefulZone: { start: number; end: number };
  onsetMaxSamples: number;
  onsetCoarseStepSamples: number;
}

/** Static estimator читает из parent только patch, не PCM/cache. */
export type StructuralOnsetEstimateInput = Omit<
  StructuralOnsetInput,
  'parent'
> & { parent: Pick<NativeStructuralParent, 'patch'> };

interface ScannedDescription {
  description: AtomDescription;
  zero: FittedAtomCandidate | null;
  delayed: FittedAtomCandidate | null;
}

interface ScannedChoice {
  choice: StructuralOnsetSlotChoice;
  scans: ScannedDescription[];
}

interface PairedCandidate {
  zero: FittedAtomCandidate;
  delayed: FittedAtomCandidate;
}

/** Добавляет категорию в static estimate и проверяет safe integer. */
function addEstimate(
  estimate: StructuralOnsetWorkEstimate,
  category: ResidualStructuralWorkCategory,
  count: number,
): void {
  const value = (estimate[category] ?? 0) + count;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Structural onset work estimate overflow');
  }
  estimate[category] = value;
}

/** Отражает фактические операции в observer. */
function report(
  observer: StructuralOnsetWorkObserver | undefined,
  category: ResidualStructuralWorkCategory,
  count = 1,
): void {
  observer?.(category, count);
}

/** Переводит категории measured pursuit dictionary в общий ledger. */
function reportDictionaryWork(
  observer: StructuralOnsetWorkObserver | undefined,
): (category: PursuitDictionaryWorkCategory, count: number) => void {
  return (category, count) => {
    report(observer, category, count);
  };
}

/**
 * Переводит scan ledger в общие категории работы residual proposer.
 *
 * @param ledger - Фактические счётчики или conservative static estimate
 * @param sampleCount - Число отсчётов в одном N-проходе
 * @param emit - Получатель общей категории и её стоимости
 * @returns Ничего не возвращает; передаёт все списания в `emit`
 * @remarks Умножает только N-проходы на `sampleCount`; scalar probes и
 *   bounded fit сохраняют свои единицы. Actual и estimate вызывают этот
 *   общий перевод, поэтому не расходятся в наборе категорий.
 */
function chargeScanLedger(
  ledger: AtomOnsetScanWorkLedger,
  sampleCount: number,
  emit: StructuralOnsetWorkObserver,
): void {
  emit(
    'onsetFit',
    sampleCount *
      (ledger.zeroBasisRenders +
        ledger.residualPasses +
        ledger.gramPasses +
        ledger.rhsPasses +
        ledger.rssPasses),
  );
  emit('basisShift', sampleCount * ledger.basisShifts);
  emit(
    'fitScalar',
    ledger.fitEvaluations +
      ledger.duplicateOnsetSkips +
      ledger.shapeRefinementProbes +
      ledger.boundedFit.total,
  );
  emit('coarseOnset', ledger.coarseOnsetProbes);
  emit('refinedOnset', ledger.refinedOnsetProbes);
}

/** Складывает одну scan ledger в observer без повторного PCM-анализа. */
function reportScanWork(
  observer: StructuralOnsetWorkObserver | undefined,
  ledger: AtomOnsetScanWorkLedger,
  sampleCount: number,
): void {
  chargeScanLedger(ledger, sampleCount, (category, count) =>
    report(observer, category, count),
  );
}

/** Складывает static scan estimate в общий верхний предел. */
function addScanEstimate(
  estimate: StructuralOnsetWorkEstimate,
  ledger: AtomOnsetScanWorkLedger,
  sampleCount: number,
): void {
  chargeScanLedger(ledger, sampleCount, (category, count) =>
    addEstimate(estimate, category, count),
  );
}

/** Привязывает fitted single к фактическим slots текущего choice. */
function withSlots(
  candidate: FittedAtomCandidate | null,
  slots: readonly number[],
): FittedAtomCandidate | null {
  return candidate === null
    ? null
    : { ...candidate, slots: [...slots] };
}

/** Строит canonical search residual после quantized slot removal. */
function searchResidual(
  choice: StructuralOnsetSlotChoice,
  target: Int16Array,
  observer?: StructuralOnsetWorkObserver,
): Float64Array {
  const without = quantizeRaw(choice.rawWithout);
  report(observer, 'onsetFit', target.length);
  const residual = Float64Array.from(
    target,
    (value, index) =>
      (value - (without[index] ?? 0)) /
      MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  );
  report(observer, 'onsetFit', target.length);
  return residual;
}

/** Строит dictionary и независимые zero/delayed scans одного slot set. */
function scanChoice(
  input: StructuralOnsetInput,
  targetValues: number[],
  choice: StructuralOnsetSlotChoice,
  observer?: StructuralOnsetWorkObserver,
): ScannedChoice {
  const residual = searchResidual(choice, input.target, observer);
  const dictionary = buildPursuitDictionary({
    patch: input.parent.patch,
    residual,
    zone: input.usefulZone,
    phaseModel: input.phaseModel,
    diverseShortlist: true,
    work: reportDictionaryWork(observer),
  });
  const scans = dictionary.descriptions.map((description) => {
    const ledger = createAtomOnsetScanWorkLedger();
    const result = scanAtomOnsets({
      description,
      target: targetValues,
      rawWithout: choice.rawWithout,
      phaseModel: input.phaseModel,
      usefulEnd: input.usefulZone.end,
      maxOnsetSamples: input.onsetMaxSamples,
      coarseStepSamples: input.onsetCoarseStepSamples,
      fitProfile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
      work: ledger,
    });
    const refined = refineScannedAtomShape({
      description,
      scan: result,
      target: targetValues,
      rawWithout: choice.rawWithout,
      phaseModel: input.phaseModel,
      usefulEnd: input.usefulZone.end,
      maxOnsetSamples: input.onsetMaxSamples,
      fitProfile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
      work: ledger,
    });
    reportScanWork(observer, ledger, input.target.length);
    return {
      description,
      zero: withSlots(refined.zero, choice.slots),
      delayed: withSlots(refined.delayed, choice.slots),
    };
  });
  return { choice, scans };
}

/** Совместно подгоняет K2 пары и измеряет все normal equations. */
function fitPair(arg: {
  first: FittedAtomCandidate | null;
  second: FittedAtomCandidate | null;
  choice: StructuralOnsetSlotChoice;
  target: number[];
  observer?: StructuralOnsetWorkObserver;
}): FittedAtomCandidate | null {
  if (arg.first === null || arg.second === null) {
    return null;
  }
  const first = arg.first.atoms[0];
  const second = arg.second.atoms[0];
  if (first === undefined || second === undefined) {
    return null;
  }
  const atoms: AtomOnsetBasis[] = [first, second];
  const ledger = createAtomOnsetScanWorkLedger();
  const fitted = fitMeasuredAtomCandidate({
    mode: 'K2',
    slots: arg.choice.slots,
    atoms,
    target: arg.target,
    rawWithout: arg.choice.rawWithout,
    work: ledger,
    profile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
  });
  reportScanWork(arg.observer, ledger, arg.target.length);
  return fitted;
}

/** Формирует both-delayed и mixed K2 shortlist с общим zero/zero. */
function pairCandidates(
  scanned: ScannedChoice,
  target: number[],
  observer?: StructuralOnsetWorkObserver,
): PairedCandidate[] {
  const pairs: PairedCandidate[] = [];
  for (let first = 0; first < scanned.scans.length; first += 1) {
    for (
      let second = first + 1;
      second < scanned.scans.length;
      second += 1
    ) {
      const left = scanned.scans[first];
      const right = scanned.scans[second];
      if (left === undefined || right === undefined) {
        continue;
      }
      report(observer, 'shortlist');
      const zero = fitPair({
        first: left.zero,
        second: right.zero,
        choice: scanned.choice,
        target,
        observer,
      });
      if (zero === null) {
        continue;
      }
      const variants = [
        [left.delayed, right.delayed],
        [left.delayed, right.zero],
        [left.zero, right.delayed],
      ] as const;
      for (const [first, second] of variants) {
        report(observer, 'shortlist');
        const delayed = fitPair({
          first,
          second,
          choice: scanned.choice,
          target,
          observer,
        });
        if (delayed !== null) {
          pairs.push({ zero, delayed });
        }
      }
    }
  }
  pairs.sort((a, b) => {
    report(observer, 'shortlist');
    return a.delayed.rawRss - b.delayed.rawRss;
  });
  return pairs.slice(0, 8);
}

/**
 * Превращает fitted candidate в независимые native slots и shapes.
 *
 * @param candidate - Подобранные slots и атомы одного K1/K2 candidate
 * @returns Native proposal с автоматическим provenance
 * @remarks Помечает результат `origin='pursuit-onset'`, чтобы audit отличал
 *   automatic discovery от replay и injections. Origin не меняет candidate
 *   identity.
 */
function nativeProposal(
  candidate: FittedAtomCandidate,
): NativeStructuralProposal {
  return {
    slots: [...candidate.slots],
    shapes: candidate.atoms.map((atom) =>
      structuralShapeFromDescription(
        atom.description,
        atom.delaySamples,
      ),
    ),
    origin: 'pursuit-onset',
  };
}

/** Дедуплицирует proposals и измеряет обе shape-key проверки. */
function registerProposal(arg: {
  candidate: FittedAtomCandidate;
  output: NativeStructuralProposal[];
  seen: Set<string>;
  observer?: StructuralOnsetWorkObserver;
}): void {
  const proposal = nativeProposal(arg.candidate);
  report(arg.observer, 'shapes', proposal.shapes.length);
  report(arg.observer, 'slots', proposal.slots.length);
  const key = JSON.stringify([
    proposal.slots,
    proposal.shapes.map(structuralAtomShapeKey),
  ]);
  report(arg.observer, 'shapes', proposal.shapes.length);
  if (arg.seen.has(key)) {
    return;
  }
  arg.seen.add(key);
  arg.output.push(proposal);
}

/** Регистрирует delayed вместе с его собственным all-zero control. */
function registerPair(arg: {
  pair: PairedCandidate;
  output: NativeStructuralProposal[];
  seen: Set<string>;
  observer?: StructuralOnsetWorkObserver;
}): void {
  registerProposal({ ...arg, candidate: arg.pair.zero });
  registerProposal({ ...arg, candidate: arg.pair.delayed });
}

/** Выбирает не более трёх K1 proposals на slot set. */
function proposeK1(
  scanned: ScannedChoice,
  output: NativeStructuralProposal[],
  seen: Set<string>,
  observer?: StructuralOnsetWorkObserver,
): void {
  let bestZero: FittedAtomCandidate | null = null;
  let bestDelayed: PairedCandidate | null = null;
  for (const scan of scanned.scans) {
    report(observer, 'shortlist', 4);
    if (isBetterRawAtomCandidate(scan.zero, bestZero)) {
      bestZero = scan.zero;
    }
    if (
      scan.zero !== null &&
      scan.delayed !== null &&
      isBetterRawAtomCandidate(
        scan.delayed,
        bestDelayed?.delayed ?? null,
      )
    ) {
      bestDelayed = { zero: scan.zero, delayed: scan.delayed };
    }
  }
  if (bestZero !== null) {
    registerProposal({ candidate: bestZero, output, seen, observer });
  }
  if (bestDelayed !== null) {
    registerPair({ pair: bestDelayed, output, seen, observer });
  }
}

/**
 * Автоматически строит не более 38 paired proposals от canonical parent.
 *
 * @param input - Parent PCM/patch, target, полезная зона и onset grid
 * @param observer - Общий measured ledger session
 * @returns До 6 K1 и 32 K2 proposals без injected answers
 * @throws Error при превышении квоты или невалидной native-форме
 * @remarks Каждый delayed candidate сопровождает собственный all-zero
 *   control. Все proposals получают `origin='pursuit-onset'`.
 */
export function proposeResidualStructuralOnset(
  input: StructuralOnsetInput,
  observer?: StructuralOnsetWorkObserver,
): NativeStructuralProposal[] {
  const targetValues = Array.from(input.target);
  report(observer, 'onsetFit', input.target.length);
  const slotSets = rankStructuralOnsetSlotSets({
    parent: input.parent,
    target: targetValues,
    phaseModel: input.phaseModel,
    observer: (count) => report(observer, 'slots', count),
  });
  const output: NativeStructuralProposal[] = [];
  const seen = new Set<string>();
  for (const choice of slotSets.k1) {
    const scanned = scanChoice(input, targetValues, choice, observer);
    proposeK1(scanned, output, seen, observer);
  }
  for (const choice of slotSets.k2) {
    const scanned = scanChoice(input, targetValues, choice, observer);
    for (const pair of pairCandidates(
      scanned,
      targetValues,
      observer,
    )) {
      registerPair({ pair, output, seen, observer });
    }
  }
  const k1 = output.filter((proposal) => proposal.slots.length === 1);
  const k2 = output.filter((proposal) => proposal.slots.length === 2);
  report(observer, 'shortlist', 2 * output.length);
  if (output.length > 38 || k1.length > 6 || k2.length > 32) {
    throw new Error('Automatic onset proposal quota exceeded');
  }
  return output;
}

/**
 * Оценивает automatic expansion по максимуму 16 descriptions на slot set.
 * Функция не читает residual и не вызывает FFT, fit или renderer.
 *
 * @param input - Patch и target, полезная зона и пределы onset grid
 * @returns Верхний предел работы по общим категориям residual proposer
 * @throws Error при невалидных размерах или переполнении safe integer
 * @remarks Использует тот же `chargeScanLedger`, что и measured search,
 *   поэтому static bound покрывает каждую фактическую категорию.
 */
export function estimateResidualStructuralOnset(
  input: StructuralOnsetEstimateInput,
): StructuralOnsetWorkEstimate {
  const estimate: StructuralOnsetWorkEstimate = {};
  const sampleCount = input.target.length;
  const slotCount = input.parent.patch.oscillators.length;
  const activeSlotCount = input.parent.patch.oscillators.filter(
    (group) => group.osc.on,
  ).length;
  addEstimate(estimate, 'onsetFit', sampleCount);
  addEstimate(
    estimate,
    'slots',
    estimateStructuralOnsetSlotWork({
      sampleCount,
      slotCount,
      activeSlotCount,
    }),
  );
  const dictionary = estimatePursuitDictionaryWork({
    sampleCount,
    patchOscillatorCount: slotCount,
    usefulEnd: input.usefulZone.end,
  });
  const scan = estimateAtomOnsetScanWork({
    sampleCount,
    usefulEnd: input.usefulZone.end,
    maxOnsetSamples: input.onsetMaxSamples,
    coarseStepSamples: input.onsetCoarseStepSamples,
    fitProfile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
  });
  const refinement = estimateAtomShapeRefinementWork({
    sampleCount,
    usefulEnd: input.usefulZone.end,
    maxOnsetSamples: input.onsetMaxSamples,
    fitProfile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
  });
  for (let choice = 0; choice < 4; choice += 1) {
    addEstimate(estimate, 'onsetFit', 2 * sampleCount);
    for (const [category, count] of Object.entries(
      dictionary.categories,
    )) {
      addEstimate(
        estimate,
        category as ResidualStructuralWorkCategory,
        count,
      );
    }
    for (let description = 0; description < 16; description += 1) {
      addScanEstimate(estimate, scan, sampleCount);
      addScanEstimate(estimate, refinement, sampleCount);
    }
  }
  addEstimate(estimate, 'shortlist', 2 * 16 * 4);
  const jointFit = estimateMeasuredAtomCandidateFitWork(
    2,
    sampleCount,
    STRUCTURAL_ONSET_NAVIGATION_PROFILE,
  );
  for (let choice = 0; choice < 2; choice += 1) {
    for (let fit = 0; fit < 120 * 4; fit += 1) {
      addScanEstimate(estimate, jointFit, sampleCount);
    }
    addEstimate(estimate, 'shortlist', 120 + 360 + 360 * 360);
  }
  addEstimate(estimate, 'shortlist', 2 * 38);
  // Две shape-key проверки и slots для максимальных 6*K1 + 32*K2.
  addEstimate(estimate, 'shapes', 2 * (6 + 32 * 2));
  addEstimate(estimate, 'slots', 6 + 32 * 2);
  return estimate;
}
