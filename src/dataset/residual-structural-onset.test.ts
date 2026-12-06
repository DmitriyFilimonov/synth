import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import type { ArgCreateSynth } from '../synth';
import {
  estimateStructuralCandidateWork,
  runNativeStructuralBeam,
  type NativeStructuralParent,
} from './native-structural-beam';
import {
  createResidualStructuralProposer,
  RESIDUAL_STRUCTURAL_WORK_CATEGORIES,
} from './residual-structural-proposer';
import { renderDelayedGroup } from './residual-onset-oracle';
import { quantizeRaw } from './quadrature-refit';
import { auditStructuralOnsetDiscoveryBranch } from './structural-onset-discovery-audit';

type Group = ArgCreateSynth['oscillators'][number];

/** Создаёт известный атом с полной огибающей из pursuit bank. */
function tone(arg: {
  frequency: number;
  duration: number;
  on?: boolean;
}): Group {
  return {
    osc: {
      on: arg.on ?? true,
      freqBase: arg.frequency,
      freqStart: arg.frequency,
      duration: arg.duration,
      slope: 1,
      phase: 0.31,
    },
    ampEnv: {
      startLevel: 0.24,
      endLevel: 0.001,
      duration: arg.duration,
      slope: 2,
    },
  };
}

/** Строит silent parent для быстрых ledger/session controls. */
function silentParent(sampleCount: number): NativeStructuralParent {
  const patch = {
    oscillators: [
      tone({ frequency: 80, duration: 0.1, on: false }),
      tone({ frequency: 100, duration: 0.1, on: false }),
    ],
  };
  return {
    patch,
    samples: new Int16Array(sampleCount),
    metrics: {
      globalSuppressionPercent: 0,
      windowedSuppressionPercent: 0,
    },
    rawSum: new Float64Array(sampleCount),
    contributions: [null, null],
    evaluation: null,
    depth: 0,
    nodeKey: 'automatic-onset-empty',
    candidateKey: null,
  };
}

test('automatic mixed K2 finds early and late atoms without injections', () => {
  const sampleCount = 4096;
  const delaySamples = 300;
  const early = tone({ frequency: 6000, duration: 0.005 });
  const late = tone({ frequency: 80, duration: 0.1 });
  const earlySamples = renderDelayedGroup({
    group: early,
    sampleCount,
    phaseModel: 'integral',
  });
  const lateSamples = renderDelayedGroup({
    group: late,
    sampleCount,
    phaseModel: 'integral',
    delaySamples,
  });
  const target = quantizeRaw(
    Float64Array.from(
      { length: sampleCount },
      (_, index) =>
        (earlySamples[index] ?? 0) + (lateSamples[index] ?? 0),
    ),
  );
  const factory = createResidualStructuralProposer({
    target,
    phaseModel: 'integral',
    searchStrategy: 'pursuit-onset',
    usefulZone: { start: 0, end: sampleCount },
    onsetMaxSamples: 350,
    onsetCoarseStepSamples: 50,
  });
  const sessions: Array<ReturnType<typeof factory>> = [];
  const result = runNativeStructuralBeam({
    patch: {
      oscillators: [
        tone({ frequency: 80, duration: 0.1, on: false }),
        tone({ frequency: 100, duration: 0.1, on: false }),
      ],
    },
    target,
    phaseModel: 'integral',
    beamWidth: 1,
    maxDepth: 1,
    maxGroupSize: 2,
    workBudget: 20000000000,
    maxInner: 12,
    maxBacktracks: 16,
    createProposerSession: () => {
      const session = factory();
      sessions.push(session);
      return session;
    },
  });

  assert.equal(
    result.status,
    'refined',
    JSON.stringify({
      rejection: result.rejectionReason,
      canonicalError: result.canonicalError,
      baseline: result.baseline,
      metrics: result.metrics,
      proposed: result.proposed?.metrics ?? null,
      history: result.history.length,
      skips: result.skips,
    }),
  );
  assert.ok(
    result.metrics.globalSuppressionPercent > 98,
    `global=${result.metrics.globalSuppressionPercent} J=${result.metrics.windowedSuppressionPercent} proposed=${result.proposed?.metrics.globalSuppressionPercent ?? 'null'}`,
  );
  assert.ok(result.history.length <= 38);
  assert.ok(
    result.history.every(
      (entry) => entry.proposal.origin === 'pursuit-onset',
    ),
  );
  assert.equal(result.skips.budget.length, 0);
  assert.equal(result.skips.expansionBudget.length, 0);
  const delays = result.patch.oscillators
    .map((oscillator) =>
      Math.round((oscillator.osc.delay ?? 0) * SAMPLE_RATE),
    )
    .sort((a, b) => a - b);
  assert.deepEqual(delays, [0, delaySamples]);
  const zeroBest = Math.max(
    ...result.evaluated
      .filter((node) =>
        node.value.evaluation?.proposal.shapes.every(
          (shape) => shape.delaySamples === 0,
        ),
      )
      .map((node) => node.score.globalSuppressionPercent),
  );
  assert.ok(result.metrics.globalSuppressionPercent > zeroBest + 5);
  const audit = auditStructuralOnsetDiscoveryBranch({
    branch: 'beam',
    history: result.history,
    savedCandidateKey:
      result.status === 'refined'
        ? result.bestAny.candidateKey
        : null,
  });
  assert.equal(audit.pass, true, audit.reasons.join('\n'));
  assert.equal(audit.savedDelayed, true);
  const session = sessions[0];
  assert.ok(session !== undefined);
  assert.equal(result.expansionWork, session.snapshot().cost);
  const expansion = result.expansions[0];
  assert.ok(expansion !== undefined);
  assert.ok(expansion.cost <= expansion.estimatedWork);
  const certificate =
    expansion.estimatedWork +
    6 *
      estimateStructuralCandidateWork({
        atomCount: 1,
        sampleCount,
        maxInner: 12,
        maxBacktracks: 16,
      }) +
    32 *
      estimateStructuralCandidateWork({
        atomCount: 2,
        sampleCount,
        maxInner: 12,
        maxBacktracks: 16,
      });
  assert.ok(certificate <= 20000000000);
  assert.ok(result.work.used <= 20000000000);
});

