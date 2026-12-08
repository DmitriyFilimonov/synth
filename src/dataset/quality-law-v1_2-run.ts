/* eslint-disable no-console */
/**
 * Реплицирует неизменный score v1.1 на новых независимых WAV.
 * Не запускает enhance, CD или production API.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';
import { parseWav } from '../read-wav';
import { writeWav } from '../write-wav';
import {
  corruptQualityLawV1Samples,
  type QualityLawV1CorruptionOperation,
  type QualityLawV1CorruptionResult,
} from './quality-law-v1-corruption';
import {
  measureQualityLawV1Profile,
  qualityLawV1TargetedValues,
  scoreQualityLawV1Profile,
  type QualityLawV1CorruptionPair,
  type QualityLawV1Profile,
  type QualityLawV1Reference,
} from './quality-law-v1';
import {
  evaluateQualityLawV12Gate,
  QUALITY_LAW_V12_THRESHOLDS,
  type QualityLawV12Origin,
} from './quality-law-v1_2-gate';
import { publishQualityLawV12Directory } from './quality-law-v1_2-publish';

/** Аргументы независимой репликации v1.2. */
export interface QualityLawV12RunOptions {
  previousReportPath: string;
  previousReportSha256: string;
  previousVerificationPath: string;
  previousVerificationSha256: string;
  holdoutManifestPath: string;
  holdoutManifestSha256: string;
  conversionVerificationPath: string;
  conversionVerificationSha256: string;
  protocolSpecPath: string;
  protocolSpecSha256: string;
  outDir: string;
  codeRevision: string;
}

interface LoadedWav {
  id: string;
  group: QualityLawV12Origin;
  path: string;
  sha256: string;
  sampleRate: number;
  samples: Int16Array;
  profile: QualityLawV1Profile;
}

interface PreviousReport {
  codeRevision: string;
  protocolRevision: string;
  allReferenceFit: QualityLawV1Reference;
  gate: { screeningGo: boolean };
  acceptedQualityLaw: boolean;
  enhanceStarted: boolean;
}

interface HoldoutManifest {
  enhanceStarted: boolean;
  featureAnalysisStarted: boolean;
  entries: Array<{
    id: string;
    group: QualityLawV12Origin;
    output: string;
    outputSha256: string;
  }>;
}

interface PreviousVerification {
  status: string;
  screeningGo: boolean;
  canonicalArtifacts: number;
}

interface ConversionVerification {
  entries: number;
  featureAnalysisStarted: boolean;
  enhanceStarted: boolean;
}

