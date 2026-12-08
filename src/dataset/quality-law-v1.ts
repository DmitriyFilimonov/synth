import {
  DEFAULT_WAVEFORM_BANDS,
  measureWaveformBands,
  type WaveformBand,
  type WaveformRegion,
} from '../waveform-bands';

/** Полосы кандидатного закона v1, включая отдельный deep-sub. */
export const QUALITY_LAW_V1_BANDS: readonly WaveformBand[] = [
  { name: 'deep-sub', minHz: 20, maxHz: 30 },
  ...DEFAULT_WAVEFORM_BANDS,
];

/** Только атака и тело участвуют в скалярном score v1. */
export const QUALITY_LAW_V1_REGIONS: readonly WaveformRegion[] = [
  { name: 'attack', startSec: 0, endSec: 0.03 },
  { name: 'body', startSec: 0.08, endSec: 0.2 },
];

/** Три заранее выбранных отношения энергии одного WAV. */
export interface QualityLawV1Profile {
  bodySubShare: number;
  attackLowMidShare: number;
  attackHighShare: number;
}

/** Медианы и робастные масштабы, обученные только на эталонах. */
export interface QualityLawV1Reference {
  bodySubMedian: number;
  bodySubScale: number;
  attackLowMidMedian: number;
  attackLowMidScale: number;
  attackHighMedian: number;
  attackHighScale: number;
}

/** Кандидатный score и его три неотрицательных штрафа. */
export interface QualityLawV1Score {
  score: number;
  bodyPenalty: number;
  attack100Penalty: number;
  attackHighPenalty: number;
}

