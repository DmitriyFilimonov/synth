/* eslint-disable no-console */
/**
 * Упаковывает будущий enhance-Q5 протокол из явно перечисленных enhance-job.
 * Инструмент проверяет и копирует уже сохранённые WAV, но не запускает match,
 * enhance, coordinate descent, metric gate или создание UI-job.
 *
 * npx tsx src/dataset/enhance-blind-tournament-run.ts \
 *   --manifest private-enhance-q5.json --jobs /path/to/jobs --out new-package
 */
import { createHash } from 'node:crypto';
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  resolve,
} from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { generateWav } from '../api/services/synth-service';
import { SAMPLE_RATE } from '../consts';
import { parseWav } from '../read-wav';
import { MAX_OSCILLATORS } from '../synth';
import type { ArgCreateSynth, PhaseModel } from '../synth';
import {
  createEnhanceBlindTournamentPlan,
  renderEnhanceBlindHtml,
  renderEnhanceBlindReadme,
  type EnhanceBlindPairPlan,
  type EnhanceBlindPairRole,
  type EnhanceBlindSeed,
} from './enhance-blind-tournament';

/** Один явно указанный job и ожидаемый сид в приватном manifest. */
export interface EnhanceQ5JobManifest {
  jobId: string;
  seed: EnhanceBlindSeed;
}

/** Один приватный target с закреплённым SHA исходного WAV. */
export interface EnhanceQ5TargetManifest {
  id: string;
  inputSha256: string;
  jobs: EnhanceQ5JobManifest[];
}

/** Входной manifest; инструмент не пополняет его сканированием jobs. */
export interface EnhanceQ5InputManifest {
  version: 1;
  protocolSeed: number;
  independenceConfirmed: true;
  codeRevision: string;
  priors: {
    path: string;
    sha256: string;
  };
  numOscillators: number;
  maxIterations: number;
  enhancementStrength: number;
  refineIterations: 0;
  phaseModel: PhaseModel;
  targets: EnhanceQ5TargetManifest[];
}

/** Аргументы CLI и программной упаковки. */
export interface EnhanceBlindTournamentCliOptions {
  manifestPath: string;
  jobsDir: string;
  outDir: string;
}

/** Публичный результат запуска без mapping и ориентаций. */
export interface PreparedEnhanceBlindTournament {
  outDir: string;
  pairCount: number;
  targetCount: number;
  status: 'awaiting-human-votes';
}

/**
 * Узкий адаптер для deterministic failure tests после создания staging.
 *
 * @internal Production CLI использует реальные atomic write и rename. Тесты
 * могут заменить только одну операцию; обязательные ошибки ввода/вывода не
 * подавляются и не превращаются в пропуск файла.
 */
export interface EnhanceBlindTournamentTestDependencies {
  writeAtomic?: (
    path: string,
    data: Buffer | string,
  ) => Promise<void>;
  publishDirectory?: (
    staging: string,
    outDir: string,
  ) => Promise<void>;
}

/** Приватная ссылка на исходный файл и его SHA-256. */
export interface EnhanceBlindFileProvenance {
  path: string;
  sha256: string;
}

/** Приватная привязка опубликованной стороны к её роли и источнику. */
export interface EnhanceBlindMappingSide extends EnhanceBlindFileProvenance {
  role: EnhanceBlindPairRole;
  publicPath: string;
}

/** Секретная запись одной пары в mapping.json. */
export interface EnhanceBlindMappingPair {
  id: string;
  targetId: string;
  jobId: string;
  seed: EnhanceBlindSeed;
  orientation: 'original-a-enhanced-b' | 'enhanced-a-original-b';
  original: EnhanceBlindFileProvenance;
  enhanced: EnhanceBlindFileProvenance;
  match: EnhanceBlindFileProvenance;
  jobJson: EnhanceBlindFileProvenance;
  files: {
    A: EnhanceBlindMappingSide;
    B: EnhanceBlindMappingSide;
  };
}

/** Секретный mapping, который никогда не попадает в stdout и public HTML. */
export interface EnhanceBlindTournamentMapping {
  version: 1;
  protocolSeed: number;
  codeRevision: string;
  priors: EnhanceBlindFileProvenance;
  targets: Array<{
    id: string;
    inputSha256: string;
    jobs: Array<{
      jobId: string;
      seed: EnhanceBlindSeed;
    }>;
  }>;
  pairs: EnhanceBlindMappingPair[];
}

/** Приватный отчёт о механике пакета, не содержащий вердикт качества. */
export interface EnhanceBlindTournamentReport {
  version: 1;
  status: 'awaiting-human-votes';
  q5Pass: null;
  pairVotes: null;
  pairCount: number;
  targetCount: number;
  seedsPerTarget: 4;
  independenceConfirmed: true;
  independenceSource: 'manifest-attestation';
  codeRevision: string;
  codeRevisionSource: 'manifest-attestation';
  priors: EnhanceBlindFileProvenance;
  priorsSource: 'manifest-attestation';
  jobProvenanceSource: 'manifest-attestation';
  sourceManifest: EnhanceBlindFileProvenance;
  jobsDir: string;
  canonicalVerification: {
    match: 'pcm-and-wav-bytes';
    enhanced: 'pcm-and-wav-bytes';
  };
  targets: Array<{
    id: string;
    inputSha256: string;
    jobs: Array<{
      jobId: string;
      seed: EnhanceBlindSeed;
      inputSha256: string;
      matchSha256: string;
      resultSha256: string;
    }>;
  }>;
  warnings: string[];
}

