/**
 * Pure поиск независимого onset одного атома.
 *
 * Модуль не читает WAV, не обращается к файловой системе и не строит отчёты.
 * Он использует production renderer и bounded quadrature fit, а весь учёт
 * работы передаёт в необязательный независимый ledger.
 */
import {
  MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  SAMPLE_RATE,
} from '../consts';
import type { PhaseModel } from '../synth';
import { fitQuadratureBlock } from './block-pursuit';
import {
  createBoundedQuadratureObserver,
  createBoundedQuadratureWorkLedger,
  estimateBoundedQuadratureWork,
  type BoundedQuadratureObserver,
  type BoundedQuadratureProfile,
  type BoundedQuadratureWorkEvent,
  type BoundedQuadratureWorkLedger,
} from './bounded-quadrature';
import {
  envelopeBank,
  groupFromAtom,
  type AtomDescription,
} from './matching-pursuit';
import {
  renderGroup,
  unitGroup,
  type QuadratureFit,
} from './quadrature-refit';

/** Legacy max onset pure scan: 200 мс при 44100 Гц. */
export const DEFAULT_ATOM_ONSET_MAX_SAMPLES = Math.round(
  0.2 * SAMPLE_RATE,
);

/** Legacy coarse step pure scan: примерно 1 мс. */
export const DEFAULT_ATOM_ONSET_COARSE_STEP_SAMPLES = Math.round(
  SAMPLE_RATE / 1000,
);

/** Sine/cosine-базис одной формы с целочисленной задержкой. */
export interface AtomOnsetBasis {
  description: AtomDescription;
  delaySamples: number;
  sine: Float64Array;
  cosine: Float64Array;
}

/** Непрерывный fit полного raw RSS без клиппинга и квантования. */
export interface FittedAtomCandidate {
  mode: 'K1' | 'K2';
  slots: number[];
  atoms: AtomOnsetBasis[];
  fits: QuadratureFit[];
  rawRss: number;
}

/** Измеренная работа одного pure scan; N-pass поля хранят число проходов. */
export interface AtomOnsetScanWorkLedger {
  zeroBasisRenders: number;
  basisShifts: number;
  residualPasses: number;
  gramPasses: number;
  rhsPasses: number;
  rssPasses: number;
  fitEvaluations: number;
  coarseOnsetProbes: number;
  refinedOnsetProbes: number;
  duplicateOnsetSkips: number;
  shapeRefinementProbes: number;
  sampleWork: number;
  scalarWork: number;
  boundedFit: BoundedQuadratureWorkLedger;
  total: number;
}

/** Лучшие zero/delayed candidates и прежние legacy counters. */
export interface AtomOnsetScan {
  zero: FittedAtomCandidate | null;
  delayed: FittedAtomCandidate | null;
  onsetEvaluations: number;
  quadratureFitEvaluations: number;
  basisRenders: number;
}

type SamplePassCategory =
  | 'zeroBasisRenders'
  | 'basisShifts'
  | 'residualPasses'
  | 'gramPasses'
  | 'rhsPasses'
  | 'rssPasses';

type ScanScalarCategory =
  | 'fitEvaluations'
  | 'coarseOnsetProbes'
  | 'refinedOnsetProbes'
  | 'duplicateOnsetSkips'
  | 'shapeRefinementProbes';

/**
 * Создаёт независимый нулевой ledger одного или нескольких scan-вызовов.
 *
 * @returns Ledger с нулевыми N-проходами, scalar events и bounded fit
 */
export function createAtomOnsetScanWorkLedger(): AtomOnsetScanWorkLedger {
  return {
    zeroBasisRenders: 0,
    basisShifts: 0,
    residualPasses: 0,
    gramPasses: 0,
    rhsPasses: 0,
    rssPasses: 0,
    fitEvaluations: 0,
    coarseOnsetProbes: 0,
    refinedOnsetProbes: 0,
    duplicateOnsetSkips: 0,
    shapeRefinementProbes: 0,
    sampleWork: 0,
    scalarWork: 0,
    boundedFit: createBoundedQuadratureWorkLedger(),
    total: 0,
  };
}

