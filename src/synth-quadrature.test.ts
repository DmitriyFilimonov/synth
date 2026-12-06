import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOscillatorGroup,
  createSynth,
  type ArgCreateSynth,
  type PhaseModel,
} from './synth';
import { mapSynthConfigToVector } from './synth-config-to-vector';
import { SAMPLE_RATE } from './consts';
import {
  clonePatch,
  renderForTarget,
  unitGroup,
} from './dataset/quadrature-refit';

type Group = ArgCreateSynth['oscillators'][number];

function carrier(): Group {
  return {
    osc: {
      on: true,
      freqBase: 50,
      freqStart: 50,
      duration: 0.2,
      slope: 1,
      phase: 0.3,
    },
    ampEnv: {
      startLevel: 0.8,
      endLevel: 1,
      duration: 0.5,
      slope: 1,
    },
  };
}

function render(
  group: Group,
  sampleCount: number,
  phaseModel: PhaseModel,
): Float64Array {
  const synth = createOscillatorGroup(group, { phaseModel });
  return Float64Array.from({ length: sampleCount }, (_, index) =>
    synth({ x: index / SAMPLE_RATE }),
  );
}

test('constant identity quadrature preserves PCM in both phase models', () => {
  const source = carrier();
  const identity = {
    ...source,
    ampEnv: {
      ...source.ampEnv,
      quadrature: {
        times: [0, 0.05, 0.1],
        sine: [1, 1, 1],
        cosine: [0, 0, 0],
      },
    },
  };
  for (const phaseModel of ['legacy', 'integral'] as const) {
    assert.deepEqual(
      renderForTarget({ oscillators: [identity] }, 2000, phaseModel),
      renderForTarget({ oscillators: [source] }, 2000, phaseModel),
    );
  }
});

test('piecewise sine and cosine values follow analytic local-time samples', () => {
  const source = carrier();
  const quadrature = {
    times: [0, 0.05, 0.1],
    sine: [1, 0.5, 0],
    cosine: [0, 0, 1],
  };
  for (const phaseModel of ['legacy', 'integral'] as const) {
    const actual = render(
      {
        ...source,
        ampEnv: { ...source.ampEnv, quadrature },
      },
      5000,
      phaseModel,
    );
    for (const [time, sine, cosine] of [
      [0, 1, 0],
      [0.02, 0.8, 0],
      [0.05, 0.5, 0],
      [0.08, 0.2, 0.6],
      [0.1, 0, 1],
    ] as const) {
      const index = Math.round(time * SAMPLE_RATE);
      const phase = 2 * Math.PI * 50 * time + source.osc.phase;
      const expected =
        source.ampEnv.startLevel *
        (sine * Math.sin(phase) + cosine * Math.cos(phase));
      assert.ok(
        Math.abs((actual[index] ?? 0) - expected) < 1e-12,
        `${phaseModel} ${time}: ${actual[index]} != ${expected}`,
      );
    }
  }
});

test('delay shifts quadrature knots and synth copies their arrays', () => {
  const source = carrier();
  source.osc.delay = 0.02;
  const quadrature = {
    times: [0, 0.05],
    sine: [1, 0.5],
    cosine: [0, 0],
  };
  const group = {
    ...source,
    ampEnv: { ...source.ampEnv, quadrature },
  };
  const synth = createOscillatorGroup(group);
  quadrature.times[1] = 0.01;
  quadrature.sine[0] = 0;
  assert.equal(synth({ x: 0.01 }), 0);
  const time = 0.07;
  const local = time - source.osc.delay;
  const expected =
    source.ampEnv.startLevel *
    0.5 *
    Math.sin(2 * Math.PI * 50 * local + source.osc.phase);
  assert.ok(Math.abs(synth({ x: time }) - expected) < 1e-12);
});

test('quadrature validation rejects malformed or lossy vector input', () => {
  const source = carrier();
  const valid = [0, 0.05];
  for (const quadrature of [
    { times: [0], sine: [1], cosine: [0] },
    { times: valid, sine: [1], cosine: [0, 0] },
    { times: [0.05, 0], sine: [1, 1], cosine: [0, 0] },
    { times: valid, sine: [0, 0], cosine: [0, 0] },
    { times: valid, sine: [1, 2], cosine: [0, 0] },
    { times: [0, Number.NaN], sine: [1, 1], cosine: [0, 0] },
  ]) {
    assert.throws(() =>
      createSynth({
        oscillators: [
          {
            ...source,
            ampEnv: { ...source.ampEnv, quadrature },
          },
        ],
      }),
    );
  }
  const patch = {
    oscillators: [
      {
        ...source,
        osc: { ...source.osc, on: false },
        ampEnv: {
          ...source.ampEnv,
          quadrature: {
            times: valid,
            sine: [1, 1],
            cosine: [0, 0],
          },
        },
      },
    ],
  };
  assert.throws(
    () => mapSynthConfigToVector(patch),
    /Localized amplitude patches or quadrature modulation/,
  );
});

test('patch cloning and unit quadratures do not share knot arrays', () => {
  const source = carrier();
  source.ampEnv.quadrature = {
    times: [0, 0.05],
    sine: [1, 0.5],
    cosine: [0, 0.25],
  };
  const patch = { oscillators: [source] };
  const cloned = clonePatch(patch);
  const unit = unitGroup(source, 0);
  assert.notEqual(
    cloned.oscillators[0]?.ampEnv.quadrature?.times,
    source.ampEnv.quadrature.times,
  );
  assert.notEqual(
    unit.ampEnv.quadrature?.sine,
    source.ampEnv.quadrature.sine,
  );
  const clonedQuadrature = cloned.oscillators[0]?.ampEnv.quadrature;
  if (clonedQuadrature !== undefined) {
    (clonedQuadrature.sine as number[])[0] = 0;
  }
  assert.equal(source.ampEnv.quadrature.sine[0], 1);
  assert.equal(unit.ampEnv.startLevel, 1);
});