/** WAV, разобранный из тех же байтов, которые хэшируются и копируются. */
interface LoadedWav extends EnhanceBlindFileProvenance {
  bytes: Buffer;
  samples: Int16Array;
  sampleRate: number;
}

/** Проверенный enhance-job со всеми тремя WAV и provenance JSON. */
interface LoadedEnhanceJob {
  targetId: string;
  jobId: string;
  seed: EnhanceBlindSeed;
  input: LoadedWav;
  match: LoadedWav;
  result: LoadedWav;
  jobJson: EnhanceBlindFileProvenance;
}

/** Все четыре проверенных job одного target. */
interface LoadedTarget {
  id: string;
  inputSha256: string;
  jobs: LoadedEnhanceJob[];
}

/** Краткая подсказка по обязательным аргументам offline-инструмента. */
export const ENHANCE_BLIND_TOURNAMENT_USAGE =
  'Usage: --manifest FILE --jobs DIR --out DIR';

/**
 * Возвращает сообщение неизвестной ошибки без потери исходного текста.
 *
 * @param error - Значение, переданное в catch
 * @returns Текст для контекстной ошибки упаковки
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Считает SHA-256 именно переданных исходных байтов.
 *
 * @param bytes - Содержимое файла без нормализации
 * @returns Шестнадцатеричный SHA-256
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
 * @throws Error если значение не является JSON-объектом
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
 * @param record - Проверяемая JSON-запись
 * @param key - Имя поля
 * @param label - Контекст ошибки
 * @returns Строка без пробелов по краям
 * @throws Error если поле не является непустой строкой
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
  return value.trim();
}

/**
 * Читает обязательное число из неизвестной записи.
 *
 * @param record - Проверяемая JSON-запись
 * @param key - Имя поля
 * @param label - Контекст ошибки
 * @returns Конечное число
 * @throws Error если поле не является конечным числом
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
 * Проверяет lowercase hex-форму SHA-256.
 *
 * @param value - Проверяемая строка
 * @param label - Контекст ошибки
 * @returns Та же строка после проверки
 * @throws Error если строка не является lowercase SHA-256
 */
function validateSha256(value: string, label: string): string {
  if (!/^[0-9a-f]{64}$/.test(value)) {
    throw new Error(
      `${label} must be a lowercase SHA-256 hex string`,
    );
  }
  return value;
}

/**
 * Отклоняет traversal и нестандартные id, чтобы manifest адресовал один файл.
 *
 * @param value - Явно указанный id job
 * @param label - Контекст ошибки
 * @returns Безопасный id
 * @throws Error если id не состоит из одного безопасного сегмента пути
 */
function validateJobId(value: string, label: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    throw new Error(`${label} must be one safe path segment`);
  }
  return value;
}

/**
 * Разбирает и строго проверяет приватный manifest без файловых операций.
 *
 * @param value - Неизвестное JSON-значение
 * @returns Нормализованный manifest с job в порядке сидов 1, 2, 3, 4
 * @throws Error если независимость не подтверждена явно, codeRevision не
 *   состоит из 40 lowercase git hex, набор сидов неполон, параметры
 *   недопустимы или id повторяются
 */
