import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  SAMPLE_RATE,
} from '../consts';
import type { ArgCreateSynth } from '../synth';
import {
  createAtomOnsetScanWorkLedger,
  estimateAtomOnsetScanWork,
  estimateAtomShapeRefinementWork,
  estimateMeasuredAtomCandidateFitWork,
  fitMeasuredAtomCandidate,
  isBetterRawAtomCandidate,
  refineScannedAtomShape,
  scanAtomOnsets,
  type AtomOnsetScan,
  type AtomOnsetBasis,
  type AtomOnsetScanWorkLedger,
  type FittedAtomCandidate,
} from './atom-onset-scan';
import { fitQuadratureBlock } from './block-pursuit';
import {
  createBoundedQuadratureObserver,
  createBoundedQuadratureWorkLedger,
  DEFAULT_BOUNDED_QUADRATURE_PROFILE,
  estimateBoundedQuadratureWork,
  type BoundedQuadratureWorkLedger,
} from './bounded-quadrature';
import {
  globalOfSamples,
  type AtomDescription,
} from './matching-pursuit';
import { STRUCTURAL_ONSET_NAVIGATION_PROFILE } from './residual-structural-onset';
import { quantizeRaw, renderGroup } from './quadrature-refit';
import {
  renderClippedQuadrature,
  renderDelayedGroup,
  scanAtomOnsets as scanLegacyAtomOnsets,
} from './residual-onset-oracle';

type OscillatorGroup = ArgCreateSynth['oscillators'][number];

/** Создаёт known-answer тон с независимыми частотой и огибающей. */
function tone(arg: {
  frequency: number;
  duration: number;
  level?: number;
  phase?: number;
}): OscillatorGroup {
  return {
    osc: {
      on: true,
      freqBase: arg.frequency,
      freqStart: arg.frequency,
      duration: arg.duration,
      slope: 1,
      phase: arg.phase ?? 0.31,
    },
    ampEnv: {
      startLevel: arg.level ?? 0.24,
      endLevel: 0.001,
      duration: arg.duration,
      slope: 2,
    },
  };
}

/** Переводит known-answer группу в общий AtomDescription. */
function description(group: OscillatorGroup): AtomDescription {
  return {
    frequency: group.osc.freqBase,
    freqStart: group.osc.freqStart,
    duration: group.ampEnv.duration,
    slope: group.ampEnv.slope,
    oscDuration: group.osc.duration,
    oscSlope: group.osc.slope,
    window: 'attack',
    localGain: 0,
    peakMagnitude: 1,
    sweepTemplateIndex: null,
  };
}

/** Рендерит target с явным onset в отсчётах. */
function targetWithDelay(
  group: OscillatorGroup,
  sampleCount: number,
  delaySamples: number,
): Int16Array {
  return quantizeRaw(
    renderDelayedGroup({
      group,
      sampleCount,
      phaseModel: 'integral',
      delaySamples,
    }),
  );
}

/** Считает canonical global непрерывного candidate без сохранения WAV. */
function candidateGlobal(
  candidate: FittedAtomCandidate | null,
  target: Int16Array,
): number {
  if (candidate === null) {
    return -Infinity;
  }
  const rendered = renderClippedQuadrature({
    rawWithout: new Float64Array(target.length),
    basis: candidate.atoms.flatMap((atom) => [
      atom.sine,
      atom.cosine,
    ]),
    fits: candidate.fits,
  });
  return globalOfSamples(rendered.samples, Array.from(target));
}

/** Проверяет каждое поле bounded ledger против static upper bound. */
function assertBoundedWorkAtMost(
  actual: BoundedQuadratureWorkLedger,
  estimate: BoundedQuadratureWorkLedger,
  label: string,
): void {
  for (const key of Object.keys(
    actual,
  ) as (keyof BoundedQuadratureWorkLedger)[]) {
    assert.ok(
      actual[key] <= estimate[key],
      `${label}.${key}: actual=${actual[key]} estimate=${estimate[key]}`,
    );
  }
}

/** Проверяет N-pass, bookkeeping, solver и total против scan estimate. */
function assertScanWorkAtMost(
  actual: AtomOnsetScanWorkLedger,
  estimate: AtomOnsetScanWorkLedger,
  label: string,
): void {
  for (const key of Object.keys(
    actual,
  ) as (keyof AtomOnsetScanWorkLedger)[]) {
    if (key === 'boundedFit') {
      continue;
    }
    assert.ok(
      actual[key] <= estimate[key],
      `${label}.${key}: actual=${actual[key]} estimate=${estimate[key]}`,
    );
  }
  assertBoundedWorkAtMost(
    actual.boundedFit,
    estimate.boundedFit,
    `${label}.boundedFit`,
  );
}