/** Проверяет конечную долю в заранее заданном диапазоне. */
function assertShare(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${name} must be a finite share in [0, 1]`);
  }
}

/** Проверяет три признака до обучения или оценки. */
function assertProfile(profile: QualityLawV1Profile): void {
  assertShare(profile.bodySubShare, 'bodySubShare');
  assertShare(profile.attackLowMidShare, 'attackLowMidShare');
  assertShare(profile.attackHighShare, 'attackHighShare');
}

/**
 * Возвращает медиану непустого ряда конечных чисел.
 *
 * @param values - Числа, для которых вычисляется медиана
 * @returns Средний элемент отсортированного ряда или среднее двух
 *   центральных элементов
 * @throws Error если ряд пуст или содержит неконечное значение
 */
export function medianQualityLawV1(
  values: readonly number[],
): number {
  if (
    values.length === 0 ||
    values.some((value) => !Number.isFinite(value))
  ) {
    throw new Error('Median requires a non-empty finite series');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Возвращает линейно интерполированный квантиль непустого ряда.
 *
 * @param values - Непустой ряд конечных чисел
 * @param probability - Вероятность квантиля в диапазоне [0, 1]
 * @returns Значение квантиля после сортировки копии ряда
 * @throws Error если ряд или вероятность невалидны
 * @remarks Позиция квантиля равна `(length - 1) * probability`;
 *   соседние значения интерполируются линейно.
 */
export function quantileQualityLawV1(
  values: readonly number[],
  probability: number,
): number {
  if (
    values.length === 0 ||
    values.some((value) => !Number.isFinite(value)) ||
    !Number.isFinite(probability) ||
    probability < 0 ||
    probability > 1
  ) {
    throw new Error(
      'Quantile requires a finite series and probability [0, 1]',
    );
  }
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const fraction = position - lower;
  const lowerValue = sorted[lower] ?? 0;
  const upperValue = sorted[upper] ?? lowerValue;
  return lowerValue + (upperValue - lowerValue) * fraction;
}

/** Вычисляет робастный масштаб с заранее зафиксированным нижним пределом. */
function robustScale(
  values: readonly number[],
  center: number,
): number {
  const mad = medianQualityLawV1(
    values.map((value) => Math.abs(value - center)),
  );
  return Math.max(1.4826 * mad, 0.005);
}

/**
 * Обучает медианы и робастные масштабы только на переданных
 * эталонных профилях.
 *
 * @param profiles - Эталонные профили с долями в диапазоне [0, 1]
 * @returns Медианы и масштабы трёх признаков кандидатного закона
 * @throws Error если список пуст или хотя бы одна доля невалидна
 * @remarks Масштаб каждого признака равен
 *   `max(1.4826 * MAD, 0.005)`, поэтому нулевой MAD не делит
 *   последующие штрафы на ноль.
 */
export function fitQualityLawV1Reference(
  profiles: readonly QualityLawV1Profile[],
): QualityLawV1Reference {
  if (profiles.length === 0) {
    throw new Error('At least one reference profile is required');
  }
  for (const profile of profiles) {
    assertProfile(profile);
  }
  const body = profiles.map((profile) => profile.bodySubShare);
  const attack100 = profiles.map(
    (profile) => profile.attackLowMidShare,
  );
  const attackHigh = profiles.map(
    (profile) => profile.attackHighShare,
  );
  const bodySubMedian = medianQualityLawV1(body);
  const attackLowMidMedian = medianQualityLawV1(attack100);
  const attackHighMedian = medianQualityLawV1(attackHigh);
  return {
    bodySubMedian,
    bodySubScale: robustScale(body, bodySubMedian),
    attackLowMidMedian,
    attackLowMidScale: robustScale(attack100, attackLowMidMedian),
    attackHighMedian,
    attackHighScale: robustScale(attackHigh, attackHighMedian),
  };
}

/**
 * Вычисляет заранее зафиксированный score без подбора весов.
 *
 * @param profile - Три измеренные доли энергии кандидата
 * @param reference - Медианы и масштабы, обученные на эталонах
 * @returns Скалярный score и три неотрицательных штрафа
 * @throws Error если профиль содержит невалидную долю
 * @remarks Недостаток `bodySubShare` и `attackHighShare`, а также
 *   избыток `attackLowMidShare` увеличивают штрафы. Score
 *   экспоненциально спадает от среднего трёх штрафов.
 */
export function scoreQualityLawV1Profile(
  profile: QualityLawV1Profile,
  reference: QualityLawV1Reference,
): QualityLawV1Score {
  assertProfile(profile);
  const bodyPenalty = Math.max(
    0,
    (reference.bodySubMedian - profile.bodySubShare) /
      reference.bodySubScale,
  );
  const attack100Penalty = Math.max(
    0,
    (profile.attackLowMidShare - reference.attackLowMidMedian) /
      reference.attackLowMidScale,
  );
  const attackHighPenalty = Math.max(
    0,
    (reference.attackHighMedian - profile.attackHighShare) /
      reference.attackHighScale,
  );
  return {
    score:
      100 *
      Math.exp(
        -(bodyPenalty + attack100Penalty + attackHighPenalty) / 3,
      ),
    bodyPenalty,
    attack100Penalty,
    attackHighPenalty,
  };
}

/**
 * Выбирает долю энергии и штраф, на которые направлена порча.
 *
 * @param operation - Операция порчи, задающая целевой признак
 * @param originalProfile - Профиль исходного WAV
 * @param corruptedProfile - Профиль испорченного WAV
 * @param originalScore - Score и штрафы исходного WAV
 * @param corruptedScore - Score и штрафы испорченного WAV
 * @returns Целевые доли и штрафы исходного и испорченного WAV
 * @remarks `sub-cut` выбирает `bodySubShare` и `bodyPenalty`,
 *   `attack100-boost` — `attackLowMidShare` и
 *   `attack100Penalty`, `high-cut` — `attackHighShare` и
 *   `attackHighPenalty`.
 */
export function qualityLawV1TargetedValues(
  operation: 'sub-cut' | 'attack100-boost' | 'high-cut',
  originalProfile: QualityLawV1Profile,
  corruptedProfile: QualityLawV1Profile,
  originalScore: QualityLawV1Score,
  corruptedScore: QualityLawV1Score,
): Pick<
  QualityLawV1CorruptionPair,
  | 'originalFeature'
  | 'corruptedFeature'
  | 'originalTargetPenalty'
  | 'corruptedTargetPenalty'
> {
  if (operation === 'sub-cut') {
    return {
      originalFeature: originalProfile.bodySubShare,
      corruptedFeature: corruptedProfile.bodySubShare,
      originalTargetPenalty: originalScore.bodyPenalty,
      corruptedTargetPenalty: corruptedScore.bodyPenalty,
    };
  }
  if (operation === 'attack100-boost') {
    return {
      originalFeature: originalProfile.attackLowMidShare,
      corruptedFeature: corruptedProfile.attackLowMidShare,
      originalTargetPenalty: originalScore.attack100Penalty,
      corruptedTargetPenalty: corruptedScore.attack100Penalty,
    };
  }
  return {
    originalFeature: originalProfile.attackHighShare,
    corruptedFeature: corruptedProfile.attackHighShare,
    originalTargetPenalty: originalScore.attackHighPenalty,
    corruptedTargetPenalty: corruptedScore.attackHighPenalty,
  };
}

/** Пороги screening gate, зафиксированные до результата. */
export const QUALITY_LAW_V1_GATE = {
  loudnessMedianAbsoluteDeltaMax: 0.25,
  loudnessMaxAbsoluteDeltaMax: 1,
  minSeparatedReferenceTargets: 7,
  minWinsPerReferenceTarget: 2,
  minSeparatedCorruptionPairs: 22,
  minSuccessfulPairsPerFamily: 7,
  minMedianTargetPenaltyDelta: 0.5,
  minMedianFamilyDelta: 5,
  weakReferenceFloorQuantile: 0.1,
} as const;

/** Одна corruption-пара с целевой долей и целевым штрафом. */
export interface QualityLawV1CorruptionPair {
  referenceId: string;
  operation: 'sub-cut' | 'attack100-boost' | 'high-cut';
  originalScore: number;
  corruptedScore: number;
  originalFeature: number;
  corruptedFeature: number;
  originalTargetPenalty: number;
  corruptedTargetPenalty: number;
}

/** Все измерения, необходимые для заранее зафиксированного gate. */
export interface QualityLawV1GateInput {
  corruptionPairs: readonly QualityLawV1CorruptionPair[];
  loudnessAbsoluteDeltas: readonly number[];
  weakElectronicScores: readonly number[];
  referenceScoresForFloor: readonly number[];
}

/** Результат каждого условия screening gate. */
export interface QualityLawV1GateResult {
  loudnessMedianAbsoluteDelta: number;
  loudnessMaxAbsoluteDelta: number;
  separatedReferenceTargets: number;
  separatedCorruptionPairs: number;
  familySuccessfulPairs: Record<string, number>;
  familyTargetPenaltyMedianDeltas: Record<string, number>;
  familyMedianDeltas: Record<string, number>;
  weakReferenceFloor: number;
  loudnessPass: boolean;
  leaveOneReferenceOutPass: boolean;
  corruptionSeparationPass: boolean;
  weakElectronicScreeningPass: boolean;
  screeningGo: boolean;
}

/** Проверяет конечные поля пары до любого отбора или усреднения. */
function assertFinitePair(pair: QualityLawV1CorruptionPair): void {
  for (const [name, value] of Object.entries({
    originalScore: pair.originalScore,
    corruptedScore: pair.corruptedScore,
    originalFeature: pair.originalFeature,
    corruptedFeature: pair.corruptedFeature,
    originalTargetPenalty: pair.originalTargetPenalty,
    corruptedTargetPenalty: pair.corruptedTargetPenalty,
  })) {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite corruption pair field: ${name}`);
    }
  }
}