/** Читает JSON и SHA одних и тех же байтов. */
function loadJsonWithSha<T>(path: string): {
  value: T;
  sha256: string;
} {
  const bytes = readFileSync(path);
  return {
    value: JSON.parse(bytes.toString('utf8')) as T,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

/** Вычисляет SHA файла без изменения его содержимого. */
function shaFile(path: string): string {
  return createHash('sha256')
    .update(readFileSync(path))
    .digest('hex');
}

/** Проверяет зафиксированный прежний NO GO и независимый verifier. */
function loadPreviousProtocol(options: QualityLawV12RunOptions): {
  fit: QualityLawV1Reference;
  report: { path: string; sha256: string; codeRevision: string };
  verification: { path: string; sha256: string };
} {
  const previous = loadJsonWithSha<PreviousReport>(
    options.previousReportPath,
  );
  if (previous.sha256 !== options.previousReportSha256) {
    throw new Error('Previous report SHA mismatch');
  }
  const report = previous.value;
  if (
    report.codeRevision !==
      '8790d36c1df54156695bb566e59df1b5d088f339' ||
    report.protocolRevision !== '1.1' ||
    report.gate.screeningGo !== false ||
    report.acceptedQualityLaw !== false ||
    report.enhanceStarted !== false
  ) {
    throw new Error('Previous NO GO protocol mismatch');
  }
  const verification = loadJsonWithSha<PreviousVerification>(
    options.previousVerificationPath,
  );
  if (
    verification.sha256 !== options.previousVerificationSha256 ||
    verification.value.status !== 'verified-screening-no-go' ||
    verification.value.screeningGo !== false ||
    verification.value.canonicalArtifacts !== 32
  ) {
    throw new Error('Previous independent verification mismatch');
  }
  return {
    fit: report.allReferenceFit,
    report: {
      path: resolve(options.previousReportPath),
      sha256: previous.sha256,
      codeRevision: report.codeRevision,
    },
    verification: {
      path: resolve(options.previousVerificationPath),
      sha256: verification.sha256,
    },
  };
}

/** Принимает ID только как безопасный одиночный path segment. */
function assertSafeHoldoutId(id: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) {
    throw new Error(`Unsafe holdout id: ${id}`);
  }
}

/** Разрешает ID только как непосредственного ребёнка каталога. */
function resolveInside(parent: string, id: string): string {
  assertSafeHoldoutId(id);
  const root = resolve(parent);
  const candidate = resolve(root, id);
  const rest = relative(root, candidate);
  if (
    rest === '' ||
    rest === '..' ||
    rest.startsWith('../') ||
    isAbsolute(rest)
  ) {
    throw new Error(`Path escapes staging: ${id}`);
  }
  return candidate;
}

/** Проверяет manifest и загружает ровно 14 новых WAV. */
function loadHoldoutInputs(options: QualityLawV12RunOptions): {
  inputs: LoadedWav[];
  manifest: { path: string; sha256: string };
  conversionVerification: { path: string; sha256: string };
} {
  const conversion = loadJsonWithSha<ConversionVerification>(
    options.conversionVerificationPath,
  );
  if (
    conversion.sha256 !== options.conversionVerificationSha256 ||
    conversion.value.entries !== 14 ||
    conversion.value.featureAnalysisStarted !== false ||
    conversion.value.enhanceStarted !== false
  ) {
    throw new Error('Conversion verification mismatch');
  }
  const manifestPath = resolve(options.holdoutManifestPath);
  const root = dirname(manifestPath);
  const loaded = loadJsonWithSha<HoldoutManifest>(manifestPath);
  if (loaded.sha256 !== options.holdoutManifestSha256) {
    throw new Error('Holdout manifest SHA mismatch');
  }
  const manifest = loaded.value;
  if (
    manifest.enhanceStarted !== false ||
    manifest.featureAnalysisStarted !== false ||
    manifest.entries.length !== 14
  ) {
    throw new Error('Invalid holdout manifest');
  }
  const groups = new Set(
    manifest.entries.map((entry) => entry.group),
  );
  if (groups.size !== 3) {
    throw new Error('Holdout must contain three origins');
  }
  const ids = new Set<string>();
  const inputPaths = new Set<string>();
  const inputs = manifest.entries.map((entry) => {
    assertSafeHoldoutId(entry.id);
    if (ids.has(entry.id)) {
      throw new Error(`Duplicate holdout id: ${entry.id}`);
    }
    ids.add(entry.id);
    const inputPath = resolve(root, entry.output);
    if (inputPaths.has(inputPath)) {
      throw new Error(`Duplicate holdout output: ${inputPath}`);
    }
    inputPaths.add(inputPath);
    const rest = relative(root, inputPath);
    if (rest === '..' || rest.startsWith(`..${'/'}`)) {
      throw new Error(`Holdout path escapes root: ${entry.output}`);
    }
    const bytes = readFileSync(inputPath);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== entry.outputSha256) {
      throw new Error(`Holdout WAV SHA mismatch: ${entry.id}`);
    }
    const wav = parseWav(bytes);
    if (wav.sampleRate !== 44100) {
      throw new Error(`Unexpected sample rate: ${entry.id}`);
    }
    return {
      id: entry.id,
      group: entry.group,
      path: inputPath,
      sha256,
      sampleRate: wav.sampleRate,
      samples: wav.samples,
      profile: measureQualityLawV1Profile(
        wav.samples,
        wav.sampleRate,
      ),
    };
  });
  return {
    inputs,
    manifest: { path: manifestPath, sha256: loaded.sha256 },
    conversionVerification: {
      path: resolve(options.conversionVerificationPath),
      sha256: conversion.sha256,
    },
  };
}