/** Сравнивает PCM basis buffers именно побайтово, а не только по значениям. */
function assertCandidateBasisBytes(
  actual: FittedAtomCandidate | null,
  expected: FittedAtomCandidate | null,
): void {
  assert.deepEqual(actual, expected);
  if (actual === null || expected === null) {
    return;
  }
  for (let index = 0; index < actual.atoms.length; index += 1) {
    const actualAtom: AtomOnsetBasis | undefined =
      actual.atoms[index];
    const expectedAtom: AtomOnsetBasis | undefined =
      expected.atoms[index];
    assert.ok(actualAtom !== undefined && expectedAtom !== undefined);
    for (const key of ['sine', 'cosine'] as const) {
      const actualBytes: Buffer = Buffer.from(
        actualAtom[key].buffer,
        actualAtom[key].byteOffset,
        actualAtom[key].byteLength,
      );
      const expectedBytes: Buffer = Buffer.from(
        expectedAtom[key].buffer,
        expectedAtom[key].byteOffset,
        expectedAtom[key].byteLength,
      );
      assert.deepEqual(actualBytes, expectedBytes);
    }
  }
}

/** Глубоко и побайтово сравнивает обе ветки scan result. */
function assertSameScan(
  actual: AtomOnsetScan,
  expected: AtomOnsetScan,
): void {
  assert.deepEqual(actual, expected);
  assertCandidateBasisBytes(actual.zero, expected.zero);
  assertCandidateBasisBytes(actual.delayed, expected.delayed);
}

/** Возвращает минимальный candidate для проверки raw-RSS tie. */
function tieCandidate(
  delaySamples: number,
  rawRss: number,
): FittedAtomCandidate {
  const group = tone({ frequency: 100, duration: 0.01 });
  return {
    mode: 'K1',
    slots: [],
    atoms: [
      {
        description: description(group),
        delaySamples,
        sine: new Float64Array(),
        cosine: new Float64Array(),
      },
    ],
    fits: [],
    rawRss,
  };
}

test('pure scan recovers zero onset and genuinely refined onset 300', () => {
  const sampleCount = 8192;
  const group = tone({ frequency: 6000, duration: 0.005 });
  const shape = description(group);
  const zeroTarget = targetWithDelay(group, sampleCount, 0);
  const zeroWork = createAtomOnsetScanWorkLedger();
  const zero = scanAtomOnsets({
    description: shape,
    target: zeroTarget,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 500,
    coarseStepSamples: 44,
    work: zeroWork,
  });
  assert.ok(zero.zero !== null);
  assert.ok(candidateGlobal(zero.zero, zeroTarget) > 98);
  assert.ok(zero.zero.rawRss < 1e-5);
  if (zero.delayed !== null) {
    assert.ok(zero.delayed.rawRss >= zero.zero.rawRss - 1e-12);
  }

  const lateTarget = targetWithDelay(group, sampleCount, 300);
  const lateWork = createAtomOnsetScanWorkLedger();
  const late = scanAtomOnsets({
    description: shape,
    target: lateTarget,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 500,
    coarseStepSamples: 44,
    work: lateWork,
  });
  assert.equal(late.delayed?.atoms[0]?.delaySamples, 300);
  assert.ok(candidateGlobal(late.delayed, lateTarget) > 98);
  assert.ok(
    candidateGlobal(late.delayed, lateTarget) >
      candidateGlobal(late.zero, lateTarget) + 50,
  );
  assertScanWorkAtMost(
    lateWork,
    estimateAtomOnsetScanWork({
      sampleCount,
      usefulEnd: sampleCount,
      maxOnsetSamples: 500,
      coarseStepSamples: 44,
    }),
    'late300',
  );
});

