import assert from 'node:assert/strict';
import test from 'node:test';
import type { QualityLawV1CorruptionPair } from './quality-law-v1';
import {
  evaluateQualityLawV12Gate,
  type QualityLawV12Origin,
} from './quality-law-v1_2-gate';

function passingInput(): {
  corruptionPairs: QualityLawV1CorruptionPair[];
  loudnessAbsoluteDeltas: number[];
  originByReferenceId: Record<string, QualityLawV12Origin>;
  previousScreeningGo: boolean;
} {
  const corruptionPairs: QualityLawV1CorruptionPair[] = [];
  const originByReferenceId: Record<string, QualityLawV12Origin> = {};
  for (let index = 0; index < 14; index += 1) {
    const id = `holdout-${index + 1}`;
    originByReferenceId[id] =
      index < 12
        ? 'octal-house-core'
        : index === 12
          ? 'fischer-tr808'
          : 'sonic-pi-electro';
    for (const operation of [
      'sub-cut',
      'attack100-boost',
      'high-cut',
    ] as const) {
      const increasing = operation === 'attack100-boost';
      corruptionPairs.push({
        referenceId: id,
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
    loudnessAbsoluteDeltas: Array.from({ length: 14 }, () => 0.1),
    originByReferenceId,
    previousScreeningGo: false,
  };
}

test('known v1.2 measurements pass holdout but cannot erase previous NO GO', () => {
  const gate = evaluateQualityLawV12Gate(passingInput());
  assert.equal(gate.holdoutReplicationGo, true);
  assert.equal(gate.overallScreeningGo, false);
  assert.equal(gate.previousScreeningGo, false);
  assert.equal(gate.separatedHoldoutTargets, 14);
  assert.equal(gate.separatedCorruptionPairs, 42);
  assert.equal(gate.origins['octal-house-core'].separatedTargets, 12);
  assert.equal(gate.origins['fischer-tr808'].separatedTargets, 1);
  assert.equal(gate.origins['sonic-pi-electro'].separatedTargets, 1);
});

test('v1.2 rejects duplicated operations despite valid global counts', () => {
  const input = passingInput();
  const first = input.corruptionPairs.find(
    (pair) =>
      pair.referenceId === 'holdout-1' &&
      pair.operation === 'sub-cut',
  );
  const second = input.corruptionPairs.find(
    (pair) =>
      pair.referenceId === 'holdout-2' &&
      pair.operation === 'high-cut',
  );
  assert.ok(first !== undefined && second !== undefined);
  first.operation = 'high-cut';
  second.operation = 'sub-cut';
  assert.throws(() => evaluateQualityLawV12Gate(input), /topology/);
});

test('v1.2 loudness maximum fails independently of its median', () => {
  const input = passingInput();
  input.loudnessAbsoluteDeltas[0] = 2;
  const gate = evaluateQualityLawV12Gate(input);
  assert.equal(gate.loudnessMedianAbsoluteDelta, 0.1);
  assert.equal(gate.loudnessMaxAbsoluteDelta, 2);
  assert.equal(gate.loudnessPass, false);
  assert.equal(gate.holdoutReplicationGo, false);
});

test('v1.2 requires target penalty growth in every family', () => {
  const input = passingInput();
  for (const pair of input.corruptionPairs) {
    if (pair.operation === 'high-cut') {
      pair.corruptedTargetPenalty = pair.originalTargetPenalty;
    }
  }
  const gate = evaluateQualityLawV12Gate(input);
  assert.equal(gate.familySuccessfulPairs['high-cut'], 0);
  assert.equal(gate.corruptionSeparationPass, false);
  assert.equal(gate.holdoutReplicationGo, false);
});

test('v1.2 does not let Octal hide an origin-level failure', () => {
  const input = passingInput();
  for (const id of ['holdout-1', 'holdout-2']) {
    for (const pair of input.corruptionPairs) {
      if (pair.referenceId === id && pair.operation !== 'sub-cut') {
        pair.originalScore = 60;
      }
    }
  }
  const gate = evaluateQualityLawV12Gate(input);
  assert.equal(gate.origins['octal-house-core'].separatedTargets, 10);
  assert.equal(gate.originSeparationPass, false);
  assert.equal(gate.holdoutReplicationGo, false);
});

test('v1.2 preserves exact 39/42 and 13/14 boundaries', () => {
  const input = passingInput();
  for (let index = 0; index < 3; index += 1) {
    const pair = input.corruptionPairs[index];
    assert.ok(pair !== undefined);
    pair.originalScore = 60;
  }
  const boundary = evaluateQualityLawV12Gate(input);
  assert.equal(boundary.separatedCorruptionPairs, 39);
  assert.equal(boundary.familySuccessfulPairs['sub-cut'], 13);
  assert.equal(boundary.familySuccessfulPairs['attack100-boost'], 13);
  assert.equal(boundary.familySuccessfulPairs['high-cut'], 13);
  assert.equal(boundary.holdoutReplicationGo, true);
  const fourth = input.corruptionPairs[3];
  assert.ok(fourth !== undefined);
  fourth.originalScore = 60;
  const below = evaluateQualityLawV12Gate(input);
  assert.equal(below.separatedCorruptionPairs, 38);
  assert.equal(below.familySuccessfulPairs['sub-cut'], 12);
  assert.equal(below.holdoutReplicationGo, false);
});

test('v1.2 rejects non-finite input as invalid', () => {
  const input = passingInput();
  const pair = input.corruptionPairs[0];
  assert.ok(pair !== undefined);
  pair.originalScore = Number.NaN;
  assert.throws(() => evaluateQualityLawV12Gate(input), /Non-finite/);
});
