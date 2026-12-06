import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import { writeWav } from '../write-wav';
import { analyzeResidual } from './analyze-residual';

/** Сохраняет два PCM-файла во временном каталоге одного теста. */
function fixture(): {
  directory: string;
  targetPath: string;
  candidatePath: string;
  target: Int16Array;
} {
  const directory = mkdtempSync(join(tmpdir(), 'synth-residual-'));
  const targetPath = join(directory, 'target.wav');
  const candidatePath = join(directory, 'candidate.wav');
  const target = Int16Array.from({ length: 4096 }, (_, index) =>
    Math.round(
      10000 * Math.sin((2 * Math.PI * 80 * index) / SAMPLE_RATE) +
        (index < 20 ? 3000 * (1 - index / 20) : 0),
    ),
  );
  writeWav({
    samples: target,
    sampleRate: SAMPLE_RATE,
    filePath: targetPath,
  });
  return { directory, targetPath, candidatePath, target };
}

test('residual analysis handles perfect and half-scale known answers', () => {
  const input = fixture();
  try {
    writeWav({
      samples: input.target,
      sampleRate: SAMPLE_RATE,
      filePath: input.candidatePath,
    });
    const perfect = analyzeResidual(
      input.targetPath,
      input.candidatePath,
    );
    assert.equal(perfect.globalSuppressionPercent, 100);
    assert.equal(perfect.residualEnergyPercent, 0);
    assert.ok(
      perfect.regions.every(
        (region) => region.residualEnergyShare === 0,
      ),
    );
    assert.ok(
      perfect.bands.every((band) => band.residualEnergyShare === 0),
    );

    writeWav({
      samples: Int16Array.from(input.target, (value) =>
        Math.round(value / 2),
      ),
      sampleRate: SAMPLE_RATE,
      filePath: input.candidatePath,
    });
    const half = analyzeResidual(
      input.targetPath,
      input.candidatePath,
    );
    assert.ok(Math.abs(half.globalSuppressionPercent - 50) < 0.01);
    assert.ok(Math.abs(half.residualEnergyPercent - 25) < 0.01);
    const coveredShare = half.bands.reduce(
      (sum, band) => sum + band.residualEnergyShare,
      0,
    );
    assert.ok(coveredShare > 0 && coveredShare <= 100);
  } finally {
    rmSync(input.directory, { recursive: true, force: true });
  }
});

test('residual analysis rejects different PCM dimensions', () => {
  const input = fixture();
  try {
    writeWav({
      samples: input.target.slice(0, 100),
      sampleRate: SAMPLE_RATE,
      filePath: input.candidatePath,
    });
    assert.throws(
      () => analyzeResidual(input.targetPath, input.candidatePath),
      /equal non-empty WAV/,
    );
  } finally {
    rmSync(input.directory, { recursive: true, force: true });
  }
});
