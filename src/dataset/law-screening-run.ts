/* eslint-disable no-console */
/**
 * Собирает кандидатную law-диагностику четырёх готовых match-only прогонов.
 * Инструмент не запускает match, enhance или coordinate descent, не выбирает
 * лучший сид и не превращает нарушения в оценку качества.
 *
 * npx tsx src/dataset/law-screening-run.ts \
 *   --dataset DIR --slug SLUG --reference DIR --wav FILE --out FILE
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { SAMPLE_RATE } from '../consts';
import { parseWav } from '../read-wav';
import type { ArgCreateSynth } from '../synth';
import { assertPatchMatchesWav } from './beat-transfer-run';
import {
  patchToLawOscs,
  referenceMetricsFromFeatures,
  violations,
  type RunFeatures as LawCheckRunFeatures,
} from './law-check-patch';
import {
  computeLawMetrics,
  medianLawMetrics,
  type LawMetrics,
} from './law-metrics';

const EXPECTED_SEEDS = [1, 2, 3, 4] as const;
const EXPECTED_PHASE_MODEL = 'integral' as const;
const EXPECTED_ATTACK_BOOST = 1;
const EXPECTED_MAX_ITERATIONS = 300;
const EXPECTED_NUM_OSCILLATORS = 50;

/** Единственный допустимый набор аргументов программного запуска и CLI. */
export interface LawScreeningOptions {
  datasetDir: string;
  slug: string;
  referenceDir: string;
  wavPath: string;
  outPath: string;
}

/** SHA-256 и путь файла, прочитанного одним Buffer. */
export interface LawScreeningFileProvenance {
  path: string;
  sha256: string;
}

/** Reference-файл с положением в обходе referenceMetrics. */
export interface LawScreeningReferenceFeature extends LawScreeningFileProvenance {
  target: string;
  seedDir: string;
}

/** Все проверенные артефакты и диагностика одного сида. */
export interface LawScreeningSeedReport {
  seed: (typeof EXPECTED_SEEDS)[number];
  artifacts: {
    run: LawScreeningFileProvenance;
    patch: LawScreeningFileProvenance;
    result: LawScreeningFileProvenance;
    features: LawScreeningFileProvenance;
  };
  metrics: LawMetrics;
  violations: string[];
}

/** Отчёт version 1: диагностика одного звука, без вердикта качества. */
export interface LawScreeningReport {
  version: 1;
  status: 'candidate-diagnostics-only';
  codeRevision: string;
  options: {
    datasetDir: string;
    slug: string;
    referenceDir: string;
    wavPath: string;
    phaseModel: 'integral';
    attackBoost: 1;
    maxIterations: 300;
    numOscillators: 50;
    seeds: [1, 2, 3, 4];
  };
  sourceWav: LawScreeningFileProvenance & {
    sampleRate: number;
    numSamples: number;
    bitsPerSample: number;
    numChannels: number;
  };
  manifest: LawScreeningFileProvenance;
  reference: {
    metrics: LawMetrics[];
    features: LawScreeningReferenceFeature[];
  };
  seeds: LawScreeningSeedReport[];
  medianMetrics: LawMetrics;
  canonicalVerification: 'patch-to-result-pcm';
  qualityLawScore: null;
  poorKick: null;
  q1Pass: null;
  q2Pass: null;
  q3Pass: null;
  q4Pass: null;
  q5Pass: null;
  independentConfirmations: 1;
  warnings: string[];
}

/** Зафиксированная схема manifest из build-dataset. */
interface VerifiedManifest {
  targetsDir: string;
  targets: string[];
  codeRevision: string;
}

/** Разобранный JSON и provenance именно его исходных байтов. */
interface LoadedJson {
  value: unknown;
  file: LawScreeningFileProvenance;
}

/** WAV, разобранный из тех же байтов, для которых посчитан SHA. */
interface LoadedWav {
  file: LawScreeningFileProvenance;
  bytes: Buffer;
  samples: Int16Array;
  sampleRate: number;
  bitsPerSample: number;
  numChannels: number;
}

/** Замороженный reference и полный список вошедших в него features. */
interface FrozenReference {
  metrics: LawMetrics[];
  features: LawScreeningReferenceFeature[];
}

export const LAW_SCREENING_USAGE =
  'Usage: --dataset DIR --slug SLUG --reference DIR --wav FILE --out FILE';