export function parseEnhanceQ5Manifest(
  value: unknown,
): EnhanceQ5InputManifest {
  const root = asRecord(value, 'manifest');
  if (root.version !== 1) {
    throw new Error('manifest.version must be 1');
  }
  const protocolSeed = requiredNumber(
    root,
    'protocolSeed',
    'manifest',
  );
  if (!Number.isSafeInteger(protocolSeed)) {
    throw new Error('manifest.protocolSeed must be a safe integer');
  }
  if (root.independenceConfirmed !== true) {
    throw new Error(
      'manifest.independenceConfirmed must be true; ' +
        'the CLI cannot infer independence',
    );
  }
  const codeRevision = requiredString(
    root,
    'codeRevision',
    'manifest',
  );
  if (!/^[0-9a-f]{40}$/.test(codeRevision)) {
    throw new Error(
      'manifest.codeRevision must be exactly 40 lowercase git hex characters',
    );
  }
  const priorsRecord = asRecord(root.priors, 'manifest.priors');
  const priorsPath = requiredString(
    priorsRecord,
    'path',
    'manifest.priors',
  );
  const priorsSha = validateSha256(
    requiredString(priorsRecord, 'sha256', 'manifest.priors'),
    'manifest.priors.sha256',
  );
  const numOscillators = requiredNumber(
    root,
    'numOscillators',
    'manifest',
  );
  if (
    !Number.isSafeInteger(numOscillators) ||
    numOscillators < 1 ||
    numOscillators > MAX_OSCILLATORS
  ) {
    throw new Error(
      `manifest.numOscillators must be an integer in 1..${MAX_OSCILLATORS}`,
    );
  }
  const maxIterations = requiredNumber(
    root,
    'maxIterations',
    'manifest',
  );
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 1) {
    throw new Error(
      'manifest.maxIterations must be a positive integer',
    );
  }
  const enhancementStrength = requiredNumber(
    root,
    'enhancementStrength',
    'manifest',
  );
  if (enhancementStrength <= 0 || enhancementStrength > 1) {
    throw new Error('manifest.enhancementStrength must be in (0, 1]');
  }
  if (root.refineIterations !== 0) {
    throw new Error('manifest.refineIterations must be 0');
  }
  if (
    root.phaseModel !== 'legacy' &&
    root.phaseModel !== 'integral'
  ) {
    throw new Error('manifest.phaseModel must be legacy or integral');
  }
  if (!Array.isArray(root.targets) || root.targets.length === 0) {
    throw new Error('manifest.targets must be a non-empty array');
  }
  const targetIds = new Set<string>();
  const jobIds = new Set<string>();
  const inputHashes = new Set<string>();
  const targets = root.targets.map((targetValue, targetIndex) => {
    const label = `manifest.targets[${targetIndex}]`;
    const target = asRecord(targetValue, label);
    const id = requiredString(target, 'id', label);
    if (targetIds.has(id)) {
      throw new Error(`Duplicate target id: ${id}`);
    }
    targetIds.add(id);
    const inputSha256 = validateSha256(
      requiredString(target, 'inputSha256', label),
      `${label}.inputSha256`,
    );
    if (inputHashes.has(inputSha256)) {
      throw new Error(
        'Independent targets must not reuse the same input WAV',
      );
    }
    inputHashes.add(inputSha256);
    if (!Array.isArray(target.jobs) || target.jobs.length !== 4) {
      throw new Error(
        `${label}.jobs must contain exactly four job IDs`,
      );
    }
    const expectedSeeds = new Set<number>([1, 2, 3, 4]);
    const jobs: EnhanceQ5JobManifest[] = target.jobs.map(
      (jobValue, jobIndex): EnhanceQ5JobManifest => {
        const jobLabel = `${label}.jobs[${jobIndex}]`;
        const job = asRecord(jobValue, jobLabel);
        const jobId = validateJobId(
          requiredString(job, 'jobId', jobLabel),
          `${jobLabel}.jobId`,
        );
        if (jobIds.has(jobId)) {
          throw new Error(`Duplicate job id: ${jobId}`);
        }
        jobIds.add(jobId);
        const seed = requiredNumber(job, 'seed', jobLabel);
        if (seed !== 1 && seed !== 2 && seed !== 3 && seed !== 4) {
          throw new Error(`${jobLabel}.seed must be 1, 2, 3 or 4`);
        }
        if (!expectedSeeds.delete(seed)) {
          throw new Error(
            `${label}.jobs must contain seeds 1, 2, 3, 4 once`,
          );
        }
        return { jobId, seed };
      },
    );
    if (expectedSeeds.size !== 0) {
      throw new Error(
        `${label}.jobs must contain seeds 1, 2, 3, 4 once`,
      );
    }
    jobs.sort((left, right) => left.seed - right.seed);
    return { id, inputSha256, jobs };
  });
  return {
    version: 1,
    protocolSeed,
    independenceConfirmed: true,
    codeRevision,
    priors: { path: priorsPath, sha256: priorsSha },
    numOscillators,
    maxIterations,
    enhancementStrength,
    refineIterations: 0,
    phaseModel: root.phaseModel,
    targets,
  };
}

/**
 * Разбирает строгие пары ключ/значение CLI.
 *
 * @param args - Аргументы после пути к скрипту
 * @returns Абсолютные пути manifest, jobs и нового пакета
 * @throws Error при неизвестном, повторном или неполном аргументе
 */
export function parseEnhanceBlindTournamentArgs(
  args: string[],
): EnhanceBlindTournamentCliOptions {
  let manifestPath = '';
  let jobsDir = '';
  let outDir = '';
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`Missing value for ${key ?? 'argument'}`);
    }
    if (seen.has(key)) {
      throw new Error(`Duplicate argument: ${key}`);
    }
    seen.add(key);
    if (key === '--manifest') {
      manifestPath = value;
    } else if (key === '--jobs') {
      jobsDir = value;
    } else if (key === '--out') {
      outDir = value;
    } else {
      throw new Error(`Unknown argument: ${key}`);
    }
  }
  if (
    manifestPath.trim().length === 0 ||
    jobsDir.trim().length === 0 ||
    outDir.trim().length === 0
  ) {
    throw new Error(
      `Missing required argument\n${ENHANCE_BLIND_TOURNAMENT_USAGE}`,
    );
  }
  return {
    manifestPath: resolve(manifestPath),
    jobsDir: resolve(jobsDir),
    outDir: resolve(outDir),
  };
}

