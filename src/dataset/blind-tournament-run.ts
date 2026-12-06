/* eslint-disable no-console */
/**
 * Готовит слепой Q5-турнир из четырёх сохранённых structural candidates.
 * Инструмент только копирует проверенные WAV и не запускает solver.
 *
 * npx tsx src/dataset/blind-tournament-run.ts \
 *   --original target.wav --run datasets/structural --slug BOg \
 *   --branch beam --out datasets/q5 --seed 17 --title "BOg Q5" \
 *   --phase integral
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
import { basename, dirname, join, resolve } from 'node:path';
import { parseWav } from '../read-wav';
import type { ArgCreateSynth, PhaseModel } from '../synth';
import { assertPatchMatchesWav } from './beat-transfer-run';
import {
  createBlindTournamentPlan,
  renderBlindTournamentReadme,
  type BlindPairRole,
  type BlindTournamentPairPlan,
} from './blind-tournament';

/** Ветвь structural screening, чьи сохранённые кандидаты попадут в Q5. */
export type BlindTournamentBranch = 'beam' | 'width1';

/** Полные аргументы CLI и программного запуска упаковки. */
export interface BlindTournamentCliOptions {
  original: string;
  run: string;
  slug: string;
  branch: BlindTournamentBranch;
  outDir: string;
  seed: number;
  title: string;
  phase: PhaseModel;
}

/** Публичный результат без ориентаций и содержимого mapping. */
export interface PreparedBlindTournament {
  outDir: string;
  pairCount: number;
}

/** Секретная запись исходного WAV в mapping.json. */
interface BlindMappingSource {
  path: string;
  sha256: string;
}

/** Секретная запись candidate WAV и его canonical patch. */
interface BlindMappingCandidate extends BlindMappingSource {
  patchPath: string;
  patchSha256: string;
}

/** Секретная привязка опубликованной стороны к её источнику. */
interface BlindMappingSide extends BlindMappingSource {
  role: BlindPairRole;
  sourcePath: string;
}

/** Секретная запись одной пары в mapping.json. */
interface BlindMappingPair {
  id: string;
  candidateSeed: number;
  orientation: 'source-a-candidate-b' | 'candidate-a-source-b';
  candidate: BlindMappingCandidate;
  files: {
    A: BlindMappingSide;
    B: BlindMappingSide;
  };
}

/** Полный секретный mapping; README и stdout не получают эти данные. */
export interface BlindTournamentMapping {
  version: 1;
  title: string;
  seed: number;
  slug: string;
  branch: BlindTournamentBranch;
  phase: PhaseModel;
  source: BlindMappingSource;
  pairs: BlindMappingPair[];
}

/** WAV, прочитанный вместе с исходными байтами для точного копирования. */
interface LoadedWav {
  path: string;
  bytes: Buffer;
  samples: Int16Array;
  sampleRate: number;
  sha256: string;
}

/** Candidate WAV вместе с байтами и содержимым его patch.json. */
interface LoadedCandidate extends LoadedWav {
  candidateSeed: 1 | 2 | 3 | 4;
  patch: ArgCreateSynth;
  patchPath: string;
  patchBytes: Buffer;
  patchSha256: string;
}

/** Краткая подсказка по обязательным аргументам offline-инструмента. */
export const BLIND_TOURNAMENT_USAGE =
  'Usage: --original WAV --run DIR --slug SLUG ' +
  '--branch beam|width1 --out DIR --seed N --title TEXT ' +
  '--phase legacy|integral';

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
 * Считает SHA-256 исходных байтов, не нормализуя WAV или JSON.
 *
 * @param bytes - Содержимое файла
 * @returns Шестнадцатеричный SHA-256
 */
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Проверяет, что slug адресует ровно один каталог, а остальные scalar
 * options пригодны для воспроизводимого турнира.
 *
 * @param options - Нормализованные аргументы запуска
 * @throws Error при пустых полях, traversal или неподдерживаемом значении
 */
