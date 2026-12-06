import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  SAMPLE_RATE,
} from '../consts';
import { computeUsefulZone } from '../optimize/evaluate';
import type { ArgCreateSynth } from '../synth';
import {
  buildPursuitDictionary,
  estimatePursuitDictionaryWork,
  pursueResidualAtoms,
  type PursuitDictionaryWorkCategory,
} from './matching-pursuit';
import { renderSamples } from './shared';

/** Короткий атом с известной частотой, огибающей и фазой. */
function atom(arg: {
  frequency: number;
  level: number;
  phase: number;
  duration?: number;
}): ArgCreateSynth['oscillators'][number] {
  const duration = arg.duration ?? 0.02;
  return {
    osc: {
      on: true,
      freqBase: arg.frequency,
      freqStart: arg.frequency,
      duration,
      slope: 1,
      phase: arg.phase,
    },
    ampEnv: {
      startLevel: arg.level,
      endLevel: 0.001,
      duration,
      slope: 2,
    },
  };
}

/** Выключенный слот, который pursuit может заполнить. */
function off(): ArgCreateSynth['oscillators'][number] {
  return {
    osc: {
      on: false,
      freqBase: 50,
      freqStart: 50,
      duration: 0.5,
      slope: 1,
      phase: 0,
    },
    ampEnv: {
      startLevel: 0.001,
      endLevel: 0.001,
      duration: 0.5,
      slope: 1,
    },
  };
}

/** Рендерит 200 мс known-answer target. */
function render(patch: ArgCreateSynth): Int16Array {
  return renderSamples(patch, 0.2, { phaseModel: 'integral' });
}

/** Создаёт независимый нулевой ledger всех категорий словаря. */
function emptyPursuitWork(): Record<
  PursuitDictionaryWorkCategory,
  number
> {
  return {
    window: 0,
    fft: 0,
    peaks: 0,
    waves: 0,
    envelopes: 0,
    localFit: 0,
    sweepBasis: 0,
    sweepSearch: 0,
    shortlist: 0,
  };
}

test('pursuit adds a known short atom into a free slot', () => {
  const source: ArgCreateSynth = {
    oscillators: [atom({ frequency: 800, level: 0.3, phase: 0.7 })],
  };
  const target = render(source);
  const result = pursueResidualAtoms({
    patch: { oscillators: [off()] },
    target,
    phaseModel: 'integral',
    maxSteps: 1,
  });
  assert.equal(result.status, 'refined');
  assert.equal(result.steps.length, 1);
  assert.equal(result.steps[0]?.slot, 0);
  assert.ok(result.metrics.globalSuppressionPercent > 99);
  assert.ok(Math.abs((result.steps[0]?.frequency ?? 0) - 800) < 1);
  assert.equal(result.patch.oscillators.length, 1);
  assert.equal(result.exactEvaluations <= 16, true);
});

test('pursuit recovers a known 6 kHz five-millisecond attack atom', () => {
  const source: ArgCreateSynth = {
    oscillators: [
      atom({
        frequency: 6000,
        level: 0.3,
        phase: 0.7,
        duration: 0.005,
      }),
    ],
  };
  const result = pursueResidualAtoms({
    patch: { oscillators: [off()] },
    target: render(source),
    phaseModel: 'integral',
    maxSteps: 1,
  });
  assert.equal(result.status, 'refined');
  assert.ok(result.metrics.globalSuppressionPercent > 99);
  assert.ok(Math.abs((result.steps[0]?.frequency ?? 0) - 6000) < 3);
  assert.equal(result.steps[0]?.window, 'attack');
});

test('pursuit replaces a harmful oscillator when no slot is free', () => {
  const source: ArgCreateSynth = {
    oscillators: [atom({ frequency: 800, level: 0.3, phase: 0.7 })],
  };
  const wrong = atom({ frequency: 500, level: 0.4, phase: 2 });
  const result = pursueResidualAtoms({
    patch: { oscillators: [wrong] },
    target: render(source),
    phaseModel: 'integral',
    maxSteps: 1,
  });
  assert.equal(result.status, 'refined');
  assert.equal(result.steps[0]?.replacedFrequency, 500);
  assert.ok(result.metrics.globalSuppressionPercent > 99);
});