/**
 * Отклоняет файл, symlink и непустой каталог, ничего в них не удаляя.
 *
 * @param outDir - Путь будущего пакета
 * @returns Промис завершения проверки
 * @throws Error если путь существует и не является пустым каталогом,
 *   либо проверка файловой системы завершилась ошибкой
 */
async function assertOutputAvailable(outDir: string): Promise<void> {
  let stats;
  try {
    stats = await lstat(outDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return;
    }
    throw error;
  }
  if (!stats.isDirectory()) {
    throw new Error('--out must be absent or an empty directory');
  }
  const entries = await readdir(outDir);
  if (entries.length > 0) {
    throw new Error('--out must be absent or an empty directory');
  }
}

/**
 * Читает mono16 PCM один раз и сохраняет те же байты для SHA и копирования.
 *
 * @param path - Путь к WAV
 * @param label - Контекст ошибки
 * @returns PCM, sampleRate, исходные байты и SHA-256
 * @throws Error если файл не удалось прочитать или разобрать как mono16 PCM
 */
async function loadWav(
  path: string,
  label: string,
): Promise<LoadedWav> {
  try {
    const bytes = await readFile(path);
    const wav = parseWav(bytes);
    return {
      path,
      bytes,
      samples: wav.samples,
      sampleRate: wav.sampleRate,
      sha256: sha256(bytes),
    };
  } catch (error) {
    throw new Error(`${label}: ${errorMessage(error)}`);
  }
}

/**
 * Читает patch из неизвестного job JSON и отклоняет null и неверную форму.
 *
 * @param value - Значение synthConfig или matchSynthConfig
 * @param label - Контекст ошибки
 * @returns Patch для независимого canonical render
 * @throws Error если значение не является объектом с массивом oscillators
 */
function readPatch(value: unknown, label: string): ArgCreateSynth {
  const patch = asRecord(value, label);
  if (!Array.isArray(patch.oscillators)) {
    throw new Error(`${label}.oscillators must be an array`);
  }
  return value as ArgCreateSynth;
}

/**
 * Проверяет статус, enhance-поля и соответствие всех параметров manifest.
 *
 * @param value - Неизвестное содержимое job JSON
 * @param expected - Запись job из manifest
 * @param manifest - Общие зафиксированные параметры
 * @returns Два non-null patch для независимого canonical render
 * @throws Error если job не завершён, его параметры не совпадают с
 *   manifest, audit пуст или содержит запись без непустых name/detail,
 *   либо enhanced patch совпадает с match patch
 */
function validateJobRecord(
  value: unknown,
  expected: EnhanceQ5JobManifest,
  manifest: EnhanceQ5InputManifest,
): { matchPatch: ArgCreateSynth; enhancedPatch: ArgCreateSynth } {
  const label = `job ${expected.jobId}`;
  const job = asRecord(value, label);
  if (job.id !== expected.jobId) {
    throw new Error(`${label}.id does not match manifest`);
  }
  if (job.status !== 'completed') {
    throw new Error(`${label} must be completed`);
  }
  const params = asRecord(job.params, `${label}.params`);
  const enhancementStrength = params.enhancementStrength;
  if (
    typeof enhancementStrength !== 'number' ||
    !Number.isFinite(enhancementStrength) ||
    enhancementStrength <= 0
  ) {
    throw new Error(`${label} must have enhancementStrength > 0`);
  }
  if (
    params.numOscillators !== manifest.numOscillators ||
    params.maxIterations !== manifest.maxIterations ||
    enhancementStrength !== manifest.enhancementStrength ||
    params.seed !== expected.seed
  ) {
    throw new Error(`${label} params or seed do not match manifest`);
  }
  const refineIterations =
    params.refineIterations === undefined
      ? 0
      : params.refineIterations;
  if (refineIterations !== 0) {
    throw new Error(`${label}.params.refineIterations must be 0`);
  }
  const phaseModel =
    params.phaseModel === undefined ? 'legacy' : params.phaseModel;
  if (phaseModel !== manifest.phaseModel) {
    throw new Error(
      `${label}.params.phaseModel does not match manifest`,
    );
  }
  if (
    !Array.isArray(job.enhanceAudit) ||
    job.enhanceAudit.length === 0
  ) {
    throw new Error(
      `${label}.enhanceAudit must be a non-empty array`,
    );
  }
  for (const [index, auditValue] of job.enhanceAudit.entries()) {
    const auditLabel = `${label}.enhanceAudit[${index}]`;
    const audit = asRecord(auditValue, auditLabel);
    requiredString(audit, 'name', auditLabel);
    requiredString(audit, 'detail', auditLabel);
  }
  const matchPatch = readPatch(
    job.matchSynthConfig,
    `${label}.matchSynthConfig`,
  );
  const enhancedPatch = readPatch(
    job.synthConfig,
    `${label}.synthConfig`,
  );
  if (isDeepStrictEqual(matchPatch, enhancedPatch)) {
    throw new Error(
      `${label} enhanced patch must differ from match patch`,
    );
  }
  return { matchPatch, enhancedPatch };
}