const WARNINGS = [
  'Кандидатные метрики игнорируют osc.delay, ampEnv.attack, ' +
    'ampEnv.hardStop и ampEnv.quadrature; canonical PCM проверяется отдельно.',
  'Пустой violations не означает PASS и не подтверждает качество или закон.',
  'Пороги reference — кандидатная диагностика, а не accepted law.',
  'Четыре сида повторяют один исходный звук: независимое подтверждение одно.',
  'codeRevision взят из dataset manifest и не подтверждает текущий worktree.',
  'SHA reference фиксирует использованный snapshot, но не сверяется ' +
    'с внешним ожидаемым хэшем.',
];

/**
 * Возвращает текст неизвестной ошибки без потери исходного сообщения.
 *
 * @param error - Значение из catch
 * @returns Сообщение для контекстной ошибки offline-runner
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Считает SHA-256 переданных исходных байтов.
 *
 * @param bytes - Файл без нормализации или повторного чтения
 * @returns Lowercase SHA-256
 */
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Проверяет object-форму JSON без небезопасного присваивания any.
 *
 * @param value - Неизвестное JSON-значение
 * @param label - Контекст ошибки
 * @returns Object-представление значения
 * @throws Error если значение не является объектом, равно null или
 *   является массивом
 */
function asRecord(
  value: unknown,
  label: string,
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

/**
 * Читает обязательную непустую строку из неизвестной записи.
 *
 * @param record - Проверяемая запись
 * @param key - Имя поля
 * @param label - Контекст ошибки
 * @returns Непустая строка
 * @throws Error если поле отсутствует, не является строкой или пусто
 */
function requiredString(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${label}.${key} must be a non-empty string`);
  }
  return value;
}

/**
 * Читает обязательное конечное число из неизвестной записи.
 *
 * @param record - Проверяемая запись
 * @param key - Имя поля
 * @param label - Контекст ошибки
 * @returns Конечное число
 * @throws Error если поле отсутствует или не является конечным числом
 */
function requiredNumber(
  record: Record<string, unknown>,
  key: string,
  label: string,
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label}.${key} must be a finite number`);
  }
  return value;
}

/**
 * Разбирает строгие пары ключ/значение CLI.
 *
 * @param args - Аргументы после пути к скрипту
 * @returns Абсолютные пути и безопасный slug
 * @throws Error при неизвестном, повторном, неполном или опасном аргументе
 */
export function parseLawScreeningArgs(
  args: string[],
): LawScreeningOptions {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`Missing value for ${key ?? 'argument'}`);
    }
    if (values.has(key)) {
      throw new Error(`Duplicate argument: ${key}`);
    }
    values.set(key, value);
  }
  const allowed = new Set([
    '--dataset',
    '--slug',
    '--reference',
    '--wav',
    '--out',
  ]);
  for (const key of values.keys()) {
    if (!allowed.has(key)) {
      throw new Error(`Unknown argument: ${key}`);
    }
  }
  const dataset = values.get('--dataset');
  const slug = values.get('--slug');
  const reference = values.get('--reference');
  const wav = values.get('--wav');
  const out = values.get('--out');
  if (
    dataset === undefined ||
    slug === undefined ||
    reference === undefined ||
    wav === undefined ||
    out === undefined ||
    dataset.trim().length === 0 ||
    reference.trim().length === 0 ||
    wav.trim().length === 0 ||
    out.trim().length === 0
  ) {
    throw new Error(
      `Missing required argument\n${LAW_SCREENING_USAGE}`,
    );
  }
  if (
    !/^[A-Za-z0-9._-]+$/.test(slug) ||
    slug === '.' ||
    slug === '..'
  ) {
    throw new Error('--slug must be one safe path segment');
  }
  return {
    datasetDir: resolve(dataset),
    slug,
    referenceDir: resolve(reference),
    wavPath: resolve(wav),
    outPath: resolve(out),
  };
}

/**
 * Проверяет фактическую схему manifest и фиксирует match-only конфигурацию.
 *
 * @param value - Неизвестное содержимое manifest.json
 * @returns Только поля, нужные для target и provenance
 * @throws Error при legacy-фазе, другом бюджете, весе атаки, числе
 *   осцилляторов, наборе сидов или codeRevision не из 40 lowercase hex
 */
