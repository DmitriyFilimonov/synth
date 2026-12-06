/**
 * Автоматически строит K1 stationary/modulated pairs для существующих
 * низких носителей. Узлы подгоняются только в raw navigation; canonical
 * native evaluator по-прежнему решает два глобальных коэффициента K1.
 */
import {
  MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  SAMPLE_RATE,
} from '../consts';
import {
  ampEnvConfigNormales,
  type PhaseModel,
  type QuadratureEnvelopeConfig,
} from '../synth';
import type {
  NativeStructuralParent,
  NativeStructuralProposal,
} from './native-structural-beam';
import { renderGroup, unitGroup } from './quadrature-refit';
import {
  structuralAtomShapeKey,
  type StructuralAtomShape,
} from './structural-atom';
import { fitRegularizedModulationColumns } from './local-modulation';
import type { ResidualStructuralWorkCategory } from './residual-structural-proposer';

/** Получает фактическую работу carrier search по категориям ledger. */
export type CarrierModulationWorkObserver = (
  category: ResidualStructuralWorkCategory,
  count: number,
) => void;

/** Canonical parent и target для raw-подгонки модуляции носителей. */
export interface CarrierModulationInput {
  parent: NativeStructuralParent;
  target: Int16Array;
  phaseModel: PhaseModel;
  usefulZone: { start: number; end: number };
}

interface EligibleCarrier {
  slot: number;
  source: NativeStructuralParent['patch']['oscillators'][number];
  shape: StructuralAtomShape;
  delaySeconds: number;
  knotTimes: number[];
}

interface RankedCarrier extends EligibleCarrier {
  energy: number;
  contribution: Float64Array;
}

const MAX_CARRIERS = 4;
const MAX_KNOTS = 16;
const KNOT_SPACING_SAMPLES = 1323;
const SMOOTHING = 0.08;
const MIN_FREQUENCY = 20;
const MAX_FREQUENCY = 120;
const FIT_RADIUS_TOLERANCE = 1e-9;

function report(
  observer: CarrierModulationWorkObserver | undefined,
  category: ResidualStructuralWorkCategory,
  count: number,
): void {
  observer?.(category, count);
}

function addEstimate(
  estimate: Partial<Record<ResidualStructuralWorkCategory, number>>,
  category: ResidualStructuralWorkCategory,
  count: number,
): void {
  const value = (estimate[category] ?? 0) + count;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Carrier modulation work estimate overflow');
  }
  estimate[category] = value;
}

/** Переводит существующую группу в native shape без fitted level/phase. */
function eligibleCarrier(
  source: NativeStructuralParent['patch']['oscillators'][number],
  slot: number,
  input: CarrierModulationInput,
): EligibleCarrier | null {
  if (
    !source.osc.on ||
    source.ampEnv.quadrature !== undefined ||
    source.osc.freqBase < MIN_FREQUENCY ||
    source.osc.freqBase > MAX_FREQUENCY
  ) {
    return null;
  }
  const delaySeconds = source.osc.delay ?? 0;
  const delaySamples = Math.round(delaySeconds * SAMPLE_RATE);
  const attackSeconds = source.ampEnv.attack ?? 0;
  const attackSamples = Math.round(attackSeconds * SAMPLE_RATE);
  if (
    Math.abs(delaySamples / SAMPLE_RATE - delaySeconds) > 1e-12 ||
    Math.abs(attackSamples / SAMPLE_RATE - attackSeconds) > 1e-12
  ) {
    return null;
  }
  const localDuration =
    input.usefulZone.end / SAMPLE_RATE - delaySeconds;
  if (localDuration <= 0 || localDuration > 0.5) {
    return null;
  }
  const knotCount = Math.min(
    MAX_KNOTS,
    Math.max(
      2,
      Math.ceil(
        (localDuration * SAMPLE_RATE) / KNOT_SPACING_SAMPLES,
      ) + 1,
    ),
  );
  const knotTimes = Array.from(
    { length: knotCount },
    (_, index) => (index * localDuration) / (knotCount - 1),
  );
  const shape: StructuralAtomShape = {
    freqBase: source.osc.freqBase,
    freqStart: source.osc.freqStart,
    oscDuration: source.osc.duration,
    oscSlope: source.osc.slope,
    ampDuration: source.ampEnv.duration,
    ampEndLevel:
      source.ampEnv.endLevel ?? ampEnvConfigNormales.endLevel.min,
    ampSlope: source.ampEnv.slope,
    delaySamples,
    attackSamples,
    hardStop: source.ampEnv.hardStop ?? false,
  };
  structuralAtomShapeKey(shape);
  return { slot, source, shape, delaySeconds, knotTimes };
}