/**
 * Проверяет одинаковые sampleRate и число PCM-отсчётов относительно source.
 *
 * @param source - Исходный _input.wav
 * @param candidate - _match.wav или _result.wav
 * @param label - Контекст ошибки
 * @throws Error если sampleRate или число отсчётов отличаются от source
 */
function assertCompatibleWav(
  source: LoadedWav,
  candidate: LoadedWav,
  label: string,
): void {
  if (candidate.sampleRate !== source.sampleRate) {
    throw new Error(
      `${label} sampleRate ${candidate.sampleRate} != ${source.sampleRate}`,
    );
  }
  if (candidate.samples.length !== source.samples.length) {
    throw new Error(
      `${label} numSamples ${candidate.samples.length} != ` +
        `${source.samples.length}`,
    );
  }
}

/**
 * Независимо рендерит patch и требует совпадения PCM и canonical WAV bytes.
 *
 * @param patch - matchSynthConfig или итоговый synthConfig
 * @param stored - Прочитанный WAV, который останется источником копирования
 * @param phaseModel - Модель фазы из manifest
 * @param label - Контекст ошибки
 * @returns Промис завершения обеих проверок
 * @throws Error если canonical render завершился ошибкой, изменил число
 *   отсчётов или не совпал с сохранённым PCM либо WAV-байтами
 * @remarks generateWav использует production createSynth и writeWav, поэтому
 *   delay, attack, hardStop и quadrature проходят тот же путь, что и в сервисе.
 */
async function assertCanonicalWav(
  patch: ArgCreateSynth,
  stored: LoadedWav,
  phaseModel: PhaseModel,
  label: string,
): Promise<void> {
  let canonicalBytes: Buffer;
  try {
    const generated = await generateWav(
      patch,
      (stored.samples.length + 0.5) / SAMPLE_RATE,
      stored.sampleRate,
      { phaseModel },
    );
    canonicalBytes = generated.buffer;
  } catch (error) {
    throw new Error(
      `${label} canonical render: ${errorMessage(error)}`,
    );
  }
  const canonical = parseWav(canonicalBytes);
  if (canonical.samples.length !== stored.samples.length) {
    throw new Error(`${label} canonical render changed numSamples`);
  }
  for (let index = 0; index < canonical.samples.length; index += 1) {
    if (canonical.samples[index] !== stored.samples[index]) {
      throw new Error(
        `${label} canonical PCM mismatch at sample ${index}`,
      );
    }
  }
  if (!stored.bytes.equals(canonicalBytes)) {
    throw new Error(`${label} canonical WAV bytes differ`);
  }
}

/**
 * Загружает один явно указанный enhance-job и проверяет все его артефакты.
 *
 * @param arg - Пути, записи manifest и первый input target для
 *   загрузки и проверки одного job
 * @returns Проверенные WAV и provenance
 * @throws Error если JSON или WAV job отсутствуют, повреждены либо не
 *   проходят проверки соответствия и canonical render
 */
async function loadEnhanceJob(arg: {
  jobsDir: string;
  target: EnhanceQ5TargetManifest;
  expected: EnhanceQ5JobManifest;
  manifest: EnhanceQ5InputManifest;
  firstInput: LoadedWav | null;
}): Promise<LoadedEnhanceJob> {
  const { jobId, seed } = arg.expected;
  const label = `job ${jobId}`;
  const jobJsonPath = join(arg.jobsDir, `${jobId}.json`);
  let jobBytes: Buffer;
  let jobValue: unknown;
  try {
    jobBytes = await readFile(jobJsonPath);
    jobValue = JSON.parse(jobBytes.toString('utf8')) as unknown;
  } catch (error) {
    throw new Error(`${label} JSON: ${errorMessage(error)}`);
  }
  const patches = validateJobRecord(
    jobValue,
    arg.expected,
    arg.manifest,
  );
  const input = await loadWav(
    join(arg.jobsDir, `${jobId}_input.wav`),
    `${label} input`,
  );
  const match = await loadWav(
    join(arg.jobsDir, `${jobId}_match.wav`),
    `${label} match`,
  );
  const result = await loadWav(
    join(arg.jobsDir, `${jobId}_result.wav`),
    `${label} result`,
  );
  if (input.sampleRate !== SAMPLE_RATE) {
    throw new Error(
      `${label} input sampleRate must be ${SAMPLE_RATE}`,
    );
  }
  if (input.sha256 !== arg.target.inputSha256) {
    throw new Error(`${label} input SHA-256 does not match manifest`);
  }
  if (
    arg.firstInput !== null &&
    !arg.firstInput.bytes.equals(input.bytes)
  ) {
    throw new Error(`${label} input bytes differ within target`);
  }
  assertCompatibleWav(input, match, `${label} match`);
  assertCompatibleWav(input, result, `${label} result`);
  if (result.bytes.equals(match.bytes)) {
    throw new Error(`${label} result WAV must not reuse match WAV`);
  }
  await assertCanonicalWav(
    patches.matchPatch,
    match,
    arg.manifest.phaseModel,
    `${label} match`,
  );
  await assertCanonicalWav(
    patches.enhancedPatch,
    result,
    arg.manifest.phaseModel,
    `${label} result`,
  );
  return {
    targetId: arg.target.id,
    jobId,
    seed,
    input,
    match,
    result,
    jobJson: { path: jobJsonPath, sha256: sha256(jobBytes) },
  };
}