export function parseLawScreeningManifest(
  value: unknown,
): VerifiedManifest {
  const manifest = asRecord(value, 'manifest');
  const targetsDir = requiredString(
    manifest,
    'targetsDir',
    'manifest',
  );
  if (!Array.isArray(manifest.targets)) {
    throw new Error('manifest.targets must be an array');
  }
  const targets = manifest.targets.map((target, index) => {
    if (typeof target !== 'string' || target.trim().length === 0) {
      throw new Error(
        `manifest.targets[${index}] must be a non-empty string`,
      );
    }
    return target;
  });
  if (manifest.phaseModel !== EXPECTED_PHASE_MODEL) {
    throw new Error('manifest.phaseModel must be integral');
  }
  if (manifest.attackBoost !== EXPECTED_ATTACK_BOOST) {
    throw new Error('manifest.attackBoost must be 1');
  }
  if (manifest.maxIterations !== EXPECTED_MAX_ITERATIONS) {
    throw new Error('manifest.maxIterations must be 300');
  }
  if (manifest.numOscillators !== EXPECTED_NUM_OSCILLATORS) {
    throw new Error('manifest.numOscillators must be 50');
  }
  const seeds = manifest.seeds;
  if (
    !Array.isArray(seeds) ||
    seeds.length !== EXPECTED_SEEDS.length ||
    !EXPECTED_SEEDS.every((seed, index) => seeds[index] === seed)
  ) {
    throw new Error('manifest.seeds must be exactly [1, 2, 3, 4]');
  }
  const codeRevision = requiredString(
    manifest,
    'codeRevision',
    'manifest',
  );
  if (!/^[0-9a-f]{40}$/.test(codeRevision)) {
    throw new Error(
      'manifest.codeRevision must be exactly 40 lowercase git hex characters',
    );
  }
  return { targetsDir, targets, codeRevision };
}

/**
 * Читает JSON один раз и считает SHA по тем же байтам, которые парсит.
 *
 * @param path - Обязательный JSON-файл
 * @param label - Контекст ошибки
 * @returns Неизвестное JSON-значение и provenance
 * @throws Error с label, если файл нельзя прочитать или разобрать
 */
async function loadJson(
  path: string,
  label: string,
): Promise<LoadedJson> {
  try {
    const bytes = await readFile(path);
    const value = JSON.parse(bytes.toString('utf8')) as unknown;
    return { value, file: { path, sha256: sha256(bytes) } };
  } catch (error) {
    throw new Error(`${label}: ${errorMessage(error)}`);
  }
}

/**
 * Читает строгий mono16 WAV и проверяет частоту 44.1 кГц.
 *
 * @param path - Обязательный WAV-файл
 * @param label - Контекст ошибки
 * @returns Исходные байты, PCM, media-поля и SHA одного прочитанного
 *   Buffer; байты используются для строгой сверки source identity
 * @throws Error с label при ошибке ввода-вывода, невалидном WAV или
 *   отличных от mono16/44.1 кГц media-параметрах
 */
async function loadWav(
  path: string,
  label: string,
): Promise<LoadedWav> {
  try {
    const bytes = await readFile(path);
    const wav = parseWav(bytes);
    if (wav.numChannels !== 1 || wav.bitsPerSample !== 16) {
      throw new Error('WAV must be mono 16-bit PCM');
    }
    if (wav.sampleRate !== SAMPLE_RATE) {
      throw new Error(`WAV sampleRate must be ${SAMPLE_RATE}`);
    }
    return {
      file: { path, sha256: sha256(bytes) },
      bytes,
      samples: wav.samples,
      sampleRate: wav.sampleRate,
      bitsPerSample: wav.bitsPerSample,
      numChannels: wav.numChannels,
    };
  } catch (error) {
    throw new Error(`${label}: ${errorMessage(error)}`);
  }
}

/**
 * Строго читает только те поля features, которые участвуют в LawMetrics.
 *
 * @param value - Поле oscillators из features.json
 * @param label - Контекст ошибки
 * @returns Признаки без изменения ролей, чисел или null
 * @throws Error если форма осциллятора или любое обязательное поле
 *   не соответствует схеме features
 */
