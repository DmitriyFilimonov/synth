import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import { runNativeStructuralBeam } from './native-structural-beam';
import { renderForTarget } from './quadrature-refit';
import { createResidualStructuralProposer } from './residual-structural-proposer';
import {
  patchFromStructuralCandidate,
  type StructuralAtomShape,
} from './structural-atom';
import {
  parseResidualOnsetReplayReport,
  residualOnsetReplayForSeed,
  structuralShapeFromDescription,
} from './structural-onset-replay';
import { parseStructuralOnsetReplayArgs } from './structural-onset-replay-run';

/** Возвращает сохранённое oracle-описание без старых fit-коэффициентов. */
function oracleCandidate(
  shapes: readonly StructuralAtomShape[],
): unknown {
  return {
    slots: shapes.map((_, index) => index),
    atoms: shapes.map((shape, index) => ({
      slot: index,
      delaySamples: shape.delaySamples,
      description: {
        frequency: shape.freqBase,
        freqStart: shape.freqStart,
        duration: shape.ampDuration,
        slope: shape.ampSlope,
        oscDuration: shape.oscDuration,
        oscSlope: shape.oscSlope,
      },
      fit: { startLevel: 999, phase: 999 },
    })),
  };
}

/** Создаёт минимальный report с paired zero и выбранным delayed candidate. */
function oracleReport(
  delayedShapes: readonly StructuralAtomShape[],
  zeroShapes: readonly StructuralAtomShape[] = delayedShapes.map(
    (shape) => ({
      ...shape,
      delaySamples: 0,
    }),
  ),
): unknown {
  return {
    phaseModel: 'integral',
    runs: [
      {
        slug: 'known-late-onset',
        seed: 1,
        bestExactDelayed: {
          candidate: oracleCandidate(delayedShapes),
          sameZero: { candidate: oracleCandidate(zeroShapes) },
        },
      },
    ],
  };
}

/** Полная форма раннего высокого атома. */
function earlyShape(): StructuralAtomShape {
  return {
    freqBase: 6000,
    freqStart: 6000,
    oscDuration: 0.018,
    oscSlope: 0.8,
    ampDuration: 0.04,
    ampEndLevel: 0.001,
    ampSlope: 1.1,
    delaySamples: 0,
    attackSamples: 0,
    hardStop: false,
  };
}