function validateOptions(options: BlindTournamentCliOptions): void {
  if (
    options.original.length === 0 ||
    options.run.length === 0 ||
    options.outDir.length === 0
  ) {
    throw new Error(
      `Paths must not be empty\n${BLIND_TOURNAMENT_USAGE}`,
    );
  }
  if (
    options.slug.length === 0 ||
    options.slug === '.' ||
    options.slug === '..' ||
    options.slug.includes('/') ||
    options.slug.includes('\\') ||
    options.slug.includes('\0')
  ) {
    throw new Error('--slug must be one non-empty path segment');
  }
  if (
    options.title.trim().length === 0 ||
    options.title.includes('\n') ||
    options.title.includes('\r')
  ) {
    throw new Error('--title must be one non-empty line');
  }
  if (!Number.isSafeInteger(options.seed)) {
    throw new Error('--seed must be a safe integer');
  }
  if (options.branch !== 'beam' && options.branch !== 'width1') {
    throw new Error('--branch must be beam or width1');
  }
  if (options.phase !== 'legacy' && options.phase !== 'integral') {
    throw new Error('--phase must be legacy or integral');
  }
}

/**
 * Разбирает строгие пары ключ/значение и требует все параметры турнира.
 *
 * @param args - Аргументы после пути к скрипту
 * @returns Аргументы с абсолютными путями
 * @throws Error при неизвестном, повторном или неполном аргументе
 */
export function parseBlindTournamentArgs(
  args: string[],
): BlindTournamentCliOptions {
  let original = '';
  let run = '';
  let slug = '';
  let branch: BlindTournamentBranch | undefined;
  let outDir = '';
  let seed: number | undefined;
  let title = '';
  let phase: PhaseModel | undefined;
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
    switch (key) {
      case '--original':
        original = value;
        break;
      case '--run':
        run = value;
        break;
      case '--slug':
        slug = value;
        break;
      case '--branch':
        if (value !== 'beam' && value !== 'width1') {
          throw new Error('--branch must be beam or width1');
        }
        branch = value;
        break;
      case '--out':
        outDir = value;
        break;
      case '--seed':
        if (value.trim().length === 0) {
          throw new Error('--seed must be a safe integer');
        }
        seed = Number(value);
        break;
      case '--title':
        title = value;
        break;
      case '--phase':
        if (value !== 'legacy' && value !== 'integral') {
          throw new Error('--phase must be legacy or integral');
        }
        phase = value;
        break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }
  if (
    original.length === 0 ||
    run.length === 0 ||
    slug.length === 0 ||
    branch === undefined ||
    outDir.length === 0 ||
    seed === undefined ||
    title.length === 0 ||
    phase === undefined
  ) {
    throw new Error(
      `Missing required argument\n${BLIND_TOURNAMENT_USAGE}`,
    );
  }
  const options: BlindTournamentCliOptions = {
    original: resolve(original),
    run: resolve(run),
    slug,
    branch,
    outDir: resolve(outDir),
    seed,
    title: title.trim(),
    phase,
  };
  validateOptions(options);
  return options;
}

/**
 * Отклоняет файл, symlink и непустой каталог. Пустой каталог разрешён,
 * но функция ничего в нём не удаляет и не перезаписывает.
 *
 * @param outDir - Путь будущего пакета
 * @returns Промис, который завершается после проверки
 * @throws Error если путь нельзя использовать как новый пакет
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
 * Читает mono16 PCM и сохраняет именно те байты, которые попадут в пару.
 *
 * @param path - Путь к WAV
 * @param label - Контекст ошибки без раскрытия ориентации в stdout
 * @returns PCM, sampleRate, исходные байты и SHA-256
 * @throws Error если файл отсутствует, повреждён или не mono16 PCM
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
 * Проверяет одинаковый sampleRate и точное число PCM-отсчётов.
 *
 * @param original - Эталонный WAV
 * @param candidate - Сохранённый candidate WAV
 * @throws Error если форматы или длины различаются
 */
function assertCompatibleWav(
  original: LoadedWav,
  candidate: LoadedCandidate,
): void {
  if (candidate.sampleRate !== original.sampleRate) {
    throw new Error(
      `seed-${candidate.candidateSeed}: sampleRate ` +
        `${candidate.sampleRate} != ${original.sampleRate}`,
    );
  }
  if (candidate.samples.length !== original.samples.length) {
    throw new Error(
      `seed-${candidate.candidateSeed}: length ` +
        `${candidate.samples.length} != ${original.samples.length}`,
    );
  }
}

