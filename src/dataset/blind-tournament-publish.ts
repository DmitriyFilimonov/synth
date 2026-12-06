/* eslint-disable no-console */
/**
 * Восстанавливает опубликованный пакет слепых пар для onset-диагностики
 * без Docker API. Пакет отозван как Q5 и не проверяет качество сервиса
 * улучшения. Инструмент читает только ui-publication.json и восемь
 * публичных WAV, затем создаёт completed jobs и standalone HTML с
 * аудиоплеерами.
 *
 * npx tsx src/dataset/blind-tournament-publish.ts \
 *   --package datasets/water15-onset-discovery-blind \
 *   --jobs-dir /proc/1184/root/app/jobs \
 *   --web-dist /proc/1184/root/app/web/dist \
 *   --listen-name onset-water15.html --phase-model integral
 */
import { randomUUID } from 'node:crypto';
import {
  lstat,
  link,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { JobRecord } from '../api/services/job-store';
import { parseWav, type ReadWavResult } from '../read-wav';
import type { PhaseModel } from '../synth';

const PUBLICATION_FILE = 'ui-publication.json';
const PAIRS = ['pair-01', 'pair-02', 'pair-03', 'pair-04'] as const;
const SIDES = ['A', 'B'] as const;

/** Идентификатор одной из четырёх обязательных слепых пар. */
export type BlindPublicationPair = (typeof PAIRS)[number];

/** Публичная сторона пары; она не раскрывает роль WAV. */
export type BlindPublicationSide = (typeof SIDES)[number];

/** Запись одного WAV в общедоступном манифесте публикации. */
export interface BlindPublicationJob {
  id: string;
  pair: BlindPublicationPair;
  side: BlindPublicationSide;
  name: string;
}

/** Проверенная версия 1 общедоступного манифеста публикации. */
export interface BlindUiPublication {
  version: 1;
  publishedAt: string;
  jobs: BlindPublicationJob[];
}

/** Полные аргументы программного запуска восстановления. */
export interface BlindTournamentPublishOptions {
  packageDir: string;
  jobsDir: string;
  webDist: string;
  listenName: string;
  phaseModel: PhaseModel;
}

/** Сводка восстановления без содержимого секретного mapping. */
export interface BlindTournamentPublishResult {
  jobCount: number;
  createdFiles: number;
  unchangedFiles: number;
  htmlPath: string;
}

/** WAV и те же исходные байты, которые будут отданы через HTTP. */
interface LoadedPublicationWav {
  job: BlindPublicationJob;
  bytes: Buffer;
  wav: ReadWavResult;
}

/** Один проверяемый и потенциально создаваемый файл. */
interface PlannedOutput {
  path: string;
  bytes: Buffer;
  kind: 'job' | 'wav' | 'html';
  jsonValue?: unknown;
}

/** Результат проверки целевого файла до первой записи. */
interface CheckedOutput extends PlannedOutput {
  exists: boolean;
}

/** Временный sibling-файл, готовый к атомарному связыванию с целью. */
interface StagedOutput {
  output: CheckedOutput;
  temporaryPath: string;
}

/** Краткая подсказка по обязательным аргументам recovery CLI. */
export const BLIND_TOURNAMENT_PUBLISH_USAGE =
  'Usage: --package DIR --jobs-dir DIR --web-dist DIR ' +
  '--listen-name FILE.html --phase-model legacy|integral';

/**
 * Возвращает сообщение неизвестной ошибки без потери исходного текста.
 *
 * @param error - Значение, переданное в catch
 * @returns Текст для контекстной ошибки восстановления
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Проверяет, что значение является обычным объектом, а не массивом.
 *
 * @param value - Непроверенное значение из JSON
 * @returns Объект со string-ключами либо null
 */
function objectValue(value: unknown): Record<string, unknown> | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }
  return value as Record<string, unknown>;
}

/**
 * Проверяет обязательный идентификатор пары.
 *
 * @param value - Непроверенное значение из JSON
 * @returns True только для pair-01…pair-04
 */
function isPublicationPair(
  value: unknown,
): value is BlindPublicationPair {
  return (
    typeof value === 'string' &&
    (PAIRS as readonly string[]).includes(value)
  );
}

/**
 * Проверяет публичную сторону пары.
 *
 * @param value - Непроверенное значение из JSON
 * @returns True только для A или B
 */
