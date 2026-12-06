/* eslint-disable no-console */
/**
 * Root-only replay сохранённых residual-onset-oracle candidates через
 * текущий native joint-K solver. Automatic FFT proposals отключены, поэтому
 * каждая ветвь оценивает ровно paired zero и delayed K1/K2.
 *
 * npx tsx src/dataset/structural-onset-replay-run.ts \
 *   --dataset datasets/reference-integral \
 *   --report datasets/residual-onset-oracle-bog400/report.json \
 *   --out datasets/structural-onset-replay-bog-v1 \
 *   --seeds 1,2,3,4 --work-budget 20000000000
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  runStructuralBeamScreening,
  type StructuralBeamCliOptions,
} from './structural-beam-run';
import { writeJsonAtomic } from './shared';
import {
  parseResidualOnsetReplayReport,
  residualOnsetReplayForSeed,
  type ResidualOnsetReplaySeed,
} from './structural-onset-replay';

const USAGE =
  'Usage: structural-onset-replay-run --dataset DIR --report FILE ' +
  '--out DIR --seeds 1,2,3,4 --work-budget N [--beam-width 4]';

interface OnsetReplayCliOptions {
  dataset: string;
  reportPath: string;
  outDir: string;
  seeds: number[];
  workBudget: number;
  beamWidth: number;
}

interface OnsetReplayProtocol {
  version: 1;
  experiment: 'structural-onset-replay';
  sourceReport: string;
  sourceReportSha256: string;
  datasetManifest: string;
  datasetManifestSha256: string;
  automaticCandidates: false;
  exactCandidatesPerBranchPerSeed: 2;
  options: StructuralBeamCliOptions;
  entries: ResidualOnsetReplaySeed[];
}

interface PreparedOnsetReplay {
  options: StructuralBeamCliOptions;
  protocol: OnsetReplayProtocol;
  entries: ResidualOnsetReplaySeed[];
}

/** Читает строгое число и отклоняет пустую строку. */
function parseNumber(value: string, label: string): number {
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty`);
  }
  return Number(value);
}

/**
 * Разбирает аргументы root-only replay и проверяет их диапазоны.
 *
 * @param args - Аргументы после имени CLI
 * @returns Абсолютные пути, сиды и числовые пределы запуска
 * @throws Error если аргумент неизвестен или неполон, обязательный
 *   путь не задан, сид повторяется либо числовой предел неверен
 * @remarks Глубину, размер группы и пределы solver фиксирует
 *   `prepareOnsetReplay`; переопределить их через CLI нельзя.
 */
export function parseStructuralOnsetReplayArgs(
  args: string[],
): OnsetReplayCliOptions {
  const options: Omit<OnsetReplayCliOptions, 'workBudget'> & {
    workBudget?: number;
  } = {
    dataset: '',
    reportPath: '',
    outDir: '',
    seeds: [1, 2, 3, 4],
    beamWidth: 4,
    workBudget: undefined,
  };
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`Missing value for ${key ?? 'argument'}`);
    }
    switch (key) {
      case '--dataset':
        options.dataset = resolve(value);
        break;
      case '--report':
        options.reportPath = resolve(value);
        break;
      case '--out':
        options.outDir = resolve(value);
        break;
      case '--seeds':
        options.seeds = value
          .split(',')
          .map((seed) => parseNumber(seed.trim(), '--seeds'));
        break;
      case '--work-budget':
        options.workBudget = parseNumber(value, key);
        break;
      case '--beam-width':
        options.beamWidth = parseNumber(value, key);
        break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }
  if (
    options.dataset.length === 0 ||
    options.reportPath.length === 0 ||
    options.outDir.length === 0 ||
    options.workBudget === undefined
  ) {
    throw new Error(USAGE);
  }
  if (
    !Number.isSafeInteger(options.workBudget) ||
    options.workBudget < 0 ||
    !Number.isSafeInteger(options.beamWidth) ||
    options.beamWidth < 1 ||
    options.seeds.length === 0 ||
    options.seeds.some(
      (seed) => !Number.isSafeInteger(seed) || seed < 1,
    ) ||
    new Set(options.seeds).size !== options.seeds.length
  ) {
    throw new Error(`Invalid onset replay options\n${USAGE}`);
  }
  return options as OnsetReplayCliOptions;
}

/** Возвращает SHA-256 файла для протокола exact replay. */
function fileSha256(path: string): string {
  return createHash('sha256')
    .update(readFileSync(path))
    .digest('hex');
}

/** Проверяет, что все selected candidates относятся к одному таргету. */
function selectReplayEntries(
  entries: readonly ResidualOnsetReplaySeed[],
  seeds: readonly number[],
): ResidualOnsetReplaySeed[] {
  const selected = seeds.map((seed) => {
    const entry = entries.find(
      (candidate) => candidate.seed === seed,
    );
    if (entry === undefined) {
      throw new Error(
        `Missing onset replay candidate for seed ${seed}`,
      );
    }
    return entry;
  });
  if (new Set(selected.map((entry) => entry.slug)).size !== 1) {
    throw new Error(
      'Selected onset replay seeds must share one slug',
    );
  }
  return selected;
}

/**
 * Читает exact replay и собирает фиксированные настройки runner.
 *
 * @param cli - Проверенные аргументы replay
 * @returns Выбранные proposals, настройки runner и protocol с SHA-256
 *   исходного отчёта и manifest
 * @throws Error если JSON повреждён, выбранный сид отсутствует, slug
 *   различаются либо phaseModel отчёта не совпадает с датасетом
 * @remarks Функция только читает входы и не создаёт output. Она фиксирует
 *   root-only поиск с K1/K2. `main` отключает automatic candidates и
 *   вызывает runner, который проверяет безопасность output до любой
 *   записи. `main` сохраняет protocol только после возврата runner,
 *   поэтому отказ output guard не оставляет новый protocol и не меняет
 *   исходный отчёт.
 */
function prepareOnsetReplay(
  cli: OnsetReplayCliOptions,
): PreparedOnsetReplay {
  const sourceReport: unknown = JSON.parse(
    readFileSync(cli.reportPath, 'utf8'),
  );
  const entries = selectReplayEntries(
    parseResidualOnsetReplayReport(sourceReport),
    cli.seeds,
  );
  const slug = entries[0]?.slug;
  if (slug === undefined) {
    throw new Error('No onset replay entries selected');
  }
  const manifestPath = join(cli.dataset, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    phaseModel?: string;
  };
  const reportPhase = (sourceReport as { phaseModel?: unknown })
    .phaseModel;
  if (reportPhase !== (manifest.phaseModel ?? 'legacy')) {
    throw new Error(
      `Onset report phase ${String(reportPhase)} does not match dataset`,
    );
  }
  const options: StructuralBeamCliOptions = {
    sourceBase: cli.dataset,
    targetDataset: cli.dataset,
    slug,
    outDir: cli.outDir,
    seeds: [...cli.seeds],
    workBudget: cli.workBudget,
    candidateSubdir: '.',
    beamWidth: cli.beamWidth,
    maxDepth: 1,
    maxGroupSize: 2,
    maxInner: 12,
    maxBacktracks: 16,
    mode: 'vp',
  };
  return {
    options,
    entries,
    protocol: {
      version: 1,
      experiment: 'structural-onset-replay',
      sourceReport: cli.reportPath,
      sourceReportSha256: fileSha256(cli.reportPath),
      datasetManifest: manifestPath,
      datasetManifestSha256: fileSha256(manifestPath),
      automaticCandidates: false,
      exactCandidatesPerBranchPerSeed: 2,
      options,
      entries,
    },
  };
}

/** Запускает paired replay и пишет protocol только после output guards. */
async function main(): Promise<void> {
  const cli = parseStructuralOnsetReplayArgs(process.argv.slice(2));
  const prepared = prepareOnsetReplay(cli);
  const report = await runStructuralBeamScreening(prepared.options, {
    configureProposer: (base, context) => ({
      ...base,
      usefulZone: { start: 0, end: base.target.length },
      windows: [],
      shapeVariants: [],
      weakActiveSlotCount: 0,
      injectedCandidates: residualOnsetReplayForSeed(
        prepared.entries,
        context.seed,
      ),
    }),
  });
  await writeJsonAtomic(join(cli.outDir, 'onset-replay.json'), {
    ...prepared.protocol,
    finished: report.finished,
    gate: report.gate,
  });
  const meanGlobal = report.gate.meanBeamGlobalDelta;
  const meanResidual =
    report.gate.meanBeamResidualRmsReductionPercent;
  console.log(
    `ONSET_REPLAY completed=${report.gate.completedSeeds} ` +
      `improved=${report.gate.improvedBeamSeeds} ` +
      `meanGlobal=${meanGlobal === null ? 'null' : meanGlobal.toFixed(6)} ` +
      `meanResidual=${meanResidual === null ? 'null' : meanResidual.toFixed(6)} ` +
      `gate=${report.gate.pass ? 'PASS' : 'NO_GO'} errors=${report.errors.length}`,
  );
  if (report.errors.length > 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