/** Создаёт одну порчу и заново читает фактический WAV. */
function createCorruption(
  input: LoadedWav,
  output: string,
  operation: QualityLawV1CorruptionOperation,
): {
  wav: Omit<LoadedWav, 'samples'>;
  samples: Int16Array;
  implementation: Omit<QualityLawV1CorruptionResult, 'samples'>;
} {
  const result = corruptQualityLawV1Samples(
    input.samples,
    input.sampleRate,
    operation,
  );
  writeWav({
    samples: result.samples,
    sampleRate: input.sampleRate,
    filePath: output,
  });
  const bytes = readFileSync(output);
  const wav = parseWav(bytes);
  if (
    wav.sampleRate !== 44100 ||
    wav.bitsPerSample !== 16 ||
    wav.numChannels !== 1 ||
    wav.samples.length !== input.samples.length
  ) {
    throw new Error(
      `Corruption media mismatch: ${input.id} ${operation}`,
    );
  }
  return {
    wav: {
      id: input.id,
      group: input.group,
      path: output,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sampleRate: wav.sampleRate,
      profile: measureQualityLawV1Profile(
        wav.samples,
        wav.sampleRate,
      ),
    },
    samples: result.samples,
    implementation: {
      scale: result.scale,
      coefficients: result.coefficients,
      localEndSec: result.localEndSec,
    },
  };
}

/** Вычисляет один исход, три порчи и loudness-контроль. */
function evaluateHoldoutEntry(
  input: LoadedWav,
  fit: QualityLawV1Reference,
  corruptionDir: string,
  publishedDir: string,
): {
  reference: Omit<LoadedWav, 'samples'>;
  originalScore: number;
  originalScoreBreakdown: ReturnType<typeof scoreQualityLawV1Profile>;
  corruptionPairs: QualityLawV1CorruptionPair[];
  loudnessAbsoluteDelta: number;
  artifacts: unknown[];
} {
  const originalScoreBreakdown = scoreQualityLawV1Profile(
    input.profile,
    fit,
  );
  const originalScore = originalScoreBreakdown.score;
  const corruptionPairs: QualityLawV1CorruptionPair[] = [];
  const artifacts: unknown[] = [];
  let loudnessAbsoluteDelta = Number.NaN;
  for (const operation of [
    'sub-cut',
    'attack100-boost',
    'high-cut',
    'gain-minus-6',
  ] as const) {
    const output = join(corruptionDir, `${operation}.wav`);
    const generated = createCorruption(input, output, operation);
    const corruptedScore = scoreQualityLawV1Profile(
      generated.wav.profile,
      fit,
    );
    artifacts.push({
      operation,
      implementation: generated.implementation,
      output: join(publishedDir, `${operation}.wav`),
      sha256: generated.wav.sha256,
      profile: generated.wav.profile,
      score: corruptedScore,
    });
    if (operation === 'gain-minus-6') {
      loudnessAbsoluteDelta = Math.abs(
        originalScore - corruptedScore.score,
      );
    } else {
      corruptionPairs.push({
        referenceId: input.id,
        operation,
        originalScore,
        corruptedScore: corruptedScore.score,
        ...qualityLawV1TargetedValues(
          operation,
          input.profile,
          generated.wav.profile,
          originalScoreBreakdown,
          corruptedScore,
        ),
      });
    }
  }
  if (!Number.isFinite(loudnessAbsoluteDelta)) {
    throw new Error(`Missing loudness control: ${input.id}`);
  }
  return {
    reference: {
      id: input.id,
      group: input.group,
      path: input.path,
      sha256: input.sha256,
      sampleRate: input.sampleRate,
      profile: input.profile,
    },
    originalScore,
    originalScoreBreakdown,
    corruptionPairs,
    loudnessAbsoluteDelta,
    artifacts,
  };
}

/**
 * Собирает DTO отчёта из уже проверенных данных без файловых
 * операций.
 *
 * @param arg - Опции, прежний протокол, holdout-входы, измерения,
 *   gate, SHA спецификации и статус репликации
 * @returns Объект отчёта v1.2 без PCM
 * @remarks Всегда сохраняет `acceptedQualityLaw=false`,
 *   `enhanceStarted=false`, `poorKick=null` и Q1–Q5=null.
 */