function isPublicationSide(
  value: unknown,
): value is BlindPublicationSide {
  return value === 'A' || value === 'B';
}

/**
 * Требует один безопасный компонент пути для id job и имени HTML.
 *
 * @param value - Проверяемая строка
 * @param label - Имя поля в сообщении ошибки
 * @throws Error при пустом значении, traversal, разделителях или NUL
 */
function assertPathSegment(value: string, label: string): void {
  if (
    value.length === 0 ||
    value === '.' ||
    value === '..' ||
    value.includes('/') ||
    value.includes('\\') ||
    value.includes('\0') ||
    hasControlCharacters(value)
  ) {
    throw new Error(`${label} must be one non-empty path segment`);
  }
}

/**
 * Проверяет аргументы уже после разбора CLI или перед программным запуском.
 *
 * @param options - Аргументы восстановления
 * @throws Error при небезопасном HTML-имени или неверной модели фазы
 */
function validateOptions(
  options: BlindTournamentPublishOptions,
): void {
  if (
    options.packageDir.length === 0 ||
    options.jobsDir.length === 0 ||
    options.webDist.length === 0
  ) {
    throw new Error(
      `Paths must not be empty\n${BLIND_TOURNAMENT_PUBLISH_USAGE}`,
    );
  }
  assertPathSegment(options.listenName, '--listen-name');
  if (!options.listenName.endsWith('.html')) {
    throw new Error('--listen-name must end with .html');
  }
  if (
    options.phaseModel !== 'legacy' &&
    options.phaseModel !== 'integral'
  ) {
    throw new Error('--phase-model must be legacy or integral');
  }
}

/**
 * Разбирает строгие пары ключ/значение для offline recovery CLI.
 *
 * @param args - Аргументы после пути к скрипту
 * @returns Полные аргументы с абсолютными путями
 * @throws Error при неизвестном, повторном или неполном аргументе
 */
export function parseBlindTournamentPublishArgs(
  args: string[],
): BlindTournamentPublishOptions {
  let packageDir = '';
  let jobsDir = '';
  let webDist = '';
  let listenName = '';
  let phaseModel: PhaseModel | undefined;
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
      case '--package':
        packageDir = value;
        break;
      case '--jobs-dir':
        jobsDir = value;
        break;
      case '--web-dist':
        webDist = value;
        break;
      case '--listen-name':
        listenName = value;
        break;
      case '--phase-model':
        if (value !== 'legacy' && value !== 'integral') {
          throw new Error('--phase-model must be legacy or integral');
        }
        phaseModel = value;
        break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }
  if (
    packageDir.length === 0 ||
    jobsDir.length === 0 ||
    webDist.length === 0 ||
    listenName.length === 0 ||
    phaseModel === undefined
  ) {
    throw new Error(
      `Missing required argument\n${BLIND_TOURNAMENT_PUBLISH_USAGE}`,
    );
  }
  const options: BlindTournamentPublishOptions = {
    packageDir: resolve(packageDir),
    jobsDir: resolve(jobsDir),
    webDist: resolve(webDist),
    listenName,
    phaseModel,
  };
  validateOptions(options);
  return options;
}

/**
 * Проверяет управляющие символы без no-control-regex в литерале RegExp.
 *
 * @param value - Строка из общедоступного манифеста
 * @returns True для C0-control и DEL, которые ломают HTTP-заголовки
 */
function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Проверяет и нормализует манифест публикации без файловых операций.
 * Порядок результата всегда pair-01…pair-04, внутри пары — A затем B.
 *
 * @param value - Непроверенное содержимое ui-publication.json
 * @returns Ровно восемь уникальных записей с безопасными id
 * @throws Error при неверной версии, дате, составе пар или дубликатах
 */
