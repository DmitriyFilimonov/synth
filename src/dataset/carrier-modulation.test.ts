import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import type {
  ArgCreateSynth,
  QuadratureEnvelopeConfig,
} from '../synth';
import {
  estimateCarrierModulation,
  proposeCarrierModulation,
} from './carrier-modulation';
import {
  runNativeStructuralBeam,
  type NativeStructuralParent,
} from './native-structural-beam';
import { renderForTarget, renderGroup } from './quadrature-refit';
import {
  createResidualStructuralProposer,
  RESIDUAL_STRUCTURAL_WORK_CATEGORIES,
  type ResidualStructuralWorkCategory,
} from './residual-structural-proposer';
import type { StructuralAtomShape } from './structural-atom';

type Group = ArgCreateSynth['oscillators'][number];
type WorkEstimate = Partial<
  Record<ResidualStructuralWorkCategory, number>
>;

const PHASE_MODEL = 'integral' as const;
const WORK_BUDGET = 20_000_000_000;
const KNOWN_SAMPLE_COUNT = 19_845;
const KNOWN_KNOT_COUNT = 16;

/** Создаёт низкий носитель с постоянной амплитудной огибающей. */
function carrier(frequency: number, level: number, phase = 0): Group {
  return {
    osc: {
      on: true,
      freqBase: frequency,
      freqStart: frequency,
      duration: 0.2,
      slope: 1,
      phase,
    },
    ampEnv: {
      startLevel: level,
      endLevel: 1,
      duration: 0.45,
      slope: 1,
    },
  };
}

/** Переносит все нелинейные поля группы в ожидаемый native shape. */
function shapeFromGroup(group: Group): StructuralAtomShape {
  return {
    freqBase: group.osc.freqBase,
    freqStart: group.osc.freqStart,
    oscDuration: group.osc.duration,
    oscSlope: group.osc.slope,
    ampDuration: group.ampEnv.duration,
    ampEndLevel: group.ampEnv.endLevel ?? 0.001,
    ampSlope: group.ampEnv.slope,
    delaySamples: Math.round((group.osc.delay ?? 0) * SAMPLE_RATE),
    attackSamples: Math.round(
      (group.ampEnv.attack ?? 0) * SAMPLE_RATE,
    ),
    hardStop: group.ampEnv.hardStop ?? false,
  };
}

