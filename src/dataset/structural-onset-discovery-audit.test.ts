import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  auditStructuralOnsetDiscovery,
  auditStructuralOnsetDiscoveryBranch,
  type StructuralOnsetDiscoveryAuditInput,
} from './structural-onset-discovery-audit';

/** Полная валидная форма с заданным onset. */
function shape(delaySamples: number): Record<string, unknown> {
  return {
    freqBase: 80,
    freqStart: 80,
    oscDuration: 0.1,
    oscSlope: 1,
    ampDuration: 0.2,
    ampEndLevel: 0.001,
    ampSlope: 2,
    delaySamples,
    attackSamples: 0,
    hardStop: false,
  };
}

/** Создаёт compact K2 history entry без тяжёлого solver-аудита. */
function entry(
  candidateKey: string,
  delays: [number, number],
): Record<string, unknown> {
  return {
    candidateKey,
    parentKey: 'native-root',
    depth: 1,
    groupSize: 2,
    proposal: {
      slots: [0, 1],
      shapes: delays.map(shape),
      origin: 'pursuit-onset',
    },
  };
}

/** Создаёт четыре валидных paired automatic seed. */
function validInput(): StructuralOnsetDiscoveryAuditInput {
  return {
    baseGatePass: true,
    automaticCandidates: true,
    runs: [1, 2, 3, 4].map((seed) => ({
      seed,
      beam: {
        branch: 'beam',
        history: [
          entry(`zero-${seed}`, [0, 0]),
          entry(`delayed-${seed}`, [0, 9000]),
        ],
        savedCandidateKey: `delayed-${seed}`,
      },
      width1: {
        branch: 'width1',
        history: [
          entry(`zero-${seed}`, [0, 0]),
          entry(`delayed-${seed}`, [0, 9000]),
        ],
        savedCandidateKey: null,
      },
    })),
  };
}

test('four automatic paired seeds pass metric and provenance gates', () => {
  const result = auditStructuralOnsetDiscovery(validInput());
  assert.equal(result.pass, true, result.reasons.join('\n'));
  assert.equal(result.delayedSavedBeamSeeds, 4);
  assert.equal(result.runs[0]?.beam.exactCandidates, 2);
  assert.equal(result.runs[0]?.beam.k2Candidates, 2);
});

test('fewer than three delayed saved beams and replay cannot pass', () => {
  const input = validInput();
  const third = input.runs[2];
  const fourth = input.runs[3];
  if (third === undefined || fourth === undefined) {
    throw new Error('Missing test seed');
  }
  third.beam.savedCandidateKey = null;
  fourth.beam.savedCandidateKey = null;
  const result = auditStructuralOnsetDiscovery(input);
  assert.equal(result.pass, false);
  assert.equal(result.delayedSavedBeamSeeds, 2);
  assert.ok(
    result.reasons.some((reason) => /fewer than three/.test(reason)),
  );
  const replay = validInput();
  replay.automaticCandidates = false;
  assert.equal(auditStructuralOnsetDiscovery(replay).pass, false);
  assert.ok(
    auditStructuralOnsetDiscovery(replay).reasons.some((reason) =>
      /not discovery/.test(reason),
    ),
  );
});

test('replay-shaped origin fails despite external automatic flag', () => {
  const input = validInput();
  for (const run of input.runs) {
    for (const branch of [run.beam, run.width1]) {
      if (!Array.isArray(branch.history)) {
        throw new Error('Missing test history');
      }
      for (const item of branch.history) {
        (item as { proposal: { origin: string } }).proposal.origin =
          'injected';
      }
    }
  }
  const result = auditStructuralOnsetDiscovery(input);
  assert.equal(input.automaticCandidates, true);
  assert.equal(result.pass, false);
  assert.equal(result.delayedSavedBeamSeeds, 0);
  assert.ok(
    result.reasons.some((reason) =>
      /non-automatic proposal origin/.test(reason),
    ),
  );
});

test('unchanged saved cannot borrow a strong delayed proposed history', () => {
  const input = validInput();
  for (const run of input.runs) {
    run.beam.savedCandidateKey = null;
  }
  const result = auditStructuralOnsetDiscovery(input);
  assert.equal(result.pass, false);
  assert.equal(result.delayedSavedBeamSeeds, 0);
  assert.ok(
    result.runs.every((run) => run.beam.delayedCandidates === 1),
  );
});

test('missing paired zero and saved history identity fail visibly', () => {
  const missingZero = validInput();
  const beam = missingZero.runs[0]?.beam;
  if (beam === undefined || !Array.isArray(beam.history)) {
    throw new Error('Missing test history');
  }
  beam.history = beam.history.filter(
    (value) =>
      (value as { candidateKey?: string }).candidateKey !== 'zero-1',
  );
  const result = auditStructuralOnsetDiscovery(missingZero);
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) =>
      /missing paired zero/.test(reason),
    ),
  );

  const missingSaved = validInput();
  const first = missingSaved.runs[0];
  if (first === undefined) {
    throw new Error('Missing test seed');
  }
  first.beam.savedCandidateKey = 'unknown';
  assert.equal(
    auditStructuralOnsetDiscovery(missingSaved).pass,
    false,
  );
  assert.ok(
    auditStructuralOnsetDiscovery(missingSaved).reasons.some(
      (reason) => /absent from history/.test(reason),
    ),
  );
});

test('K1/K2 quotas and malformed onset reject the branch', () => {
  const input = validInput();
  const first = input.runs[0];
  if (first === undefined) {
    throw new Error('Missing test seed');
  }
  first.beam.history = Array.from({ length: 7 }, (_, index) => ({
    candidateKey: `k1-${index}`,
    parentKey: 'native-root',
    depth: 1,
    groupSize: 1,
    proposal: {
      slots: [index],
      shapes: [shape(0)],
      origin: 'pursuit-onset',
    },
  }));
  first.beam.savedCandidateKey = null;
  let result = auditStructuralOnsetDiscovery(input);
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) =>
      /K1 candidate count/.test(reason),
    ),
  );

  const k2 = validInput();
  const k2First = k2.runs[0];
  if (k2First === undefined) {
    throw new Error('Missing test seed');
  }
  k2First.beam.history = Array.from({ length: 33 }, (_, index) =>
    entry(`k2-${index}`, [0, 0]),
  );
  k2First.beam.savedCandidateKey = null;
  result = auditStructuralOnsetDiscovery(k2);
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) =>
      /K2 candidate count/.test(reason),
    ),
  );

  const malformed = entry('bad', [0, 0]);
  (
    malformed.proposal as { shapes: [{ delaySamples: number }] }
  ).shapes[0].delaySamples = 22051;
  const branch = auditStructuralOnsetDiscoveryBranch({
    branch: 'beam',
    history: [malformed],
    savedCandidateKey: null,
  });
  assert.equal(branch.pass, false);
  assert.ok(branch.reasons[0]?.includes('delaySamples'));
});