test('pure scan finds 80 Hz onset 9000 when N leaves enough sustain', () => {
  const sampleCount = 32768;
  const delaySamples = 9000;
  const group = tone({ frequency: 80, duration: 0.16 });
  const target = targetWithDelay(group, sampleCount, delaySamples);
  const work = createAtomOnsetScanWorkLedger();
  const result = scanAtomOnsets({
    description: description(group),
    target,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 9500,
    coarseStepSamples: 44,
    work,
  });
  assert.equal(result.delayed?.atoms[0]?.delaySamples, delaySamples);
  assert.ok(candidateGlobal(result.delayed, target) > 98);
  assert.ok(
    candidateGlobal(result.delayed, target) >
      candidateGlobal(result.zero, target) + 50,
  );
  assert.equal(work.zeroBasisRenders, 2);
  assert.equal(work.basisShifts, 2 * (result.onsetEvaluations - 1));
  assert.equal(work.residualPasses, result.onsetEvaluations);
  assert.equal(work.gramPasses, 3 * result.onsetEvaluations);
  assert.equal(work.rhsPasses, 2 * result.onsetEvaluations);
  assertScanWorkAtMost(
    work,
    estimateAtomOnsetScanWork({
      sampleCount,
      usefulEnd: sampleCount,
      maxOnsetSamples: 9500,
      coarseStepSamples: 44,
    }),
    'late9000',
  );
});

test('tried-set skips explicit-max and refinement duplicate onsets', () => {
  const sampleCount = 64;
  const group = tone({ frequency: 6000, duration: 0.005 });
  const work = createAtomOnsetScanWorkLedger();
  const result = scanAtomOnsets({
    description: description(group),
    target: new Int16Array(sampleCount),
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 1,
    coarseStepSamples: 1,
    work,
  });
  assert.equal(result.onsetEvaluations, 2);
  assert.equal(result.quadratureFitEvaluations, 2);
  assert.equal(result.basisRenders, 4);
  assert.equal(result.zero, null);
  assert.equal(result.delayed, null);
  assert.equal(work.coarseOnsetProbes, 2);
  assert.equal(work.refinedOnsetProbes, 0);
  assert.equal(work.duplicateOnsetSkips, 1);
  const beforeEstimate = structuredClone(work);
  const estimate = estimateAtomOnsetScanWork({
    sampleCount,
    usefulEnd: sampleCount,
    maxOnsetSamples: 1,
    coarseStepSamples: 1,
  });
  assert.deepEqual(work, beforeEstimate);
  assertScanWorkAtMost(work, estimate, 'duplicate');
});

test('repeated pure calls are deterministic and ledgers stay independent', () => {
  const sampleCount = 2048;
  const group = tone({ frequency: 173, duration: 0.02 });
  const target = targetWithDelay(group, sampleCount, 17);
  const options = {
    description: description(group),
    target,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral' as const,
    usefulEnd: sampleCount,
    maxOnsetSamples: 40,
    coarseStepSamples: 8,
  };
  const firstWork = createAtomOnsetScanWorkLedger();
  const secondWork = createAtomOnsetScanWorkLedger();
  const first = scanAtomOnsets({ ...options, work: firstWork });
  const second = scanAtomOnsets({ ...options, work: secondWork });
  assertSameScan(first, second);
  assert.deepEqual(firstWork, secondWork);
  assert.notEqual(firstWork, secondWork);
  assert.notEqual(firstWork.boundedFit, secondWork.boundedFit);
  assert.equal(first.delayed?.atoms[0]?.delaySamples, 17);
});

test('observer off preserves pure and legacy results deeply and bytewise', () => {
  const sampleCount = 4096;
  const group = tone({ frequency: 6000, duration: 0.005 });
  const target = targetWithDelay(group, sampleCount, 101);
  const options = {
    description: description(group),
    target,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral' as const,
    usefulEnd: sampleCount,
    maxOnsetSamples: 180,
    coarseStepSamples: 20,
  };
  const legacy = scanLegacyAtomOnsets(options);
  const pure = scanAtomOnsets(options);
  const work = createAtomOnsetScanWorkLedger();
  const observed = scanAtomOnsets({ ...options, work });
  assertSameScan(pure, legacy);
  assertSameScan(observed, legacy);
  assert.equal(legacy.delayed?.atoms[0]?.delaySamples, 101);
});