export function parseBlindUiPublication(
  value: unknown,
): BlindUiPublication {
  const root = objectValue(value);
  if (root === null || root.version !== 1) {
    throw new Error('ui-publication.json must have version 1');
  }
  if (
    typeof root.publishedAt !== 'string' ||
    !Number.isFinite(Date.parse(root.publishedAt)) ||
    new Date(root.publishedAt).toISOString() !== root.publishedAt
  ) {
    throw new Error('publishedAt must be a canonical ISO timestamp');
  }
  if (!Array.isArray(root.jobs) || root.jobs.length !== 8) {
    throw new Error(
      'ui-publication.json must contain exactly 8 jobs',
    );
  }
  const jobs: BlindPublicationJob[] = [];
  const pairSides = new Set<string>();
  const ids = new Set<string>();
  for (const [index, item] of root.jobs.entries()) {
    const record = objectValue(item);
    if (record === null) {
      throw new Error(`jobs[${index}] must be an object`);
    }
    if (!isPublicationPair(record.pair)) {
      throw new Error(`jobs[${index}].pair is invalid`);
    }
    if (!isPublicationSide(record.side)) {
      throw new Error(`jobs[${index}].side must be A or B`);
    }
    if (typeof record.id !== 'string') {
      throw new Error(`jobs[${index}].id must be a string`);
    }
    assertPathSegment(record.id, `jobs[${index}].id`);
    if (ids.has(record.id)) {
      throw new Error(`Duplicate job id: ${record.id}`);
    }
    ids.add(record.id);
    if (
      typeof record.name !== 'string' ||
      record.name.trim().length === 0 ||
      hasControlCharacters(record.name)
    ) {
      throw new Error(
        `jobs[${index}].name must be a non-empty single line`,
      );
    }
    const pairSide = `${record.pair}/${record.side}`;
    if (pairSides.has(pairSide)) {
      throw new Error(`Duplicate publication entry: ${pairSide}`);
    }
    pairSides.add(pairSide);
    jobs.push({
      id: record.id,
      pair: record.pair,
      side: record.side,
      name: record.name,
    });
  }
  for (const pair of PAIRS) {
    for (const side of SIDES) {
      if (!pairSides.has(`${pair}/${side}`)) {
        throw new Error(`Missing publication entry: ${pair}/${side}`);
      }
    }
  }
  jobs.sort(
    (left, right) =>
      left.pair.localeCompare(right.pair) ||
      left.side.localeCompare(right.side),
  );
  return { version: 1, publishedAt: root.publishedAt, jobs };
}

/**
 * Строит completed JobRecord для диагностического WAV.
 * Старое имя публикации не переносится: пакет больше не называется Q5.
 * diagnosticOnly запрещает UI показывать служебный ноль как suppression.
 *
 * @param job - Публичная запись манифеста
 * @param wav - Метаданные того же Buffer, который станет result.wav
 * @param publishedAt - Общая дата создания и обновления
 * @param phaseModel - Модель фазы, сохраняемая в params
 * @returns JobRecord с null в bestVector и synthConfig
 */
export function createBlindPublicationJob(
  job: BlindPublicationJob,
  wav: ReadWavResult,
  publishedAt: string,
  phaseModel: PhaseModel,
): JobRecord {
  return {
    id: job.id,
    name: `Onset diagnostic water15 ${job.pair} — ${job.side}`,
    status: 'completed',
    progress: [],
    params: {
      numOscillators: 0,
      maxIterations: 0,
      phaseModel,
      diagnosticOnly: true,
    },
    inputFileName: '',
    resultFileName: `${job.id}_result.wav`,
    errorMessage: null,
    createdAt: publishedAt,
    updatedAt: publishedAt,
    suppressionPercent: 0,
    globalSuppressionPercent: null,
    targetInfo: {
      sampleRate: wav.sampleRate,
      numSamples: wav.samples.length,
      bitsPerSample: wav.bitsPerSample,
      numChannels: wav.numChannels,
    },
    bestVector: null,
    synthConfig: null,
  };
}

/**
 * Строит standalone HTML без mapping, ориентаций и численных метрик.
 * Имена job не выводятся: страница показывает только пару, сторону и audio.
 *
 * @param publication - Общедоступный манифест version 1
 * @returns Полный HTML-документ со встроенными стилями
 * @throws Error если манифест не проходит ту же строгую проверку
 */
