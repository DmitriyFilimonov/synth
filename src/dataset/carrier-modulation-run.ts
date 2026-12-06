/* eslint-disable no-console */
/**
 * Offline carrier-modulation screening поверх saved automatic onset beam.
 * Общий runner сохраняет canonical patch/WAV и metric gate; отдельный audit
 * проверяет stationary controls, modulation provenance и лимит восьми K1.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  runStructuralBeamScreening,
  type StructuralBeamCliOptions,
  type StructuralBeamRunDependencies,
  type StructuralBeamScreeningReport,
} from './structural-beam-run';
import {
  auditCarrierModulation,
  type CarrierModulationAudit,
  type CarrierModulationAuditInput,
} from './carrier-modulation-audit';
import { writeJsonAtomic } from './shared';

export const CARRIER_MODULATION_WORK_BUDGET = 20000000000;
export const CARRIER_MODULATION_EXACT_CANDIDATE_LIMIT = 8;

const USAGE =
  'Usage: carrier-modulation-run --source-base DIR ' +
  '--target-dataset DIR --slug SLUG --out DIR --seeds 1,2,3,4 ' +
  '--work-budget 20000000000 [--beam-width 4]';

/** Строгие параметры заранее зафиксированного real experiment. */
export interface CarrierModulationCliOptions {
  sourceBase: string;
  targetDataset: string;
  slug: string;
  outDir: string;
  seeds: number[];
  workBudget: typeof CARRIER_MODULATION_WORK_BUDGET;
  beamWidth: 4;
}