/** Добавляет фактические проходы длины N и сразу отражает их в total. */
function addSamplePasses(
  work: AtomOnsetScanWorkLedger | undefined,
  category: SamplePassCategory,
  sampleCount: number,
  passes = 1,
): void {
  if (work === undefined) {
    return;
  }
  work[category] += passes;
  const added = sampleCount * passes;
  work.sampleWork += added;
  work.total += added;
}

/** Добавляет точные bookkeeping/fit events и сразу отражает их в total. */
function addScanScalar(
  work: AtomOnsetScanWorkLedger | undefined,
  category: ScanScalarCategory,
  count = 1,
): void {
  if (work === undefined) {
    return;
  }
  work[category] += count;
  work.scalarWork += count;
  work.total += count;
}

/** Вычисляет полный continuous RSS одного подобранного candidate. */
function candidateRss(arg: {
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  atoms: AtomOnsetBasis[];
  fits: QuadratureFit[];
}): number {
  let rss = 0;
  for (let index = 0; index < arg.target.length; index += 1) {
    let generated = arg.rawWithout[index] ?? 0;
    for (
      let atomIndex = 0;
      atomIndex < arg.atoms.length;
      atomIndex += 1
    ) {
      const atom = arg.atoms[atomIndex];
      const fit = arg.fits[atomIndex];
      if (atom === undefined || fit === undefined) {
        continue;
      }
      generated +=
        fit.sineCoefficient * (atom.sine[index] ?? 0) +
        fit.cosineCoefficient * (atom.cosine[index] ?? 0);
    }
    const residual =
      (arg.target[index] ?? 0) / MAX_AMPLITUDE_16_BIT_WAV_ENCODED -
      generated;
    rss += residual * residual;
  }
  return rss;
}

/**
 * Подгоняет уже построенные K1/K2 базисы и вычисляет их полный raw RSS.
 *
 * @param arg - Базисы, slots, target, rawWithout и optional solver profile
 * @returns Fitted candidate либо `null` при вырожденном базисе или
 *   нечисленном RSS
 * @throws Error если solver profile невалиден
 * @remarks Observer измеряет bounded solver, но не влияет на fits.
 */
export function fitAtomCandidate(arg: {
  mode: 'K1' | 'K2';
  slots: number[];
  atoms: AtomOnsetBasis[];
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  observer?: BoundedQuadratureObserver;
  profile?: BoundedQuadratureProfile;
}): FittedAtomCandidate | null {
  const basis = arg.atoms.flatMap((atom) => [atom.sine, atom.cosine]);
  const fits = fitQuadratureBlock({
    basis,
    target: arg.target,
    rawWithout: arg.rawWithout,
    observer: arg.observer,
    profile: arg.profile,
  });
  if (fits === null) {
    return null;
  }
  const rawRss = candidateRss({
    target: arg.target,
    rawWithout: arg.rawWithout,
    atoms: arg.atoms,
    fits,
  });
  return Number.isFinite(rawRss)
    ? {
        mode: arg.mode,
        slots: arg.slots,
        atoms: arg.atoms,
        fits,
        rawRss,
      }
    : null;
}

/**
 * Сравнивает candidates по raw RSS; при равенстве выигрывает меньший onset.
 *
 * @param candidate - Новый fitted candidate либо `null`
 * @param best - Текущий лучший candidate либо `null`
 * @returns `true`, если candidate заменяет best
 * @remarks Допуск `1e-15` и порядок сравнения совпадают с legacy oracle.
 */
export function isBetterRawAtomCandidate(
  candidate: FittedAtomCandidate | null,
  best: FittedAtomCandidate | null,
): boolean {
  if (candidate === null) {
    return false;
  }
  if (best === null || candidate.rawRss < best.rawRss - 1e-15) {
    return true;
  }
  if (Math.abs(candidate.rawRss - best.rawRss) > 1e-15) {
    return false;
  }
  const candidateDelay = candidate.atoms.reduce(
    (sum, atom) => sum + atom.delaySamples,
    0,
  );
  const bestDelay = best.atoms.reduce(
    (sum, atom) => sum + atom.delaySamples,
    0,
  );
  return candidateDelay < bestDelay;
}