test('pursuit uses a low sweep template without retuning the source', () => {
  const swept = (
    frequency: number,
    phase: number,
  ): ArgCreateSynth['oscillators'][number] => ({
    osc: {
      on: true,
      freqBase: frequency,
      freqStart: frequency * 1.5,
      duration: 0.1,
      slope: 1,
      phase,
    },
    ampEnv: {
      startLevel: 0.2,
      endLevel: 0.001,
      duration: 0.1,
      slope: 1,
    },
  });
  const template = swept(80, 0.3);
  const missing = swept(50, 0.8);
  const result = pursueResidualAtoms({
    patch: { oscillators: [template, off()] },
    target: render({ oscillators: [template, missing] }),
    phaseModel: 'integral',
    maxSteps: 1,
  });
  assert.equal(result.status, 'refined');
  assert.equal(result.steps[0]?.sweepTemplateIndex, 0);
  assert.ok(result.metrics.globalSuppressionPercent > 99);
  assert.equal(result.patch.oscillators[0]?.osc.freqBase, 80);
  assert.equal(result.patch.oscillators[0]?.osc.freqStart, 120);
});

test('dictionary observer preserves atoms and measures every analysis family', () => {
  const template = atom({ frequency: 80, level: 0.2, phase: 0.3 });
  const missing = atom({ frequency: 50, level: 0.2, phase: 0.8 });
  const target = render({ oscillators: [template, missing] });
  const parent = render({ oscillators: [template] });
  const residual = Float64Array.from(
    target,
    (value, index) =>
      (value - (parent[index] ?? 0)) /
      MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  );
  const zone = computeUsefulZone(Array.from(target), SAMPLE_RATE);
  const input = {
    patch: { oscillators: [template] },
    residual,
    zone,
    phaseModel: 'integral' as const,
    diverseShortlist: true,
  };
  const baseline = buildPursuitDictionary(input);
  const counts = emptyPursuitWork();
  const measured = buildPursuitDictionary({
    ...input,
    work: (category, count) => {
      counts[category] += count;
    },
  });
  assert.deepEqual(measured, baseline);
  const categories: PursuitDictionaryWorkCategory[] = [
    'window',
    'fft',
    'peaks',
    'waves',
    'envelopes',
    'localFit',
    'sweepBasis',
    'sweepSearch',
    'shortlist',
  ];
  for (const category of categories) {
    assert.ok(counts[category] > 0, `${category} was not measured`);
  }
  const estimate = estimatePursuitDictionaryWork({
    sampleCount: target.length,
    patchOscillatorCount: 1,
    usefulEnd: zone.end,
  });
  for (const category of categories) {
    assert.ok(
      counts[category] <= estimate.categories[category],
      `${category}: ${counts[category]} > ${estimate.categories[category]}`,
    );
  }
  assert.deepEqual(
    estimate,
    estimatePursuitDictionaryWork({
      sampleCount: target.length,
      patchOscillatorCount: 1,
      usefulEnd: zone.end,
    }),
  );
  assert.equal(
    estimatePursuitDictionaryWork({
      sampleCount: 16,
      patchOscillatorCount: 0,
      usefulEnd: 15,
    }).total,
    0,
  );
  assert.throws(
    () =>
      estimatePursuitDictionaryWork({
        sampleCount: 16,
        patchOscillatorCount: 0,
        usefulEnd: 17,
      }),
    /estimate dimensions/,
  );
  assert.ok(baseline.descriptions.length > 0);
  const repeated = emptyPursuitWork();
  assert.deepEqual(
    buildPursuitDictionary({
      ...input,
      work: (category, count) => {
        repeated[category] += count;
      },
    }),
    measured,
  );
  assert.deepEqual(repeated, counts);
});

test('exact match returns unchanged and invalid input throws', () => {
  const source: ArgCreateSynth = {
    oscillators: [atom({ frequency: 800, level: 0.3, phase: 0.7 })],
  };
  const target = render(source);
  const result = pursueResidualAtoms({
    patch: source,
    target,
    phaseModel: 'integral',
    maxSteps: 1,
  });
  assert.equal(result.status, 'unchanged');
  assert.deepEqual(result.patch, source);
  assert.throws(
    () => pursueResidualAtoms({ patch: source, target: [] }),
    /Пустой target/,
  );
  assert.throws(
    () =>
      pursueResidualAtoms({
        patch: source,
        target,
        maxSteps: 49,
      }),
    /maxSteps/,
  );
});