function parseLawOscillators(
  value: unknown,
  label: string,
): LawCheckRunFeatures['oscillators'] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
  return value.map((oscillatorValue, index) => {
    const oscillatorLabel = `${label}[${index}]`;
    const oscillator = asRecord(oscillatorValue, oscillatorLabel);
    if (
      oscillator.role !== 'sustain' &&
      oscillator.role !== 'transient'
    ) {
      throw new Error(
        `${oscillatorLabel}.role must be sustain or transient`,
      );
    }
    const decay = asRecord(
      oscillator.decaySecToDb,
      `${oscillatorLabel}.decaySecToDb`,
    );
    const db20 = decay.db20;
    if (
      db20 !== null &&
      (typeof db20 !== 'number' || !Number.isFinite(db20))
    ) {
      throw new Error(
        `${oscillatorLabel}.decaySecToDb.db20 must be finite or null`,
      );
    }
    return {
      role: oscillator.role,
      freqBase: requiredNumber(
        oscillator,
        'freqBase',
        oscillatorLabel,
      ),
      freqStartToBase: requiredNumber(
        oscillator,
        'freqStartToBase',
        oscillatorLabel,
      ),
      ampStartLevel: requiredNumber(
        oscillator,
        'ampStartLevel',
        oscillatorLabel,
      ),
      decaySecToDb: { db20 },
    };
  });
}

/**
 * Проверяет run.json по фактической схеме build-dataset.
 *
 * @param value - Неизвестное содержимое run.json
 * @param seed - Ожидаемый сид
 * @param manifest - Уже проверенный manifest
 * @param source - Исходный mono16/44.1k WAV
 * @returns Имя target для сверки остальных сидов и features
 * @throws Error если run не completed, его параметры отличаются от
 *   manifest или targetInfo не совпадает с исходным WAV
 * @remarks suppression-поля не читаются и не участвуют в отчёте
 *   или выборе.
 */
function validateRunRecord(
  value: unknown,
  seed: number,
  manifest: VerifiedManifest,
  source: LoadedWav,
): string {
  const label = `seed-${seed} run`;
  const run = asRecord(value, label);
  if (run.status !== 'completed' || run.error !== null) {
    throw new Error(`${label} must be completed with error=null`);
  }
  if (run.seed !== seed) {
    throw new Error(`${label}.seed does not match its directory`);
  }
  if (run.maxIterations !== EXPECTED_MAX_ITERATIONS) {
    throw new Error(`${label}.maxIterations must be 300`);
  }
  if (run.numOscillators !== EXPECTED_NUM_OSCILLATORS) {
    throw new Error(`${label}.numOscillators must be 50`);
  }
  if (run.attackBoost !== EXPECTED_ATTACK_BOOST) {
    throw new Error(`${label}.attackBoost must be 1`);
  }
  const target = requiredString(run, 'target', label);
  if (!manifest.targets.includes(target)) {
    throw new Error(
      `${label}.target is absent from manifest.targets`,
    );
  }
  if (!Array.isArray(run.history)) {
    throw new Error(`${label}.history must be an array`);
  }
  const targetInfo = asRecord(run.targetInfo, `${label}.targetInfo`);
  const expected = {
    sampleRate: source.sampleRate,
    numSamples: source.samples.length,
    bitsPerSample: source.bitsPerSample,
    numChannels: source.numChannels,
  };
  for (const key of Object.keys(expected) as Array<
    keyof typeof expected
  >) {
    if (targetInfo[key] !== expected[key]) {
      throw new Error(
        `${label}.targetInfo.${key} does not match source WAV`,
      );
    }
  }
  return target;
}

/**
 * Проверяет минимальный patch перед canonical renderer.
 *
 * @param value - Неизвестное содержимое patch.json
 * @param label - Контекст ошибки
 * @returns Patch без преобразования параметров
 * @throws Error если patch не является объектом с массивом
 *   oscillators
 */
function parsePatch(value: unknown, label: string): ArgCreateSynth {
  const patch = asRecord(value, label);
  if (!Array.isArray(patch.oscillators)) {
    throw new Error(`${label}.oscillators must be an array`);
  }
  return value as ArgCreateSynth;
}

/**
 * Проверяет identity candidate features и форму всех LawOsc-полей.
 *
 * @param value - Неизвестное содержимое features.json
 * @param seed - Ожидаемый сид
 * @param slug - Явно выбранный target slug
 * @param target - Общее имя target из run.json
 * @throws Error если identity не совпадает с run/slug или признаки
 *   осцилляторов не проходят строгую проверку схемы
 */