/**
 * Читает приоры по пути из manifest и подтверждает только их текущий SHA.
 *
 * @param manifest - Проверенный приватный manifest
 * @param manifestPath - Абсолютный путь manifest для относительного priors.path
 * @returns Абсолютный путь и фактический SHA-256 файла приоров
 * @throws Error если файл нельзя прочитать или его SHA отличается от manifest
 * @remarks Совпадение SHA не доказывает, что production enhance использовал
 *   этот файл при создании jobs; это ограничение явно записано в report.
 */
async function loadVerifiedPriors(
  manifest: EnhanceQ5InputManifest,
  manifestPath: string,
): Promise<EnhanceBlindFileProvenance> {
  const priorsPath = isAbsolute(manifest.priors.path)
    ? manifest.priors.path
    : resolve(dirname(manifestPath), manifest.priors.path);
  let priorsBytes: Buffer;
  try {
    priorsBytes = await readFile(priorsPath);
  } catch (error) {
    throw new Error(`priors: ${errorMessage(error)}`);
  }
  const actualPriorsSha = sha256(priorsBytes);
  if (actualPriorsSha !== manifest.priors.sha256) {
    throw new Error('priors SHA-256 does not match manifest');
  }
  return { path: priorsPath, sha256: actualPriorsSha };
}

/**
 * Последовательно загружает только явно перечисленные jobs каждого target.
 *
 * @param manifest - Проверенный manifest с четырьмя сидами на target
 * @param jobsDir - Корень сохранённых job JSON и WAV
 * @returns Все targets с проверенным input и canonical-проверенными
 *   match и result WAV
 * @throws Error при любом повреждённом или несовпадающем job-артефакте
 */
async function loadVerifiedTargets(
  manifest: EnhanceQ5InputManifest,
  jobsDir: string,
): Promise<LoadedTarget[]> {
  const targets: LoadedTarget[] = [];
  for (const target of manifest.targets) {
    const jobs: LoadedEnhanceJob[] = [];
    for (const expected of target.jobs) {
      jobs.push(
        await loadEnhanceJob({
          jobsDir,
          target,
          expected,
          manifest,
          firstInput: jobs[0]?.input ?? null,
        }),
      );
    }
    targets.push({
      id: target.id,
      inputSha256: target.inputSha256,
      jobs,
    });
  }
  return targets;
}

/**
 * Формирует секретный mapping только после завершения всех входных проверок.
 *
 * @param arg - Manifest, проверенные приоры и target вместе с планом пар
 * @returns JSON-совместимый mapping с target, job, сидами и ориентациями
 * @throws Error если для пары не найден проверенный target или job
 */
function buildMapping(arg: {
  manifest: EnhanceQ5InputManifest;
  priors: EnhanceBlindFileProvenance;
  targets: LoadedTarget[];
  plan: EnhanceBlindPairPlan[];
}): EnhanceBlindTournamentMapping {
  const pairs: EnhanceBlindMappingPair[] = arg.plan.map(
    (pair): EnhanceBlindMappingPair => {
      const target = arg.targets[pair.targetIndex];
      const job = target?.jobs.find(
        (candidate) => candidate.seed === pair.candidateSeed,
      );
      if (target === undefined || job === undefined) {
        throw new Error(`Нет проверенного job для ${pair.id}`);
      }
      const makeSide = (
        side: 'A' | 'B',
        role: EnhanceBlindPairRole,
      ): EnhanceBlindMappingSide => {
        const wav = role === 'original' ? job.input : job.result;
        return {
          role,
          path: wav.path,
          sha256: wav.sha256,
          publicPath: join(pair.id, `${side}.wav`),
        };
      };
      return {
        id: pair.id,
        targetId: target.id,
        jobId: job.jobId,
        seed: job.seed,
        orientation:
          pair.a === 'original'
            ? 'original-a-enhanced-b'
            : 'enhanced-a-original-b',
        original: { path: job.input.path, sha256: job.input.sha256 },
        enhanced: {
          path: job.result.path,
          sha256: job.result.sha256,
        },
        match: { path: job.match.path, sha256: job.match.sha256 },
        jobJson: job.jobJson,
        files: {
          A: makeSide('A', pair.a),
          B: makeSide('B', pair.b),
        },
      };
    },
  );
  return {
    version: 1,
    protocolSeed: arg.manifest.protocolSeed,
    codeRevision: arg.manifest.codeRevision,
    priors: arg.priors,
    targets: arg.targets.map((target) => ({
      id: target.id,
      inputSha256: target.inputSha256,
      jobs: target.jobs.map((job) => ({
        jobId: job.jobId,
        seed: job.seed,
      })),
    })),
    pairs,
  };
}