/** Читает число без пустой строки. */
function parseNumber(value: string, label: string): number {
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty`);
  }
  return Number(value);
}

/**
 * Разбирает CLI и отклоняет любые численные overrides эксперимента.
 *
 * @param args - Аргументы после имени исполняемого модуля
 * @returns Абсолютные пути и фиксированные W, width и сиды
 * @throws Error если аргумент неизвестен, неполон или меняет протокол
 */
export function parseCarrierModulationArgs(
  args: string[],
): CarrierModulationCliOptions {
  let workBudget: number | undefined;
  const options = {
    sourceBase: '',
    targetDataset: '',
    slug: '',
    outDir: '',
    seeds: [1, 2, 3, 4],
    beamWidth: 4,
  };
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (key === undefined || value === undefined) {
      throw new Error(`Missing value for ${key ?? 'argument'}`);
    }
    switch (key) {
      case '--source-base':
        options.sourceBase = resolve(value);
        break;
      case '--target-dataset':
        options.targetDataset = resolve(value);
        break;
      case '--slug':
        options.slug = value;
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
        workBudget = parseNumber(value, key);
        break;
      case '--beam-width':
        options.beamWidth = parseNumber(value, key);
        break;
      default:
        throw new Error(`Unknown argument: ${key}`);
    }
  }
  if (
    options.sourceBase.length === 0 ||
    options.targetDataset.length === 0 ||
    options.slug.length === 0 ||
    options.outDir.length === 0 ||
    workBudget === undefined
  ) {
    throw new Error(USAGE);
  }
  if (
    workBudget !== CARRIER_MODULATION_WORK_BUDGET ||
    options.beamWidth !== 4 ||
    options.seeds.length !== 4 ||
    new Set(options.seeds).size !== 4 ||
    options.seeds.some(
      (seed) => !Number.isSafeInteger(seed) || seed < 1,
    )
  ) {
    throw new Error(`Invalid carrier modulation options\n${USAGE}`);
  }
  return {
    ...options,
    workBudget: CARRIER_MODULATION_WORK_BUDGET,
    beamWidth: 4,
  };
}

/**
 * Возвращает revision только после проверки чистого code worktree.
 *
 * @returns SHA текущего HEAD
 * @throws Error если worktree содержит изменения или git завершился ошибкой
 */
function committedRevision(): string {
  const status = execFileSync(
    'git',
    ['status', '--porcelain', '--untracked-files=all'],
    { cwd: __dirname, encoding: 'utf8' },
  );
  if (status.trim().length > 0) {
    throw new Error(
      'Carrier real run requires a clean committed worktree',
    );
  }
  return execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: __dirname,
    encoding: 'utf8',
  }).trim();
}

/**
 * Читает history после runner; отсутствующий файл становится пустым audit.
 *
 * @param path - Путь к сохранённой compact history
 * @returns Разобранный JSON либо пустой массив при отсутствии файла
 * @throws Error при ошибке чтения или невалидном JSON
 */
function readHistory(path: string): unknown {
  return existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : [];
}

/**
 * Собирает фиксированные опции общего structural runner.
 *
 * @param cli - Проверенные пути и четыре сида carrier experiment
 * @returns Опции runner с независимой копией списка сидов
 * @remarks Фиксирует W, source candidate, beam width, глубину, K1 и пределы
 *   solver. Численные overrides нельзя передать через этот helper.
 */
function createCarrierScreeningOptions(
  cli: CarrierModulationCliOptions,
): StructuralBeamCliOptions {
  return {
    sourceBase: cli.sourceBase,
    targetDataset: cli.targetDataset,
    slug: cli.slug,
    outDir: cli.outDir,
    seeds: [...cli.seeds],
    workBudget: CARRIER_MODULATION_WORK_BUDGET,
    candidateSubdir: 'beam',
    beamWidth: 4,
    maxDepth: 1,
    maxGroupSize: 1,
    maxInner: 12,
    maxBacktracks: 16,
    mode: 'vp',
  };
}

/**
 * Настраивает только carrier strategy на фактически загруженном входе.
 *
 * @param base - Базовые настройки residual proposer от runner
 * @param context - Сид и проверенные patch, target PCM и usefulZone
 * @returns Настройки carrier proposer для независимых sessions обеих ветвей
 * @remarks Копирует фактическую usefulZone, отключает injections и очищает
 *   словарные окна и shape variants. Не меняет base или loaded входы.
 */
const configureCarrierProposer: NonNullable<
  StructuralBeamRunDependencies['configureProposer']
> = (base, context) => {
  console.log(
    `CARRIER_PROPOSER seed=${context.seed} ` +
      `usefulEnd=${context.usefulZone.end} maxCarriers=4`,
  );
  return {
    ...base,
    searchStrategy: 'carrier-modulation',
    usefulZone: { ...context.usefulZone },
    injectedCandidates: [],
    windows: [],
    shapeVariants: [],
    weakActiveSlotCount: 0,
  };
};

/**
 * Собирает canonical saved keys и histories обеих ветвей для audit.
 *
 * @param cli - Проверенные пути вывода и сиды эксперимента
 * @param report - Результат общего structural runner
 * @returns Вход provenance gate вместе со статусом базового metric gate
 * @throws Error при ошибке чтения history или невалидном JSON
 * @remarks Saved identity берётся из canonical report, а не из истории.
 *   Отсутствующий run или savedCandidate даёт null; отсутствующий history
 *   файл даёт пустой массив и не может подтвердить saved modulation.
 */
function collectCarrierAuditInput(
  cli: CarrierModulationCliOptions,
  report: StructuralBeamScreeningReport,
): CarrierModulationAuditInput {
  return {
    baseGatePass: report.gate.pass,
    baseGateWarnings: report.gate.warningCount,
    runs: cli.seeds.map((seed) => {
      const run = report.runs.find(
        (candidate) => candidate.seed === seed,
      );
      const seedDir = join(cli.outDir, cli.slug, `seed-${seed}`);
      return {
        seed,
        beam: {
          branch: 'beam',
          history: readHistory(join(seedDir, 'beam', 'history.json')),
          savedCandidateKey:
            run?.beam.savedCandidate?.candidateKey ?? null,
        },
        width1: {
          branch: 'width1',
          history: readHistory(
            join(seedDir, 'width1', 'history.json'),
          ),
          savedCandidateKey:
            run?.width1.savedCandidate?.candidateKey ?? null,
        },
      };
    }),
  };
}

/**
 * Атомарно сохраняет связь code revision, metric gate и provenance audit.
 *
 * @param arg - CLI, фактические опции runner, revision, report и audit
 * @returns Promise, который завершается после атомарной записи JSON
 * @throws Error если нельзя создать или опубликовать protocol
 * @remarks Пишет `carrier-modulation.json` в outDir и фиксирует отсутствие
 *   production-подключения и Q4 verdict. Не меняет report, patch или WAV.
 */
async function saveCarrierModulationProtocol(arg: {
  cli: CarrierModulationCliOptions;
  options: StructuralBeamCliOptions;
  codeRevision: string;
  report: StructuralBeamScreeningReport;
  audit: CarrierModulationAudit;
}): Promise<void> {
  await writeJsonAtomic(
    join(arg.cli.outDir, 'carrier-modulation.json'),
    {
      version: 1,
      experiment: 'carrier-modulation',
      codeRevision: arg.codeRevision,
      productionConnected: false,
      q4Pass: null,
      automaticCandidates: true,
      injectedCandidates: false,
      sourceCandidateSubdir: 'beam',
      maxCarriers: 4,
      exactCandidateLimit: CARRIER_MODULATION_EXACT_CANDIDATE_LIMIT,
      options: arg.options,
      baseGate: arg.report.gate,
      discoveryAudit: arg.audit,
    },
  );
}

/**
 * Печатает одну итоговую строку без изменения verdict.
 *
 * @param report - Численный gate и ошибки structural runner
 * @param audit - Provenance gate carrier modulation
 * @remarks Отсутствующие средние выводятся как null, а остальные метрики
 *   округляются только в тексте до шести знаков. Сохранённые результаты и
 *   статусы PASS/NO GO не пересчитываются.
 */
function logCarrierModulationSummary(
  report: StructuralBeamScreeningReport,
  audit: CarrierModulationAudit,
): void {
  const meanGlobal = report.gate.meanBeamGlobalDelta;
  const meanResidual =
    report.gate.meanBeamResidualRmsReductionPercent;
  console.log(
    `CARRIER_MODULATION completed=${report.gate.completedSeeds} ` +
      `improved=${report.gate.improvedBeamSeeds} ` +
      `meanGlobal=${meanGlobal === null ? 'null' : meanGlobal.toFixed(6)} ` +
      `meanResidual=${meanResidual === null ? 'null' : meanResidual.toFixed(6)} ` +
      `base=${report.gate.pass ? 'PASS' : 'NO_GO'} ` +
      `discovery=${audit.pass ? 'PASS' : 'NO_GO'} ` +
      `modulatedSaved=${audit.modulatedSavedBeamSeeds} ` +
      `warnings=${report.gate.warningCount} errors=${report.errors.length}`,
  );
}

/**
 * Связывает parsing, screening, audit, сохранение protocol и итоговый вывод.
 *
 * @returns Promise, который завершается после записи protocol и сводки
 * @throws Error при невалидных аргументах, грязном worktree, сбое runner
 *   или ошибке чтения и записи артефактов
 * @remarks Ошибки отдельных сидов задают `process.exitCode = 1`; NO GO сам
 *   по себе не подменяет canonical patch/WAV и не подключает production.
 */
async function main(): Promise<void> {
  const cli = parseCarrierModulationArgs(process.argv.slice(2));
  const codeRevision = committedRevision();
  const options = createCarrierScreeningOptions(cli);
  console.log(
    `CARRIER_START revision=${codeRevision} ` +
      `W=${cli.workBudget} source=${cli.sourceBase}`,
  );
  const report = await runStructuralBeamScreening(options, {
    configureProposer: configureCarrierProposer,
  });
  const audit = auditCarrierModulation(
    collectCarrierAuditInput(cli, report),
  );
  await saveCarrierModulationProtocol({
    cli,
    options,
    codeRevision,
    report,
    audit,
  });
  logCarrierModulationSummary(report, audit);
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
