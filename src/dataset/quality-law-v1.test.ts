import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateQualityLawV1Gate,
  fitQualityLawV1Reference,
  measureQualityLawV1Profile,
  medianQualityLawV1,
  quantileQualityLawV1,
  scoreQualityLawV1Profile,
  type QualityLawV1CorruptionPair,
  type QualityLawV1Profile,
} from './quality-law-v1';

const referenceProfiles: QualityLawV1Profile[] = [
  { bodySubShare: 0.8, attackLowMidShare: 0.2, attackHighShare: 0.1 },
  { bodySubShare: 0.6, attackLowMidShare: 0.4, attackHighShare: 0.2 },
  { bodySubShare: 0.7, attackLowMidShare: 0.3, attackHighShare: 0.3 },
];

function passingGateInput(): {
  corruptionPairs: QualityLawV1CorruptionPair[];
  loudnessAbsoluteDeltas: number[];
  weakElectronicScores: number[];
  referenceScoresForFloor: number[];
} {
  const corruptionPairs: QualityLawV1CorruptionPair[] = [];
  for (let reference = 0; reference < 8; reference += 1) {
    for (const operation of [
      'sub-cut',
      'attack100-boost',
      'high-cut',
    ] as const) {
      const increasing = operation === 'attack100-boost';
      corruptionPairs.push({
        referenceId: `reference-${reference + 1}`,
        operation,
        originalScore: 80,
        corruptedScore: 70,
        originalFeature: increasing ? 0.4 : 0.5,
        corruptedFeature: increasing ? 0.5 : 0.4,
        originalTargetPenalty: 0,
        corruptedTargetPenalty: 1,
      });
    }
  }
  return {
    corruptionPairs,
    loudnessAbsoluteDeltas: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
    weakElectronicScores: [10, 20],
    referenceScoresForFloor: [80, 80, 80, 80, 80, 80, 80, 80],
  };
}

test('fit computes known medians, MAD scales and median score', () => {
  const fit = fitQualityLawV1Reference(referenceProfiles);
  assert.equal(fit.bodySubMedian, 0.7);
  assert.equal(fit.attackLowMidMedian, 0.3);
  assert.equal(fit.attackHighMedian, 0.2);
  for (const scale of [
    fit.bodySubScale,
    fit.attackLowMidScale,
    fit.attackHighScale,
  ]) {
    assert.ok(Math.abs(scale - 0.14826) < 1e-12);
  }
  const medianProfile = referenceProfiles[2];
  assert.ok(medianProfile !== undefined);
  const result = scoreQualityLawV1Profile(medianProfile, fit);
  assert.equal(result.score, 100);
  assert.equal(result.bodyPenalty, 0);
  assert.equal(result.attack100Penalty, 0);
  assert.equal(result.attackHighPenalty, 0);
});

test('score penalizes only the preregistered bad directions', () => {
  const fit = fitQualityLawV1Reference(referenceProfiles);
  const worse = scoreQualityLawV1Profile(
    {
      bodySubShare: 0.4,
      attackLowMidShare: 0.6,
      attackHighShare: 0.1,
    },
    fit,
  );
  assert.ok(worse.bodyPenalty > 0);
  assert.ok(worse.attack100Penalty > 0);
  assert.ok(worse.attackHighPenalty > 0);
  assert.ok(worse.score < 100);
  const better = scoreQualityLawV1Profile(
    {
      bodySubShare: 0.9,
      attackLowMidShare: 0.1,
      attackHighShare: 0.4,
    },
    fit,
  );
  assert.deepEqual(better, {
    score: 100,
    bodyPenalty: 0,
    attack100Penalty: 0,
    attackHighPenalty: 0,
  });
});

test('zero MAD uses the fixed half-percentage-point floor', () => {
  const profile = referenceProfiles[0];
  assert.ok(profile !== undefined);
  const fit = fitQualityLawV1Reference([profile, profile, profile]);
  assert.equal(fit.bodySubScale, 0.005);
  assert.equal(fit.attackLowMidScale, 0.005);
  assert.equal(fit.attackHighScale, 0.005);
});

test('quantiles use linear interpolation and reject invalid series', () => {
  assert.equal(medianQualityLawV1([0, 10, 20, 30]), 15);
  assert.ok(
    Math.abs(quantileQualityLawV1([0, 10, 20, 30], 0.1) - 3) < 1e-12,
  );
  assert.equal(quantileQualityLawV1([0, 10, 20, 30], 0), 0);
  assert.equal(quantileQualityLawV1([0, 10, 20, 30], 1), 30);
  assert.throws(() => medianQualityLawV1([]));
  assert.throws(() => quantileQualityLawV1([1], Number.NaN));
});

test('profile validation rejects shares outside [0, 1] and silence', () => {
  assert.throws(() =>
    fitQualityLawV1Reference([
      {
        bodySubShare: -0.1,
        attackLowMidShare: 0.2,
        attackHighShare: 0.2,
      },
    ]),
  );
  assert.throws(() =>
    measureQualityLawV1Profile(new Int16Array(44100), 44100),
  );
});

