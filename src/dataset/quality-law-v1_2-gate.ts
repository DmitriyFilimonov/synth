import {
  isQualityLawV1TargetedSuccess,
  medianQualityLawV1,
  type QualityLawV1CorruptionPair,
} from './quality-law-v1';

/** Независимые происхождения holdout v1.2. */
export type QualityLawV12Origin =
  'octal-house-core' | 'fischer-tr808' | 'sonic-pi-electro';

/** Входные измерения replication gate. */
export interface QualityLawV12GateInput {
  corruptionPairs: readonly QualityLawV1CorruptionPair[];
  loudnessAbsoluteDeltas: readonly number[];
  originByReferenceId: Readonly<Record<string, QualityLawV12Origin>>;
  previousScreeningGo: boolean;
}

/** Метрики одного происхождения. */
export interface QualityLawV12OriginResult {
  targets: number;
  separatedTargets: number;
  requiredSeparatedTargets: number;
  pass: boolean;
}

/** Все guard-вычисления v1.2. */
export interface QualityLawV12GateResult {
  loudnessMedianAbsoluteDelta: number;
  loudnessMaxAbsoluteDelta: number;
  loudnessPass: boolean;
  separatedHoldoutTargets: number;
  separatedCorruptionPairs: number;
  origins: Record<QualityLawV12Origin, QualityLawV12OriginResult>;
  originSeparationPass: boolean;
  familySuccessfulPairs: Record<string, number>;
  familyTargetPenaltyMedianDeltas: Record<string, number>;
  familyMedianDeltas: Record<string, number>;
  corruptionSeparationPass: boolean;
  previousScreeningGo: boolean;
  holdoutReplicationGo: boolean;
  overallScreeningGo: boolean;
}

const OPERATIONS = [
  'sub-cut',
  'attack100-boost',
  'high-cut',
] as const;

/** Числители и знаменатели replication gate, зафиксированные до scores. */
export const QUALITY_LAW_V12_THRESHOLDS = {
  loudnessMedianAbsoluteDeltaMax: 0.25,
  loudnessMaxAbsoluteDeltaMax: 1,
  minSeparatedCorruptionPairs: 39,
  minWinsPerTarget: 2,
  minSuccessfulPairsPerFamily: 13,
  minMedianTargetPenaltyDelta: 0.5,
  minMedianFamilyScoreDelta: 5,
  octalRequiredSeparatedTargets: 11,
  singletonRequiredSeparatedTargets: 1,
  octalTargets: 12,
  singletonTargets: 1,
  holdoutTargets: 14,
  corruptionPairs: 42,
  loudnessControls: 14,
} as const;
const ORIGINS: readonly QualityLawV12Origin[] = [
  'octal-house-core',
  'fischer-tr808',
  'sonic-pi-electro',
];

/** Проверяет полную сетку 14×3 и принадлежность каждого ID происхождению. */
function assertTopology(input: QualityLawV12GateInput): string[] {
  if (
    input.corruptionPairs.length !==
      QUALITY_LAW_V12_THRESHOLDS.corruptionPairs ||
    input.loudnessAbsoluteDeltas.length !==
      QUALITY_LAW_V12_THRESHOLDS.loudnessControls
  ) {
    throw new Error('Invalid v1.2 gate dimensions');
  }
  if (
    input.loudnessAbsoluteDeltas.some(
      (value) => !Number.isFinite(value) || value < 0,
    )
  ) {
    throw new Error('Invalid loudness controls');
  }
  const referenceIds = [
    ...new Set(input.corruptionPairs.map((pair) => pair.referenceId)),
  ];
  for (const pair of input.corruptionPairs) {
    for (const value of [
      pair.originalScore,
      pair.corruptedScore,
      pair.originalFeature,
      pair.corruptedFeature,
      pair.originalTargetPenalty,
      pair.corruptedTargetPenalty,
    ]) {
      if (!Number.isFinite(value)) {
        throw new Error('Non-finite corruption pair');
      }
    }
  }
  if (referenceIds.length !== 14) {
    throw new Error('Invalid holdout target count');
  }
  const presentOrigins = new Set(
    referenceIds.map((id) => input.originByReferenceId[id]),
  );
  if (
    presentOrigins.size !== 3 ||
    ORIGINS.some((origin) => !presentOrigins.has(origin))
  ) {
    throw new Error('Invalid holdout origin count');
  }
  for (const id of referenceIds) {
    const pairs = input.corruptionPairs.filter(
      (pair) => pair.referenceId === id,
    );
    if (
      pairs.length !== 3 ||
      OPERATIONS.some(
        (operation) =>
          pairs.filter((pair) => pair.operation === operation)
            .length !== 1,
      )
    ) {
      throw new Error(`Invalid v1.2 corruption topology for ${id}`);
    }
  }
  for (const operation of OPERATIONS) {
    if (
      input.corruptionPairs.filter(
        (pair) => pair.operation === operation,
      ).length !== 14
    ) {
      throw new Error(`Invalid v1.2 family size: ${operation}`);
    }
  }
  return referenceIds;
}