/**
 * Строит отчёт, который ждёт людей и не выбирает победителя по метрикам.
 *
 * @param arg - Provenance, загруженные target и число пар
 * @returns Отчёт со статусом awaiting-human-votes и полями Q5, равными null
 * @remarks Помечает codeRevision, priors и происхождение jobs как
 *   attestation manifest: совпадение файлов не доказывает историю их
 *   создания.
 */
function buildReport(arg: {
  manifest: EnhanceQ5InputManifest;
  manifestPath: string;
  manifestSha256: string;
  jobsDir: string;
  priors: EnhanceBlindFileProvenance;
  targets: LoadedTarget[];
  pairCount: number;
}): EnhanceBlindTournamentReport {
  const warnings = [
    'independenceConfirmed — явная отметка оператора в manifest; ' +
      'инструмент не проверяет независимость записей.',
    'CLI доказывает совпадение canonical patch/WAV, но не доказывает, ' +
      'что production enhance создал job с указанными priors и codeRevision.',
  ];
  if (arg.targets.length === 1) {
    warnings.push(
      'Четыре сида принадлежат одному независимому звуку и не ' +
        'заменяют четыре независимые записи.',
    );
  }
  return {
    version: 1,
    status: 'awaiting-human-votes',
    q5Pass: null,
    pairVotes: null,
    pairCount: arg.pairCount,
    targetCount: arg.targets.length,
    seedsPerTarget: 4,
    independenceConfirmed: true,
    independenceSource: 'manifest-attestation',
    codeRevision: arg.manifest.codeRevision,
    codeRevisionSource: 'manifest-attestation',
    priors: arg.priors,
    priorsSource: 'manifest-attestation',
    jobProvenanceSource: 'manifest-attestation',
    sourceManifest: {
      path: arg.manifestPath,
      sha256: arg.manifestSha256,
    },
    jobsDir: arg.jobsDir,
    canonicalVerification: {
      match: 'pcm-and-wav-bytes',
      enhanced: 'pcm-and-wav-bytes',
    },
    targets: arg.targets.map((target) => ({
      id: target.id,
      inputSha256: target.inputSha256,
      jobs: target.jobs.map((job) => ({
        jobId: job.jobId,
        seed: job.seed,
        inputSha256: job.input.sha256,
        matchSha256: job.match.sha256,
        resultSha256: job.result.sha256,
      })),
    })),
    warnings,
  };
}

/**
 * Атомарно пишет байты или текст внутри нового staging-каталога.
 *
 * @param path - Итоговый путь внутри staging
 * @param data - Исходные байты либо текст
 * @returns Промис завершения rename
 * @throws Error если временная запись или rename завершились ошибкой
 */
async function writeAtomic(
  path: string,
  data: Buffer | string,
): Promise<void> {
  const temporary = `${path}.tmp`;
  await writeFile(temporary, data, { flag: 'wx' });
  await rename(temporary, path);
}

/**
 * Публикует заполненный staging одним rename без подавления ошибок.
 *
 * @param staging - Полностью записанный sibling-каталог
 * @param outDir - Новый или пустой итоговый каталог
 * @returns Промис завершения публикации
 * @throws Error если rename завершился ошибкой
 */
async function publishDirectory(
  staging: string,
  outDir: string,
): Promise<void> {
  await rename(staging, outDir);
}

/**
 * Заполняет sibling staging и атомарно публикует его после всех проверок.
 *
 * @param arg - Проверенные WAV, план, приватные JSON и операции публикации
 * @returns Публичную сводку без mapping
 * @throws Error если проверка, запись или публикация не удалась; функция
 *   пытается удалить staging и никогда не удаляет непустой final out
 */
async function publishPackage(arg: {
  outDir: string;
  manifest: EnhanceQ5InputManifest;
  mapping: EnhanceBlindTournamentMapping;
  report: EnhanceBlindTournamentReport;
  targets: LoadedTarget[];
  plan: EnhanceBlindPairPlan[];
  dependencies: Required<EnhanceBlindTournamentTestDependencies>;
}): Promise<PreparedEnhanceBlindTournament> {
  const parent = dirname(arg.outDir);
  await mkdir(parent, { recursive: true });
  const prefix = basename(arg.outDir) || 'enhance-blind-tournament';
  const staging = await mkdtemp(
    join(parent, `.${prefix}.incomplete-`),
  );
  try {
    const publicPairIds = arg.plan.map((pair) => pair.id);
    for (const pair of arg.plan) {
      const target = arg.targets[pair.targetIndex];
      const job = target?.jobs.find(
        (candidate) => candidate.seed === pair.candidateSeed,
      );
      if (target === undefined || job === undefined) {
        throw new Error(`Нет WAV для ${pair.id}`);
      }
      const pairDir = join(staging, pair.id);
      await mkdir(pairDir);
      const a = pair.a === 'original' ? job.input : job.result;
      const b = pair.b === 'original' ? job.input : job.result;
      await arg.dependencies.writeAtomic(
        join(pairDir, 'A.wav'),
        a.bytes,
      );
      await arg.dependencies.writeAtomic(
        join(pairDir, 'B.wav'),
        b.bytes,
      );
    }
    await arg.dependencies.writeAtomic(
      join(staging, 'README.md'),
      renderEnhanceBlindReadme(publicPairIds),
    );
    await arg.dependencies.writeAtomic(
      join(staging, 'index.html'),
      renderEnhanceBlindHtml(publicPairIds),
    );
    await arg.dependencies.writeAtomic(
      join(staging, 'mapping.json'),
      `${JSON.stringify(arg.mapping, null, 2)}\n`,
    );
    await arg.dependencies.writeAtomic(
      join(staging, 'manifest.json'),
      `${JSON.stringify(arg.manifest, null, 2)}\n`,
    );
    await arg.dependencies.writeAtomic(
      join(staging, 'report.json'),
      `${JSON.stringify(arg.report, null, 2)}\n`,
    );
    await assertOutputAvailable(arg.outDir);
    await arg.dependencies.publishDirectory(staging, arg.outDir);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => {
      // Сохраняем первичную ошибку; staging явно помечен incomplete.
    });
    throw error;
  }
  return {
    outDir: arg.outDir,
    pairCount: arg.plan.length,
    targetCount: arg.targets.length,
    status: 'awaiting-human-votes',
  };
}