function validateCandidateFeatures(
  value: unknown,
  seed: number,
  slug: string,
  target: string,
): void {
  const label = `seed-${seed} features`;
  const features = asRecord(value, label);
  if (
    features.seed !== seed ||
    features.slug !== slug ||
    features.target !== target
  ) {
    throw new Error(`${label} identity does not match run and slug`);
  }
  parseLawOscillators(features.oscillators, `${label}.oscillators`);
}

/**
 * Требует ровно каталоги seed-1, seed-2, seed-3 и seed-4.
 *
 * @param slugDir - Каталог выбранного target
 * @returns Четыре абсолютных пути в порядке сидов
 * @throws Error при missing, failed-placeholder, symlink или extra seed-N
 */
async function exactSeedDirectories(
  slugDir: string,
): Promise<string[]> {
  const entries = await readdir(slugDir, { withFileTypes: true });
  const actual = entries
    .filter((entry) => entry.name.startsWith('seed-'))
    .map((entry) => `${entry.name}:${entry.isDirectory()}`)
    .sort();
  const expected = EXPECTED_SEEDS.map((seed) => `seed-${seed}:true`);
  if (
    actual.length !== expected.length ||
    !expected.every((name, index) => actual[index] === name)
  ) {
    throw new Error(
      'Selected slug must contain exactly directories seed-1, seed-2, seed-3 and seed-4',
    );
  }
  return EXPECTED_SEEDS.map((seed) => join(slugDir, `seed-${seed}`));
}

/**
 * Загружает один frozen reference и SHA всех участвующих features.
 *
 * @param referenceDir - Каталог в формате referenceMetrics
 * @returns Медианы по target и provenance в deterministic порядке обхода
 * @throws Error при malformed/missing features в найденном seed-каталоге
 *   либо если reference не содержит ни одного usable target
 */
async function loadFrozenReference(
  referenceDir: string,
): Promise<FrozenReference> {
  const targets: LawCheckRunFeatures[][] = [];
  const provenance: LawScreeningReferenceFeature[] = [];
  const targetEntries = (
    await readdir(referenceDir, { withFileTypes: true })
  )
    .filter((entry) => entry.isDirectory())
    .sort((left, right) => left.name.localeCompare(right.name));
  for (const targetEntry of targetEntries) {
    const targetDir = join(referenceDir, targetEntry.name);
    const seedEntries = (
      await readdir(targetDir, { withFileTypes: true })
    )
      .filter(
        (entry) =>
          entry.isDirectory() && entry.name.startsWith('seed-'),
      )
      .sort((left, right) => left.name.localeCompare(right.name));
    const features: LawCheckRunFeatures[] = [];
    for (const seedEntry of seedEntries) {
      const path = join(targetDir, seedEntry.name, 'features.json');
      const loaded = await loadJson(
        path,
        `reference ${targetEntry.name}/${seedEntry.name}`,
      );
      const record = asRecord(loaded.value, path);
      features.push({
        oscillators: parseLawOscillators(
          record.oscillators,
          `${path}.oscillators`,
        ),
      });
      provenance.push({
        ...loaded.file,
        target: targetEntry.name,
        seedDir: seedEntry.name,
      });
    }
    targets.push(features);
  }
  const metrics = referenceMetricsFromFeatures(targets);
  if (metrics.length === 0 || provenance.length === 0) {
    throw new Error(
      'Reference must contain at least one usable target',
    );
  }
  return { metrics, features: provenance };
}

/**
 * Строит постоянные поля, которые не позволяют принять диагностику за закон.
 *
 * @returns Пустые quality/Q-вердикты и обязательные предупреждения
 */
function diagnosticOnlyFields(): Pick<
  LawScreeningReport,
  | 'status'
  | 'qualityLawScore'
  | 'poorKick'
  | 'q1Pass'
  | 'q2Pass'
  | 'q3Pass'
  | 'q4Pass'
  | 'q5Pass'
  | 'independentConfirmations'
  | 'warnings'
> {
  return {
    status: 'candidate-diagnostics-only',
    qualityLawScore: null,
    poorKick: null,
    q1Pass: null,
    q2Pass: null,
    q3Pass: null,
    q4Pass: null,
    q5Pass: null,
    independentConfirmations: 1,
    warnings: [...WARNINGS],
  };
}