test('empty and degenerate fits return null without hiding solver work', () => {
  const emptyLedger = createBoundedQuadratureWorkLedger();
  const empty = fitQuadratureBlock({
    basis: [],
    target: [],
    rawWithout: new Float64Array(),
    observer: createBoundedQuadratureObserver(emptyLedger),
  });
  assert.equal(empty, null);
  assert.equal(emptyLedger.total, 0);

  const degenerateLedger = createBoundedQuadratureWorkLedger();
  const degenerate = fitQuadratureBlock({
    basis: [new Float64Array(8), new Float64Array(8)],
    target: new Int16Array(8),
    rawWithout: new Float64Array(8),
    observer: createBoundedQuadratureObserver(degenerateLedger),
  });
  assert.equal(degenerate, null);
  assert.equal(degenerateLedger.solverCalls, 1);
  assert.equal(degenerateLedger.linearSolveAttempts, 0);
  assertBoundedWorkAtMost(
    degenerateLedger,
    estimateBoundedQuadratureWork(1),
    'degenerate',
  );
});

test('bounded observer counts grid/refinement/solves and preserves fits', () => {
  const basis = [
    Float64Array.from([2, 0]),
    Float64Array.from([0, 1]),
  ];
  const target = Float64Array.from([
    2 * MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
    MAX_AMPLITUDE_16_BIT_WAV_ENCODED,
  ]);
  const options = {
    basis,
    target,
    rawWithout: new Float64Array(2),
  };
  const expected = fitQuadratureBlock(options);
  const ledger = createBoundedQuadratureWorkLedger();
  const observed = fitQuadratureBlock({
    ...options,
    observer: createBoundedQuadratureObserver(ledger),
  });
  assert.deepEqual(observed, expected);
  assert.equal(ledger.solverCalls, 1);
  assert.equal(ledger.unconstrainedLinearSolves, 1);
  assert.equal(ledger.boundaryStates, 2);
  assert.equal(ledger.gridProbes, 256);
  assert.ok(ledger.stateEvaluations >= ledger.gridProbes);
  assert.ok(ledger.refinementProbes > 0);
  assert.ok(ledger.refinementSeeds > 0);
  assert.ok(ledger.stateScalarWork > 0);
  assert.ok(ledger.linearSolveScalarWork > 0);
  assertBoundedWorkAtMost(
    ledger,
    estimateBoundedQuadratureWork(1),
    'bounded-known-answer',
  );
});

test('deterministic K1/K2 fit fuzz never exceeds bounded estimates', () => {
  for (const atomCount of [1, 2] as const) {
    for (let seed = 0; seed < 3; seed += 1) {
      const sampleCount = 12;
      const basis = Array.from(
        { length: atomCount * 2 },
        (_, column) =>
          Float64Array.from({ length: sampleCount }, (_, index) => {
            const angle =
              (index + 1) * (column + 2) * 0.73 + seed * 0.19;
            return (
              Math.sin(angle) + 0.17 * Math.cos(angle * (seed + 1))
            );
          }),
      );
      const target = Float64Array.from(
        { length: sampleCount },
        (_, index) =>
          (((index * 37 + seed * 29 + atomCount * 11) % 23) - 11) *
          (MAX_AMPLITUDE_16_BIT_WAV_ENCODED / 5),
      );
      const options = {
        basis,
        target,
        rawWithout: new Float64Array(sampleCount),
      };
      const expected = fitQuadratureBlock(options);
      const ledger = createBoundedQuadratureWorkLedger();
      const actual = fitQuadratureBlock({
        ...options,
        observer: createBoundedQuadratureObserver(ledger),
      });
      assert.deepEqual(actual, expected);
      assertBoundedWorkAtMost(
        ledger,
        estimateBoundedQuadratureWork(atomCount),
        `fuzz-${atomCount}-${seed}`,
      );
    }
  }
});

test('raw RSS ties choose the smaller total delay', () => {
  const later = tieCandidate(9, 4);
  assert.equal(
    isBetterRawAtomCandidate(tieCandidate(3, 4), later),
    true,
  );
  assert.equal(
    isBetterRawAtomCandidate(tieCandidate(12, 4), later),
    false,
  );
  assert.equal(
    isBetterRawAtomCandidate(tieCandidate(3, 4 + 2e-15), later),
    false,
  );
});

test('default coarse and maximum constants retain legacy timing', () => {
  const estimate = estimateAtomOnsetScanWork({
    sampleCount: SAMPLE_RATE,
    usefulEnd: SAMPLE_RATE,
  });
  assert.ok(estimate.coarseOnsetProbes > 0);
  assert.ok(estimate.total > estimate.sampleWork);
  const zeroEstimate = estimateAtomOnsetScanWork({
    sampleCount: 16,
    usefulEnd: 0,
  });
  assert.equal(zeroEstimate.fitEvaluations, 1);
  assert.equal(zeroEstimate.zeroBasisRenders, 2);
  assert.equal(zeroEstimate.basisShifts, 0);
});