/**
 * Проверяет разделение порч на 14 holdout WAV по правилам v1.2.
 *
 * @param input - Пары порч, loudness-контроли, происхождения
 *   эталонов и результат предыдущего screening
 * @returns Метрики отдельных проверок, `holdoutReplicationGo` и
 *   `overallScreeningGo`
 * @throws Error если размеры входа, топология трёх порч на каждый
 *   эталон, состав происхождений или числовые поля невалидны
 * @remarks Использует неизменный критерий targeted success из v1.1
 *   и пороги `QUALITY_LAW_V12_THRESHOLDS`. `overallScreeningGo`
 *   требует также `previousScreeningGo`, поэтому прежний NO GO
 *   сохраняется независимо от результата репликации.
 */
export function evaluateQualityLawV12Gate(
  input: QualityLawV12GateInput,
): QualityLawV12GateResult {
  const referenceIds = assertTopology(input);
  const separatedHoldoutTargets = referenceIds.filter((id) => {
    const wins = input.corruptionPairs.filter(
      (pair) =>
        pair.referenceId === id &&
        isQualityLawV1TargetedSuccess(pair),
    ).length;
    return wins >= QUALITY_LAW_V12_THRESHOLDS.minWinsPerTarget;
  }).length;
  const separatedCorruptionPairs = input.corruptionPairs.filter(
    isQualityLawV1TargetedSuccess,
  ).length;
  const origins = {} as Record<
    QualityLawV12Origin,
    QualityLawV12OriginResult
  >;
  for (const origin of ORIGINS) {
    const ids = referenceIds.filter(
      (id) => input.originByReferenceId[id] === origin,
    );
    const targets = ids.length;
    const separatedTargets = ids.filter((id) => {
      const wins = input.corruptionPairs.filter(
        (pair) =>
          pair.referenceId === id &&
          isQualityLawV1TargetedSuccess(pair),
      ).length;
      return wins >= QUALITY_LAW_V12_THRESHOLDS.minWinsPerTarget;
    }).length;
    const requiredSeparatedTargets =
      origin === 'octal-house-core'
        ? QUALITY_LAW_V12_THRESHOLDS.octalRequiredSeparatedTargets
        : QUALITY_LAW_V12_THRESHOLDS.singletonRequiredSeparatedTargets;
    const requiredTargets =
      origin === 'octal-house-core'
        ? QUALITY_LAW_V12_THRESHOLDS.octalTargets
        : QUALITY_LAW_V12_THRESHOLDS.singletonTargets;
    if (targets !== requiredTargets) {
      throw new Error(`Invalid target count for ${origin}`);
    }
    origins[origin] = {
      targets,
      separatedTargets,
      requiredSeparatedTargets,
      pass:
        targets > 0 && separatedTargets >= requiredSeparatedTargets,
    };
  }
  const familySuccessfulPairs: Record<string, number> = {};
  const familyTargetPenaltyMedianDeltas: Record<string, number> = {};
  const familyMedianDeltas: Record<string, number> = {};
  const familyPass: boolean[] = [];
  for (const operation of OPERATIONS) {
    const pairs = input.corruptionPairs.filter(
      (pair) => pair.operation === operation,
    );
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
      successes >=
        QUALITY_LAW_V12_THRESHOLDS.minSuccessfulPairsPerFamily &&
        targetPenaltyDelta >=
          QUALITY_LAW_V12_THRESHOLDS.minMedianTargetPenaltyDelta &&
        scoreDelta >=
          QUALITY_LAW_V12_THRESHOLDS.minMedianFamilyScoreDelta,
    );
  }
  const loudnessMedianAbsoluteDelta = medianQualityLawV1(
    input.loudnessAbsoluteDeltas,
  );
  const loudnessMaxAbsoluteDelta = Math.max(
    ...input.loudnessAbsoluteDeltas,
  );
  const loudnessPass =
    loudnessMedianAbsoluteDelta <=
      QUALITY_LAW_V12_THRESHOLDS.loudnessMedianAbsoluteDeltaMax &&
    loudnessMaxAbsoluteDelta <=
      QUALITY_LAW_V12_THRESHOLDS.loudnessMaxAbsoluteDeltaMax;
  const originSeparationPass = ORIGINS.every(
    (origin) => origins[origin].pass,
  );
  const corruptionSeparationPass =
    separatedCorruptionPairs >=
      QUALITY_LAW_V12_THRESHOLDS.minSeparatedCorruptionPairs &&
    familyPass.every(Boolean);
  const holdoutReplicationGo =
    loudnessPass && originSeparationPass && corruptionSeparationPass;
  return {
    loudnessMedianAbsoluteDelta,
    loudnessMaxAbsoluteDelta,
    loudnessPass,
    separatedHoldoutTargets,
    separatedCorruptionPairs,
    origins,
    originSeparationPass,
    familySuccessfulPairs,
    familyTargetPenaltyMedianDeltas,
    familyMedianDeltas,
    corruptionSeparationPass,
    previousScreeningGo: input.previousScreeningGo,
    holdoutReplicationGo,
    overallScreeningGo:
      input.previousScreeningGo && holdoutReplicationGo,
  };
}