/** Сдвигает unit basis вправо, заполняя onset нулями. */
function shiftBasis(
  source: Float64Array,
  delaySamples: number,
): Float64Array {
  const shifted = new Float64Array(source.length);
  shifted.set(
    source.subarray(0, source.length - delaySamples),
    delaySamples,
  );
  return shifted;
}

/** Возвращает общий верхний onset с точно прежним clamp к useful zone. */
function maximumDelay(arg: {
  sampleCount: number;
  usefulEnd: number;
  maxOnsetSamples: number;
}): number {
  return Math.min(
    arg.sampleCount - 1,
    arg.maxOnsetSamples,
    Math.max(0, Math.floor(arg.usefulEnd)),
  );
}

/** Создаёт observer, который переносит bounded charges в общий scan ledger. */
function scanBoundedObserver(
  work: AtomOnsetScanWorkLedger | undefined,
): BoundedQuadratureObserver | undefined {
  if (work === undefined) {
    return undefined;
  }
  const accumulate = createBoundedQuadratureObserver(work.boundedFit);
  return (event: BoundedQuadratureWorkEvent): void => {
    const before = work.boundedFit.total;
    accumulate(event);
    const added = work.boundedFit.total - before;
    work.scalarWork += added;
    work.total += added;
  };
}

/**
 * Подгоняет K1/K2 базисы и измеряет нормальные уравнения, bounded solve и RSS.
 *
 * @param arg - Полные атомы, target, rawWithout и независимый ledger
 * @returns Непрерывный fitted candidate либо null при вырожденном базисе
 * @throws Error если mode не соответствует числу атомов или profile
 *   невалиден
 * @remarks K1 строит три Gram-прохода и два RHS, K2 — десять и четыре.
 *   Observer не меняет коэффициенты; RSS оплачивается только при valid fit.
 */
export function fitMeasuredAtomCandidate(arg: {
  mode: 'K1' | 'K2';
  slots: number[];
  atoms: AtomOnsetBasis[];
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  work?: AtomOnsetScanWorkLedger;
  profile?: BoundedQuadratureProfile;
}): FittedAtomCandidate | null {
  const atomCount = arg.atoms.length;
  if (
    atomCount < 1 ||
    atomCount > 2 ||
    (arg.mode === 'K1' && atomCount !== 1) ||
    (arg.mode === 'K2' && atomCount !== 2)
  ) {
    throw new Error(
      'Measured atom fit requires consistent K1/K2 atoms',
    );
  }
  const sampleCount = arg.target.length;
  addScanScalar(arg.work, 'fitEvaluations');
  addSamplePasses(arg.work, 'residualPasses', sampleCount);
  addSamplePasses(
    arg.work,
    'gramPasses',
    sampleCount,
    atomCount * (2 * atomCount + 1),
  );
  addSamplePasses(arg.work, 'rhsPasses', sampleCount, 2 * atomCount);
  const candidate = fitAtomCandidate({
    mode: arg.mode,
    slots: arg.slots,
    atoms: arg.atoms,
    target: arg.target,
    rawWithout: arg.rawWithout,
    observer: scanBoundedObserver(arg.work),
    profile: arg.profile,
  });
  if (candidate !== null) {
    addSamplePasses(arg.work, 'rssPasses', sampleCount);
  }
  return candidate;
}

/** Оплачивает одиночный scan-fit через общий measured K1/K2 wrapper. */
function fitScannedCandidate(arg: {
  atoms: AtomOnsetBasis[];
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  work?: AtomOnsetScanWorkLedger;
  profile?: BoundedQuadratureProfile;
}): FittedAtomCandidate | null {
  return fitMeasuredAtomCandidate({
    mode: 'K1',
    slots: [],
    atoms: arg.atoms,
    target: arg.target,
    rawWithout: arg.rawWithout,
    work: arg.work,
    profile: arg.profile,
  });
}