function buildQualityLawV12Report(arg: {
  options: QualityLawV12RunOptions;
  previous: ReturnType<typeof loadPreviousProtocol>;
  holdout: ReturnType<typeof loadHoldoutInputs>;
  evaluations: Array<ReturnType<typeof evaluateHoldoutEntry>>;
  gate: ReturnType<typeof evaluateQualityLawV12Gate>;
  protocolSpecSha256: string;
  status: string;
}): Record<string, unknown> {
  return {
    version: 1,
    protocolRevision: '1.2',
    status: arg.status,
    acceptedQualityLaw: false,
    enhanceStarted: false,
    productionConnected: false,
    poorKick: null,
    q1Pass: null,
    q2Pass: null,
    q3Pass: null,
    q4Pass: null,
    q5Pass: null,
    codeRevision: arg.options.codeRevision,
    protocolSpec: {
      path: resolve(arg.options.protocolSpecPath),
      sha256: arg.protocolSpecSha256,
    },
    nodeVersion: process.version,
    previousProtocol: arg.previous,
    holdoutManifest: arg.holdout.manifest,
    conversionVerification: arg.holdout.conversionVerification,
    allReferenceFit: arg.previous.fit,
    thresholds: QUALITY_LAW_V12_THRESHOLDS,
    holdoutEvaluations: arg.evaluations,
    gate: arg.gate,
    warnings: [
      'The previous v1.1 NO GO remains in force regardless of this replication.',
      'Fourteen holdout WAVs represent only three provenance groups, not fourteen independent sounds.',
      'The score measures only three bad directions and does not prove good or poor kick quality.',
      'K01/K02 ordering and user preference are not evaluated by this replication.',
      'GO cannot start production enhance or assign Q1–Q5.',
    ],
  };
}

/**
 * Форматирует статус и готовый gate как Markdown-сводку.
 *
 * @param status - Итоговый статус репликации
 * @param gate - Вычисленные метрики и результаты проверок v1.2
 * @returns Markdown с общими показателями и таблицами по
 *   происхождениям и семействам порч
 * @remarks Только форматирует готовые значения и не пересчитывает
 *   gate.
 */
function renderQualityLawV12Markdown(
  status: string,
  gate: ReturnType<typeof evaluateQualityLawV12Gate>,
): string {
  return [
    '# Quality law v1.2: independent replication',
    '',
    `Status: **${status}**. Прежний NO GO не отменяется.`,
    '',
    `- Loudness median/max: ${gate.loudnessMedianAbsoluteDelta.toFixed(6)} / ${gate.loudnessMaxAbsoluteDelta.toFixed(6)} — ${gate.loudnessPass ? 'PASS' : 'FAIL'}`,
    `- Separated holdout targets: ${gate.separatedHoldoutTargets}/14`,
    `- Targeted pairs: ${gate.separatedCorruptionPairs}/42 — ${gate.corruptionSeparationPass ? 'PASS' : 'FAIL'}`,
    `- Origin separation: ${gate.originSeparationPass ? 'PASS' : 'FAIL'}`,
    `- Holdout replication: **${gate.holdoutReplicationGo ? 'GO' : 'NO GO'}**`,
    `- Overall screening: **${gate.overallScreeningGo ? 'GO' : 'NO GO'}**`,
    '',
    '| Origin | Targets | Separated | Required | Result |',
    '| --- | ---: | ---: | ---: | --- |',
    ...Object.entries(gate.origins).map(
      ([origin, result]) =>
        `| ${origin} | ${result.targets} | ${result.separatedTargets} | ${result.requiredSeparatedTargets} | ${result.pass ? 'PASS' : 'FAIL'} |`,
    ),
    '',
    '| Family | Successful | Target penalty median | Score delta median |',
    '| --- | ---: | ---: | ---: |',
    ...Object.entries(gate.familySuccessfulPairs).map(
      ([operation, successes]) =>
        `| ${operation} | ${successes}/14 | ${gate.familyTargetPenaltyMedianDeltas[operation]?.toFixed(6)} | ${gate.familyMedianDeltas[operation]?.toFixed(6)} |`,
    ),
    '',
    'Enhance не запускался. Пороги не менялись после результата.',
    '',
  ].join('\n');
}

/**
 * Реплицирует score v1.1 на holdout WAV и атомарно публикует
 * отчёт v1.2.
 *
 * @param options - Пути и SHA входов протокола, каталог результата
 *   и ревизия кода
 * @returns Статус репликации, `holdoutReplicationGo` и абсолютный
 *   путь каталога отчёта
 * @throws Error если каталог результата уже существует, ревизия
 *   пуста, входы не проходят SHA, протокольные или медиа-проверки
 *   либо операция ввода-вывода завершилась ошибкой
 * @remarks Берёт `allReferenceFit` из проверенного отчёта v1.1 и
 *   не обучает его заново. При ошибке удаляет staging; enhance,
 *   CD и production API не запускаются. Прежний NO GO сохраняется
 *   в `overallScreeningGo`.
 */