test('zero-onset production render remains the source of the scan basis', () => {
  const sampleCount = 256;
  const group = tone({ frequency: 220, duration: 0.01 });
  const work = createAtomOnsetScanWorkLedger();
  const result = scanAtomOnsets({
    description: description(group),
    target: targetWithDelay(group, sampleCount, 0),
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 0,
    work,
  });
  const zeroAtom = result.zero?.atoms[0];
  assert.ok(zeroAtom !== undefined);
  const expected = [0, Math.PI / 2].map((phase) =>
    renderGroup(
      {
        osc: { ...group.osc, phase },
        ampEnv: { ...group.ampEnv, startLevel: 1 },
      },
      sampleCount,
      'integral',
    ),
  );
  assert.deepEqual(zeroAtom.sine, expected[0]);
  assert.deepEqual(zeroAtom.cosine, expected[1]);
  assert.equal(result.onsetEvaluations, 1);
  assert.equal(work.rssPasses, 1);
});

test('measured K2 joint fit charges ten Gram and four RHS passes', () => {
  const sampleCount = 4096;
  const low = tone({ frequency: 80, duration: 0.1 });
  const high = tone({ frequency: 6000, duration: 0.005 });
  const lowTarget = targetWithDelay(low, sampleCount, 0);
  const highTarget = targetWithDelay(high, sampleCount, 0);
  const target = Int16Array.from(
    lowTarget,
    (value, index) => value + (highTarget[index] ?? 0),
  );
  const scanZero = (group: OscillatorGroup): AtomOnsetBasis => {
    const result = scanAtomOnsets({
      description: description(group),
      target,
      rawWithout: new Float64Array(sampleCount),
      phaseModel: 'integral',
      usefulEnd: sampleCount,
      maxOnsetSamples: 0,
    });
    const atom = result.zero?.atoms[0];
    assert.ok(atom !== undefined);
    return atom;
  };
  const work = createAtomOnsetScanWorkLedger();
  const candidate = fitMeasuredAtomCandidate({
    mode: 'K2',
    slots: [0, 1],
    atoms: [scanZero(low), scanZero(high)],
    target,
    rawWithout: new Float64Array(sampleCount),
    work,
  });
  assert.ok(candidate !== null);
  assert.equal(work.residualPasses, 1);
  assert.equal(work.gramPasses, 10);
  assert.equal(work.rhsPasses, 4);
  assert.equal(work.rssPasses, 1);
  assertScanWorkAtMost(
    work,
    estimateMeasuredAtomCandidateFitWork(2, sampleCount),
    'measured-k2',
  );
});

test('delayed refinement never turns a positive onset into zero', () => {
  const sampleCount = 256;
  const group = tone({ frequency: 220, duration: 0.01 });
  const target = targetWithDelay(group, sampleCount, 0);
  const shape = description(group);
  const scan = scanAtomOnsets({
    description: shape,
    target,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 1,
    coarseStepSamples: 1,
  });
  assert.ok(scan.delayed !== null);
  const work = createAtomOnsetScanWorkLedger();
  const refined = refineScannedAtomShape({
    description: shape,
    scan,
    target,
    rawWithout: new Float64Array(sampleCount),
    phaseModel: 'integral',
    usefulEnd: sampleCount,
    maxOnsetSamples: 1,
    work,
  });
  assert.ok(refined.delayed !== null);
  assert.ok((refined.delayed.atoms[0]?.delaySamples ?? 0) > 0);
  assert.equal(refined.zero?.atoms[0]?.delaySamples, 0);
  assertScanWorkAtMost(
    work,
    estimateAtomShapeRefinementWork({
      description: shape,
      sampleCount,
      usefulEnd: sampleCount,
      maxOnsetSamples: 1,
    }),
    'near-zero-refinement',
  );
});

test('default and navigation profiles cannot mutate global searches', () => {
  assert.equal(
    Object.isFrozen(DEFAULT_BOUNDED_QUADRATURE_PROFILE),
    true,
  );
  assert.equal(
    Object.isFrozen(STRUCTURAL_ONSET_NAVIGATION_PROFILE),
    true,
  );
});