/**
 * Сканирует onset одного атома и сохраняет обязательный zero control.
 *
 * @param arg - Форма, target, сумма без слота, полезная зона, сетка и ledger
 * @returns Лучшие K1 candidates delay=0 и delay>0 с legacy counters
 * @remarks Два zero basis рендерятся один раз. Coarse-сетка идёт с заданным
 *   шагом, явно проверяет `maxDelay`, затем уточняет ±step вокруг лучшего
 *   ненулевого coarse onset. Tried-set исключает повторный fit. Ранжирование
 *   использует полный raw RSS и tie по меньшему delay. Без `work` не создаётся
 *   bounded observer, поэтому legacy вызов сохраняет прежний численный путь.
 * @throws Error если размеры не совпадают или параметры сетки некорректны
 */
export function scanAtomOnsets(arg: {
  description: AtomDescription;
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  phaseModel: PhaseModel;
  usefulEnd: number;
  maxOnsetSamples?: number;
  coarseStepSamples?: number;
  fitProfile?: BoundedQuadratureProfile;
  work?: AtomOnsetScanWorkLedger;
}): AtomOnsetScan {
  if (
    arg.target.length === 0 ||
    arg.target.length !== arg.rawWithout.length
  ) {
    throw new Error(
      'target и rawWithout должны иметь одну ненулевую длину',
    );
  }
  const maximum =
    arg.maxOnsetSamples ?? DEFAULT_ATOM_ONSET_MAX_SAMPLES;
  const coarseStep =
    arg.coarseStepSamples ?? DEFAULT_ATOM_ONSET_COARSE_STEP_SAMPLES;
  if (!Number.isInteger(maximum) || maximum < 0) {
    throw new Error(
      'maxOnsetSamples должен быть целым и неотрицательным',
    );
  }
  if (!Number.isInteger(coarseStep) || coarseStep < 1) {
    throw new Error(
      'coarseStepSamples должен быть положительным целым',
    );
  }
  const sampleCount = arg.target.length;
  const maxDelay = maximumDelay({
    sampleCount,
    usefulEnd: arg.usefulEnd,
    maxOnsetSamples: maximum,
  });
  const templateGroup = groupFromAtom(arg.description, {
    sineCoefficient: 1,
    cosineCoefficient: 0,
    startLevel: 1,
    phase: 0,
  });
  const sine = renderGroup(
    unitGroup(templateGroup, 0),
    sampleCount,
    arg.phaseModel,
  );
  addSamplePasses(arg.work, 'zeroBasisRenders', sampleCount);
  const cosine = renderGroup(
    unitGroup(templateGroup, Math.PI / 2),
    sampleCount,
    arg.phaseModel,
  );
  addSamplePasses(arg.work, 'zeroBasisRenders', sampleCount);
  const template = { sine, cosine };
  const zeroAtom: AtomOnsetBasis = {
    description: arg.description,
    delaySamples: 0,
    sine: template.sine,
    cosine: template.cosine,
  };
  const zero = fitScannedCandidate({
    atoms: [zeroAtom],
    target: arg.target,
    rawWithout: arg.rawWithout,
    work: arg.work,
    profile: arg.fitProfile,
  });
  let delayed: FittedAtomCandidate | null = null;
  let bestCoarse: FittedAtomCandidate | null = null;
  let bestCoarseDelay = 0;
  let onsetEvaluations = 1;
  let quadratureFitEvaluations = 1;
  let basisRenders = 2;
  const tried = new Set<number>([0]);
  const evaluateDelay = (
    delaySamples: number,
    coarse: boolean,
  ): void => {
    addScanScalar(
      arg.work,
      coarse ? 'coarseOnsetProbes' : 'refinedOnsetProbes',
    );
    if (
      delaySamples <= 0 ||
      delaySamples > maxDelay ||
      tried.has(delaySamples)
    ) {
      if (tried.has(delaySamples)) {
        addScanScalar(arg.work, 'duplicateOnsetSkips');
      }
      return;
    }
    tried.add(delaySamples);
    const shiftedSine = shiftBasis(template.sine, delaySamples);
    addSamplePasses(arg.work, 'basisShifts', sampleCount);
    const shiftedCosine = shiftBasis(template.cosine, delaySamples);
    addSamplePasses(arg.work, 'basisShifts', sampleCount);
    const atom: AtomOnsetBasis = {
      description: arg.description,
      delaySamples,
      sine: shiftedSine,
      cosine: shiftedCosine,
    };
    basisRenders += 2;
    onsetEvaluations += 1;
    quadratureFitEvaluations += 1;
    const candidate = fitScannedCandidate({
      atoms: [atom],
      target: arg.target,
      rawWithout: arg.rawWithout,
      work: arg.work,
      profile: arg.fitProfile,
    });
    if (isBetterRawAtomCandidate(candidate, delayed)) {
      delayed = candidate;
    }
    if (coarse && isBetterRawAtomCandidate(candidate, bestCoarse)) {
      bestCoarse = candidate;
      bestCoarseDelay = delaySamples;
    }
  };
  for (
    let delay = coarseStep;
    delay <= maxDelay;
    delay += coarseStep
  ) {
    evaluateDelay(delay, true);
  }
  if (maxDelay > 0) {
    evaluateDelay(maxDelay, true);
  }
  if (bestCoarseDelay > 0) {
    const start = Math.max(1, bestCoarseDelay - coarseStep);
    const end = Math.min(maxDelay, bestCoarseDelay + coarseStep);
    for (let delay = start; delay <= end; delay += 1) {
      evaluateDelay(delay, false);
    }
  }
  return {
    zero,
    delayed,
    onsetEvaluations,
    quadratureFitEvaluations,
    basisRenders,
  };
}

