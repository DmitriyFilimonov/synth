import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  auditCarrierModulation,
  auditCarrierModulationBranch,
  type CarrierModulationAuditInput,
} from './carrier-modulation-audit';

/** Полная форма носителя с optional identity modulation. */
function shape(modulated: boolean): Record<string, unknown> {
  return {
    freqBase: 80,
    freqStart: 90,
    oscDuration: 0.1,
    oscSlope: 1,
    ampDuration: 0.2,
    ampEndLevel: 0.001,
    ampSlope: 2,
    delaySamples: 300,
    attackSamples: 0,
    hardStop: false,
    ...(modulated
      ? {
          quadrature: {
            times: [0, 0.1],
            sine: [1, 0.8],
            cosine: [0, 0.2],
          },
        }
      : {}),
  };
}

/** Создаёт compact K1 entry с заданным provenance. */
function entry(
  candidateKey: string,
  modulated: boolean,
  origin: string | null = 'carrier-modulation',
): Record<string, unknown> {
  return {
    candidateKey,
    parentKey: 'native-root',
    depth: 1,
    groupSize: 1,
    proposal: {
      slots: [0],
      shapes: [shape(modulated)],
      ...(origin === null ? {} : { origin }),
    },
  };
}

/** Создаёт четыре валидных paired seed. */
function validInput(): CarrierModulationAuditInput {
  return {
    baseGatePass: true,
    baseGateWarnings: 0,
    runs: [1, 2, 3, 4].map((seed) => ({
      seed,
      beam: {
        branch: 'beam',
        history: [
          entry(`control-${seed}`, false),
          entry(`modulated-${seed}`, true),
        ],
        savedCandidateKey: `modulated-${seed}`,
      },
      width1: {
        branch: 'width1',
        history: [
          entry(`control-${seed}`, false),
          entry(`modulated-${seed}`, true),
        ],
        savedCandidateKey: `control-${seed}`,
      },
    })),
  };
}

test('four paired histories and saved modulation pass both gates', () => {
  const result = auditCarrierModulation(validInput());
  assert.equal(result.pass, true, result.reasons.join('\n'));
  assert.equal(result.modulatedSavedBeamSeeds, 4);
  assert.equal(result.runs[0]?.beam.exactCandidates, 2);
  assert.equal(result.runs[0]?.beam.pairedCarriers, 1);
  assert.equal(result.runs[0]?.width1.savedModulated, false);
});

test('stationary winners, warnings and base NO GO cannot borrow PASS', () => {
  const stationary = validInput();
  for (const run of stationary.runs.slice(2)) {
    run.beam.savedCandidateKey =
      run.beam.savedCandidateKey?.replace('modulated', 'control') ??
      null;
  }
  let result = auditCarrierModulation(stationary);
  assert.equal(result.pass, false);
  assert.equal(result.modulatedSavedBeamSeeds, 2);
  assert.ok(
    result.reasons.some((reason) => /fewer than three/.test(reason)),
  );

  const warned = validInput();
  warned.baseGateWarnings = 1;
  result = auditCarrierModulation(warned);
  assert.equal(result.pass, false);
  assert.ok(result.reasons.some((reason) => /warnings/.test(reason)));

  const rejected = validInput();
  rejected.baseGatePass = false;
  assert.equal(auditCarrierModulation(rejected).pass, false);
});

test('missing, duplicate and replay-shaped pairs fail visibly', () => {
  const missing = validInput();
  const first = missing.runs[0]?.beam;
  if (first === undefined || !Array.isArray(first.history)) {
    throw new Error('Missing test history');
  }
  first.history = first.history.filter(
    (value) =>
      (value as { candidateKey?: string }).candidateKey !==
      'control-1',
  );
  let result = auditCarrierModulation(missing);
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) =>
      /incomplete or duplicate/.test(reason),
    ),
  );

  const replay = validInput();
  for (const run of replay.runs) {
    for (const branch of [run.beam, run.width1]) {
      if (!Array.isArray(branch.history)) {
        throw new Error('Missing test history');
      }
      for (const item of branch.history) {
        (item as { proposal: { origin: string } }).proposal.origin =
          'pursuit-onset';
      }
    }
  }
  result = auditCarrierModulation(replay);
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) =>
      /non-carrier proposal origin/.test(reason),
    ),
  );

  const duplicate = validInput();
  const duplicateBeam = duplicate.runs[0]?.beam;
  if (
    duplicateBeam === undefined ||
    !Array.isArray(duplicateBeam.history)
  ) {
    throw new Error('Missing test history');
  }
  const duplicateHistory = duplicateBeam.history as unknown[];
  duplicateBeam.history = [
    ...duplicateHistory,
    entry('other-control', false),
  ];
  assert.equal(
    auditCarrierModulation(duplicate).runs[0]?.beam.pass,
    false,
  );
});

test('candidate quota, K2 and malformed quadrature reject the branch', () => {
  const many = Array.from({ length: 9 }, (_, index) =>
    entry(`entry-${index}`, index % 2 === 1),
  );
  let result = auditCarrierModulationBranch({
    branch: 'beam',
    history: many,
    savedCandidateKey: null,
  });
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons.some((reason) => /exceeds 8/.test(reason)),
  );

  const k2 = entry('k2', true) as {
    groupSize: number;
    proposal: { slots: number[]; shapes: unknown[] };
  };
  k2.groupSize = 2;
  k2.proposal.slots.push(1);
  k2.proposal.shapes.push(shape(false));
  result = auditCarrierModulationBranch({
    branch: 'beam',
    history: [k2],
    savedCandidateKey: null,
  });
  assert.equal(result.pass, false);
  assert.ok(
    result.reasons[0]?.includes('groupSize') ||
      result.reasons[0]?.includes('exactly one K1'),
  );

  const malformed = entry('bad', true) as {
    proposal: {
      shapes: [{ quadrature: { times: number[] } }];
    };
  };
  malformed.proposal.shapes[0].quadrature.times = [0.1, 0.1];
  result = auditCarrierModulationBranch({
    branch: 'beam',
    history: [malformed],
    savedCandidateKey: null,
  });
  assert.equal(result.pass, false);
  assert.ok(result.reasons[0]?.includes('quadrature'));
});
