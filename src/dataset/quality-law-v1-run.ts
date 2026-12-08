/* eslint-disable no-console */
/**
 * Запускает заранее зафиксированный WAV-only screening
 * quality-law v1. Не вызывает enhance, coordinate descent или
 * production API.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseWav } from '../read-wav';
import { writeWav } from '../write-wav';
import {
  corruptQualityLawV1Samples,
  type QualityLawV1CorruptionOperation,
  type QualityLawV1CorruptionResult,
} from './quality-law-v1-corruption';
import {
  evaluateQualityLawV1Gate,
  fitQualityLawV1Reference,
  measureQualityLawV1Profile,
  scoreQualityLawV1Profile,
  type QualityLawV1CorruptionPair,
  type QualityLawV1Profile,
  type QualityLawV1Reference,
  type QualityLawV1Score,
} from './quality-law-v1';

/** Аргументы воспроизводимого screening. */
export interface QualityLawV1RunOptions {
  referenceTargetsDir: string;
  k01Path: string;
  k02Path: string;
  outDir: string;
  codeRevision: string;
  inputManifestPath: string;
  inputManifestSha256: string;
}

interface LoadedWav {
  path: string;
  sha256: string;
  sampleRate: number;
  samples: Int16Array;
  profile: QualityLawV1Profile;
}

interface QualityLawV1InputManifest {
  enhanceStarted: boolean;
  referenceTargetsDir: string;
  references: Array<{
    name: string;
    path: string;
    sha256: string;
  }>;
  weakElectronic: Array<{
    id: 'K01' | 'K02';
    path: string;
    sha256: string;
  }>;
}

/** Читает один Buffer для SHA, PCM и признаков исходника. */
function loadWav(path: string): LoadedWav {
  const bytes = readFileSync(path);
  const wav = parseWav(bytes);
  if (wav.sampleRate !== 44100) {
    throw new Error(
      `Unexpected sample rate ${wav.sampleRate}: ${path}`,
    );
  }
  return {
    path,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    sampleRate: wav.sampleRate,
    samples: wav.samples,
    profile: measureQualityLawV1Profile(wav.samples, wav.sampleRate),
  };
}

/** Создаёт одну порчу кодом проекта и заново измеряет фактический WAV. */
function createCorruption(
  source: LoadedWav,
  output: string,
  operation: QualityLawV1CorruptionOperation,
): {
  wav: LoadedWav;
  implementation: Omit<QualityLawV1CorruptionResult, 'samples'> & {
    operation: QualityLawV1CorruptionOperation;
  };
} {
  const result = corruptQualityLawV1Samples(
    source.samples,
    source.sampleRate,
    operation,
  );
  writeWav({
    samples: result.samples,
    sampleRate: source.sampleRate,
    filePath: output,
  });
  return {
    wav: loadWav(output),
    implementation: {
      operation,
      scale: result.scale,
      coefficients: result.coefficients,
      localEndSec: result.localEndSec,
    },
  };
}

/** Выбирает целевую долю и целевой штраф текущей порчи. */
function targetedValues(
  operation: Exclude<QualityLawV1CorruptionOperation, 'gain-minus-6'>,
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

/** Вычисляет leave-one-out score эталона и всех его порч. */
function evaluateReference(
  reference: LoadedWav,
  references: readonly LoadedWav[],
  corruptionDir: string,
  publishedCorruptionDir: string,
): {
  reference: Omit<LoadedWav, 'samples'>;
  fit: QualityLawV1Reference;
  originalScore: number;
  originalScoreBreakdown: QualityLawV1Score;
  corruptionPairs: QualityLawV1CorruptionPair[];
  loudnessAbsoluteDelta: number;
  artifacts: unknown[];
} {
  const fit = fitQualityLawV1Reference(
    references
      .filter((candidate) => candidate.path !== reference.path)
      .map((candidate) => candidate.profile),
  );
  const originalEvaluation = scoreQualityLawV1Profile(
    reference.profile,
    fit,
  );
  const originalScore = originalEvaluation.score;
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
    const generated = createCorruption(reference, output, operation);
    const corruptedEvaluation = scoreQualityLawV1Profile(
      generated.wav.profile,
      fit,
    );
    const corruptedScore = corruptedEvaluation.score;
    artifacts.push({
      operation,
      implementation: generated.implementation,
      output: join(publishedCorruptionDir, `${operation}.wav`),
      sha256: generated.wav.sha256,
      profile: generated.wav.profile,
      score: corruptedEvaluation,
    });
    if (operation === 'gain-minus-6') {
      loudnessAbsoluteDelta = Math.abs(
        originalScore - corruptedScore,
      );
    } else {
      corruptionPairs.push({
        referenceId: reference.path,
        operation,
        originalScore,
        corruptedScore,
        ...targetedValues(
          operation,
          reference.profile,
          generated.wav.profile,
          originalEvaluation,
          corruptedEvaluation,
        ),
      });
    }
  }
  if (!Number.isFinite(loudnessAbsoluteDelta)) {
    throw new Error('Missing loudness control');
  }
  return {
    reference: {
      path: reference.path,
      sha256: reference.sha256,
      sampleRate: reference.sampleRate,
      profile: reference.profile,
    },
    fit,
    originalScore,
    originalScoreBreakdown: originalEvaluation,
    corruptionPairs,
    loudnessAbsoluteDelta,
    artifacts,
  };
}