/** Возвращает допустимые носители в исходном порядке слотов. */
function eligibleCarriers(
  input: CarrierModulationInput,
): EligibleCarrier[] {
  const output: EligibleCarrier[] = [];
  const groups = input.parent.patch.oscillators;
  for (let slot = 0; slot < groups.length; slot += 1) {
    const source = groups[slot];
    if (source === undefined) {
      continue;
    }
    const eligible = eligibleCarrier(source, slot, input);
    if (eligible !== null) {
      output.push(eligible);
    }
  }
  return output;
}

/** Считает энергию вкладов и выбирает четыре сильнейших носителя. */
function rankCarriers(
  input: CarrierModulationInput,
  carriers: readonly EligibleCarrier[],
  observer?: CarrierModulationWorkObserver,
): RankedCarrier[] {
  const ranked: RankedCarrier[] = [];
  for (const carrier of carriers) {
    const cached = input.parent.contributions?.[carrier.slot];
    const contribution =
      cached ??
      renderGroup(
        carrier.source,
        input.target.length,
        input.phaseModel,
      );
    if (cached === null || cached === undefined) {
      report(observer, 'waves', input.target.length);
    }
    let energy = 0;
    for (let index = 0; index < input.target.length; index += 1) {
      energy += (contribution[index] ?? 0) ** 2;
    }
    report(observer, 'slots', input.target.length);
    if (!Number.isFinite(energy) || energy <= 0) {
      continue;
    }
    ranked.push({ ...carrier, energy, contribution });
  }
  ranked.sort((left, right) => {
    report(observer, 'slots', 1);
    return right.energy - left.energy || left.slot - right.slot;
  });
  return ranked.slice(0, MAX_CARRIERS);
}

/** Возвращает вес линейной hat-функции с плоскими краями. */
function hatWeight(
  time: number,
  knot: number,
  knots: readonly number[],
): number {
  const center = knots[knot] ?? 0;
  const left = knots[knot - 1];
  const right = knots[knot + 1];
  if (left === undefined && time <= center) {
    return 1;
  }
  if (right === undefined && time >= center) {
    return 1;
  }
  if (left !== undefined && time >= left && time <= center) {
    return (time - left) / (center - left);
  }
  if (right !== undefined && time >= center && time <= right) {
    return (right - time) / (right - center);
  }
  return 0;
}

/** Строит 2K колонок: все sine-узлы, затем все cosine-узлы. */
function modulationColumns(arg: {
  sine: Float64Array;
  cosine: Float64Array;
  knots: readonly number[];
  delaySeconds: number;
  observer?: CarrierModulationWorkObserver;
}): number[][] {
  const columns: number[][] = [];
  for (const carrier of [arg.sine, arg.cosine]) {
    for (let knot = 0; knot < arg.knots.length; knot += 1) {
      const column = new Array<number>(carrier.length);
      for (let index = 0; index < carrier.length; index += 1) {
        const localTime = index / SAMPLE_RATE - arg.delaySeconds;
        column[index] =
          hatWeight(localTime, knot, arg.knots) *
          (carrier[index] ?? 0);
      }
      columns.push(column);
    }
  }
  report(
    arg.observer,
    'envelopes',
    2 * arg.knots.length * arg.sine.length,
  );
  return columns;
}