/**
 * Загружает patch и result.wav строго из дерева одного candidate-сида,
 * затем повторно рендерит patch с точным числом отсчётов оригинала.
 *
 * @param options - Проверенные аргументы турнира
 * @param original - Уже проверенный original WAV
 * @param candidateSeed - Один из обязательных сидов 1–4
 * @returns Candidate с исходными байтами WAV/patch и их хэшами
 * @throws Error при отсутствии, повреждении или canonical mismatch
 */
async function loadCandidate(
  options: BlindTournamentCliOptions,
  original: LoadedWav,
  candidateSeed: 1 | 2 | 3 | 4,
): Promise<LoadedCandidate> {
  const directory = join(
    options.run,
    options.slug,
    `seed-${candidateSeed}`,
    options.branch,
  );
  const path = join(directory, 'result.wav');
  const patchPath = join(directory, 'patch.json');
  const candidateWav = await loadWav(path, `seed-${candidateSeed}`);
  let patchBytes: Buffer;
  let patch: ArgCreateSynth;
  try {
    patchBytes = await readFile(patchPath);
    patch = JSON.parse(patchBytes.toString('utf8')) as ArgCreateSynth;
  } catch (error) {
    throw new Error(
      `seed-${candidateSeed} patch.json: ${errorMessage(error)}`,
    );
  }
  const candidate: LoadedCandidate = {
    ...candidateWav,
    candidateSeed,
    patch,
    patchPath,
    patchBytes,
    patchSha256: sha256(patchBytes),
  };
  assertCompatibleWav(original, candidate);
  try {
    assertPatchMatchesWav(
      candidate.patch,
      candidate.samples,
      options.phase,
      candidate.sampleRate,
      original.samples.length,
    );
  } catch (error) {
    throw new Error(
      `seed-${candidateSeed} canonical: ${errorMessage(error)}`,
    );
  }
  return candidate;
}

/**
 * Формирует секретный mapping только в памяти после всех входных проверок.
 *
 * @param options - Проверенные аргументы
 * @param plan - Детерминированные стороны A/B
 * @param original - Эталонный WAV
 * @param candidates - Четыре canonical candidate в порядке плана
 * @returns JSON-совместимый объект с путями, ориентациями и SHA-256
 */
function buildMapping(arg: {
  options: BlindTournamentCliOptions;
  plan: BlindTournamentPairPlan[];
  original: LoadedWav;
  candidates: LoadedCandidate[];
}): BlindTournamentMapping {
  const source = {
    path: arg.original.path,
    sha256: arg.original.sha256,
  };
  const pairs = arg.plan.map((pairPlan, index) => {
    const candidate = arg.candidates[index];
    if (candidate === undefined) {
      throw new Error(`Нет candidate для ${pairPlan.id}`);
    }
    const roles: Record<'A' | 'B', BlindPairRole> = {
      A: pairPlan.a,
      B: pairPlan.b,
    };
    const makeSide = (side: 'A' | 'B'): BlindMappingSide => {
      const role = roles[side];
      const wav = role === 'original' ? arg.original : candidate;
      return {
        path: join(pairPlan.id, `${side}.wav`),
        role,
        sourcePath: wav.path,
        sha256: wav.sha256,
      };
    };
    return {
      id: pairPlan.id,
      candidateSeed: pairPlan.candidateSeed,
      orientation:
        pairPlan.a === 'original'
          ? ('source-a-candidate-b' as const)
          : ('candidate-a-source-b' as const),
      candidate: {
        path: candidate.path,
        sha256: candidate.sha256,
        patchPath: candidate.patchPath,
        patchSha256: candidate.patchSha256,
      },
      files: {
        A: makeSide('A'),
        B: makeSide('B'),
      },
    };
  });
  return {
    version: 1,
    title: arg.options.title,
    seed: arg.options.seed,
    slug: arg.options.slug,
    branch: arg.options.branch,
    phase: arg.options.phase,
    source,
    pairs,
  };
}

