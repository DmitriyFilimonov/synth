import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyBiquad,
  biquadGainAtFrequency,
  corruptQualityLawV1Samples,
  createLowpassCoefficients,
  createPeakingCoefficients,
  type QualityLawV1CorruptionOperation,
} from './quality-law-v1-corruption';
import { measureQualityLawV1Profile } from './quality-law-v1';

function testSignal(): Int16Array {
  const sampleRate = 44100;
  const samples = new Int16Array(Math.round(sampleRate * 0.3));
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const decay = Math.exp(-3 * time);
    const value =
      decay *
      (0.5 * Math.sin(2 * Math.PI * 45 * time) +
        0.2 * Math.sin(2 * Math.PI * 120 * time) +
        0.1 * Math.sin(2 * Math.PI * 2500 * time));
    samples[index] = Math.round(value * 25000);
  }
  return samples;
}

test('peaking response has the exact center gain in both directions', () => {
  for (const gainDb of [-12, 12]) {
    const coefficients = createPeakingCoefficients(
      44100,
      120,
      2,
      gainDb,
    );
    const actual = biquadGainAtFrequency(coefficients, 44100, 120);
    const expected = Math.pow(10, gainDb / 20);
    assert.ok(Math.abs(actual - expected) < 1e-10);
  }
});

test('Butterworth lowpass has the expected cutoff response', () => {
  const coefficients = createLowpassCoefficients(
    44100,
    2500,
    1 / Math.sqrt(2),
  );
  const cutoff = biquadGainAtFrequency(coefficients, 44100, 2500);
  assert.ok(Math.abs(cutoff - 1 / Math.sqrt(2)) < 1e-10);
  const low = biquadGainAtFrequency(coefficients, 44100, 20);
  assert.ok(Math.abs(low - 1) < 1e-6);
});

test('Direct Form I starts from zero state and stays finite', () => {
  const coefficients = createLowpassCoefficients(
    44100,
    2500,
    1 / Math.sqrt(2),
  );
  const impulse = new Float64Array(128);
  impulse[0] = 1;
  const output = applyBiquad(impulse, coefficients);
  assert.equal(output[0], coefficients.b0);
  assert.equal(
    output[1],
    coefficients.b1 - coefficients.a1 * coefficients.b0,
  );
  assert.ok(output.every(Number.isFinite));
});

test('attack boost is local and returns to the scaled dry signal after 30 ms', () => {
  const input = testSignal();
  const result = corruptQualityLawV1Samples(
    input,
    44100,
    'attack100-boost',
  );
  const localEnd = Math.round(44100 * 0.03);
  assert.equal(result.localEndSec, 0.03);
  assert.equal(result.scale, 0.25);
  for (let index = localEnd; index < input.length; index += 1) {
    assert.equal(
      result.samples[index],
      Math.round((input[index] ?? 0) * 0.25),
    );
  }
});

test('gain control preserves length and approximates -6 dB scaling', () => {
  const input = testSignal();
  const result = corruptQualityLawV1Samples(
    input,
    44100,
    'gain-minus-6',
  );
  assert.equal(result.coefficients, null);
  assert.equal(result.samples.length, input.length);
  const scale = Math.pow(10, -6 / 20);
  for (let index = 0; index < input.length; index += 100) {
    const expected = Math.round((input[index] ?? 0) * scale);
    assert.ok(Math.abs((result.samples[index] ?? 0) - expected) <= 1);
  }
});

test('corruption rejects unknown operations and Int16 overflow without clipping', () => {
  assert.throws(
    () =>
      corruptQualityLawV1Samples(
        new Int16Array(16),
        44100,
        'unknown' as QualityLawV1CorruptionOperation,
      ),
    /Unknown corruption operation/,
  );
  assert.throws(
    () =>
      corruptQualityLawV1Samples(
        [Number.MAX_VALUE],
        44100,
        'gain-minus-6',
      ),
    /exceeds Int16/,
  );
});

test('each synthetic corruption moves its target feature in the fixed direction', () => {
  const input = testSignal();
  const original = measureQualityLawV1Profile(input, 44100);
  const subCut = corruptQualityLawV1Samples(input, 44100, 'sub-cut');
  const attackBoost = corruptQualityLawV1Samples(
    input,
    44100,
    'attack100-boost',
  );
  const highCut = corruptQualityLawV1Samples(
    input,
    44100,
    'high-cut',
  );
  const subProfile = measureQualityLawV1Profile(
    subCut.samples,
    44100,
  );
  const attackProfile = measureQualityLawV1Profile(
    attackBoost.samples,
    44100,
  );
  const highProfile = measureQualityLawV1Profile(
    highCut.samples,
    44100,
  );
  assert.ok(subProfile.bodySubShare < original.bodySubShare);
  assert.ok(
    attackProfile.attackLowMidShare > original.attackLowMidShare,
  );
  assert.ok(highProfile.attackHighShare < original.attackHighShare);
});