/**
 * Загружает один сид и проверяет все его артефакты до вычисления метрик.
 *
 * @param arg - Каталог и номер сида, slug, путь WAV и общие
 *   проверенные manifest/source/reference
 * @returns Общее имя target и готовый отчёт сида с provenance
 * @throws Error при несовпадении run, patch/result canonical PCM,
 *   media-размеров или identity features
 * @remarks Каждый файл читается один раз: его Buffer даёт и SHA, и parse.
 *   Исходный WAV не перечитывается для init; отключённый лог не меняет
 *   вектор или роли осцилляторов.
 */
async function loadVerifiedSeed(arg: {
  seedDir: string;
  seed: LawScreeningSeedReport['seed'];
  slug: string;
  wavPath: string;
  manifest: VerifiedManifest;
  source: LoadedWav;
  referenceMetrics: LawMetrics[];
}): Promise<{ target: string; report: LawScreeningSeedReport }> {
  const { seed, seedDir, source } = arg;
  const run = await loadJson(
    join(seedDir, 'run.json'),
    `seed-${seed} run`,
  );
  const target = validateRunRecord(
    run.value,
    seed,
    arg.manifest,
    source,
  );
  const patch = await loadJson(
    join(seedDir, 'patch.json'),
    `seed-${seed} patch`,
  );
  const patchValue = parsePatch(patch.value, `seed-${seed} patch`);
  const result = await loadWav(
    join(seedDir, 'result.wav'),
    `seed-${seed} result`,
  );
  if (result.samples.length !== source.samples.length) {
    throw new Error(
      `seed-${seed} result numSamples does not match source WAV`,
    );
  }
  assertPatchMatchesWav(
    patchValue,
    result.samples,
    EXPECTED_PHASE_MODEL,
    result.sampleRate,
    source.samples.length,
  );
  const features = await loadJson(
    join(seedDir, 'features.json'),
    `seed-${seed} features`,
  );
  validateCandidateFeatures(features.value, seed, arg.slug, target);
  const metrics = computeLawMetrics(
    patchToLawOscs(patchValue, arg.wavPath, source.samples, false),
  );
  return {
    target,
    report: {
      seed,
      artifacts: {
        run: run.file,
        patch: patch.file,
        result: result.file,
        features: features.file,
      },
      metrics,
      violations: violations(metrics, arg.referenceMetrics),
    },
  };
}

/**
 * Выполняет все проверки и вычисления до создания output-файла.
 *
 * @param options - Нормализованные входы и ещё не созданный out
 * @returns Полный deterministic report без wall-clock полей
 * @throws Error при ошибке чтения, нарушении схемы или media-полей,
 *   рассинхронизации сидов, несовпадении canonical PCM либо отличии
 *   переданного --wav от фактического manifest target
 * @remarks После проверки четырёх сидов общее имя target указывает файл
 *   внутри manifest.targetsDir. Переданный --wav принимается только при
 *   совпадении с ним и SHA-256, и всех исходных байтов.
 */
async function collectVerifiedReport(
  options: LawScreeningOptions,
): Promise<LawScreeningReport> {
  const source = await loadWav(options.wavPath, 'source WAV');
  const manifestPath = join(options.datasetDir, 'manifest.json');
  const manifestJson = await loadJson(
    manifestPath,
    'dataset manifest',
  );
  const manifest = parseLawScreeningManifest(manifestJson.value);
  const reference = await loadFrozenReference(options.referenceDir);
  const seedDirs = await exactSeedDirectories(
    join(options.datasetDir, options.slug),
  );
  const seeds: LawScreeningSeedReport[] = [];
  let commonTarget: string | null = null;

  for (const [index, seedDir] of seedDirs.entries()) {
    const seed = EXPECTED_SEEDS[index] ?? 1;
    const loaded = await loadVerifiedSeed({
      seedDir,
      seed,
      slug: options.slug,
      wavPath: options.wavPath,
      manifest,
      source,
      referenceMetrics: reference.metrics,
    });
    if (commonTarget !== null && loaded.target !== commonTarget) {
      throw new Error('All four runs must have the same target');
    }
    commonTarget = loaded.target;
    seeds.push(loaded.report);
  }

  if (commonTarget === null) {
    throw new Error(
      'Four verified seeds must define a common target',
    );
  }
  const manifestTarget = await loadWav(
    resolve(manifest.targetsDir, commonTarget),
    'manifest target WAV',
  );
  if (
    source.file.sha256 !== manifestTarget.file.sha256 ||
    !source.bytes.equals(manifestTarget.bytes)
  ) {
    throw new Error(
      'source WAV bytes/SHA-256 do not match manifest target',
    );
  }

  return {
    version: 1,
    ...diagnosticOnlyFields(),
    codeRevision: manifest.codeRevision,
    options: {
      datasetDir: options.datasetDir,
      slug: options.slug,
      referenceDir: options.referenceDir,
      wavPath: options.wavPath,
      phaseModel: EXPECTED_PHASE_MODEL,
      attackBoost: EXPECTED_ATTACK_BOOST,
      maxIterations: EXPECTED_MAX_ITERATIONS,
      numOscillators: EXPECTED_NUM_OSCILLATORS,
      seeds: [...EXPECTED_SEEDS],
    },
    sourceWav: {
      ...source.file,
      sampleRate: source.sampleRate,
      numSamples: source.samples.length,
      bitsPerSample: source.bitsPerSample,
      numChannels: source.numChannels,
    },
    manifest: manifestJson.file,
    reference,
    seeds,
    medianMetrics: medianLawMetrics(
      seeds.map((seed) => seed.metrics),
    ),
    canonicalVerification: 'patch-to-result-pcm',
  };
}

