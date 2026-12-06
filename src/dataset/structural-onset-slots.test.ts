import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import { computeUsefulZone } from '../optimize/evaluate';
import type { ArgCreateSynth } from '../synth';
import { buildContributions } from './matching-pursuit';
import type { NativeStructuralParent } from './native-structural-beam';
import { measureMetrics, renderForTarget } from './quadrature-refit';
import {
  estimateStructuralOnsetSlotWork,
  rankStructuralOnsetSlotSets,
} from './structural-onset-slots';

type Group = ArgCreateSynth['oscillators'][number];

/** Создаёт активный или выключенный известный осциллятор. */
function group(frequency: number, on: boolean): Group {
  return {
    osc: {
      on,
      freqBase: frequency,
      freqStart: frequency,
      duration: 0.1,
      slope: 1,
      phase: 0.3,
    },
    ampEnv: {
      startLevel: 0.2,
      endLevel: 0.001,
      duration: 0.1,
      slope: 1,
    },
  };
}

/** Строит canonical parent с полным или отсутствующим solo-cache. */
function makeParent(
  patch: ArgCreateSynth,
  cached: boolean,
): NativeStructuralParent {
  const sampleCount = 4096;
  const samples = renderForTarget(patch, sampleCount, 'integral');
  const contributions = buildContributions(
    patch,
    sampleCount,
    'integral',
  );
  const rawSum = new Float64Array(sampleCount);
  for (const contribution of contributions) {
    if (contribution === null) {
      continue;
    }
    for (let index = 0; index < sampleCount; index += 1) {
      rawSum[index] =
        (rawSum[index] ?? 0) + (contribution[index] ?? 0);
    }
  }
  const target = Array.from(samples);
  const silent = samples.every((value) => value === 0);
  return {
    patch,
    samples,
    metrics: silent
      ? { globalSuppressionPercent: 0, windowedSuppressionPercent: 0 }
      : measureMetrics(
          samples,
          target,
          SAMPLE_RATE,
          computeUsefulZone(target, SAMPLE_RATE),
        ),
    rawSum,
    contributions: cached ? contributions : null,
    evaluation: null,
    depth: 0,
    nodeKey: 'onset-slot-test',
    candidateKey: null,
  };
}

/** Проверяет, что choice вычитает ровно свои активные slots. */
function assertChoiceRaw(
  parent: NativeStructuralParent,
  choice: { slots: number[]; rawWithout: Float64Array },
): void {
  const expected = new Float64Array(parent.rawSum);
  for (const slot of choice.slots) {
    const contribution = parent.contributions?.[slot] ?? null;
    if (contribution === null) {
      continue;
    }
    for (let index = 0; index < expected.length; index += 1) {
      expected[index] =
        (expected[index] ?? 0) - (contribution[index] ?? 0);
    }
  }
  assert.deepEqual(choice.rawWithout, expected);
}

test('measured K1/K2 slot sets stay independent and within static estimate', () => {
  const parent = makeParent(
    {
      oscillators: [
        group(80, true),
        group(50, true),
        group(100, false),
        group(120, false),
        group(140, false),
      ],
    },
    true,
  );
  const target = Array.from(parent.samples);
  const baseline = rankStructuralOnsetSlotSets({
    parent,
    target,
    phaseModel: 'integral',
  });
  let actual = 0;
  const measured = rankStructuralOnsetSlotSets({
    parent,
    target,
    phaseModel: 'integral',
    observer: (count) => {
      actual += count;
    },
  });
  assert.deepEqual(measured, baseline);
  assert.equal(measured.k1.length, 2);
  assert.equal(measured.k2.length, 2);
  for (const choice of [...measured.k1, ...measured.k2]) {
    assertChoiceRaw(parent, choice);
  }
  assert.notEqual(
    measured.k2[0]?.rawWithout,
    measured.k2[1]?.rawWithout,
  );
  const estimate = estimateStructuralOnsetSlotWork({
    sampleCount: parent.samples.length,
    slotCount: 5,
    activeSlotCount: 2,
  });
  assert.ok(actual > 0);
  assert.ok(actual <= estimate, `${actual} > ${estimate}`);
});

test('missing contribution cache pays renders without changing choices', () => {
  const patch = {
    oscillators: [
      group(80, true),
      group(50, true),
      group(100, false),
    ],
  };
  const cached = makeParent(patch, true);
  const uncached = makeParent(patch, false);
  const target = Array.from(cached.samples);
  const expected = rankStructuralOnsetSlotSets({
    parent: cached,
    target,
    phaseModel: 'integral',
  });
  let cachedWork = 0;
  rankStructuralOnsetSlotSets({
    parent: cached,
    target,
    phaseModel: 'integral',
    observer: (count) => {
      cachedWork += count;
    },
  });
  let uncachedWork = 0;
  const actual = rankStructuralOnsetSlotSets({
    parent: uncached,
    target,
    phaseModel: 'integral',
    observer: (count) => {
      uncachedWork += count;
    },
  });
  assert.deepEqual(actual, expected);
  assert.ok(uncachedWork > cachedWork);
  assert.ok(
    uncachedWork <=
      estimateStructuralOnsetSlotWork({
        sampleCount: cached.samples.length,
        slotCount: 3,
        activeSlotCount: 2,
      }),
  );
});

test('empty slots and invalid estimate dimensions stay explicit', () => {
  const parent = makeParent({ oscillators: [] }, true);
  let work = -1;
  const result = rankStructuralOnsetSlotSets({
    parent,
    target: Array.from(parent.samples),
    phaseModel: 'integral',
    observer: (count) => {
      work = work < 0 ? count : work + count;
    },
  });
  assert.deepEqual(result, { k1: [], k2: [] });
  assert.equal(work, -1);
  assert.equal(
    estimateStructuralOnsetSlotWork({
      sampleCount: 100,
      slotCount: 0,
      activeSlotCount: 0,
    }),
    0,
  );
  assert.throws(
    () =>
      estimateStructuralOnsetSlotWork({
        sampleCount: 100,
        slotCount: 1,
        activeSlotCount: 2,
      }),
    /estimate dimensions/,
  );
});