/** Проверяет frozen manifest и загружает ровно восемь эталонов и K01/K02. */
function loadVerifiedInputs(options: QualityLawV1RunOptions): {
  references: LoadedWav[];
  weakInputs: Array<{ id: 'K01' | 'K02'; wav: LoadedWav }>;
  manifest: { path: string; sha256: string };
} {
  const manifestPath = resolve(options.inputManifestPath);
  const manifestBytes = readFileSync(manifestPath);
  const manifestSha256 = createHash('sha256')
    .update(manifestBytes)
    .digest('hex');
  if (manifestSha256 !== options.inputManifestSha256) {
    throw new Error('Input manifest SHA mismatch');
  }
  const manifest = JSON.parse(
    manifestBytes.toString('utf8'),
  ) as QualityLawV1InputManifest;
  if (
    manifest.enhanceStarted !== false ||
    !Array.isArray(manifest.references) ||
    manifest.references.length !== 8 ||
    !Array.isArray(manifest.weakElectronic) ||
    manifest.weakElectronic.length !== 2 ||
    resolve(manifest.referenceTargetsDir) !==
      resolve(options.referenceTargetsDir)
  ) {
    throw new Error('Invalid quality-law input manifest');
  }
  const actualNames = readdirSync(options.referenceTargetsDir)
    .filter((file) => file.toLowerCase().endsWith('.wav'))
    .sort();
  const expectedNames = manifest.references
    .map((entry) => entry.name)
    .sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    throw new Error(
      'Reference file list differs from the frozen manifest',
    );
  }
  const references = manifest.references.map((entry) => {
    const expectedPath = resolve(
      options.referenceTargetsDir,
      entry.name,
    );
    if (resolve(entry.path) !== expectedPath) {
      throw new Error(`Reference path mismatch: ${entry.name}`);
    }
    const wav = loadWav(expectedPath);
    if (wav.sha256 !== entry.sha256) {
      throw new Error(`Reference SHA mismatch: ${entry.name}`);
    }
    return wav;
  });
  const weakInputs = manifest.weakElectronic.map((entry, index) => {
    if (entry.id !== (index === 0 ? 'K01' : 'K02')) {
      throw new Error('Weak electronic IDs must be K01 and K02');
    }
    const optionPath = resolve(
      index === 0 ? options.k01Path : options.k02Path,
    );
    if (resolve(entry.path) !== optionPath) {
      throw new Error(`Weak input path mismatch: ${entry.id}`);
    }
    const wav = loadWav(optionPath);
    if (wav.sha256 !== entry.sha256) {
      throw new Error(`${entry.id} source SHA mismatch`);
    }
    return { id: entry.id, wav };
  });
  return {
    references,
    weakInputs,
    manifest: {
      path: manifestPath,
      sha256: manifestSha256,
    },
  };
}

