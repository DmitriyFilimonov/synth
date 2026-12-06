/* eslint-disable no-console */
/**
 * Побочный sync-прогресс длинных offline runner'ов.
 *
 * Последний snapshot не является resume checkpoint: runner его не читает и
 * по-прежнему требует пустой output. Ошибки console или progress-файла не
 * попадают в поиск, warnings, errors и gate.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writeJsonAtomicSync } from './shared';

/** Metadata-only значение события; PCM и вложенные solver-объекты запрещены. */
export type RunnerProgressMetadataValue =
  string | number | boolean | null | readonly number[] | undefined;

/** Одно событие runner или native beam до добавления служебных полей. */
export interface RunnerProgressEvent {
  event: string;
  [field: string]: RunnerProgressMetadataValue;
}

/** Последнее состояние progress.json и содержимой одной console-строки. */
export type RunnerProgressSnapshot = RunnerProgressEvent & {
  version: 1;
  updatedAt: string;
};

/**
 * Атомарно сохраняет snapshot либо выполняет test-only подмену записи.
 *
 * @param path - Путь к файлу последнего состояния
 * @param snapshot - Metadata последнего события со служебными полями
 */
export type RunnerProgressWriter = (
  path: string,
  snapshot: RunnerProgressSnapshot,
) => void;

/**
 * Печатает один JSON event без возврата каретки.
 *
 * @param line - Сериализованный snapshot одной строкой
 */
export type RunnerProgressLogger = (line: string) => void;

/** Настройки reporter; writer/logger/now можно заменить в unit-тестах. */
export interface RunnerProgressReporterOptions {
  outDir: string;
  writer?: RunnerProgressWriter;
  logger?: RunnerProgressLogger;
  now?: () => string;
}

/**
 * Принимает события независимо от предыдущих ошибок побочного I/O.
 */
export interface RunnerProgressReporter {
  /**
   * Печатает событие и обновляет последний snapshot без остановки runner.
   *
   * @param event - Metadata события до добавления version и updatedAt
   */
  report: (event: RunnerProgressEvent) => void;
}

/**
 * Создаёт parent и делегирует sibling temp+rename общему atomic writer.
 *
 * @param path - Путь к progress.json
 * @param snapshot - Последнее metadata-only состояние runner
 * @returns Ничего; синхронно заменяет snapshot
 * @throws Error если не удалось создать каталог или записать JSON
 */
function writeProgressSnapshot(
  path: string,
  snapshot: RunnerProgressSnapshot,
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeJsonAtomicSync(path, snapshot);
}

/**
 * Создаёт безопасный reporter для `<outDir>/progress.json`.
 *
 * Каждый вызов независимо пробует напечатать одну JSON-строку и атомарно
 * заменить snapshot. Оба побочных канала изолированы: ошибка одного не
 * отменяет другой, а следующий вызов снова выполняет обе попытки.
 *
 * @param options - Output directory и необязательные test-only адаптеры
 * @returns Синхронный metadata-only reporter
 */
export function createRunnerProgressReporter(
  options: RunnerProgressReporterOptions,
): RunnerProgressReporter {
  const writer = options.writer ?? writeProgressSnapshot;
  const logger =
    options.logger ?? ((line: string): void => console.log(line));
  const now = options.now ?? ((): string => new Date().toISOString());
  const path = join(options.outDir, 'progress.json');
  return {
    report: (event): void => {
      let snapshot: RunnerProgressSnapshot;
      try {
        snapshot = {
          ...event,
          version: 1,
          updatedAt: now(),
          event: event.event,
        };
      } catch {
        return;
      }
      try {
        const line = JSON.stringify(snapshot);
        if (line !== undefined) {
          logger(line);
        }
      } catch {
        // Console остаётся побочным каналом и не останавливает runner.
      }
      try {
        writer(path, snapshot);
      } catch {
        // Progress-файл не является обязательным canonical артефактом.
      }
    },
  };
}