/** Сохраняет sweep ratio при уточнении базовой частоты. */
function descriptionAtFrequency(
  description: AtomDescription,
  frequency: number,
): AtomDescription {
  const ratio = description.freqStart / description.frequency;
  return {
    ...description,
    frequency,
    freqStart: frequency * ratio,
  };
}

/** Возвращает stationary envelope bank на найденном delayed onset. */
function delayedEnvelopeDescriptions(
  description: AtomDescription,
): AtomDescription[] {
  if (description.sweepTemplateIndex !== null) {
    return [];
  }
  const bank = envelopeBank(description.window);
  return bank.durations.flatMap((duration) =>
    bank.slopes.map((slope) => ({
      ...description,
      duration,
      slope,
      oscDuration: Math.max(1 / SAMPLE_RATE, Math.min(0.5, duration)),
      oscSlope: 1,
    })),
  );
}

/**
 * Уточняет форму после onset scan и заново строит её paired zero.
 *
 * @param arg - Исходный scan, target/rawWithout, onset limits и ledger
 * @returns Delayed candidate с envelope/frequency/onset refinement и zero той
 *   же формы; без delayed candidate возвращает исходный scan
 * @remarks Stationary формы перебирают собственный window bank на позднем
 *   onset, sweep сохраняет trajectory ratio. Частота уточняется пятью шагами.
 *   Затем проверяет положительные соседние onset на 1, 2 или 4 отсчёта
 *   в обе стороны; пропущенные неположительные значения не списывают
 *   `refinedOnsetProbes`. Каждый выполненный fit и basis измеряется.
 */