/**
 * Отклоняет существующий файл, symlink или каталог на месте --out.
 *
 * @param outPath - Новый JSON, который нельзя перезаписывать
 * @returns Промис завершения preflight
 * @throws Error если out уже существует или его статус нельзя
 *   получить
 */
async function assertOutputAbsent(outPath: string): Promise<void> {
  try {
    await lstat(outPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw error;
  }
  throw new Error('--out must name a new file');
}

/**
 * Пишет sibling temp и атомарно связывает его с новым --out без overwrite.
 *
 * @param outPath - Отсутствующий итоговый JSON
 * @param report - Полностью проверенный отчёт
 * @returns Промис публикации; после успешного link cleanup не меняет итог
 * @throws Error до публикации либо при занятом out; temp удаляется best-effort
 */
async function publishReport(
  outPath: string,
  report: LawScreeningReport,
): Promise<void> {
  const parent = dirname(outPath);
  const prefix = basename(outPath) || 'law-screening.json';
  const temporary = join(
    parent,
    `.${prefix}.${process.pid}.${randomUUID()}.tmp`,
  );
  await mkdir(parent, { recursive: true });
  try {
    await writeFile(
      temporary,
      `${JSON.stringify(report, null, 2)}\n`,
      {
        flag: 'wx',
      },
    );
    await link(temporary, outPath);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {
      // Сохраняем первичную ошибку; итоговый out ещё не создан этим вызовом.
    });
    throw error;
  }
  await rm(temporary, { force: true }).catch(() => {
    // Полный report уже опубликован; временное имя не влияет на его атомарность.
  });
}

/**
 * Собирает и публикует candidate law-диагностику ровно четырёх match-сидов.
 *
 * @param options - Явные dataset, slug, reference, исходный WAV и новый out
 * @returns Тот же report, который атомарно записан в out
 * @throws Error при любом несоответствии входов, canonical PCM или занятом out
 * @remarks Не вызывает match/enhance/CD, не читает suppression для выбора,
 *   не меняет входные datasets и не оставляет частичного out при ошибке.
 *   Набор 24+ synthetic known-answer проверок фиксирует diagnostics-only
 *   контракт и побитовое равенство quiet init; accepted law не выставляется.
 */
export async function runLawScreening(
  options: LawScreeningOptions,
): Promise<LawScreeningReport> {
  const normalized: LawScreeningOptions = {
    datasetDir: resolve(options.datasetDir),
    slug: options.slug,
    referenceDir: resolve(options.referenceDir),
    wavPath: resolve(options.wavPath),
    outPath: resolve(options.outPath),
  };
  if (
    !/^[A-Za-z0-9._-]+$/.test(normalized.slug) ||
    normalized.slug === '.' ||
    normalized.slug === '..'
  ) {
    throw new Error('slug must be one safe path segment');
  }
  await assertOutputAbsent(normalized.outPath);
  const report = await collectVerifiedReport(normalized);
  await publishReport(normalized.outPath, report);
  return report;
}

/** Точка входа печатает только безопасную сводку без путей. */
async function main(): Promise<void> {
  const options = parseLawScreeningArgs(process.argv.slice(2));
  const report = await runLawScreening(options);
  console.log(
    JSON.stringify({
      seedCount: report.seeds.length,
      status: report.status,
    }),
  );
}

if (require.main === module) {
  void main().catch((error) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
