/**
 * Измеренный выбор K1/K2 slot sets для automatic onset discovery.
 * Численный порядок повторяет pursuit: сначала до четырёх одиночных слотов,
 * затем независимые пары из них. Старый немереный rankSlotSets не вызывается.
 */
import type { PhaseModel } from '../synth';
import type { NativeStructuralParent } from './native-structural-beam';
import { globalOfSamples } from './matching-pursuit';
import { quantizeRaw, renderGroup } from './quadrature-refit';

/** Независимый slot set и необрезанная сумма без выбранных вкладов. */
export interface StructuralOnsetSlotChoice {
  slots: number[];
  rawWithout: Float64Array;
  globalAfterRemoval: number;
}

/** Результат ранжирования двух K1 и не более двух K2 choices. */
export interface StructuralOnsetSlotSets {
  k1: StructuralOnsetSlotChoice[];
  k2: StructuralOnsetSlotChoice[];
}

/**
 * Получает фактические N-проходы и scalar-операции slot ranking.
 *
 * @param count - Число посещённых отсчётов или comparator-операций
 */
export type StructuralOnsetSlotWorkObserver = (count: number) => void;

interface PreparedSingle extends StructuralOnsetSlotChoice {
  slot: number;
  active: boolean;
  contribution: Float64Array | null;
}

/** Добавляет измеренные операции при включённом observer. */
function reportSlotWork(
  observer: StructuralOnsetSlotWorkObserver | undefined,
  count: number,
): void {
  observer?.(count);
}

/** Строит одиночный choice и сохраняет contribution для последующих пар. */
function prepareSingleSlot(arg: {
  parent: NativeStructuralParent;
  slot: number;
  target: number[];
  phaseModel: PhaseModel;
  observer?: StructuralOnsetSlotWorkObserver;
}): PreparedSingle {
  const group = arg.parent.patch.oscillators[arg.slot];
  if (group === undefined) {
    throw new Error('Onset slot ranking received a missing group');
  }
  const active = group.osc.on;
  let contribution: Float64Array | null = null;
  const rawWithout = new Float64Array(arg.parent.rawSum);
  reportSlotWork(arg.observer, rawWithout.length);
  if (active) {
    contribution = arg.parent.contributions?.[arg.slot] ?? null;
    if (contribution === null) {
      contribution = renderGroup(
        group,
        rawWithout.length,
        arg.phaseModel,
      );
      reportSlotWork(arg.observer, rawWithout.length);
    }
    for (let index = 0; index < rawWithout.length; index += 1) {
      rawWithout[index] =
        (rawWithout[index] ?? 0) - (contribution[index] ?? 0);
    }
    reportSlotWork(arg.observer, rawWithout.length);
  }
  const globalAfterRemoval = active
    ? globalOfSamples(quantizeRaw(rawWithout), arg.target)
    : arg.parent.metrics.globalSuppressionPercent;
  if (active) {
    // quantizeRaw + inverted copy + target slice + two RMS + residual build.
    reportSlotWork(arg.observer, 6 * rawWithout.length);
  }
  return {
    slot: arg.slot,
    slots: [arg.slot],
    active,
    contribution,
    rawWithout,
    globalAfterRemoval,
  };
}

/** Сравнивает choices по global и учитывает каждый comparator call. */
function compareSlotChoices(
  a: StructuralOnsetSlotChoice,
  b: StructuralOnsetSlotChoice,
  observer?: StructuralOnsetSlotWorkObserver,
): number {
  reportSlotWork(observer, 1);
  return b.globalAfterRemoval - a.globalAfterRemoval;
}

/** Строит независимую пару из исходного rawSum, а не из другой пары. */
function preparePairSlot(arg: {
  parent: NativeStructuralParent;
  first: PreparedSingle;
  second: PreparedSingle;
  target: number[];
  observer?: StructuralOnsetSlotWorkObserver;
}): StructuralOnsetSlotChoice {
  const rawWithout = new Float64Array(arg.parent.rawSum);
  reportSlotWork(arg.observer, rawWithout.length);
  for (const single of [arg.first, arg.second]) {
    if (!single.active || single.contribution === null) {
      continue;
    }
    for (let index = 0; index < rawWithout.length; index += 1) {
      rawWithout[index] =
        (rawWithout[index] ?? 0) - (single.contribution[index] ?? 0);
    }
    reportSlotWork(arg.observer, rawWithout.length);
  }
  const active = arg.first.active || arg.second.active;
  const globalAfterRemoval = active
    ? globalOfSamples(quantizeRaw(rawWithout), arg.target)
    : arg.parent.metrics.globalSuppressionPercent;
  if (active) {
    reportSlotWork(arg.observer, 6 * rawWithout.length);
  }
  return {
    slots: [arg.first.slot, arg.second.slot],
    rawWithout,
    globalAfterRemoval,
  };
}