/**
 * Выполняет orchestration с узкими операциями для failure-after-staging tests.
 *
 * @internal Production вызывает публичную обёртку без dependencies. Адаптер
 * не заменяет чтение входов, canonical checks или обязательную обработку
 * ошибок; он управляет только atomic write и финальным rename.
 *
 * @param options - Явный manifest, корень job-файлов и новый/пустой out
 * @param dependencies - Необязательные замены writeAtomic и publishDirectory
 * @returns Публичная сводка без mapping и ориентаций
 * @throws Error при повреждённом или несовпадающем входе, занятом out
 *   либо ошибке обязательной записи или публикации
 */
export async function prepareEnhanceBlindTournamentWithDependencies(
  options: EnhanceBlindTournamentCliOptions,
  dependencies: EnhanceBlindTournamentTestDependencies = {},
): Promise<PreparedEnhanceBlindTournament> {
  const normalized: EnhanceBlindTournamentCliOptions = {
    manifestPath: resolve(options.manifestPath),
    jobsDir: resolve(options.jobsDir),
    outDir: resolve(options.outDir),
  };
  const resolvedDependencies: Required<EnhanceBlindTournamentTestDependencies> =
    {
      writeAtomic: dependencies.writeAtomic ?? writeAtomic,
      publishDirectory:
        dependencies.publishDirectory ?? publishDirectory,
    };
  let manifestBytes: Buffer;
  let manifestValue: unknown;
  try {
    manifestBytes = await readFile(normalized.manifestPath);
    manifestValue = JSON.parse(
      manifestBytes.toString('utf8'),
    ) as unknown;
  } catch (error) {
    throw new Error(`manifest: ${errorMessage(error)}`);
  }
  const manifest = parseEnhanceQ5Manifest(manifestValue);
  const plan = createEnhanceBlindTournamentPlan(
    manifest.protocolSeed,
    manifest.targets.length,
  );
  await assertOutputAvailable(normalized.outDir);
  const priors = await loadVerifiedPriors(
    manifest,
    normalized.manifestPath,
  );
  const targets = await loadVerifiedTargets(
    manifest,
    normalized.jobsDir,
  );
  const mapping = buildMapping({ manifest, priors, targets, plan });
  const report = buildReport({
    manifest,
    manifestPath: normalized.manifestPath,
    manifestSha256: sha256(manifestBytes),
    jobsDir: normalized.jobsDir,
    priors,
    targets,
    pairCount: plan.length,
  });
  return publishPackage({
    outDir: normalized.outDir,
    manifest,
    mapping,
    report,
    targets,
    plan,
    dependencies: resolvedDependencies,
  });
}

/**
 * Проверяет приватный manifest и готовит будущий слепой enhance-Q5 пакет.
 *
 * @param options - Явный manifest, корень job-файлов и новый/пустой out
 * @returns Публичная сводка с путём, числом target и пар, а также
 *   статусом ожидания человеческих голосов
 * @throws Error при corrupt/missing/mismatch входе, занятом out или ошибке
 *   обязательной записи/публикации
 * @remarks Функция не сканирует jobs, не читает suppression для выбора
 *   кандидатов, не запускает улучшение и не создаёт UI-job. Независимость,
 *   происхождение jobs, codeRevision и связь с priors остаются явными
 *   attestation manifest; CLI доказывает только проверенные свойства файлов.
 */
export async function prepareEnhanceBlindTournament(
  options: EnhanceBlindTournamentCliOptions,
): Promise<PreparedEnhanceBlindTournament> {
  return prepareEnhanceBlindTournamentWithDependencies(options);
}

/** Запускает CLI и печатает только counts и статус без путей и mapping. */
async function main(): Promise<void> {
  const options = parseEnhanceBlindTournamentArgs(
    process.argv.slice(2),
  );
  const result = await prepareEnhanceBlindTournament(options);
  console.log(
    `Пакет слепого прослушивания готов; пар: ${result.pairCount}; ` +
      `targets: ${result.targetCount}; статус: ${result.status}`,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