/** Полная форма низкого атома с независимым поздним onset. */
function lateShape(delaySamples: number): StructuralAtomShape {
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

test('oracle replay preserves mixed onsets and ignores stale fitted levels', () => {
  const parsed = parseResidualOnsetReplayReport(
    oracleReport([earlyShape(), lateShape(9000)]),
  );
  const proposals = residualOnsetReplayForSeed(parsed, 1);
  assert.equal(proposals.length, 2);
  const zero = proposals[0];
  const delayed = proposals[1];
  assert.ok(zero !== undefined && delayed !== undefined);
  assert.deepEqual(
    zero.shapes.map((shape) => shape.delaySamples),
    [0, 0],
  );
  assert.deepEqual(
    delayed.shapes.map((shape) => shape.delaySamples),
    [0, 9000],
  );
  assert.deepEqual(delayed.slots, [0, 1]);
  assert.equal(delayed.shapes[1]?.ampDuration, 0.2);
  assert.equal(delayed.shapes[1]?.ampEndLevel, 0.001);
  assert.equal(delayed.shapes[1]?.hardStop, false);
  const late = lateShape(9000);
  assert.deepEqual(
    structuralShapeFromDescription(
      {
        frequency: late.freqBase,
        freqStart: late.freqStart,
        duration: late.ampDuration,
        slope: late.ampSlope,
        oscDuration: late.oscDuration,
        oscSlope: late.oscSlope,
      },
      9000,
    ),
    delayed.shapes[1],
  );
  assert.throws(
    () => residualOnsetReplayForSeed(parsed, 2),
    /Missing onset replay candidate/,
  );
});

test('oracle replay rejects unpaired, duplicate and out-of-range inputs', () => {
  const duplicate = oracleReport([lateShape(300)]) as {
    runs: unknown[];
  };
  duplicate.runs.push(duplicate.runs[0]);
  assert.throws(
    () => parseResidualOnsetReplayReport(duplicate),
    /Duplicate onset replay seed/,
  );
  assert.throws(
    () =>
      parseResidualOnsetReplayReport(
        oracleReport([lateShape(300)], [lateShape(301)]),
      ),
    /Invalid paired zero\/delayed/,
  );
  assert.throws(
    () =>
      parseResidualOnsetReplayReport(oracleReport([lateShape(0)])),
    /Invalid paired zero\/delayed/,
  );
  assert.throws(
    () =>
      parseResidualOnsetReplayReport(
        oracleReport([lateShape(22051)]),
      ),
    /delaySamples\/SAMPLE_RATE/,
  );
  assert.throws(
    () => parseResidualOnsetReplayReport({ runs: [{ seed: 1 }] }),
    /slug|bestExactDelayed/,
  );
  const mismatchedSlot = oracleReport([lateShape(300)]) as {
    runs: [
      {
        bestExactDelayed: {
          candidate: { atoms: [{ slot: number }] };
        };
      },
    ];
  };
  mismatchedSlot.runs[0].bestExactDelayed.candidate.atoms[0].slot = 1;
  assert.throws(
    () => parseResidualOnsetReplayReport(mismatchedSlot),
    /slot must match candidate\.slots/,
  );
});

test('replay CLI requires exact inputs and keeps fixed root-only defaults', () => {
  const parsed = parseStructuralOnsetReplayArgs([
    '--dataset',
    '.',
    '--report',
    'oracle.json',
    '--out',
    'replay',
    '--seeds',
    '1,2,3,4',
    '--work-budget',
    '20000000000',
  ]);
  assert.equal(parsed.beamWidth, 4);
  assert.equal(parsed.workBudget, 20000000000);
  assert.deepEqual(parsed.seeds, [1, 2, 3, 4]);
  assert.throws(
    () => parseStructuralOnsetReplayArgs(['--dataset', '.']),
    /Usage/,
  );
  assert.throws(
    () =>
      parseStructuralOnsetReplayArgs([
        '--dataset',
        '.',
        '--report',
        'oracle.json',
        '--out',
        'replay',
        '--work-budget',
        '1',
        '--max-depth',
        '20',
      ]),
    /Unknown argument/,
  );
});

test('CLI rejects unsafe out before replacing its report or writing protocol', (t) => {
  const root = mkdtempSync('/tmp/opencode/onset-replay-cli-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dataset = join(root, 'dataset');
  mkdirSync(dataset);
  writeFileSync(
    join(dataset, 'manifest.json'),
    JSON.stringify({ phaseModel: 'integral' }),
  );
  const outDir = join(dataset, 'nested');
  const reportPath = `${outDir}.onset-replay.json`;
  const source = JSON.stringify(
    oracleReport([lateShape(300)]),
    null,
    2,
  );
  writeFileSync(reportPath, source);
  const result = spawnSync(
    'npx',
    [
      'tsx',
      join(__dirname, 'structural-onset-replay-run.ts'),
      '--dataset',
      dataset,
      '--report',
      reportPath,
      '--out',
      outDir,
      '--seeds',
      '1',
      '--work-budget',
      '1000000000',
    ],
    {
      cwd: join(__dirname, '../..'),
      encoding: 'utf8',
      timeout: 30000,
    },
  );
  if (result.error !== undefined) {
    throw result.error;
  }
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /--out must not equal or lie inside/);
  assert.equal(readFileSync(reportPath, 'utf8'), source);
  assert.equal(existsSync(outDir), false);
  assert.equal(existsSync(`${reportPath}.tmp`), false);
});

test('native paired replay recovers a late 200 ms atom and beats its zero control', () => {
  const sampleCount = 22050;
  const delayedShapes = [earlyShape(), lateShape(9000)];
  const zeroShapes = delayedShapes.map((shape) => ({
    ...shape,
    delaySamples: 0,
  }));
  const truth = patchFromStructuralCandidate(
    { oscillators: [] },
    {
      slots: [0, 1],
      shapes: delayedShapes,
      coefficients: [0.2, 0.1, 0.3, -0.1],
    },
  );
  const target = renderForTarget(truth, sampleCount, 'integral');
  const baseline = structuredClone(truth);
  for (const oscillator of baseline.oscillators) {
    oscillator.osc.on = false;
  }
  const entries = parseResidualOnsetReplayReport(
    oracleReport(delayedShapes, zeroShapes),
  );
  const factory = createResidualStructuralProposer({
    target,
    phaseModel: 'integral',
    usefulZone: { start: 0, end: sampleCount },
    windows: [],
    shapeVariants: [],
    weakActiveSlotCount: 0,
    injectedCandidates: residualOnsetReplayForSeed(entries, 1),
  });
  const result = runNativeStructuralBeam({
    patch: baseline,
    target,
    phaseModel: 'integral',
    beamWidth: 1,
    maxDepth: 1,
    maxGroupSize: 2,
    workBudget: 1000000000,
    maxInner: 12,
    maxBacktracks: 16,
    createProposerSession: factory,
  });

  assert.equal(
    result.status,
    'refined',
    result.rejectionReason ?? '',
  );
  assert.equal(result.evaluated.length, 2);
  assert.equal(result.expansions.length, 1);
  assert.ok(result.metrics.globalSuppressionPercent > 98);
  const delayedNode = result.evaluated.find((node) =>
    node.value.evaluation?.proposal.shapes.some(
      (shape) => shape.delaySamples === 9000,
    ),
  );
  const zeroNode = result.evaluated.find((node) =>
    node.value.evaluation?.proposal.shapes.every(
      (shape) => shape.delaySamples === 0,
    ),
  );
  assert.ok(delayedNode !== undefined && zeroNode !== undefined);
  assert.ok(
    delayedNode.score.globalSuppressionPercent >
      zeroNode.score.globalSuppressionPercent + 90,
  );
  const selected = result.patch.oscillators.map((oscillator) =>
    Math.round((oscillator.osc.delay ?? 0) * SAMPLE_RATE),
  );
  assert.deepEqual(selected, [0, 9000]);
  const expansion = result.expansions[0];
  assert.ok(expansion !== undefined);
  assert.ok(expansion.cost <= expansion.estimatedWork);
  assert.ok(result.work.used <= 1000000000);
  assert.ok(
    result.samples.every(
      (value, index) => Math.abs(value - (target[index] ?? 0)) <= 1,
    ),
  );
});
