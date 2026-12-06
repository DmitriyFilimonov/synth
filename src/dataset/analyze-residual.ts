/* eslint-disable no-console */
/**
 * Измеряет остаток target−candidate по времени и FFT-полосам.
 * Инструмент помогает выбрать гипотезу, но не выносит quality verdict.
 */
import { resolve } from 'node:path';
import { readWav } from '../read-wav';
import { fftMagnitudeSpectrum } from '../fft';
import { writeJsonAtomic } from './shared';

interface RegionMeasurement {
  startSec: number;
  endSec: number;
  targetEnergyShare: number;
  residualEnergyShare: number;
  residualToTotalTargetPercent: number;
  segmentSuppression: number | null;
}

interface BandMeasurement {
  minHz: number;
  maxHz: number;
  residualEnergyShare: number;
  residualToTotalTargetPercent: number;
  residualWithinBandPercent: number | null;
}

/** Полный численный разбор одного residual. */
export interface ResidualAnalysis {
  version: 1;
  targetPath: string;
  candidatePath: string;
  sampleRate: number;
  sampleCount: number;
  totalTargetEnergy: number;
  totalResidualEnergy: number;
  globalSuppressionPercent: number;
  residualEnergyPercent: number;
  neededResidualEnergyPercentFor98: number;
  regions: RegionMeasurement[];
  bands: BandMeasurement[];
}

/** Суммирует квадраты в полуоткрытом диапазоне. */
function energy(
  values: Float64Array,
  start = 0,
  end = values.length,
): number {
  let sum = 0;
  for (let index = start; index < end; index += 1) {
    sum += (values[index] ?? 0) ** 2;
  }
  return sum;
}

/** Суммирует энергию FFT magnitude в выбранной полосе. */
function bandEnergy(
  magnitudes: readonly number[],
  fftSize: number,
  sampleRate: number,
  minHz: number,
  maxHz: number,
): number {
  let sum = 0;
  const hzPerBin = sampleRate / fftSize;
  for (let bin = 0; bin < magnitudes.length; bin += 1) {
    const hz = bin * hzPerBin;
    if (hz >= minHz && hz < maxHz) {
      sum += (magnitudes[bin] ?? 0) ** 2;
    }
  }
  return sum;
}

/**
 * Считает global, восемь временных участков и четыре частотные полосы.
 *
 * @param targetPath - Эталонный mono16 WAV
 * @param candidatePath - Проверяемый mono16 WAV той же длины и частоты
 * @returns Энергии и относительные доли остатка без quality verdict
 * @throws Error если файл не читается как mono16 WAV, входы пустые или
 *   различаются по sample rate/длине, либо target имеет нулевую энергию
 * @remarks Хранит target и residual в Float64Array, поэтому разность не
 *   переполняет Int16. При нулевом остатке доли энергии по участкам и
 *   полосам равны нулю. Функция только читает WAV и не сохраняет protocol.
 */