export function refineScannedAtomShape(arg: {
  description: AtomDescription;
  scan: AtomOnsetScan;
  target: ArrayLike<number>;
  rawWithout: Float64Array;
  phaseModel: PhaseModel;
  usefulEnd: number;
  maxOnsetSamples: number;
  fitProfile?: BoundedQuadratureProfile;
  work?: AtomOnsetScanWorkLedger;
}): AtomOnsetScan {
  if (arg.scan.delayed === null) {
    return arg.scan;
  }
  let evaluations = 0;
  const maxDelay = maximumDelay({
    sampleCount: arg.target.length,
    usefulEnd: arg.usefulEnd,
    maxOnsetSamples: arg.maxOnsetSamples,
  });
  const evaluate = (
    description: AtomDescription,
    delaySamples: number,
  ): FittedAtomCandidate | null => {
    evaluations += 1;
    addScanScalar(arg.work, 'shapeRefinementProbes');
    if (
      delaySamples < 0 ||
      delaySamples > maxDelay ||
      description.frequency < 20 ||
      description.frequency > 16000 ||
      description.freqStart < 20 ||
      description.freqStart > 20000
    ) {
      return null;
    }
    const template = groupFromAtom(description, {
      sineCoefficient: 1,
      cosineCoefficient: 0,
      startLevel: 1,
      phase: 0,
    });
    const sine = renderGroup(
      unitGroup(template, 0),
      arg.target.length,
      arg.phaseModel,
    );
    const cosine = renderGroup(
      unitGroup(template, Math.PI / 2),
      arg.target.length,
      arg.phaseModel,
    );
    addSamplePasses(
      arg.work,
      'zeroBasisRenders',
      arg.target.length,
      2,
    );
    const delayedSine =
      delaySamples === 0 ? sine : shiftBasis(sine, delaySamples);
    const delayedCosine =
      delaySamples === 0 ? cosine : shiftBasis(cosine, delaySamples);
    if (delaySamples > 0) {
      addSamplePasses(arg.work, 'basisShifts', arg.target.length, 2);
    }
    return fitMeasuredAtomCandidate({
      mode: 'K1',
      slots: [],
      atoms: [
        {
          description,
          delaySamples,
          sine: delayedSine,
          cosine: delayedCosine,
        },
      ],
      target: arg.target,
      rawWithout: arg.rawWithout,
      work: arg.work,
      profile: arg.fitProfile,
    });
  };

  let best = arg.scan.delayed;
  let description = best.atoms[0]?.description ?? arg.description;
  let delaySamples = best.atoms[0]?.delaySamples ?? 0;
  for (const variant of delayedEnvelopeDescriptions(description)) {
    const candidate = evaluate(variant, delaySamples);
    if (
      candidate !== null &&
      isBetterRawAtomCandidate(candidate, best)
    ) {
      best = candidate;
      description = variant;
    }
  }
  const initialStep = Math.max(0.5, description.frequency / 1000);
  for (const multiplier of [1, 0.4, 0.2, 0.1, 0.05]) {
    const step = initialStep * multiplier;
    for (const frequency of [
      description.frequency - step,
      description.frequency + step,
    ]) {
      const variant = descriptionAtFrequency(description, frequency);
      const candidate = evaluate(variant, delaySamples);
      if (
        candidate !== null &&
        isBetterRawAtomCandidate(candidate, best)
      ) {
        best = candidate;
        description = variant;
      }
    }
  }
  for (const offset of [-4, -2, -1, 1, 2, 4]) {
    const nextDelay = delaySamples + offset;
    if (nextDelay <= 0) {
      continue;
    }
    addScanScalar(arg.work, 'refinedOnsetProbes');
    const candidate = evaluate(description, nextDelay);
    if (
      candidate !== null &&
      isBetterRawAtomCandidate(candidate, best)
    ) {
      best = candidate;
      delaySamples = nextDelay;
    }
  }
  const zero = evaluate(description, 0);
  return {
    zero,
    delayed: best,
    onsetEvaluations: arg.scan.onsetEvaluations + evaluations,
    quadratureFitEvaluations:
      arg.scan.quadratureFitEvaluations + evaluations,
    basisRenders: arg.scan.basisRenders + 2 * evaluations,
  };
}

