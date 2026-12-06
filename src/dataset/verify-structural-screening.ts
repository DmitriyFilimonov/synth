/* eslint-disable no-console */
/**
 * Независимо перечитывает saved patch/WAV после structural screening.
 * Проверяет canonical render, честный global и identity savedCandidate в
 * compact history; не запускает solver и не меняет исходные артефакты.
 */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { resolve } from 'node:path';
import { readWav } from '../read-wav';
import type { ArgCreateSynth } from '../synth';
import { assertPatchMatchesWav } from './beat-transfer-run';
import type { StructuralBeamScreeningReport } from './structural-beam-run';
import { writeJsonAtomic } from './shared';

interface StoredHistoryEntry {
  candidateKey: string;
  metrics: { globalSuppressionPercent: number };
  proposal: {
    origin?: string;
    shapes: Array<{ quadrature?: unknown }>;
  };
}

/** Результат перепроверки одной saved branch. */
export interface StructuralBranchVerification {
  seed: number;
  branch: 'beam' | 'width1';
  canonical: true;
  globalSuppressionPercent: number;
  status: 'refined' | 'unchanged';
  savedCandidate: unknown;
  savedHasQuadrature: boolean | null;
  origins: Array<string | null>;
  exactCandidates: number;
}

/** Полный protocol независимой проверки. */
export interface StructuralScreeningVerification {
  version: 1;
  reportPath: string;
  phaseModel: string;
  runs: StructuralBranchVerification[];
}

/** Возвращает RMS без промежуточного Int16 residual и его переполнения. */
function rms(values: readonly number[]): number {
  let squares = 0;
  for (const value of values) {
    squares += value * value;
  }
  return Math.sqrt(squares / values.length);
}

/** Читает compact history и сохраняет только нужные verifier-поля. */
function readHistory(path: string): StoredHistoryEntry[] {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(value)) {
    throw new Error(`History is not an array: ${path}`);
  }
  return value as StoredHistoryEntry[];
}

/**
 * Проверяет все saved beam/width1 пары из главного report.
 *
 * @param reportPath - Путь к report.json structural runner
 * @returns Protocol с точными global, provenance и числом exact candidates
 * @throws Error при ошибке чтения или разбора входов, невоспроизводимом PCM,
 *   различии длин или global, отсутствии savedCandidate в history либо
 *   противоречии между status и identity
 * @remarks Считает residual в обычных числовых массивах без промежуточного
 *   Int16 и сравнивает global с сохранённым значением точно. Для refined
 *   дополнительно сверяет origin и history global. Не запускает solver,
 *   не меняет исходные артефакты и не выставляет качество или Q4.
 */
export function verifyStructuralScreening(
  reportPath: string,
): StructuralScreeningVerification {
  const absoluteReport = resolve(reportPath);
  const report = JSON.parse(
    readFileSync(absoluteReport, 'utf8'),
  ) as StructuralBeamScreeningReport;
  const output: StructuralBranchVerification[] = [];
  for (const run of report.runs) {
    const targetWav = readWav(run.targetPath);
    const target = Array.from(targetWav.samples);
    for (const branchName of ['beam', 'width1'] as const) {
      const branch = run[branchName];
      const patch = JSON.parse(
        readFileSync(branch.patch, 'utf8'),
      ) as ArgCreateSynth;
      const candidateWav = readWav(branch.wav);
      const wav = candidateWav.samples;
      assertPatchMatchesWav(
        patch,
        wav,
        report.phaseModel,
        candidateWav.sampleRate,
        wav.length,
      );
      if (
        candidateWav.sampleRate !== targetWav.sampleRate ||
        wav.length !== target.length
      ) {
        throw new Error(
          `Target dimensions mismatch seed ${run.seed}`,
        );
      }
      const generated = Array.from(wav, (value) => -value);
      const residual = target.map(
        (value, index) => value + (generated[index] ?? 0),
      );
      const global = 100 * (1 - rms(residual) / rms(target));
      if (global !== branch.saved.globalSuppressionPercent) {
        throw new Error(
          `Global mismatch seed ${run.seed} ${branchName}: ` +
            `${global} != ${branch.saved.globalSuppressionPercent}`,
        );
      }
      const history = readHistory(branch.history);
      const saved = branch.savedCandidate;
      if (branch.status === 'unchanged' && saved !== null) {
        throw new Error(
          `Unchanged has savedCandidate seed ${run.seed}`,
        );
      }
      let savedHasQuadrature: boolean | null = null;
      if (branch.status === 'refined') {
        if (saved === null) {
          throw new Error(
            `Refined lacks savedCandidate seed ${run.seed}`,
          );
        }
        const savedEntry = history.find(
          (entry) => entry.candidateKey === saved.candidateKey,
        );
        if (savedEntry === undefined) {
          throw new Error(
            `SavedCandidate absent from history seed ${run.seed}`,
          );
        }
        if ((savedEntry.proposal.origin ?? null) !== saved.origin) {
          throw new Error(`Saved origin mismatch seed ${run.seed}`);
        }
        if (
          !isDeepStrictEqual(
            savedEntry.metrics.globalSuppressionPercent,
            global,
          )
        ) {
          throw new Error(
            `Saved history global mismatch seed ${run.seed}`,
          );
        }
        savedHasQuadrature = savedEntry.proposal.shapes.some(
          (shape) => shape.quadrature !== undefined,
        );
      }
      const origins = [
        ...new Set(
          history.map((entry) => entry.proposal.origin ?? null),
        ),
      ];
      const verification: StructuralBranchVerification = {
        seed: run.seed,
        branch: branchName,
        canonical: true,
        globalSuppressionPercent: global,
        status: branch.status,
        savedCandidate: saved,
        savedHasQuadrature,
        origins,
        exactCandidates: history.length,
      };
      output.push(verification);
      console.log(JSON.stringify(verification));
    }
  }
  return {
    version: 1,
    reportPath: absoluteReport,
    phaseModel: report.phaseModel,
    runs: output,
  };
}

/** CLI с optional atomic `--out` для постоянного verification protocol. */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const reportPath = args[0];
  if (
    reportPath === undefined ||
    (args.length !== 1 &&
      (args.length !== 3 ||
        args[1] !== '--out' ||
        args[2] === undefined))
  ) {
    throw new Error(
      'Usage: verify-structural-screening REPORT.json [--out FILE]',
    );
  }
  const verification = verifyStructuralScreening(reportPath);
  const out = args[2];
  if (out !== undefined) {
    await writeJsonAtomic(resolve(out), verification);
  }
  console.log(
    `STRUCTURAL_VERIFICATION branches=${verification.runs.length} ` +
      `report=${verification.reportPath}`,
  );
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
