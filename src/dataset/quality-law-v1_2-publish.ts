import {
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  rmdirSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';

interface PendingFile {
  relativePath: string;
}

/**
 * Рекурсивно собирает обычные файлы staging и отклоняет ссылки
 * и специальные объекты.
 *
 * @param root - Корень staging
 * @param relativeDir - Обрабатываемый каталог относительно root
 * @returns Файлы с путями относительно root
 * @throws Error если объект не является обычным файлом или
 *   каталогом либо файловая операция завершилась ошибкой
 * @remarks Пропускает `report.json`: публикация добавляет его
 *   последним отдельным шагом.
 */
function collectFiles(
  root: string,
  relativeDir = '.',
): PendingFile[] {
  const absoluteDir = join(root, relativeDir);
  const entries = readdirSync(absoluteDir, {
    withFileTypes: true,
  }).sort((a, b) => a.name.localeCompare(b.name));
  const files: PendingFile[] = [];
  for (const entry of entries) {
    if (relativeDir === '.' && entry.name === 'report.json') {
      continue;
    }
    const relativePath = join(relativeDir, entry.name);
    const source = join(root, relativePath);
    if (entry.isDirectory()) {
      files.push(...collectFiles(root, relativePath));
      continue;
    }
    if (!entry.isFile() || lstatSync(source).isSymbolicLink()) {
      throw new Error(`Unexpected staging entry: ${relativePath}`);
    }
    files.push({ relativePath });
  }
  return files;
}

/**
 * Создаёт недостающие каталоги и запоминает только созданные
 * текущей публикацией.
 *
 * @param outputRoot - Корень нового output
 * @param destination - Каталог, который должен существовать
 * @param createdDirectories - Журнал созданных каталогов для отката
 * @returns Ничего
 * @throws Error при ошибке проверки или создания каталога
 * @remarks Уже существующие каталоги не попадают в журнал и не
 *   удаляются при откате.
 */
function ensureDirectory(
  outputRoot: string,
  destination: string,
  createdDirectories: string[],
): void {
  const rest = relative(outputRoot, destination);
  if (rest === '') {
    return;
  }
  let current = outputRoot;
  for (const segment of rest.split('/')) {
    current = join(current, segment);
    if (lstatSync(current, { throwIfNoEntry: false }) !== undefined) {
      continue;
    }
    mkdirSync(current);
    createdDirectories.push(current);
  }
}

/**
 * Создаёт hard link одного staging-файла в новом output.
 *
 * @param sourceRoot - Корень staging
 * @param outputRoot - Корень нового output
 * @param file - Относительный путь публикуемого файла
 * @param linked - Журнал созданных ссылок для отката
 * @param createdDirectories - Журнал созданных каталогов для отката
 * @returns Ничего
 * @throws Error если создать родительский каталог или hard link не
 *   удалось, в том числе потому что путь назначения уже существует
 * @remarks Добавляет путь в `linked` только после успешного
 *   `linkSync`.
 */
function publishFile(
  sourceRoot: string,
  outputRoot: string,
  file: PendingFile,
  linked: string[],
  createdDirectories: string[],
): void {
  const source = join(sourceRoot, file.relativePath);
  const destination = join(outputRoot, file.relativePath);
  ensureDirectory(
    outputRoot,
    dirname(destination),
    createdDirectories,
  );
  linkSync(source, destination);
  linked.push(destination);
}

/**
 * Удаляет только hard links, созданные текущей публикацией.
 *
 * @param linked - Пути созданных ссылок
 * @returns Ничего
 * @throws Error если удаление ссылки завершилось ошибкой
 * @remarks Удаляет ссылки в обратном порядке; чужие файлы не
 *   затрагиваются.
 */
function cleanupPublishedFiles(linked: readonly string[]): void {
  for (const path of [...linked].reverse()) {
    rmSync(path, { force: true });
  }
}

/**
 * Публикует staging в новый каталог через hard links без замены
 * существующих файлов.
 *
 * @param staging - Каталог с подготовленными артефактами
 * @param outDir - Новый каталог результата; он не должен существовать
 * @param beforeCreate - Callback перед созданием output; нужен для
 *   fault-injection в тестах
 * @returns Число созданных ссылок, включая `report.json`
 * @throws Error если output уже существует, staging содержит
 *   неподдерживаемый объект либо callback или файловая операция
 *   завершились ошибкой
 * @remarks Сначала связывает обычные файлы, а `report.json` —
 *   последним. При ошибке удаляет только свои ссылки и пустые
 *   каталоги, сохраняя файлы других процессов.
 */
export function publishQualityLawV12Directory(
  staging: string,
  outDir: string,
  beforeCreate: () => void = () => {},
): { filesLinked: number } {
  beforeCreate();
  mkdirSync(outDir);
  const linked: string[] = [];
  const createdDirectories: string[] = [];
  try {
    const files = collectFiles(staging).sort((a, b) =>
      a.relativePath.localeCompare(b.relativePath),
    );
    for (const file of files) {
      publishFile(staging, outDir, file, linked, createdDirectories);
    }
    const report = join(staging, 'report.json');
    const reportDestination = join(outDir, 'report.json');
    linkSync(report, reportDestination);
    linked.push(reportDestination);
    return { filesLinked: linked.length };
  } catch (error) {
    cleanupPublishedFiles(linked);
    for (const directory of [...createdDirectories].reverse()) {
      try {
        rmdirSync(directory);
      } catch {
        // Каталог мог получить файлы другого процесса; их сохраняем.
      }
    }
    try {
      rmdirSync(outDir);
    } catch {
      // Каталог может содержать файлы другого процесса; их не удаляем.
    }
    throw error;
  }
}