test('automatic dictionary retains a genuinely late 80 Hz atom at sample 9000', () => {
  const sampleCount = 16384;
  const delaySamples = 9000;
  const late = tone({ frequency: 80, duration: 0.1 });
  const target = quantizeRaw(
    renderDelayedGroup({
      group: late,
      sampleCount,
      phaseModel: 'integral',
      delaySamples,
    }),
  );
  const factory = createResidualStructuralProposer({
    target,
    phaseModel: 'integral',
    searchStrategy: 'pursuit-onset',
    usefulZone: { start: 0, end: sampleCount },
    onsetMaxSamples: 9500,
    onsetCoarseStepSamples: 44,
  });
  const result = runNativeStructuralBeam({
    patch: {
      oscillators: [
        tone({ frequency: 80, duration: 0.1, on: false }),
        tone({ frequency: 100, duration: 0.1, on: false }),
      ],
    },
    target,
    phaseModel: 'integral',
    beamWidth: 1,
    maxDepth: 1,
    maxGroupSize: 2,
    workBudget: 20000000000,
    maxInner: 12,
    maxBacktracks: 16,
    createProposerSession: factory,
  });
  assert.equal(
    result.status,
    'refined',
    JSON.stringify({
      rejection: result.rejectionReason,
      canonicalError: result.canonicalError,
      baseline: result.baseline,
      metrics: result.metrics,
      proposed: result.proposed?.metrics ?? null,
      history: result.history.length,
      skips: result.skips,
    }),
  );
  assert.ok(
    result.metrics.globalSuppressionPercent > 98,
    `global=${result.metrics.globalSuppressionPercent} J=${result.metrics.windowedSuppressionPercent} proposed=${result.proposed?.metrics.globalSuppressionPercent ?? 'null'}`,
  );
  assert.ok(result.history.length <= 38);
  assert.ok(
    result.history.every(
      (entry) => entry.proposal.origin === 'pursuit-onset',
    ),
  );
  assert.ok(
    result.patch.oscillators.some(
      (oscillator) =>
        Math.round((oscillator.osc.delay ?? 0) * SAMPLE_RATE) ===
        delaySamples,
    ),
  );
  const expansion = result.expansions[0];
  assert.ok(expansion !== undefined);
  assert.ok(expansion.cost <= expansion.estimatedWork);
  assert.equal(result.skips.budget.length, 0);
  assert.equal(result.skips.expansionBudget.length, 0);
});

test('empty automatic residual is deterministic and pays measured analysis', () => {
  const sampleCount = 1024;
  const parent = silentParent(sampleCount);
  const factory = createResidualStructuralProposer({
    target: parent.samples,
    phaseModel: 'integral',
    searchStrategy: 'pursuit-onset',
    usefulZone: { start: 0, end: sampleCount },
    onsetMaxSamples: 100,
    onsetCoarseStepSamples: 20,
  });
  const first = factory();
  const estimate = first.estimateExpansion(parent);
  const initial = first.propose(parent);
  assert.deepEqual(initial.candidates, []);
  assert.ok(initial.cost > 0);
  assert.ok(initial.cost <= estimate);
  const snapshot = first.snapshot();
  assert.ok(snapshot.categories.fft > 0);
  assert.ok(snapshot.categories.onsetFit > 0);
  const sum = RESIDUAL_STRUCTURAL_WORK_CATEGORIES.reduce(
    (total, category) => total + snapshot.categories[category],
    0,
  );
  assert.equal(sum, snapshot.categories.total);
  const repeated = first.propose(parent);
  assert.deepEqual(repeated, initial);
  assert.equal(first.snapshot().cost, 2 * initial.cost);
  const independent = factory();
  assert.equal(independent.snapshot().cost, 0);
  assert.deepEqual(independent.propose(parent), initial);
});