export function renderBlindPublicationHtml(
  publication: BlindUiPublication,
): string {
  const normalized = parseBlindUiPublication(publication);
  const lines = [
    '<!doctype html>',
    '<html lang="ru">',
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    '    <title>Water15 onset — диагностические пары</title>',
    '    <style>',
    '      :root { color-scheme: dark; font-family: Inter, system-ui, sans-serif; }',
    '      body { max-width: 780px; margin: 32px auto; padding: 0 18px; background: #121212; color: #eee; }',
    '      h1 { font-size: 24px; } h2 { font-size: 18px; margin-top: 28px; }',
    '      p { color: #bbb; line-height: 1.5; }',
    '      .pair { padding: 16px; margin: 14px 0; background: #1e1e1e; border: 1px solid #333; border-radius: 6px; }',
    '      .side { margin: 12px 0; } .side b { color: #e67e22; }',
    '      audio { display: block; width: 100%; margin-top: 6px; }',
    '      a { color: #f0a35e; }',
    '    </style>',
    '  </head>',
    '  <body>',
    '    <h1>Water15 onset — четыре диагностические пары</h1>',
    '    <p>',
    '      Пакет сохранён только для диагностики onset. Он сравнивает исходник',
    '      с результатом реверс-синтеза и не проверяет улучшение плохой бочки.',
    '      Голосование Q5 отозвано; выбирать лучший вариант не требуется.',
    '      Роли исходника и кандидата здесь по-прежнему скрыты.',
    '    </p>',
  ];
  for (const pair of PAIRS) {
    lines.push(
      `    <section class="pair" id="${pair}"><h2>Пара ${pair.slice(-2)}</h2>`,
    );
    for (const side of SIDES) {
      const job = normalized.jobs.find(
        (candidate) =>
          candidate.pair === pair && candidate.side === side,
      );
      if (job === undefined) {
        throw new Error(`Missing publication entry: ${pair}/${side}`);
      }
      const source = `/api/match/jobs/${encodeURIComponent(job.id)}/download`;
      lines.push(
        `      <div class="side"><b>${side}</b><audio controls preload="none" src="${source}"></audio></div>`,
      );
    }
    lines.push('    </section>');
  }
  lines.push(
    '    <p>Плееры A/B оставлены для технического сравнения. Эта страница не выставляет Q4 или Q5.</p>',
    '  </body>',
    '</html>',
    '',
  );
  return lines.join('\n');
}

/**
 * Читает один публичный WAV один раз и разбирает именно прочитанный Buffer.
 *
 * @param packageDir - Корень уже созданного слепого пакета
 * @param job - Запись пары и стороны
 * @returns Исходные байты и метаданные mono16 PCM
 * @throws Error с парой и стороной, если WAV недоступен или повреждён
 */
async function loadPublicationWav(
  packageDir: string,
  job: BlindPublicationJob,
): Promise<LoadedPublicationWav> {
  const path = resolve(packageDir, job.pair, `${job.side}.wav`);
  try {
    const bytes = await readFile(path);
    const wav = parseWav(bytes);
    return { job, bytes, wav };
  } catch (error) {
    throw new Error(
      `${job.pair}/${job.side}.wav: ${errorMessage(error)}`,
    );
  }
}

/**
 * Отклоняет пакет, если его WAV различаются частотой дискретизации
 * или числом отсчётов.
 * parseWav уже гарантирует mono16 PCM; здесь сверяются все восемь файлов.
 *
 * @param loaded - Восемь прочитанных публичных WAV
 * @throws Error при пустом списке или несовместимых WAV
 */
function assertCompatiblePublicationWavs(
  loaded: LoadedPublicationWav[],
): void {
  const first = loaded[0];
  if (first === undefined) {
    throw new Error('Publication must contain at least one WAV');
  }
  for (const item of loaded.slice(1)) {
    if (
      item.wav.sampleRate !== first.wav.sampleRate ||
      item.wav.samples.length !== first.wav.samples.length
    ) {
      const firstName = `${first.job.pair}/${first.job.side}`;
      const itemName = `${item.job.pair}/${item.job.side}`;
      throw new Error(
        `Incompatible WAV dimensions: ${firstName} vs ${itemName}`,
      );
    }
  }
}

/**
 * Проверяет отсутствие коллизий между всеми семнадцатью output-путями.
 *
 * @param outputs - Запланированные job JSON, WAV и HTML
 * @throws Error если два выхода указывают на один файл
 */
function assertUniqueOutputPaths(outputs: PlannedOutput[]): void {
  const paths = new Set<string>();
  for (const output of outputs) {
    if (paths.has(output.path)) {
      throw new Error(`Output path collision: ${output.path}`);
    }
    paths.add(output.path);
  }
}

