/* eslint-disable no-console */
/**
 * Automatic root-only late-onset discovery без injected candidates.
 * Прежний structural gate дополняется paired-history и provenance audit.
 */
import { readFileSync, existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { computeUsefulZone } from '../optimize/evaluate';
import { readWav } from '../read-wav';
import type { ArgCreateSynth, PhaseModel } from '../synth';
import { estimateStructuralCandidateWork } from './native-structural-beam';
import {
  estimateResidualStructuralOnset,
  STRUCTURAL_ONSET_NAVIGATION_PROFILE,
} from './residual-structural-onset';
import { writeJsonAtomic } from './shared';
import {
  runStructuralBeamScreening,
  type StructuralBeamCliOptions,
} from './structural-beam-run';
import { auditStructuralOnsetDiscovery } from './structural-onset-discovery-audit';

const USAGE =
  'Usage: structural-onset-discovery-run --dataset DIR --slug SLUG ' +
  '--out DIR --seeds 1,2,3,4 --work-budget N [--beam-width 4]';
const MAX_ONSET_SAMPLES = 17640;
const COARSE_STEP_SAMPLES = 44;

/** Параметры automatic discovery; численные пределы поиска фиксированы. */
export interface StructuralOnsetDiscoveryCliOptions {
  dataset: string;
  slug: string;
  outDir: string;
  seeds: number[];
  workBudget: number;
  beamWidth: number;
}

/** Результат достаточного budget certificate до solver. */
export interface StructuralOnsetBudgetCertificate {
  expansionWork: number;
  evaluatorWork: number;
  totalWork: number;
  workBudget: number;
  pass: boolean;
}

/** Читает строгое число без пустой строки. */
function parseNumber(value: string, label: string): number {
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty`);
  }
  return Number(value);
}

/**
 * Разбирает CLI; numerical search limits остаются фиксированными.
 *
 * @param args - Аргументы командной строки без имени исполняемого модуля
 * @returns Абсолютные пути, четыре уникальных сида, W и beam width
 * @throws Error если аргумент неизвестен, неполон или невалиден
 */
export function parseStructuralOnsetDiscoveryArgs(
  args: string[],
): StructuralOnsetDiscoveryCliOptions {
  const options: Omit<
    StructuralOnsetDiscoveryCliOptions,
    'workBudget'
  > & {
    workBudget?: number;
  } = {
    dataset: '',
    slug: '',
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
    options.slug.length === 0 ||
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
    options.seeds.length !== 4 ||
    new Set(options.seeds).size !== 4 ||
    options.seeds.some(
      (seed) => !Number.isSafeInteger(seed) || seed < 1,
    )
  ) {
    throw new Error(`Invalid discovery options\n${USAGE}`);
  }
  return options as StructuralOnsetDiscoveryCliOptions;
}

/**
 * Проверяет expansion и все 6+32 evaluator calls против одного W.
 * Функция не читает PCM-значения и не запускает solver.
 *
 * @param arg - Фактический patch, target, phase model, usefulEnd и W;
 *   optional onset limits позволяют повторить нестандартную сетку
 * @returns Раздельные expansion/evaluator bounds, общий bound и verdict
 * @throws Error если W, размеры или профиль static estimators невалидны
 * @remarks Использует только структуру patch и длину target. Поэтому runner
 *   может повторно вызвать проверку на loaded входах до дорогого solver.
 */
export function structuralOnsetBudgetCertificate(arg: {
  patch: ArgCreateSynth;
  target: Int16Array;
  phaseModel: PhaseModel;
  usefulEnd: number;
  workBudget: number;
  onsetMaxSamples?: number;
  onsetCoarseStepSamples?: number;
}): StructuralOnsetBudgetCertificate {
  if (!Number.isSafeInteger(arg.workBudget) || arg.workBudget < 0) {
    throw new Error('Invalid discovery work budget');
  }
  const estimated = estimateResidualStructuralOnset({
    parent: { patch: arg.patch },
    target: arg.target,
    phaseModel: arg.phaseModel,
    usefulZone: { start: 0, end: arg.usefulEnd },
    onsetMaxSamples: arg.onsetMaxSamples ?? MAX_ONSET_SAMPLES,
    onsetCoarseStepSamples:
      arg.onsetCoarseStepSamples ?? COARSE_STEP_SAMPLES,
  });
  const expansionWork =
    arg.target.length +
    Object.values(estimated).reduce(
      (sum, count) => sum + (count ?? 0),
      0,
    );
  const evaluatorWork =
    6 *
      estimateStructuralCandidateWork({
        atomCount: 1,
        sampleCount: arg.target.length,
        maxInner: 12,
        maxBacktracks: 16,
      }) +
    32 *
      estimateStructuralCandidateWork({
        atomCount: 2,
        sampleCount: arg.target.length,
        maxInner: 12,
        maxBacktracks: 16,
      });
  const totalWork = expansionWork + evaluatorWork;
  return {
    expansionWork,
    evaluatorWork,
    totalWork,
    workBudget: arg.workBudget,
    pass: totalWork <= arg.workBudget,
  };
}

/** Проверяет минимум patch-структуры, нужный static estimator. */
function parsePatch(value: unknown, label: string): ArgCreateSynth {
  if (
    typeof value !== 'object' ||
    value === null ||
    !Array.isArray((value as { oscillators?: unknown }).oscillators)
  ) {
    throw new Error(`${label} must contain oscillators`);
  }
  const patch = value as ArgCreateSynth;
  if (patch.oscillators.length > 50) {
    throw new Error(`${label} exceeds 50 oscillators`);
  }
  for (const [index, group] of patch.oscillators.entries()) {
    if (
      typeof group !== 'object' ||
      group === null ||
      typeof group.osc !== 'object' ||
      group.osc === null ||
      typeof group.osc.on !== 'boolean'
    ) {
      throw new Error(`${label}.oscillators[${index}] is invalid`);
    }
  }
  return patch;
}

/** Разрешает run.target только внутри manifest targetsDir. */
function targetPath(targetsDir: string, runTarget: unknown): string {
  if (
    typeof runTarget !== 'string' ||
    runTarget.length === 0 ||
    runTarget.includes('\0') ||
    isAbsolute(runTarget) ||
    runTarget.split('/').includes('..')
  ) {
    throw new Error('Unsafe original run target');
  }
  const root = resolve(targetsDir);
  const path = resolve(root, runTarget);
  const rest = relative(root, path);
  if (
    rest === '..' ||
    rest.startsWith(`..${sep}`) ||
    isAbsolute(rest)
  ) {
    throw new Error('Original run target escapes targetsDir');
  }
  return path;
}

/** Читает входы и вычисляет certificates до любого output. */
function preflightDiscovery(
  options: StructuralOnsetDiscoveryCliOptions,
): Array<{
  seed: number;
  targetPath: string;
  certificate: StructuralOnsetBudgetCertificate;
}> {
  const manifestPath = join(options.dataset, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    targetsDir?: unknown;
    phaseModel?: unknown;
  };
  if (typeof manifest.targetsDir !== 'string') {
    throw new Error('Dataset manifest has no targetsDir');
  }
  const phaseModel = manifest.phaseModel ?? 'legacy';
  if (phaseModel !== 'legacy' && phaseModel !== 'integral') {
    throw new Error('Dataset manifest has invalid phaseModel');
  }
  return options.seeds.map((seed) => {
    const runDir = join(
      options.dataset,
      options.slug,
      `seed-${seed}`,
    );
    const run = JSON.parse(
      readFileSync(join(runDir, 'run.json'), 'utf8'),
    ) as {
      status?: unknown;
      target?: unknown;
    };
    if (run.status !== 'completed') {
      throw new Error(`Original run seed ${seed} is not completed`);
    }
    const wavPath = targetPath(
      manifest.targetsDir as string,
      run.target,
    );
    const target = readWav(wavPath);
    const patch = parsePatch(
      JSON.parse(readFileSync(join(runDir, 'patch.json'), 'utf8')),
      `seed ${seed} patch`,
    );
    const zone = computeUsefulZone(
      Array.from(target.samples),
      target.sampleRate,
    );
    const certificate = structuralOnsetBudgetCertificate({
      patch,
      target: target.samples,
      phaseModel,
      usefulEnd: zone.end,
      workBudget: options.workBudget,
    });
    if (!certificate.pass) {
      throw new Error(
        `Onset budget certificate failed for seed ${seed}: ` +
          `${certificate.totalWork} > ${options.workBudget}`,
      );
    }
    return { seed, targetPath: wavPath, certificate };
  });
}

/** Читает history после runner; отсутствующий skip становится пустым audit. */
function readHistory(path: string): unknown {
  return existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : [];
}

/**
 * Запускает automatic screening и записывает дополнительный gate.
 *
 * @returns Promise, который завершается после записи protocol
 * @throws Error при невалидных входах, недостаточном W или сбое runner
 * @remarks Сначала считает preflight certificates по run inputs. Перед
 *   solver повторно проверяет W по loaded patch/target каждой factory и
 *   сохраняет оба набора certificates. Discovery audit получает identity
 *   из canonical `savedCandidate`, поэтому unchanged не наследует proposed.
 */
async function main(): Promise<void> {
  const cli = parseStructuralOnsetDiscoveryArgs(
    process.argv.slice(2),
  );
  const certificates = preflightDiscovery(cli);
  const options: StructuralBeamCliOptions = {
    sourceBase: cli.dataset,
    targetDataset: cli.dataset,
    slug: cli.slug,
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
  const actualCertificates = new Map<
    number,
    StructuralOnsetBudgetCertificate
  >();
  const report = await runStructuralBeamScreening(options, {
    configureProposer: (base, context) => {
      const certificate = structuralOnsetBudgetCertificate({
        patch: context.patch,
        target: context.target,
        phaseModel: base.phaseModel ?? 'legacy',
        usefulEnd: context.usefulZone.end,
        workBudget: cli.workBudget,
      });
      if (!certificate.pass) {
        throw new Error(
          `Loaded onset budget certificate failed for seed ${context.seed}`,
        );
      }
      actualCertificates.set(context.seed, certificate);
      return {
        ...base,
        searchStrategy: 'pursuit-onset',
        usefulZone: { ...context.usefulZone },
        onsetMaxSamples: MAX_ONSET_SAMPLES,
        onsetCoarseStepSamples: COARSE_STEP_SAMPLES,
        injectedCandidates: [],
        windows: [],
        shapeVariants: [],
        weakActiveSlotCount: 0,
      };
    },
  });
  const audit = auditStructuralOnsetDiscovery({
    baseGatePass: report.gate.pass,
    automaticCandidates: true,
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
          savedCandidateKey: null,
        },
      };
    }),
  });
  await writeJsonAtomic(join(cli.outDir, 'onset-discovery.json'), {
    version: 1,
    experiment: 'structural-onset-discovery',
    automaticCandidates: true,
    injectedCandidates: false,
    onsetMaxSamples: MAX_ONSET_SAMPLES,
    onsetCoarseStepSamples: COARSE_STEP_SAMPLES,
    navigationProfile: STRUCTURAL_ONSET_NAVIGATION_PROFILE,
    exactCandidateLimit: 38,
    options,
    certificates,
    loadedCertificates: cli.seeds.map((seed) => ({
      seed,
      certificate: actualCertificates.get(seed) ?? null,
    })),
    baseGate: report.gate,
    discoveryAudit: audit,
  });
  const meanGlobal = report.gate.meanBeamGlobalDelta;
  const meanResidual =
    report.gate.meanBeamResidualRmsReductionPercent;
  console.log(
    `ONSET_DISCOVERY completed=${report.gate.completedSeeds} ` +
      `improved=${report.gate.improvedBeamSeeds} ` +
      `meanGlobal=${meanGlobal === null ? 'null' : meanGlobal.toFixed(6)} ` +
      `meanResidual=${meanResidual === null ? 'null' : meanResidual.toFixed(6)} ` +
      `base=${report.gate.pass ? 'PASS' : 'NO_GO'} ` +
      `discovery=${audit.pass ? 'PASS' : 'NO_GO'} ` +
      `delayedSaved=${audit.delayedSavedBeamSeeds} errors=${report.errors.length}`,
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
