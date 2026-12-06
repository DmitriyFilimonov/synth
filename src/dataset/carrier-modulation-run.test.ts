import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CARRIER_MODULATION_WORK_BUDGET,
  parseCarrierModulationArgs,
} from './carrier-modulation-run';

const REQUIRED_ARGS = [
  '--source-base',
  'onset',
  '--target-dataset',
  'match',
  '--slug',
  'Known',
  '--out',
  'carrier',
  '--seeds',
  '1,2,3,4',
  '--work-budget',
  '20000000000',
];

test('carrier CLI fixes saved beam source, four seeds, W and width', () => {
  const parsed = parseCarrierModulationArgs(REQUIRED_ARGS);
  assert.equal(parsed.workBudget, CARRIER_MODULATION_WORK_BUDGET);
  assert.equal(parsed.beamWidth, 4);
  assert.deepEqual(parsed.seeds, [1, 2, 3, 4]);
});

test('carrier CLI rejects post-hoc budget, width, depth and seed changes', () => {
  const changedBudget = [...REQUIRED_ARGS];
  changedBudget[changedBudget.length - 1] = '1';
  assert.throws(
    () => parseCarrierModulationArgs(changedBudget),
    /Invalid carrier modulation options/,
  );
  assert.throws(
    () =>
      parseCarrierModulationArgs([
        ...REQUIRED_ARGS,
        '--beam-width',
        '1',
      ]),
    /Invalid carrier modulation options/,
  );
  assert.throws(
    () =>
      parseCarrierModulationArgs([
        ...REQUIRED_ARGS,
        '--max-depth',
        '20',
      ]),
    /Unknown argument/,
  );
  const changedSeeds = [...REQUIRED_ARGS];
  const seedIndex = changedSeeds.indexOf('--seeds') + 1;
  changedSeeds[seedIndex] = '1,2,3';
  assert.throws(
    () => parseCarrierModulationArgs(changedSeeds),
    /Invalid carrier modulation options/,
  );
});