/**
 * Проверяет целевую долю, целевой штраф и общий score
 * одновременно.
 *
 * @param pair - Измерения исходного и испорченного WAV одной пары
 * @returns true, если целевой признак изменился в заданную сторону,
 *   его штраф вырос, а общий score снизился
 * @remarks Все три сравнения строгие: равенство не засчитывается как
 *   успешное разделение.
 */
export function isQualityLawV1TargetedSuccess(
  pair: QualityLawV1CorruptionPair,
): boolean {
  const featureChanged =
    pair.operation === 'attack100-boost'
      ? pair.corruptedFeature > pair.originalFeature
      : pair.corruptedFeature < pair.originalFeature;
  return (
    featureChanged &&
    pair.corruptedTargetPenalty > pair.originalTargetPenalty &&
    pair.originalScore > pair.corruptedScore
  );
}

/**
 * Проверяет полную сетку 8×3 без дубликатов и числовые поля входа.
 *
 * @param input - Полный набор измерений screening gate
 * @returns Идентификаторы восьми эталонов в порядке первого
 *   появления
 * @throws Error если размеры входа или топология пар нарушены либо
 *   числовые поля невалидны
 * @remarks Каждый эталон обязан иметь ровно по одной паре
 *   `sub-cut`, `attack100-boost` и `high-cut`; каждое семейство
 *   содержит восемь пар.
 */