/** Строит читаемую сводку, не меняя численный gate. */
function renderMarkdown(report: {
  status: string;
  gate: ReturnType<typeof evaluateQualityLawV1Gate>;
  weakElectronic: Array<{
    id: string;
    candidateQualityLawScore: number;
    belowReferenceFloor: boolean;
  }>;
}): string {
  const gate = report.gate;
  const lines = [
    '# Quality law v1: WAV-only screening',
    '',
    `Status: **${report.status}**. Это не accepted law и не Q1–Q5 verdict.`,
    '',
    `- Loudness median/max: ${gate.loudnessMedianAbsoluteDelta.toFixed(6)} / ${gate.loudnessMaxAbsoluteDelta.toFixed(6)} — ${gate.loudnessPass ? 'PASS' : 'FAIL'}`,
    `- LOO separated references: ${gate.separatedReferenceTargets}/8 — ${gate.leaveOneReferenceOutPass ? 'PASS' : 'FAIL'}`,
    `- Corruption pairs: ${gate.separatedCorruptionPairs}/24 — ${gate.corruptionSeparationPass ? 'PASS' : 'FAIL'}`,
    `- Weak reference floor: ${gate.weakReferenceFloor.toFixed(6)} — ${gate.weakElectronicScreeningPass ? 'PASS' : 'FAIL'}`,
    `- Gate: **${gate.screeningGo ? 'GO' : 'NO GO'}**`,
    '',
    '| Семейство | Медиана original − corrupted |',
    '| --- | ---: |',
    ...Object.entries(gate.familyMedianDeltas).map(
      ([name, value]) =>
        `| ${name} | ${value === null ? '—' : value.toFixed(6)} |`,
    ),
    '',
    '| Weak input | Score | Ниже floor |',
    '| --- | ---: | --- |',
    ...report.weakElectronic.map(
      (entry) =>
        `| ${entry.id} | ${entry.candidateQualityLawScore.toFixed(6)} | ${entry.belowReferenceFloor} |`,
    ),
    '',
    'Enhance не запускался. Пороги не менялись после вычисления результата.',
    '',
  ];
  return lines.join('\n');
}

/**
 * Выполняет WAV-only screening v1 и атомарно публикует новый
 * каталог.
 *
 * @param options - Пути к frozen входам и результату, а также
 *   ревизия кода
 * @returns Статус протокола, общий `screeningGo` и абсолютный путь
 *   к опубликованному каталогу
 * @throws Error если каталог существует, ревизия пуста, входы не
 *   проходят проверку или результат нельзя записать
 * @remarks Работает в sibling staging-каталоге, удаляет его при
 *   ошибке и публикует результат через `rename`. Не вызывает enhance,
 *   coordinate descent или production API и не выставляет accepted
 *   law либо Q1–Q5.
 */