/** Строит canonical parent и при необходимости скрывает solo-cache. */
function parentFor(
  patch: ArgCreateSynth,
  target: Int16Array,
  cacheContributions = true,
): NativeStructuralParent {
  const sampleCount = target.length;
  const samples = renderForTarget(patch, sampleCount, PHASE_MODEL);
  const contributions = patch.oscillators.map((group) =>
    group.osc.on
      ? renderGroup(group, sampleCount, PHASE_MODEL)
      : null,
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
  return {
    patch,
    samples,
    // Proposer не читает metrics; настоящий native root измеряет их сам.
    metrics: {
      globalSuppressionPercent: 0,
      windowedSuppressionPercent: 0,
    },
    rawSum,
    contributions: cacheContributions ? contributions : null,
    evaluation: null,
    depth: 0,
    nodeKey: 'carrier-modulation-test-parent',
    candidateKey: null,
  };
}

/**
 * Известный ответ лежит ровно на будущих узлах proposer. Одна гладкая
 * амплитудная волна меняет уровень от 0.1 до 1 без скрытого поворота фазы.
 */
function knownFixture(): {
  source: ArgCreateSynth;
  target: Int16Array;
  quadrature: QuadratureEnvelopeConfig;
} {
  const duration = KNOWN_SAMPLE_COUNT / SAMPLE_RATE;
  const times = Array.from(
    { length: KNOWN_KNOT_COUNT },
    (_, index) => (index * duration) / (KNOWN_KNOT_COUNT - 1),
  );
  const quadrature: QuadratureEnvelopeConfig = {
    times,
    sine: times.map(
      (_, index) =>
        0.55 -
        0.45 *
          Math.cos((2 * Math.PI * index) / (KNOWN_KNOT_COUNT - 1)),
    ),
    cosine: times.map(() => 0),
  };
  const sourceCarrier = carrier(60, 0.2);
  const source: ArgCreateSynth = {
    oscillators: [sourceCarrier],
  };
  const truth: ArgCreateSynth = {
    oscillators: [
      {
        osc: { ...sourceCarrier.osc },
        ampEnv: { ...sourceCarrier.ampEnv, quadrature },
      },
    ],
  };
  return {
    source,
    target: renderForTarget(truth, KNOWN_SAMPLE_COUNT, PHASE_MODEL),
    quadrature,
  };
}

/** Сравнивает восстановленные узлы с известной траекторией. */
function assertKnownQuadrature(
  actual: QuadratureEnvelopeConfig,
  expected: QuadratureEnvelopeConfig,
): void {
  assert.equal(actual.times.length, expected.times.length);
  assert.equal(actual.sine.length, expected.times.length);
  assert.equal(actual.cosine.length, expected.times.length);
  for (let index = 0; index < expected.times.length; index += 1) {
    const expectedTime = expected.times[index] ?? 0;
    const expectedSine = expected.sine[index] ?? 0;
    const expectedCosine = expected.cosine[index] ?? 0;
    assert.ok(
      Math.abs((actual.times[index] ?? 0) - expectedTime) < 1e-12,
      `knot ${index}: time differs`,
    );
    assert.ok(
      Math.abs((actual.sine[index] ?? 0) - expectedSine) < 0.015,
      `knot ${index}: sine ${actual.sine[index]} != ${expectedSine}`,
    );
    assert.ok(
      Math.abs((actual.cosine[index] ?? 0) - expectedCosine) < 0.015,
      `knot ${index}: cosine ${actual.cosine[index]} != ${expectedCosine}`,
    );
  }
}

test('automatic proposer recovers known knots on a low carrier', () => {
  const fixture = knownFixture();
  const parent = parentFor(fixture.source, fixture.target);
  const sourceSnapshot = structuredClone(fixture.source);
  const proposals = proposeCarrierModulation({
    parent,
    target: fixture.target,
    phaseModel: PHASE_MODEL,
    usefulZone: { start: 0, end: fixture.target.length },
  });

  assert.equal(proposals.length, 2);
  const control = proposals[0];
  const modulated = proposals[1];
  assert.ok(control !== undefined);
  assert.ok(modulated !== undefined);
  assert.deepEqual(control.slots, [0]);
  assert.deepEqual(modulated.slots, [0]);
  assert.equal(control.shapes[0]?.quadrature, undefined);
  const actual = modulated.shapes[0]?.quadrature;
  assert.ok(actual !== undefined);
  assertKnownQuadrature(actual, fixture.quadrature);
  assert.deepEqual(fixture.source, sourceSnapshot);
});

test('real native K1 evaluator exceeds 98% only with carrier modulation', () => {
  const fixture = knownFixture();
  const factory = createResidualStructuralProposer({
    target: fixture.target,
    phaseModel: PHASE_MODEL,
    searchStrategy: 'carrier-modulation',
    usefulZone: { start: 0, end: fixture.target.length },
  });
  const result = runNativeStructuralBeam({
    patch: fixture.source,
    target: fixture.target,
    phaseModel: PHASE_MODEL,
    beamWidth: 4,
    maxDepth: 1,
    maxGroupSize: 1,
    workBudget: WORK_BUDGET,
    maxInner: 8,
    maxBacktracks: 16,
    createProposerSession: factory,
  });

  assert.equal(result.evaluated.length, 2);
  const control = result.evaluated.find(
    (node) =>
      node.value.evaluation?.proposal.shapes[0]?.quadrature ===
      undefined,
  );
  const modulated = result.evaluated.find(
    (node) =>
      node.value.evaluation?.proposal.shapes[0]?.quadrature !==
      undefined,
  );
  assert.ok(control !== undefined);
  assert.ok(modulated !== undefined);
  assert.ok(
    modulated.score.globalSuppressionPercent > 98,
    `modulated global=${modulated.score.globalSuppressionPercent}`,
  );
  assert.ok(
    control.score.globalSuppressionPercent < 98,
    `stationary control global=${control.score.globalSuppressionPercent}`,
  );
  assert.ok(
    modulated.score.globalSuppressionPercent >
      control.score.globalSuppressionPercent,
  );
  assert.equal(
    modulated.value.evaluation?.proposal.origin,
    'carrier-modulation',
  );
  assert.equal(
    control.value.evaluation?.proposal.origin,
    'carrier-modulation',
  );
  assert.equal(
    result.status,
    'refined',
    result.rejectionReason ?? '',
  );
  assert.deepEqual(result.metrics, modulated.score);
  assert.ok(
    result.patch.oscillators[0]?.ampEnv.quadrature !== undefined,
  );
  assert.ok(result.work.used <= WORK_BUDGET);
});

test('four strongest carriers produce adjacent K1 control/modulated pairs', () => {
  const silent = carrier(60, 0.05);
  silent.osc.on = false;
  const patch: ArgCreateSynth = {
    oscillators: [
      carrier(40, 0.04),
      carrier(300, 0.03),
      carrier(50, 0.12),
      silent,
      carrier(70, 0.08),
      carrier(80, 0.16),
      carrier(90, 0.02),
      carrier(100, 0.1),
    ],
  };
  const sampleCount = 4096;
  const target = renderForTarget(patch, sampleCount, PHASE_MODEL);
  const parent = parentFor(patch, target);
  const sourceSnapshot = structuredClone(patch);
  const proposals = proposeCarrierModulation({
    parent,
    target,
    phaseModel: PHASE_MODEL,
    usefulZone: { start: 0, end: sampleCount },
  });

  assert.equal(proposals.length, 8);
  const expectedSlots = [5, 2, 7, 4];
  for (let pair = 0; pair < expectedSlots.length; pair += 1) {
    const control = proposals[pair * 2];
    const modulated = proposals[pair * 2 + 1];
    const expectedSlot = expectedSlots[pair];
    assert.ok(control !== undefined);
    assert.ok(modulated !== undefined);
    assert.ok(expectedSlot !== undefined);
    assert.deepEqual(control.slots, [expectedSlot]);
    assert.deepEqual(modulated.slots, [expectedSlot]);
    assert.equal(control.origin, 'carrier-modulation');
    assert.equal(modulated.origin, 'carrier-modulation');
    assert.equal(control.slots.length, 1);
    assert.equal(control.shapes.length, 1);
    assert.equal(modulated.slots.length, 1);
    assert.equal(modulated.shapes.length, 1);
    const controlShape = control.shapes[0];
    const modulatedShape = modulated.shapes[0];
    assert.ok(controlShape !== undefined);
    assert.ok(modulatedShape !== undefined);
    assert.equal(controlShape.quadrature, undefined);
    assert.ok(modulatedShape.quadrature !== undefined);
    const stationaryShape = { ...modulatedShape };
    delete stationaryShape.quadrature;
    assert.deepEqual(stationaryShape, controlShape);
  }
  assert.deepEqual(
    new Set(proposals.map((proposal) => proposal.slots[0])),
    new Set(expectedSlots),
  );
  assert.deepEqual(patch, sourceSnapshot);
});

test('category estimates cover measured work with and without contributions', () => {
  const shuffledLevels = [
    0.04, 0.08, 0.01, 0.06, 0.03, 0.09, 0.02, 0.07,
  ];
  const cases: readonly {
    name: string;
    sampleCount: number;
    patch: ArgCreateSynth;
    cacheContributions: boolean;
  }[] = [
    {
      name: 'cached single carrier',
      sampleCount: 777,
      patch: { oscillators: [carrier(60, 0.12)] },
      cacheContributions: true,
    },
    {
      name: 'uncached three carriers',
      sampleCount: 1531,
      patch: {
        oscillators: [
          carrier(40, 0.08),
          carrier(75, 0.06),
          carrier(110, 0.1),
        ],
      },
      cacheContributions: false,
    },
    {
      name: 'uncached eight carriers with nontrivial ranking',
      sampleCount: 2049,
      patch: {
        oscillators: shuffledLevels.map((level, index) =>
          carrier(40 + index * 7, level),
        ),
      },
      cacheContributions: false,
    },
  ];

  for (const entry of cases) {
    const target = renderForTarget(
      entry.patch,
      entry.sampleCount,
      PHASE_MODEL,
    );
    const parent = parentFor(
      entry.patch,
      target,
      entry.cacheContributions,
    );
    const input = {
      parent,
      target,
      phaseModel: PHASE_MODEL,
      usefulZone: { start: 0, end: entry.sampleCount },
    };
    const estimate = estimateCarrierModulation(input);
    const actual: WorkEstimate = {};
    const proposals = proposeCarrierModulation(
      input,
      (category, count) => {
        actual[category] = (actual[category] ?? 0) + count;
      },
    );
    assert.ok(proposals.length > 0, entry.name);
    assert.deepEqual(estimateCarrierModulation(input), estimate);
    for (const category of RESIDUAL_STRUCTURAL_WORK_CATEGORIES) {
      const observed = actual[category] ?? 0;
      const bound = estimate[category] ?? 0;
      assert.ok(
        bound >= observed,
        `${entry.name}: ${category} actual ${observed} exceeds estimate ${bound}`,
      );
    }
  }
});

test('eligibility filters carriers and controls retain an unmodulated shape', () => {
  const off = carrier(60, 0.08);
  off.osc.on = false;
  const alreadyModulated = carrier(70, 0.08);
  alreadyModulated.ampEnv.quadrature = {
    times: [0, 0.03],
    sine: [1, 1],
    cosine: [0, 0],
  };
  const lowerBoundary = carrier(20, 0.08);
  lowerBoundary.osc.delay = 5 / SAMPLE_RATE;
  lowerBoundary.ampEnv.attack = 3 / SAMPLE_RATE;
  lowerBoundary.ampEnv.hardStop = true;
  const cases: readonly {
    name: string;
    group: Group;
    expectedProposals: number;
  }[] = [
    { name: 'off', group: off, expectedProposals: 0 },
    {
      name: 'below 20 Hz',
      group: carrier(19, 0.08),
      expectedProposals: 0,
    },
    {
      name: 'above 120 Hz',
      group: carrier(121, 0.08),
      expectedProposals: 0,
    },
    {
      name: 'existing quadrature',
      group: alreadyModulated,
      expectedProposals: 0,
    },
    {
      name: '20 Hz boundary and localized fields',
      group: lowerBoundary,
      expectedProposals: 2,
    },
    {
      name: '120 Hz boundary',
      group: carrier(120, 0.08),
      expectedProposals: 2,
    },
  ];

  for (const entry of cases) {
    const patch: ArgCreateSynth = {
      oscillators: [entry.group],
    };
    const sampleCount = 8820;
    const target = renderForTarget(patch, sampleCount, PHASE_MODEL);
    const parent = parentFor(patch, target);
    const proposals = proposeCarrierModulation({
      parent,
      target,
      phaseModel: PHASE_MODEL,
      usefulZone: { start: 0, end: sampleCount },
    });
    assert.equal(
      proposals.length,
      entry.expectedProposals,
      entry.name,
    );
    if (entry.expectedProposals === 0) {
      continue;
    }
    const controlShape = proposals[0]?.shapes[0];
    const modulatedShape = proposals[1]?.shapes[0];
    assert.ok(controlShape !== undefined);
    assert.ok(modulatedShape !== undefined);
    assert.equal(controlShape.quadrature, undefined);
    assert.deepEqual(
      controlShape,
      shapeFromGroup(entry.group),
      entry.name,
    );
    assert.ok(modulatedShape.quadrature !== undefined);
  }
});

test('failed modulation fit does not emit an orphan stationary control', () => {
  const source: ArgCreateSynth = {
    oscillators: [carrier(60, 0.2)],
  };
  const target = new Int16Array(4096);
  const parent = parentFor(source, target);
  const proposals = proposeCarrierModulation({
    parent,
    target,
    phaseModel: PHASE_MODEL,
    usefulZone: { start: 0, end: target.length },
  });
  assert.deepEqual(proposals, []);
});
