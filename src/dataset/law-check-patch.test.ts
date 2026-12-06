import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ArgCreateSynth } from '../synth';
import {
  patchToLawOscs,
  referenceMetrics,
  referenceMetricsFromFeatures,
  violations,
  type RunFeatures,
} from './law-check-patch';
import type { LawMetrics } from './law-metrics';

/** Возвращает патч с известными огибающими и без WAV-классификации. */
function knownPatch(): ArgCreateSynth {
  return {
    oscillators: [
      {
        osc: {
          freqBase: 50,
          freqStart: 75,
          duration: 0.2,
          slope: 1,
          phase: 0,
          on: true,
        },
        ampEnv: {
          startLevel: 0.5,
          endLevel: 0.01,
          duration: 0.2,
          slope: 1,
        },
      },
      {
        osc: {
          freqBase: 3000,
          freqStart: 3060,
          duration: 0.04,
          slope: 1,
          phase: 0,
          on: true,
        },
        ampEnv: {
          startLevel: 0.25,
          endLevel: 0.01,
          duration: 0.04,
          slope: 1,
        },
      },
    ],
  };
}

/** Возвращает полный набор метрик для проверки строк правил. */
function metrics(overrides: Partial<LawMetrics>): LawMetrics {
  return {
    bodySweepMedian: 1.2,
    upperSweepMedian: 1,
    nearIntFraction: 0.2,
    top3Share: 0.7,
    top3MaxFreq: 100,
    lowBandTop1Share: 0.5,
    lowBandEffectiveCount: 2,
    sustainCount: 4,
    ...overrides,
  };
}

test('patchToLawOscs keeps the known fallback roles and features', () => {
  const oscillators = patchToLawOscs(knownPatch());
  assert.equal(oscillators.length, 2);
  const sustain = oscillators[0];
  const transient = oscillators[1];
  assert.ok(sustain !== undefined && transient !== undefined);
  assert.deepEqual(
    { ...sustain, decayDb20Sec: null },
    {
      role: 'sustain',
      freqBase: 50,
      freqStartToBase: 1.5,
      ampStartLevel: 0.5,
      decayDb20Sec: null,
    },
  );
  assert.ok(Math.abs((sustain.decayDb20Sec ?? 0) - 0.1) < 1e-12);
  assert.equal(transient.role, 'transient');
  assert.equal(transient.freqBase, 3000);
  assert.equal(transient.freqStartToBase, 1.02);
  assert.equal(transient.ampStartLevel, 0.25);
  assert.ok(Math.abs((transient.decayDb20Sec ?? 0) - 0.02) < 1e-12);
});

test('referenceMetricsFromFeatures keeps per-target seed medians', () => {
  const feature = (sweep: number): RunFeatures => ({
    oscillators: [
      {
        role: 'sustain',
        freqBase: 50,
        freqStartToBase: sweep,
        ampStartLevel: 0.5,
        decaySecToDb: { db20: 0.1 },
      },
    ],
  });
  const references = referenceMetricsFromFeatures([
    [feature(1.4), feature(1.8)],
    [null],
  ]);
  assert.equal(references.length, 1);
  assert.equal(references[0]?.bodySweepMedian, 1.6);
  assert.equal(references[0]?.sustainCount, 1);
});

test('violations preserves every numeric threshold and Russian string', () => {
  const references = [
    metrics({}),
    metrics({
      bodySweepMedian: 1.4,
      upperSweepMedian: 1.1,
      nearIntFraction: 0.3,
      top3Share: 0.8,
      top3MaxFreq: 120,
      lowBandTop1Share: 0.6,
    }),
  ];
  const actual = violations(
    metrics({
      bodySweepMedian: 0.9,
      upperSweepMedian: 1.2,
      nearIntFraction: 0.4,
      top3Share: 0.6,
      top3MaxFreq: 130,
      lowBandTop1Share: 0.7,
    }),
    references,
  );
  assert.deepEqual(actual, [
    'тело свипует вверх: медиана 0.90 < 1, у эталонов минимум 1.20',
    'верх свипует: 1.20 выше эталонного 1.10',
    'слишком гармоничен: 0.40 выше эталонного 0.30',
    'иерархия низа слабее: доля top3 0.60 ниже эталонной 0.70',
    'низ концентрируется в одном компоненте: доля top1 0.70 выше эталонной 0.60',
    'энергия низа выше тела: 130 Гц выше эталонного 120 Гц',
  ]);
});

test('direct law-check CLI keeps its known JSON and reference scan', async (t) => {
  const root = mkdtempSync('/tmp/opencode/law-check-patch-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const reference = join(root, 'reference');
  const seed = join(reference, 'known', 'seed-1');
  mkdirSync(seed, { recursive: true });
  const feature: RunFeatures = {
    oscillators: [
      {
        role: 'sustain',
        freqBase: 50,
        freqStartToBase: 1.5,
        ampStartLevel: 0.5,
        decaySecToDb: { db20: 0.1 },
      },
    ],
  };
  writeFileSync(join(seed, 'features.json'), JSON.stringify(feature));
  const patch = knownPatch();
  patch.oscillators = patch.oscillators.slice(0, 1);
  const patchPath = join(root, 'patch.json');
  writeFileSync(patchPath, JSON.stringify(patch));
  const expectedMetrics: LawMetrics = {
    bodySweepMedian: 1.5,
    upperSweepMedian: null,
    nearIntFraction: 1,
    top3Share: 1,
    top3MaxFreq: 50,
    lowBandTop1Share: 1,
    lowBandEffectiveCount: 1,
    sustainCount: 1,
  };
  assert.deepEqual(await referenceMetrics(reference), [
    expectedMetrics,
  ]);
  const result = spawnSync(
    'npx',
    [
      'tsx',
      join(__dirname, 'law-check-patch.ts'),
      '--dataset',
      reference,
      '--patch',
      patchPath,
    ],
    {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 30_000,
    },
  );
  if (result.error !== undefined) {
    throw result.error;
  }
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(
    result.stdout,
    `${JSON.stringify(
      { metrics: expectedMetrics, violations: [] },
      null,
      2,
    )}\n`,
  );
  assert.equal(
    readFileSync(patchPath, 'utf8'),
    JSON.stringify(patch),
  );
});