function assertGateTopology(input: QualityLawV1GateInput): string[] {
  if (
    input.corruptionPairs.length !== 24 ||
    input.loudnessAbsoluteDeltas.length !== 8 ||
    input.weakElectronicScores.length !== 2 ||
    input.referenceScoresForFloor.length !== 8
  ) {
    throw new Error('Invalid quality-law gate dimensions');
  }
  for (const pair of input.corruptionPairs) {
    assertFinitePair(pair);
  }
  if (
    [
      ...input.loudnessAbsoluteDeltas,
      ...input.weakElectronicScores,
      ...input.referenceScoresForFloor,
    ].some((value) => !Number.isFinite(value)) ||
    input.loudnessAbsoluteDeltas.some((value) => value < 0)
  ) {
    throw new Error('Non-finite gate input');
  }
  const referenceIds = [
    ...new Set(input.corruptionPairs.map((pair) => pair.referenceId)),
  ];
  if (referenceIds.length !== 8) {
    throw new Error('Invalid reference target count');
  }
  const operations = [
    'sub-cut',
    'attack100-boost',
    'high-cut',
  ] as const;
  for (const id of referenceIds) {
    const pairs = input.corruptionPairs.filter(
      (pair) => pair.referenceId === id,
    );
    if (
      pairs.length !== 3 ||
      operations.some(
        (operation) =>
          pairs.filter((pair) => pair.operation === operation)
            .length !== 1,
      )
    ) {
      throw new Error(`Invalid corruption topology for ${id}`);
    }
  }
  for (const operation of operations) {
    if (
      input.corruptionPairs.filter(
        (pair) => pair.operation === operation,
      ).length !== 8
    ) {
      throw new Error(`Invalid family size: ${operation}`);
    }
  }
  return referenceIds;
}

/**
 * Применяет все заранее зафиксированные условия без изменения
 * порогов.
 *
 * @param input - Пары порч, контроли громкости и exploratory-score
 *   слабых электронных входов
 * @returns Численные показатели, результаты отдельных проверок и
 *   общий `screeningGo`
 * @throws Error если размеры наборов или состав эталонов нарушают
 *   протокол либо числовые поля невалидны
 * @remarks `screeningGo` требует прохождения контроля громкости,
 *   leave-one-reference-out, разделения порч и проверки слабых
 *   электронных входов. Это screening, а не verdict accepted law.
 */