/**
 * Ранжирует существующие слоты для onset-словаря и измеряет всю работу.
 *
 * @param arg - Canonical parent, target PCM и optional observer
 * @returns До двух K1 и двух K2 choices с независимыми rawWithout
 * @throws Error если parent ссылается на отсутствующий group
 * @remarks Пустой patch возвращает пустые наборы; append оставлен отдельному
 *   legacy proposer. Evaluated parent без contribution cache рендерит каждый
 *   активный одиночный slot один раз и переиспользует его только внутри вызова.
 */
export function rankStructuralOnsetSlotSets(arg: {
  parent: NativeStructuralParent;
  target: number[];
  phaseModel: PhaseModel;
  observer?: StructuralOnsetSlotWorkObserver;
}): StructuralOnsetSlotSets {
  const singles: PreparedSingle[] = [];
  for (
    let slot = 0;
    slot < arg.parent.patch.oscillators.length;
    slot += 1
  ) {
    singles.push(
      prepareSingleSlot({
        parent: arg.parent,
        slot,
        target: arg.target,
        phaseModel: arg.phaseModel,
        observer: arg.observer,
      }),
    );
  }
  singles.sort((a, b) => compareSlotChoices(a, b, arg.observer));
  const best = singles.slice(0, 4);
  const pairs: StructuralOnsetSlotChoice[] = [];
  for (let first = 0; first < best.length; first += 1) {
    for (let second = first + 1; second < best.length; second += 1) {
      const left = best[first];
      const right = best[second];
      if (left === undefined || right === undefined) {
        continue;
      }
      pairs.push(
        preparePairSlot({
          parent: arg.parent,
          first: left,
          second: right,
          target: arg.target,
          observer: arg.observer,
        }),
      );
    }
  }
  pairs.sort((a, b) => compareSlotChoices(a, b, arg.observer));
  return {
    k1: singles
      .slice(0, 2)
      .map(({ slots, rawWithout, globalAfterRemoval }) => ({
        slots: [...slots],
        rawWithout,
        globalAfterRemoval,
      })),
    k2: pairs.slice(0, 2),
  };
}

/**
 * Возвращает conservative work bound slot ranking без чтения PCM.
 *
 * @param arg - Число отсчётов, существующих и активных слотов
 * @returns Верхний предел всех N-pass и comparator-операций
 * @throws Error при отрицательных/несогласованных размерах или overflow
 */
export function estimateStructuralOnsetSlotWork(arg: {
  sampleCount: number;
  slotCount: number;
  activeSlotCount: number;
}): number {
  const { sampleCount, slotCount, activeSlotCount } = arg;
  if (
    !Number.isSafeInteger(sampleCount) ||
    sampleCount < 1 ||
    !Number.isSafeInteger(slotCount) ||
    slotCount < 0 ||
    !Number.isSafeInteger(activeSlotCount) ||
    activeSlotCount < 0 ||
    activeSlotCount > slotCount
  ) {
    throw new Error('Invalid onset slot estimate dimensions');
  }
  const pairCount = Math.max(
    0,
    (Math.min(4, slotCount) * (Math.min(4, slotCount) - 1)) / 2,
  );
  const estimate =
    slotCount * sampleCount +
    activeSlotCount * 2 * sampleCount +
    activeSlotCount * 6 * sampleCount +
    slotCount * slotCount +
    pairCount * sampleCount +
    pairCount * 2 * sampleCount +
    pairCount * 6 * sampleCount +
    pairCount * pairCount;
  if (!Number.isSafeInteger(estimate) || estimate < 0) {
    throw new Error('Onset slot work estimate overflow');
  }
  return estimate;
}