/** Возвращает консервативный учёт fit и всех его N-проходов. */
function fitWork(sampleCount: number, knotCount: number): number {
  return (
    sampleCount * (2 * knotCount * knotCount + 8 * knotCount + 4)
  );
}

/**
 * Подгоняет и нормирует пару квадратур для выбранного носителя.
 *
 * @param input - Canonical parent, target PCM и модель фазы
 * @param carrier - Носитель с заранее посчитанным вкладом и сеткой узлов
 * @param targetValues - Target PCM, переведённый в нормированные значения
 * @param observer - Получатель фактической работы raw navigation
 * @returns Копия сетки с коэффициентами в `[-1, 1]` либо null, если пик
 *   решения не конечен или выходит за допустимый радиус уровня
 * @throws Error если регуляризованная система вырождена или содержит
 *   нечисловые значения
 * @remarks Вычитает остальные осцилляторы из target и использует все
 *   отсчёты для fit. Делит обе квадратуры на общий пик, поэтому native
 *   solver затем меняет только общий уровень и фазу, а не форму узлов.
 */
function fitCarrier(
  input: CarrierModulationInput,
  carrier: RankedCarrier,
  targetValues: Float64Array,
  observer?: CarrierModulationWorkObserver,
): QuadratureEnvelopeConfig | null {
  const sampleCount = input.target.length;
  const rawWithout = new Float64Array(sampleCount);
  const values = new Array<number>(sampleCount);
  for (let index = 0; index < sampleCount; index += 1) {
    rawWithout[index] =
      (input.parent.rawSum[index] ?? 0) -
      (carrier.contribution[index] ?? 0);
    values[index] =
      (targetValues[index] ?? 0) - (rawWithout[index] ?? 0);
  }
  report(observer, 'localFit', 2 * sampleCount);
  const sine = renderGroup(
    unitGroup(carrier.source, 0),
    sampleCount,
    input.phaseModel,
  );
  const cosine = renderGroup(
    unitGroup(carrier.source, Math.PI / 2),
    sampleCount,
    input.phaseModel,
  );
  report(observer, 'waves', 2 * sampleCount);
  const columns = modulationColumns({
    sine,
    cosine,
    knots: carrier.knotTimes,
    delaySeconds: carrier.delaySeconds,
    observer,
  });
  const fitted = fitRegularizedModulationColumns({
    columns,
    values,
    knotCount: carrier.knotTimes.length,
    smoothing: SMOOTHING,
  });
  report(
    observer,
    'localFit',
    fitWork(sampleCount, carrier.knotTimes.length),
  );
  const knotCount = carrier.knotTimes.length;
  let peak = 0;
  for (let knot = 0; knot < knotCount; knot += 1) {
    peak = Math.max(
      peak,
      Math.hypot(
        fitted.coefficients[knot] ?? 0,
        fitted.coefficients[knotCount + knot] ?? 0,
      ),
    );
  }
  if (
    !Number.isFinite(peak) ||
    peak < ampEnvConfigNormales.startLevel.min ||
    peak > 1 + FIT_RADIUS_TOLERANCE
  ) {
    return null;
  }
  const quadrature = {
    times: [...carrier.knotTimes],
    sine: fitted.coefficients
      .slice(0, knotCount)
      .map((value) => value / peak),
    cosine: fitted.coefficients
      .slice(knotCount)
      .map((value) => value / peak),
  };
  report(observer, 'localFit', 3 * knotCount);
  return quadrature;
}