export function analyzeResidual(
  targetPath: string,
  candidatePath: string,
): ResidualAnalysis {
  const absoluteTarget = resolve(targetPath);
  const absoluteCandidate = resolve(candidatePath);
  const targetWav = readWav(absoluteTarget);
  const candidateWav = readWav(absoluteCandidate);
  if (
    targetWav.sampleRate !== candidateWav.sampleRate ||
    targetWav.samples.length !== candidateWav.samples.length ||
    targetWav.samples.length === 0
  ) {
    throw new Error(
      'Residual analysis requires equal non-empty WAV inputs',
    );
  }
  const sampleRate = targetWav.sampleRate;
  const sampleCount = targetWav.samples.length;
  const target = new Float64Array(sampleCount);
  const residual = new Float64Array(sampleCount);
  for (let index = 0; index < sampleCount; index += 1) {
    target[index] = (targetWav.samples[index] ?? 0) / 32768;
    residual[index] =
      ((targetWav.samples[index] ?? 0) -
        (candidateWav.samples[index] ?? 0)) /
      32768;
  }
  const totalTarget = energy(target);
  const totalResidual = energy(residual);
  if (totalTarget <= 0 || !Number.isFinite(totalTarget)) {
    throw new Error(
      'Residual analysis target must have finite energy',
    );
  }
  const regions: RegionMeasurement[] = [];
  const regionBounds: Array<readonly [number, number]> = [
    [0, 0.005],
    [0.005, 0.02],
    [0.02, 0.05],
    [0.05, 0.08],
    [0.08, 0.12],
    [0.12, 0.2],
    [0.2, 0.3],
    [0.3, sampleCount / sampleRate],
  ];
  for (const [startSec, endSec] of regionBounds) {
    const start = Math.max(0, Math.floor(startSec * sampleRate));
    const end = Math.min(sampleCount, Math.ceil(endSec * sampleRate));
    const targetEnergy = energy(target, start, end);
    const residualEnergy = energy(residual, start, end);
    regions.push({
      startSec,
      endSec,
      targetEnergyShare: (100 * targetEnergy) / totalTarget,
      residualEnergyShare:
        totalResidual > 0
          ? (100 * residualEnergy) / totalResidual
          : 0,
      residualToTotalTargetPercent:
        (100 * residualEnergy) / totalTarget,
      segmentSuppression:
        targetEnergy > 0
          ? 100 * (1 - Math.sqrt(residualEnergy / targetEnergy))
          : null,
    });
  }
  const targetSpectrum = fftMagnitudeSpectrum(target);
  const residualSpectrum = fftMagnitudeSpectrum(residual);
  const totalSpectrumResidual = bandEnergy(
    residualSpectrum.magnitudes,
    residualSpectrum.fftSize,
    sampleRate,
    0,
    sampleRate / 2,
  );
  const bands: BandMeasurement[] = [];
  const bandBounds: Array<readonly [number, number]> = [
    [20, 120],
    [120, 800],
    [800, 4000],
    [4000, 16000],
  ];
  for (const [minHz, maxHz] of bandBounds) {
    const targetEnergy = bandEnergy(
      targetSpectrum.magnitudes,
      targetSpectrum.fftSize,
      sampleRate,
      minHz,
      maxHz,
    );
    const residualEnergy = bandEnergy(
      residualSpectrum.magnitudes,
      residualSpectrum.fftSize,
      sampleRate,
      minHz,
      maxHz,
    );
    bands.push({
      minHz,
      maxHz,
      residualEnergyShare:
        totalSpectrumResidual > 0
          ? (100 * residualEnergy) / totalSpectrumResidual
          : 0,
      residualToTotalTargetPercent:
        totalSpectrumResidual > 0
          ? (100 * residualEnergy * totalResidual) /
            (totalSpectrumResidual * totalTarget)
          : 0,
      residualWithinBandPercent:
        targetEnergy > 0
          ? (100 * residualEnergy) / targetEnergy
          : null,
    });
  }
  return {
    version: 1,
    targetPath: absoluteTarget,
    candidatePath: absoluteCandidate,
    sampleRate,
    sampleCount,
    totalTargetEnergy: totalTarget,
    totalResidualEnergy: totalResidual,
    globalSuppressionPercent:
      100 * (1 - Math.sqrt(totalResidual / totalTarget)),
    residualEnergyPercent: (100 * totalResidual) / totalTarget,
    neededResidualEnergyPercentFor98: 0.04,
    regions,
    bands,
  };
}

/** CLI печатает JSON и при `--out` атомарно сохраняет тот же результат. */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const targetPath = args[0];
  const candidatePath = args[1];
  if (
    targetPath === undefined ||
    candidatePath === undefined ||
    (args.length !== 2 &&
      (args.length !== 4 ||
        args[2] !== '--out' ||
        args[3] === undefined))
  ) {
    throw new Error(
      'Usage: analyze-residual TARGET.wav CANDIDATE.wav [--out FILE]',
    );
  }
  const analysis = analyzeResidual(targetPath, candidatePath);
  if (args[3] !== undefined) {
    await writeJsonAtomic(resolve(args[3]), analysis);
  }
  console.log(JSON.stringify(analysis, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