/**
 * Возвращает conservative bound delayed shape refinement без чтения PCM.
 *
 * @param arg - Optional форма, размеры PCM, предел onset и solver profile
 * @returns Ledger с верхним пределом basis, fits, probes и bounded solve
 * @throws Error если solver profile невалиден
 * @remarks Без description учитывает полный envelope bank; с description
 *   использует фактическое число доступных stationary-вариантов.
 */
export function estimateAtomShapeRefinementWork(arg: {
  description?: AtomDescription;
  sampleCount: number;
  usefulEnd: number;
  maxOnsetSamples: number;
  fitProfile?: BoundedQuadratureProfile;
}): AtomOnsetScanWorkLedger {
  const estimate = createAtomOnsetScanWorkLedger();
  const maxDelay = maximumDelay({
    sampleCount: arg.sampleCount,
    usefulEnd: arg.usefulEnd,
    maxOnsetSamples: arg.maxOnsetSamples,
  });
  if (maxDelay === 0) {
    return estimate;
  }
  const delayedEvaluations =
    (arg.description === undefined
      ? 12
      : delayedEnvelopeDescriptions(arg.description).length) +
    10 +
    6;
  const fitEvaluations = delayedEvaluations + 1;
  estimate.zeroBasisRenders = 2 * fitEvaluations;
  estimate.basisShifts = 2 * delayedEvaluations;
  estimate.residualPasses = fitEvaluations;
  estimate.gramPasses = 3 * fitEvaluations;
  estimate.rhsPasses = 2 * fitEvaluations;
  estimate.rssPasses = fitEvaluations;
  estimate.fitEvaluations = fitEvaluations;
  estimate.refinedOnsetProbes = 6;
  estimate.shapeRefinementProbes = fitEvaluations;
  estimate.sampleWork =
    arg.sampleCount *
    (estimate.zeroBasisRenders +
      estimate.basisShifts +
      estimate.residualPasses +
      estimate.gramPasses +
      estimate.rhsPasses +
      estimate.rssPasses);
  addScaledBoundedEstimate(
    estimate.boundedFit,
    estimateBoundedQuadratureWork(1, arg.fitProfile),
    fitEvaluations,
  );
  estimate.scalarWork =
    estimate.fitEvaluations +
    estimate.refinedOnsetProbes +
    estimate.shapeRefinementProbes +
    estimate.boundedFit.total;
  estimate.total = estimate.sampleWork + estimate.scalarWork;
  return estimate;
}

/** Умножает все поля одного bounded estimate на число scan fits. */
function addScaledBoundedEstimate(
  target: BoundedQuadratureWorkLedger,
  source: BoundedQuadratureWorkLedger,
  count: number,
): void {
  for (const key of Object.keys(
    target,
  ) as (keyof BoundedQuadratureWorkLedger)[]) {
    target[key] += source[key] * count;
  }
}

/**
 * Возвращает conservative bound одного measured K1/K2 joint fit без PCM.
 *
 * @param atomCount - Число атомов и пар квадратур
 * @param sampleCount - Длина target/rawWithout
 * @param profile - Optional пределы boundary search
 * @returns Ledger с worst-case bounded solve и RSS даже для degenerate fit
 * @throws Error если sampleCount или solver profile невалиден
 */
export function estimateMeasuredAtomCandidateFitWork(
  atomCount: 1 | 2,
  sampleCount: number,
  profile?: BoundedQuadratureProfile,
): AtomOnsetScanWorkLedger {
  if (!Number.isSafeInteger(sampleCount) || sampleCount < 1) {
    throw new Error('sampleCount должен быть положительным целым');
  }
  const estimate = createAtomOnsetScanWorkLedger();
  estimate.residualPasses = 1;
  estimate.gramPasses = atomCount * (2 * atomCount + 1);
  estimate.rhsPasses = 2 * atomCount;
  estimate.rssPasses = 1;
  estimate.fitEvaluations = 1;
  estimate.sampleWork =
    sampleCount *
    (estimate.residualPasses +
      estimate.gramPasses +
      estimate.rhsPasses +
      estimate.rssPasses);
  addScaledBoundedEstimate(
    estimate.boundedFit,
    estimateBoundedQuadratureWork(atomCount, profile),
    1,
  );
  estimate.scalarWork =
    estimate.fitEvaluations + estimate.boundedFit.total;
  estimate.total = estimate.sampleWork + estimate.scalarWork;
  return estimate;
}