export function evaluateQualityLawV1Gate(
  input: QualityLawV1GateInput,
): QualityLawV1GateResult {
  const referenceIds = assertGateTopology(input);
  const separatedReferenceTargets = referenceIds.filter((id) => {
    const wins = input.corruptionPairs.filter(
      (pair) =>
        pair.referenceId === id &&
        isQualityLawV1TargetedSuccess(pair),
    ).length;
    return wins >= QUALITY_LAW_V1_GATE.minWinsPerReferenceTarget;
  }).length;
  const separatedCorruptionPairs = input.corruptionPairs.filter(
    isQualityLawV1TargetedSuccess,
  ).length;
  const familySuccessfulPairs: Record<string, number> = {};
  const familyTargetPenaltyMedianDeltas: Record<string, number> = {};
  const familyMedianDeltas: Record<string, number> = {};
  const familyPass: boolean[] = [];
  for (const operation of [
    'sub-cut',
    'attack100-boost',
    'high-cut',
  ] as const) {
    const pairs = input.corruptionPairs.filter(
      (pair) => pair.operation === operation,
    );
    if (pairs.length !== 8) {
      throw new Error(`Invalid family size: ${operation}`);
    }
    const successes = pairs.filter(
      isQualityLawV1TargetedSuccess,
    ).length;
    const targetPenaltyDelta = medianQualityLawV1(
      pairs.map(
        (pair) =>
          pair.corruptedTargetPenalty - pair.originalTargetPenalty,
      ),
    );
    const scoreDelta = medianQualityLawV1(
      pairs.map((pair) => pair.originalScore - pair.corruptedScore),
    );
    familySuccessfulPairs[operation] = successes;
    familyTargetPenaltyMedianDeltas[operation] = targetPenaltyDelta;
    familyMedianDeltas[operation] = scoreDelta;
    familyPass.push(
      successes >= QUALITY_LAW_V1_GATE.minSuccessfulPairsPerFamily &&
        targetPenaltyDelta >=
          QUALITY_LAW_V1_GATE.minMedianTargetPenaltyDelta &&
        scoreDelta >= QUALITY_LAW_V1_GATE.minMedianFamilyDelta,
    );
  }
  const loudnessMedianAbsoluteDelta = medianQualityLawV1(
    input.loudnessAbsoluteDeltas,
  );
  const loudnessMaxAbsoluteDelta = Math.max(
    ...input.loudnessAbsoluteDeltas,
  );
  const weakReferenceFloor = quantileQualityLawV1(
    input.referenceScoresForFloor,
    QUALITY_LAW_V1_GATE.weakReferenceFloorQuantile,
  );
  const loudnessPass =
    loudnessMedianAbsoluteDelta <=
      QUALITY_LAW_V1_GATE.loudnessMedianAbsoluteDeltaMax &&
    loudnessMaxAbsoluteDelta <=
      QUALITY_LAW_V1_GATE.loudnessMaxAbsoluteDeltaMax;
  const leaveOneReferenceOutPass =
    separatedReferenceTargets >=
    QUALITY_LAW_V1_GATE.minSeparatedReferenceTargets;
  const corruptionSeparationPass =
    separatedCorruptionPairs >=
      QUALITY_LAW_V1_GATE.minSeparatedCorruptionPairs &&
    familyPass.every(Boolean);
  const weakElectronicScreeningPass =
    input.weakElectronicScores.every(
      (score) => score < weakReferenceFloor,
    );
  return {
    loudnessMedianAbsoluteDelta,
    loudnessMaxAbsoluteDelta,
    separatedReferenceTargets,
    separatedCorruptionPairs,
    familySuccessfulPairs,
    familyTargetPenaltyMedianDeltas,
    familyMedianDeltas,
    weakReferenceFloor,
    loudnessPass,
    leaveOneReferenceOutPass,
    corruptionSeparationPass,
    weakElectronicScreeningPass,
    screeningGo:
      loudnessPass &&
      leaveOneReferenceOutPass &&
      corruptionSeparationPass &&
      weakElectronicScreeningPass,
  };
}

/**
 * Измеряет три доли энергии исходного WAV без обучения на
 * кандидате.
 *
 * @param samples - Отсчёты исходного сигнала
 * @param sampleRate - Частота дискретизации в Гц
 * @returns Доли sub в теле, low-mid и верхних полос в атаке
 * @throws Error если измерение полос невозможно, участок не
 *   содержит измеримой энергии или доля невалидна
 * @remarks Использует только зафиксированные полосы и участки v1;
 *   reference здесь не строится и не изменяется.
 */
export function measureQualityLawV1Profile(
  samples: ArrayLike<number>,
  sampleRate: number,
): QualityLawV1Profile {
  const energies = measureWaveformBands(
    samples,
    sampleRate,
    QUALITY_LAW_V1_BANDS,
    QUALITY_LAW_V1_REGIONS,
  );
  const profile = {
    bodySubShare: bandShare(energies, 'body', ['sub']),
    attackLowMidShare: bandShare(energies, 'attack', ['low-mid']),
    attackHighShare: bandShare(energies, 'attack', [
      'upper-mid',
      'high',
    ]),
  };
  assertProfile(profile);
  return profile;
}

/** Делит энергию выбранных полос на сумму всех полос того же участка. */
function bandShare(
  energies: readonly {
    region: string;
    name: string;
    energy: number;
  }[],
  region: string,
  names: readonly string[],
): number {
  const rows = energies.filter((energy) => energy.region === region);
  const total = rows.reduce((sum, energy) => sum + energy.energy, 0);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error(`Region ${region} has no measurable energy`);
  }
  const selected = rows
    .filter((energy) => names.includes(energy.name))
    .reduce((sum, energy) => sum + energy.energy, 0);
  return selected / total;
}