/**
 * Сравнивает существующий output с ожидаемым содержимым.
 * JSON сравнивается по значению, WAV и HTML — побайтово.
 *
 * @param output - Ожидаемый файл
 * @param actual - Прочитанные байты существующего файла
 * @returns True только для эквивалентного содержимого
 */
function outputMatches(
  output: PlannedOutput,
  actual: Buffer,
): boolean {
  if (output.kind !== 'job') {
    return actual.equals(output.bytes);
  }
  try {
    const parsed = JSON.parse(actual.toString('utf8')) as unknown;
    return isDeepStrictEqual(parsed, output.jsonValue);
  } catch {
    return false;
  }
}

/**
 * Проверяет один output, ничего не создавая и не изменяя.
 *
 * @param output - Запланированный файл
 * @returns Отметка об отсутствии либо эквивалентном существовании
 * @throws Error при conflict, symlink, каталоге или ошибке чтения
 */
async function checkOutput(
  output: PlannedOutput,
): Promise<CheckedOutput> {
  let stats;
  try {
    stats = await lstat(output.path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ...output, exists: false };
    }
    throw new Error(
      `Cannot inspect output ${output.path}: ${errorMessage(error)}`,
    );
  }
  if (!stats.isFile()) {
    throw new Error(`Output conflict: ${output.path}`);
  }
  let actual: Buffer;
  try {
    actual = await readFile(output.path);
  } catch (error) {
    throw new Error(
      `Cannot read output ${output.path}: ${errorMessage(error)}`,
    );
  }
  if (!outputMatches(output, actual)) {
    throw new Error(`Output conflict: ${output.path}`);
  }
  return { ...output, exists: true };
}

/**
 * Удаляет временные файлы и откатывает только созданные этим запуском цели.
 * Ошибки cleanup не заменяют первичную ошибку записи.
 *
 * @param staged - Все подготовленные временные файлы
 * @param committed - Цели, которые этот запуск успел создать
 * @returns Промис завершения best-effort cleanup
 */
async function cleanupWrites(
  staged: StagedOutput[],
  committed: CheckedOutput[],
): Promise<void> {
  await Promise.all(
    staged.map((item) =>
      rm(item.temporaryPath, { force: true }).catch(() => {
        // Сохраняем первичную ошибку; временный файл явно имеет .tmp suffix.
      }),
    ),
  );
  await Promise.all(
    committed.map((output) =>
      rm(output.path, { force: true }).catch(() => {
        // Откат не должен маскировать причину неудачной публикации.
      }),
    ),
  );
}

/**
 * Пишет все новые outputs сначала во временные sibling-файлы, затем
 * атомарно связывает их с целями. link не перезаписывает файл, который
 * появился после preflight. При ошибке откатывает только свои цели.
 *
 * @param pending - Только отсутствовавшие при preflight файлы
 * @returns Число созданных файлов
 * @throws Error после best-effort удаления частичных результатов
 */
async function writePendingOutputs(
  pending: CheckedOutput[],
): Promise<number> {
  const staged: StagedOutput[] = [];
  const committed: CheckedOutput[] = [];
  try {
    for (const output of pending) {
      const temporaryPath = `${output.path}.${process.pid}.${randomUUID()}.tmp`;
      staged.push({ output, temporaryPath });
      await writeFile(temporaryPath, output.bytes, { flag: 'wx' });
    }
    for (const item of staged) {
      await link(item.temporaryPath, item.output.path);
      committed.push(item.output);
      await rm(item.temporaryPath, { force: true });
    }
    return committed.length;
  } catch (error) {
    await cleanupWrites(staged, committed);
    throw error;
  }
}

/**
 * Читает и проверяет единственный разрешённый манифест публикации.
 *
 * @param packageDir - Корень диагностического пакета
 * @returns Проверенный манифест с восемью упорядоченными записями
 * @throws Error при недоступном или malformed ui-publication.json
 */
async function loadBlindUiPublication(
  packageDir: string,
): Promise<BlindUiPublication> {
  const publicationPath = resolve(packageDir, PUBLICATION_FILE);
  let value: unknown;
  try {
    const bytes = await readFile(publicationPath);
    value = JSON.parse(bytes.toString('utf8')) as unknown;
  } catch (error) {
    throw new Error(
      `Cannot read ui-publication.json: ${errorMessage(error)}`,
    );
  }
  return parseBlindUiPublication(value);
}