/**
 * Строит не более восьми K1 proposals: stationary и modulated на носитель.
 *
 * @param input - Canonical parent, target PCM, phase model и useful zone
 * @param observer - Получатель фактической работы raw navigation
 * @returns Детерминированный список пар с origin carrier-modulation
 * @throws Error если native-форма или регуляризованный fit невалидны
 * @remarks Выбирает не более четырёх самых энергичных активных носителей
 *   20–120 Гц без существующей quadrature. Каждый modulated proposal
 *   получает stationary control с теми же parent, slot и остальной формой.
 *   Подгонка влияет только на raw navigation; canonical evaluator заново
 *   решает общие sine/cosine-коэффициенты K1 и применяет обычные guards.
 */
export function proposeCarrierModulation(
  input: CarrierModulationInput,
  observer?: CarrierModulationWorkObserver,
): NativeStructuralProposal[] {
  const targetValues = Float64Array.from(
    input.target,
    (value) => value / MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  );
  report(observer, 'localFit', input.target.length);
  const carriers = rankCarriers(
    input,
    eligibleCarriers(input),
    observer,
  );
  const output: NativeStructuralProposal[] = [];
  for (const carrier of carriers) {
    const quadrature = fitCarrier(
      input,
      carrier,
      targetValues,
      observer,
    );
    if (quadrature === null) {
      continue;
    }
    const control: NativeStructuralProposal = {
      slots: [carrier.slot],
      shapes: [carrier.shape],
      origin: 'carrier-modulation',
    };
    output.push(control);
    report(observer, 'shapes', 1);
    report(observer, 'slots', 1);
    const modulated: NativeStructuralProposal = {
      slots: [carrier.slot],
      shapes: [{ ...carrier.shape, quadrature }],
      origin: 'carrier-modulation',
    };
    structuralAtomShapeKey(
      modulated.shapes[0] as StructuralAtomShape,
    );
    output.push(modulated);
    report(observer, 'shapes', 3 * carrier.knotTimes.length + 1);
    report(observer, 'slots', 1);
  }
  return output;
}

/**
 * Оценивает сверху raw navigation без чтения PCM или изменения ledger.
 *
 * @param input - Тот же canonical parent, target и useful zone
 * @returns Conservative category bound для measured proposer session
 * @throws Error если native-форма невалидна или сумма категории переполняет
 *   безопасный целочисленный диапазон
 * @remarks Не вызывает renderer, solver и регуляризованный fit. Оценка
 *   покрывает до четырёх носителей и использует максимальную сетку узлов,
 *   поэтому остаётся консервативной при раннем отказе отдельного fit.
 */
export function estimateCarrierModulation(
  input: CarrierModulationInput,
): Partial<Record<ResidualStructuralWorkCategory, number>> {
  const estimate: Partial<
    Record<ResidualStructuralWorkCategory, number>
  > = {};
  const sampleCount = input.target.length;
  const carriers = eligibleCarriers(input);
  const selectedCount = Math.min(MAX_CARRIERS, carriers.length);
  const knotCount = carriers.reduce(
    (maximum, carrier) => Math.max(maximum, carrier.knotTimes.length),
    2,
  );
  addEstimate(estimate, 'localFit', sampleCount);
  addEstimate(estimate, 'waves', 2 * sampleCount * carriers.length);
  addEstimate(
    estimate,
    'slots',
    sampleCount * carriers.length + carriers.length * carriers.length,
  );
  if (selectedCount === 0) {
    return estimate;
  }
  addEstimate(
    estimate,
    'localFit',
    selectedCount *
      (3 * sampleCount +
        fitWork(sampleCount, knotCount) +
        3 * knotCount),
  );
  addEstimate(estimate, 'waves', 2 * sampleCount * selectedCount);
  addEstimate(
    estimate,
    'envelopes',
    2 * knotCount * sampleCount * selectedCount,
  );
  addEstimate(
    estimate,
    'shapes',
    selectedCount * (3 * knotCount + 2),
  );
  addEstimate(estimate, 'slots', 2 * selectedCount);
  return estimate;
}