/**
 * Атомарно пишет байты или текст внутри временного пакета. Целевой файл
 * появляется только после полной записи временного sibling-файла.
 *
 * @param path - Итоговый путь внутри staging
 * @param data - Исходные байты либо текст
 * @returns Промис завершения rename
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
 * Строит все пары и mapping в staging, затем атомарно публикует каталог.
 *
 * @param options - Проверенные аргументы
 * @param plan - План A/B без файловых операций
 * @param original - Проверенный original
 * @param candidates - Четыре проверенных candidate
 * @param mapping - Секретные метаданные для записи последним файлом
 * @returns Публичную сводку без ориентаций
 * @throws Error при сбое записи или если out стал непустым
 */
async function publishPackage(arg: {
  options: BlindTournamentCliOptions;
  plan: BlindTournamentPairPlan[];
  original: LoadedWav;
  candidates: LoadedCandidate[];
  mapping: BlindTournamentMapping;
}): Promise<PreparedBlindTournament> {
  const parent = dirname(arg.options.outDir);
  await mkdir(parent, { recursive: true });
  const prefix = basename(arg.options.outDir) || 'blind-tournament';
  const staging = await mkdtemp(
    join(parent, `.${prefix}.incomplete-`),
  );
  try {
    for (const [index, pairPlan] of arg.plan.entries()) {
      const candidate = arg.candidates[index];
      if (candidate === undefined) {
        throw new Error(`Нет candidate для ${pairPlan.id}`);
      }
      const pairDir = join(staging, pairPlan.id);
      await mkdir(pairDir);
      const a = pairPlan.a === 'original' ? arg.original : candidate;
      const b = pairPlan.b === 'original' ? arg.original : candidate;
      await writeAtomic(join(pairDir, 'A.wav'), a.bytes);
      await writeAtomic(join(pairDir, 'B.wav'), b.bytes);
    }
    await writeAtomic(
      join(staging, 'README.md'),
      renderBlindTournamentReadme(arg.options.title),
    );
    await writeAtomic(
      join(staging, 'mapping.json'),
      `${JSON.stringify(arg.mapping, null, 2)}\n`,
    );
    await assertOutputAvailable(arg.options.outDir);
    await rename(staging, arg.options.outDir);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => {
      // Сохраняем первичную ошибку; staging явно помечен incomplete.
    });
    throw error;
  }
  return { outDir: arg.options.outDir, pairCount: arg.plan.length };
}

/**
 * Проверяет все входы до первой записи и готовит ровно четыре слепые пары.
 * Пакет не содержит ресинтезированных WAV: копируются исходные байты.
 *
 * @param options - Полные аргументы турнира
 * @returns Путь и число пар без секретного плана
 * @throws Error при corrupt/missing/mismatch входе или занятом out
 */
export async function prepareBlindTournament(
  options: BlindTournamentCliOptions,
): Promise<PreparedBlindTournament> {
  const normalized: BlindTournamentCliOptions = {
    ...options,
    original: resolve(options.original),
    run: resolve(options.run),
    outDir: resolve(options.outDir),
    title: options.title.trim(),
  };
  validateOptions(normalized);
  const plan = createBlindTournamentPlan(normalized.seed);
  await assertOutputAvailable(normalized.outDir);
  const original = await loadWav(normalized.original, 'original');
  const candidates: LoadedCandidate[] = [];
  for (const pairPlan of plan) {
    candidates.push(
      await loadCandidate(
        normalized,
        original,
        pairPlan.candidateSeed,
      ),
    );
  }
  const mapping = buildMapping({
    options: normalized,
    plan,
    original,
    candidates,
  });
  return publishPackage({
    options: normalized,
    plan,
    original,
    candidates,
    mapping,
  });
}

/** Запускает CLI и печатает только путь и число пар, без mapping. */
async function main(): Promise<void> {
  const options = parseBlindTournamentArgs(process.argv.slice(2));
  const result = await prepareBlindTournament(options);
  console.log(
    `Слепой турнир готов: ${result.outDir}; пар: ${result.pairCount}`,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