/**
 * Возвращает conservative static bound всей работы одного K1 onset scan.
 * Функция не рендерит PCM, не вызывает fit и не принимает mutable ledger.
 * Каждый fit получает полный worst-case bounded search, а RSS считается даже
 * для потенциально вырожденных кандидатов, поэтому actual не превышает bound.
 *
 * @param arg - Размер PCM, полезная зона, onset grid и solver profile
 * @returns Ledger с верхними пределами всех N-проходов и scalar events
 * @throws Error если размеры, onset grid или solver profile невалидны
 */
export function estimateAtomOnsetScanWork(arg: {
  sampleCount: number;
  usefulEnd: number;
  maxOnsetSamples?: number;
  coarseStepSamples?: number;
  fitProfile?: BoundedQuadratureProfile;
}): AtomOnsetScanWorkLedger {
  if (!Number.isInteger(arg.sampleCount) || arg.sampleCount < 1) {
    throw new Error('sampleCount должен быть положительным целым');
  }
  const maximum =
    arg.maxOnsetSamples ?? DEFAULT_ATOM_ONSET_MAX_SAMPLES;
  const coarseStep =
    arg.coarseStepSamples ?? DEFAULT_ATOM_ONSET_COARSE_STEP_SAMPLES;
  if (!Number.isInteger(maximum) || maximum < 0) {
    throw new Error(
      'maxOnsetSamples должен быть целым и неотрицательным',
    );
  }
  if (!Number.isInteger(coarseStep) || coarseStep < 1) {
    throw new Error(
      'coarseStepSamples должен быть положительным целым',
    );
  }
  const maxDelay = maximumDelay({
    sampleCount: arg.sampleCount,
    usefulEnd: arg.usefulEnd,
    maxOnsetSamples: maximum,
  });
  const hasDelayed = maxDelay > 0;
  const coarseProbes = hasDelayed
    ? Math.floor(maxDelay / coarseStep) + 1
    : 0;
  const refinedProbes = hasDelayed
    ? Math.min(2 * coarseStep + 1, maxDelay + 1)
    : 0;
  const delayedEvaluations = hasDelayed
    ? Math.min(maxDelay, coarseProbes + refinedProbes)
    : 0;
  const fitEvaluations = 1 + delayedEvaluations;
  const estimate = createAtomOnsetScanWorkLedger();
  estimate.zeroBasisRenders = 2;
  estimate.basisShifts = 2 * delayedEvaluations;
  estimate.residualPasses = fitEvaluations;
  estimate.gramPasses = 3 * fitEvaluations;
  estimate.rhsPasses = 2 * fitEvaluations;
  estimate.rssPasses = fitEvaluations;
  estimate.fitEvaluations = fitEvaluations;
  estimate.coarseOnsetProbes = coarseProbes;
  estimate.refinedOnsetProbes = refinedProbes;
  estimate.duplicateOnsetSkips = coarseProbes + refinedProbes;
  estimate.sampleWork =
    arg.sampleCount *
    (estimate.zeroBasisRenders +
      estimate.basisShifts +
      estimate.residualPasses +
      estimate.gramPasses +
      estimate.rhsPasses +
      estimate.rssPasses);
  addScaledBoundedEstimate(
    estimate.boundedFit,
    estimateBoundedQuadratureWork(1, arg.fitProfile),
    fitEvaluations,
  );
  estimate.scalarWork =
    estimate.fitEvaluations +
    estimate.coarseOnsetProbes +
    estimate.refinedOnsetProbes +
    estimate.duplicateOnsetSkips +
    estimate.shapeRefinementProbes +
    estimate.boundedFit.total;
  estimate.total = estimate.sampleWork + estimate.scalarWork;
  return estimate;
}
