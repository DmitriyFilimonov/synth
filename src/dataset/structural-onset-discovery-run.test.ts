import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArgCreateSynth } from '../synth';
import {
  parseStructuralOnsetDiscoveryArgs,
  structuralOnsetBudgetCertificate,
} from './structural-onset-discovery-run';

/** Два выключенных слота для static certificate. */
function patch(): ArgCreateSynth {
  const group = {
    osc: {
      on: false,
      freqBase: 80,
      freqStart: 80,
      duration: 0.1,
      slope: 1,
      phase: 0,
    },
    ampEnv: {
      startLevel: 0.001,
      endLevel: 0.001,
      duration: 0.1,
      slope: 1,
    },
  };
  return { oscillators: [group, structuredClone(group)] };
}

test('discovery CLI fixes four seeds and rejects solver overrides', () => {
  const parsed = parseStructuralOnsetDiscoveryArgs([
    '--dataset',
    '.',
    '--slug',
    'Known',
    '--out',
    'discovery',
    '--seeds',
    '1,2,3,4',
    '--work-budget',
    '20000000000',
  ]);
  assert.equal(parsed.beamWidth, 4);
  assert.deepEqual(parsed.seeds, [1, 2, 3, 4]);
  assert.throws(
    () =>
      parseStructuralOnsetDiscoveryArgs([
        '--dataset',
        '.',
        '--slug',
        'Known',
        '--out',
        'discovery',
        '--seeds',
        '1,2,3',
        '--work-budget',
        '1',
      ]),
    /Invalid discovery options/,
  );
  assert.throws(
    () =>
      parseStructuralOnsetDiscoveryArgs([
        '--dataset',
        '.',
        '--slug',
        'Known',
        '--out',
        'discovery',
        '--seeds',
        '1,2,3,4',
        '--work-budget',
        '1',
        '--max-depth',
        '20',
      ]),
    /Unknown argument/,
  );
});

test('budget certificate covers expansion and every exact evaluator call', () => {
  const input = {
    patch: patch(),
    target: new Int16Array(4096),
    phaseModel: 'integral' as const,
    usefulEnd: 4096,
    onsetMaxSamples: 350,
    onsetCoarseStepSamples: 50,
  };
  const certificate = structuralOnsetBudgetCertificate({
    ...input,
    workBudget: 20000000000,
  });
  assert.equal(certificate.pass, true);
  assert.ok(certificate.expansionWork > 0);
  assert.ok(certificate.evaluatorWork > 0);
  assert.equal(
    certificate.totalWork,
    certificate.expansionWork + certificate.evaluatorWork,
  );
  const insufficient = structuralOnsetBudgetCertificate({
    ...input,
    workBudget: 1,
  });
  assert.equal(insufficient.pass, false);
});