/**
 * Строит полный план файлов, не обращаясь к файловой системе.
 * WAV предшествует completed job, а HTML публикуется последним.
 *
 * @param options - Нормализованные пути восстановления
 * @param publication - Проверенный публичный манифест
 * @param loaded - Восемь WAV и их исходные байты
 * @returns Уникальные output-пути и ожидаемое содержимое
 * @throws Error при коллизии путей или невалидном манифесте
 */
function planPublicationOutputs(
  options: BlindTournamentPublishOptions,
  publication: BlindUiPublication,
  loaded: LoadedPublicationWav[],
): { outputs: PlannedOutput[]; htmlPath: string } {
  const outputs: PlannedOutput[] = [];
  for (const item of loaded) {
    const record = createBlindPublicationJob(
      item.job,
      item.wav,
      publication.publishedAt,
      options.phaseModel,
    );
    outputs.push(
      {
        path: resolve(options.jobsDir, `${item.job.id}_result.wav`),
        bytes: item.bytes,
        kind: 'wav',
      },
      {
        path: resolve(options.jobsDir, `${item.job.id}.json`),
        bytes: Buffer.from(`${JSON.stringify(record, null, 2)}\n`),
        kind: 'job',
        jsonValue: record,
      },
    );
  }
  const htmlPath = resolve(options.webDist, options.listenName);
  outputs.push({
    path: htmlPath,
    bytes: Buffer.from(renderBlindPublicationHtml(publication)),
    kind: 'html',
  });
  assertUniqueOutputPaths(outputs);
  return { outputs, htmlPath };
}

/**
 * Восстанавливает восемь completed jobs и HTML для onset-диагностики.
 * Все входы и существующие outputs проверяются до mkdir или первой записи.
 * Повторный запуск оставляет эквивалентные файлы нетронутыми.
 *
 * @param options - Полные аргументы восстановления
 * @returns Число jobs, созданных и уже существовавших файлов, путь HTML
 * @throws Error при malformed package, конфликте или неудачной записи
 * @remarks Пакет отозван как Q5; функция не выставляет вердикт качества.
 */
export async function publishBlindTournament(
  options: BlindTournamentPublishOptions,
): Promise<BlindTournamentPublishResult> {
  const normalized: BlindTournamentPublishOptions = {
    ...options,
    packageDir: resolve(options.packageDir),
    jobsDir: resolve(options.jobsDir),
    webDist: resolve(options.webDist),
  };
  validateOptions(normalized);
  const publication = await loadBlindUiPublication(
    normalized.packageDir,
  );
  const loaded = await Promise.all(
    publication.jobs.map((job) =>
      loadPublicationWav(normalized.packageDir, job),
    ),
  );
  assertCompatiblePublicationWavs(loaded);
  const { outputs, htmlPath } = planPublicationOutputs(
    normalized,
    publication,
    loaded,
  );
  const checked: CheckedOutput[] = [];
  for (const output of outputs) {
    checked.push(await checkOutput(output));
  }
  const unchangedFiles = checked.filter(
    (output) => output.exists,
  ).length;
  const pending = checked.filter((output) => !output.exists);
  if (pending.length === 0) {
    return {
      jobCount: publication.jobs.length,
      createdFiles: 0,
      unchangedFiles,
      htmlPath,
    };
  }
  await mkdir(normalized.jobsDir, { recursive: true });
  await mkdir(normalized.webDist, { recursive: true });
  const createdFiles = await writePendingOutputs(pending);
  return {
    jobCount: publication.jobs.length,
    createdFiles,
    unchangedFiles,
    htmlPath,
  };
}

/** Запускает CLI и печатает только публичную сводку восстановления. */
async function main(): Promise<void> {
  const options = parseBlindTournamentPublishArgs(
    process.argv.slice(2),
  );
  const result = await publishBlindTournament(options);
  console.log(
    `Blind diagnostic recovery: ${result.htmlPath}; jobs: ${result.jobCount}; ` +
      `created: ${result.createdFiles}; unchanged: ${result.unchangedFiles}`,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(errorMessage(error));
    process.exitCode = 1;
  });
}