export function runQualityLawV1Screening(
  options: QualityLawV1RunOptions,
): { status: string; screeningGo: boolean; outDir: string } {
  const outDir = resolve(options.outDir);
  if (existsSync(outDir)) {
    throw new Error(`Output already exists: ${outDir}`);
  }
  if (options.codeRevision.trim().length === 0) {
    throw new Error('codeRevision must be non-empty');
  }
  const staging = `${outDir}.staging-${process.pid}`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  try {
    const verified = loadVerifiedInputs(options);
    const references = verified.references;
    const weakInputs = verified.weakInputs;
    const referenceEvaluations = references.map(
      (reference, index) => {
        const corruptionDir = join(
          staging,
          'corruptions',
          `${String(index + 1).padStart(2, '0')}`,
        );
        mkdirSync(corruptionDir, { recursive: true });
        return evaluateReference(
          reference,
          references,
          corruptionDir,
          join(
            outDir,
            'corruptions',
            `${String(index + 1).padStart(2, '0')}`,
          ),
        );
      },
    );
    const allReferenceFit = fitQualityLawV1Reference(
      references.map((reference) => reference.profile),
    );
    const referenceScoresForFloor = references.map(
      (reference) =>
        scoreQualityLawV1Profile(reference.profile, allReferenceFit)
          .score,
    );
    const weakElectronic = weakInputs.map((input) => {
      const candidateQualityLawScore = scoreQualityLawV1Profile(
        input.wav.profile,
        allReferenceFit,
      ).score;
      return {
        id: input.id,
        source: input.wav.path,
        sha256: input.wav.sha256,
        profile: input.wav.profile,
        candidateQualityLawScore,
        belowReferenceFloor: false,
      };
    });
    const corruptionPairs = referenceEvaluations.flatMap(
      (evaluation) => evaluation.corruptionPairs,
    );
    const gate = evaluateQualityLawV1Gate({
      corruptionPairs,
      loudnessAbsoluteDeltas: referenceEvaluations.map(
        (evaluation) => evaluation.loudnessAbsoluteDelta,
      ),
      weakElectronicScores: weakElectronic.map(
        (entry) => entry.candidateQualityLawScore,
      ),
      referenceScoresForFloor,
    });
    for (const entry of weakElectronic) {
      entry.belowReferenceFloor =
        entry.candidateQualityLawScore < gate.weakReferenceFloor;
    }
    const status = gate.screeningGo
      ? 'candidate-law-v1-screening-go'
      : 'candidate-law-v1-screening-no-go';
    const report = {
      version: 2,
      protocolRevision: '1.1',
      status,
      screeningGo: gate.screeningGo,
      acceptedQualityLaw: false,
      enhanceStarted: false,
      productionConnected: false,
      poorKick: null,
      q1Pass: null,
      q2Pass: null,
      q3Pass: null,
      q4Pass: null,
      q5Pass: null,
      codeRevision: options.codeRevision,
      nodeVersion: process.version,
      inputManifest: verified.manifest,
      referenceTargetsDir: resolve(options.referenceTargetsDir),
      references: references.map((reference) => ({
        path: reference.path,
        sha256: reference.sha256,
        profile: reference.profile,
      })),
      referenceEvaluations,
      allReferenceFit,
      referenceScoresForFloor,
      weakElectronic,
      corruptionPairs,
      gate,
      warnings: [
        'Feature selection used exploratory observations on the same reference family; this is preliminary screening, not independent holdout or generalization evidence.',
        'K01 and K02 share one synthesizer-bank provenance and do not provide two independent origins or a poorKick classifier.',
        'The score measures only absence of deviations in three bad directions, not closeness, total low-end weight or structural versus EQ changes.',
        'A rejected beat model and crest factor are not part of the scalar law v1.',
        'GO permits only a separately specified intervention experiment, not production enhance or Q1–Q5 PASS; score ordering of K01 and K02 is not a user-preference test.',
      ],
    };
    writeFileSync(
      join(staging, 'report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      { flag: 'wx' },
    );
    writeFileSync(
      join(staging, 'report.md'),
      renderMarkdown(report),
      {
        flag: 'wx',
      },
    );
    mkdirSync(dirname(outDir), { recursive: true });
    if (existsSync(outDir)) {
      throw new Error(`Output appeared during screening: ${outDir}`);
    }
    renameSync(staging, outDir);
    return { status, screeningGo: gate.screeningGo, outDir };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

/** Разбирает CLI и печатает только итоговый статус. */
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
  const referenceTargetsDir = values.get('--reference-targets');
  const k01Path = values.get('--k01');
  const k02Path = values.get('--k02');
  const outDir = values.get('--out');
  const codeRevision = values.get('--code-revision');
  const inputManifestPath = values.get('--inputs');
  const inputManifestSha256 = values.get('--inputs-sha');
  if (
    referenceTargetsDir === undefined ||
    k01Path === undefined ||
    k02Path === undefined ||
    outDir === undefined ||
    codeRevision === undefined ||
    inputManifestPath === undefined ||
    inputManifestSha256 === undefined
  ) {
    throw new Error(
      'Usage: quality-law-v1-run --reference-targets DIR --k01 FILE --k02 FILE --out DIR --code-revision REV --inputs MANIFEST.json --inputs-sha SHA256',
    );
  }
  const result = runQualityLawV1Screening({
    referenceTargetsDir,
    k01Path,
    k02Path,
    outDir,
    codeRevision,
    inputManifestPath,
    inputManifestSha256,
  });
  console.log(
    `QUALITY_LAW_V1 status=${result.status} screeningGo=${result.screeningGo} out=${result.outDir}`,
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);
    console.error(`QUALITY_LAW_V1 status=invalid error=${message}`);
    process.exitCode = 2;
  }
}