export function runQualityLawV12Screening(
  options: QualityLawV12RunOptions,
): { status: string; holdoutReplicationGo: boolean; outDir: string } {
  const outDir = resolve(options.outDir);
  if (existsSync(outDir)) {
    throw new Error(`Output already exists: ${outDir}`);
  }
  if (options.codeRevision.trim().length === 0) {
    throw new Error('codeRevision must be non-empty');
  }
  mkdirSync(dirname(outDir), { recursive: true });
  const staging = mkdtempSync(`${outDir}.staging-`);
  try {
    const previous = loadPreviousProtocol(options);
    const protocolSpecSha256 = shaFile(options.protocolSpecPath);
    if (protocolSpecSha256 !== options.protocolSpecSha256) {
      throw new Error('Protocol spec SHA mismatch');
    }
    const holdout = loadHoldoutInputs(options);
    const evaluations = holdout.inputs.map((input) => {
      const corruptionDir = resolveInside(
        join(staging, 'corruptions'),
        input.id,
      );
      const publishedDir = resolveInside(
        join(outDir, 'corruptions'),
        input.id,
      );
      mkdirSync(corruptionDir, { recursive: true });
      return evaluateHoldoutEntry(
        input,
        previous.fit,
        corruptionDir,
        publishedDir,
      );
    });
    const originByReferenceId: Record<string, QualityLawV12Origin> =
      {};
    for (const input of holdout.inputs) {
      originByReferenceId[input.id] = input.group;
    }
    const gate = evaluateQualityLawV12Gate({
      corruptionPairs: evaluations.flatMap(
        (evaluation) => evaluation.corruptionPairs,
      ),
      loudnessAbsoluteDeltas: evaluations.map(
        (evaluation) => evaluation.loudnessAbsoluteDelta,
      ),
      originByReferenceId,
      previousScreeningGo: false,
    });
    const status = gate.holdoutReplicationGo
      ? 'quality-law-v1_2-replication-go'
      : 'quality-law-v1_2-replication-no-go';
    const report = buildQualityLawV12Report({
      options,
      previous,
      holdout,
      evaluations,
      gate,
      protocolSpecSha256,
      status,
    });
    writeFileSync(
      join(staging, 'report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      { flag: 'wx' },
    );
    const markdown = renderQualityLawV12Markdown(status, gate);
    writeFileSync(join(staging, 'report.md'), markdown, {
      flag: 'wx',
    });
    publishQualityLawV12Directory(staging, outDir);
    try {
      rmSync(staging, { recursive: true, force: true });
    } catch (cleanupError) {
      console.warn(`Staging cleanup failed: ${String(cleanupError)}`);
    }
    return {
      status,
      holdoutReplicationGo: gate.holdoutReplicationGo,
      outDir,
    };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

/** Разбирает CLI и печатает итог репликации. */
function main(): void {
  const args = process.argv.slice(2);
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`Missing value for ${key}`);
    }
    values.set(key, value);
  }
  const required = [
    '--previous-report',
    '--previous-report-sha',
    '--previous-verification',
    '--previous-verification-sha',
    '--holdout-manifest',
    '--holdout-sha',
    '--conversion-verification',
    '--conversion-sha',
    '--protocol-spec',
    '--protocol-spec-sha',
    '--out',
    '--code-revision',
  ] as const;
  for (const key of required) {
    if (!values.has(key)) {
      throw new Error(`Missing required argument ${key}`);
    }
  }
  const result = runQualityLawV12Screening({
    previousReportPath: values.get('--previous-report') ?? '',
    previousReportSha256: values.get('--previous-report-sha') ?? '',
    previousVerificationPath:
      values.get('--previous-verification') ?? '',
    previousVerificationSha256:
      values.get('--previous-verification-sha') ?? '',
    holdoutManifestPath: values.get('--holdout-manifest') ?? '',
    holdoutManifestSha256: values.get('--holdout-sha') ?? '',
    conversionVerificationPath:
      values.get('--conversion-verification') ?? '',
    conversionVerificationSha256:
      values.get('--conversion-sha') ?? '',
    protocolSpecPath: values.get('--protocol-spec') ?? '',
    protocolSpecSha256: values.get('--protocol-spec-sha') ?? '',
    outDir: values.get('--out') ?? '',
    codeRevision: values.get('--code-revision') ?? '',
  });
  console.log(
    `QUALITY_LAW_V1_2 status=${result.status} holdoutReplicationGo=${result.holdoutReplicationGo} out=${result.outDir}`,
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    console.error(`QUALITY_LAW_V1_2 status=invalid error=${message}`);
    process.exitCode = 2;
  }
}