test('profile measurement is invariant to overall amplitude within PCM rounding', () => {
  const sampleRate = 44100;
  const samples = new Int16Array(sampleRate * 0.3);
  const attenuated = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const envelope = Math.exp(-3 * time);
    const value =
      envelope *
      (0.5 * Math.sin(2 * Math.PI * 50 * time) +
        0.2 * Math.sin(2 * Math.PI * 120 * time) +
        0.1 * Math.sin(2 * Math.PI * 2000 * time));
    samples[index] = Math.round(value * 30000);
    attenuated[index] = Math.round(value * 7500);
  }
  const original = measureQualityLawV1Profile(samples, sampleRate);
  const quiet = measureQualityLawV1Profile(attenuated, sampleRate);
  for (const key of [
    'bodySubShare',
    'attackLowMidShare',
    'attackHighShare',
  ] as const) {
    assert.ok(Math.abs(original[key] - quiet[key]) < 1e-4);
  }
});

test('known gate measurements produce GO without quality verdict', () => {
  const gate = evaluateQualityLawV1Gate(passingGateInput());
  assert.equal(gate.screeningGo, true);
  assert.equal(gate.loudnessPass, true);
  assert.equal(gate.leaveOneReferenceOutPass, true);
  assert.equal(gate.corruptionSeparationPass, true);
  assert.equal(gate.weakElectronicScreeningPass, true);
  assert.equal(gate.separatedReferenceTargets, 8);
  assert.equal(gate.separatedCorruptionPairs, 24);
  assert.equal(gate.weakReferenceFloor, 80);
});

test('loudness maximum fails even when the median passes', () => {
  const input = passingGateInput();
  input.loudnessAbsoluteDeltas[0] = 2;
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.loudnessMedianAbsoluteDelta, 0.1);
  assert.equal(gate.loudnessMaxAbsoluteDelta, 2);
  assert.equal(gate.loudnessPass, false);
  assert.equal(gate.screeningGo, false);
});

test('three inverted corruption pairs fail the 22-of-24 gate', () => {
  const input = passingGateInput();
  for (let index = 0; index < 3; index += 1) {
    const pair = input.corruptionPairs[index];
    assert.ok(pair !== undefined);
    pair.originalScore = 60;
  }
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.separatedCorruptionPairs, 21);
  assert.equal(gate.corruptionSeparationPass, false);
  assert.equal(gate.screeningGo, false);
});

test('each corruption family has an independent median gate', () => {
  const input = passingGateInput();
  for (const pair of input.corruptionPairs) {
    if (pair.operation === 'high-cut') {
      pair.corruptedScore = 79;
    }
  }
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.familyMedianDeltas['high-cut'], 1);
  assert.equal(gate.corruptionSeparationPass, false);
  assert.equal(gate.screeningGo, false);
});

test('score drop cannot replace the target feature and target penalty', () => {
  const input = passingGateInput();
  for (const pair of input.corruptionPairs) {
    if (pair.operation === 'high-cut') {
      pair.corruptedTargetPenalty = pair.originalTargetPenalty;
    }
  }
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.familySuccessfulPairs['high-cut'], 0);
  assert.equal(gate.corruptionSeparationPass, false);
  assert.equal(gate.screeningGo, false);
});

test('invalid gate dimensions are invalid rather than NO GO', () => {
  const input = passingGateInput();
  input.loudnessAbsoluteDeltas.pop();
  assert.throws(
    () => evaluateQualityLawV1Gate(input),
    /Invalid quality-law gate dimensions/,
  );
});

test('gate rejects duplicated operations hidden by valid global counts', () => {
  const input = passingGateInput();
  const first = input.corruptionPairs.find(
    (pair) =>
      pair.referenceId === 'reference-1' &&
      pair.operation === 'sub-cut',
  );
  const second = input.corruptionPairs.find(
    (pair) =>
      pair.referenceId === 'reference-2' &&
      pair.operation === 'high-cut',
  );
  assert.ok(first !== undefined && second !== undefined);
  first.operation = 'high-cut';
  second.operation = 'sub-cut';
  assert.throws(
    () => evaluateQualityLawV1Gate(input),
    /Invalid corruption topology/,
  );
});

test('weak electronic scores must both be strictly below the floor', () => {
  const input = passingGateInput();
  input.weakElectronicScores[0] = 80;
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.weakElectronicScreeningPass, false);
  assert.equal(gate.screeningGo, false);
});

test('leave-one-out fails when two targets lose two corruption comparisons', () => {
  const input = passingGateInput();
  for (const pair of input.corruptionPairs) {
    if (
      (pair.referenceId === 'reference-1' ||
        pair.referenceId === 'reference-2') &&
      pair.operation !== 'sub-cut'
    ) {
      pair.originalScore = 60;
    }
  }
  const gate = evaluateQualityLawV1Gate(input);
  assert.equal(gate.separatedReferenceTargets, 6);
  assert.equal(gate.leaveOneReferenceOutPass, false);
  assert.equal(gate.corruptionSeparationPass, false);
  assert.equal(gate.screeningGo, false);
});
