import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import { dualWindowInitVector } from '../dual-window-init-vector';
import { parseWav } from '../read-wav';
import type { ArgCreateSynth } from '../synth';
import { writeWav } from '../write-wav';
import { buildRunFeatures } from './extract-features';
import { medianLawMetrics } from './law-metrics';
import {
  parseLawScreeningArgs,
  parseLawScreeningManifest,
  runLawScreening,
  type LawScreeningOptions,
  type LawScreeningReport,
} from './law-screening-run';
import { renderSamples } from './shared';

const SAMPLE_COUNT = 64;
const SLUG = 'synthetic';
const TARGET = 'synthetic.wav';
const CODE_REVISION = 'a'.repeat(40);

interface SyntheticFixture {
  root: string;
  datasetDir: string;
  referenceDir: string;
  wavPath: string;
  referenceFeatures: string[];
}

/** Возвращает небольшой canonical patch с разной формой по сидам. */
function syntheticPatch(seed: number): ArgCreateSynth {
  return {
    oscillators: [
      {
        osc: {
          freqBase: 50 + seed,
          freqStart: 75 + seed * 2,
          duration: 0.2,
          slope: 1,
          phase: 0,
          on: true,
        },
        ampEnv: {
          startLevel: 0.3,
          endLevel: 0.01,
          duration: 0.2,
          slope: 1,
        },
      },
    ],
  };
}

/** Пишет JSON только внутри synthetic temp fixture. */
function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/** Считает SHA реальных байтов synthetic fixture для независимой сверки. */
function fileSha256(path: string): string {
  return createHash('sha256')
    .update(readFileSync(path))
    .digest('hex');
}

/** Создаёт полный match-only dataset без запуска оптимизатора. */
function createFixture(t: TestContext): SyntheticFixture {
  const root = mkdtempSync('/tmp/opencode/law-screening-run-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const datasetDir = join(root, 'dataset');
  const referenceDir = join(root, 'reference');
  const wavPath = join(root, TARGET);
  const slugDir = join(datasetDir, SLUG);
  mkdirSync(slugDir, { recursive: true });
  mkdirSync(referenceDir, { recursive: true });

  const sourcePatch = syntheticPatch(8);
  const sourceSamples = renderSamples(
    sourcePatch,
    (SAMPLE_COUNT + 0.5) / SAMPLE_RATE,
    { phaseModel: 'integral' },
  );
  writeWav({
    samples: sourceSamples,
    sampleRate: SAMPLE_RATE,
    filePath: wavPath,
  });
  const initVector = dualWindowInitVector(
    sourceSamples,
    SAMPLE_RATE,
    50,
    false,
  );
  for (const seed of [1, 2, 3, 4]) {
    const seedDir = join(slugDir, `seed-${seed}`);
    mkdirSync(seedDir);
    const patch = syntheticPatch(seed);
    const result = renderSamples(
      patch,
      (SAMPLE_COUNT + 0.5) / SAMPLE_RATE,
      { phaseModel: 'integral' },
    );
    writeJson(join(seedDir, 'patch.json'), patch);
    writeWav({
      samples: result,
      sampleRate: SAMPLE_RATE,
      filePath: join(seedDir, 'result.wav'),
    });
    writeJson(join(seedDir, 'run.json'), {
      status: 'completed',
      target: TARGET,
      seed,
      maxIterations: 300,
      numOscillators: 50,
      attackBoost: 1,
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:00:01.000Z',
      durationSec: 1,
      suppressionPercent: seed === 1 ? 100 : 1,
      globalSuppressionPercent: seed === 1 ? 100 : 1,
      targetInfo: {
        sampleRate: SAMPLE_RATE,
        numSamples: SAMPLE_COUNT,
        bitsPerSample: 16,
        numChannels: 1,
      },
      error: null,
      resumedFromIteration: null,
      history: [],
    });
    writeJson(
      join(seedDir, 'features.json'),
      buildRunFeatures({
        target: TARGET,
        slug: SLUG,
        seed,
        suppressionPercent: null,
        globalSuppressionPercent: null,
        patch,
        initVector,
      }),
    );
  }
  writeJson(join(datasetDir, 'manifest.json'), {
    createdAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:04.000Z',
    targetsDir: root,
    targets: [TARGET],
    seeds: [1, 2, 3, 4],
    maxIterations: 300,
    numOscillators: 50,
    phaseModel: 'integral',
    attackBoost: 1,
    codeRevision: CODE_REVISION,
    platform: 'linux',
    nodeVersion: 'synthetic',
  });

  const referenceFeatures: string[] = [];
  for (const seed of [1, 2]) {
    const seedDir = join(referenceDir, 'reference-a', `seed-${seed}`);
    mkdirSync(seedDir, { recursive: true });
    const path = join(seedDir, 'features.json');
    writeJson(path, {
      oscillators: [
        {
          role: 'sustain',
          freqBase: 50,
          freqStartToBase: 1.5,
          ampStartLevel: 0.25,
          decaySecToDb: { db20: 0.1 },
        },
        {
          role: 'sustain',
          freqBase: 77,
          freqStartToBase: 1.5,
          ampStartLevel: 0.25,
          decaySecToDb: { db20: 0.1 },
        },
      ],
    });
    referenceFeatures.push(path);
  }
  return {
    root,
    datasetDir,
    referenceDir,
    wavPath,
    referenceFeatures,
  };
}

/** Возвращает явные аргументы runner с новым именем output. */
function options(
  fixture: SyntheticFixture,
  outName = 'report.json',
): LawScreeningOptions {
  return {
    datasetDir: fixture.datasetDir,
    slug: SLUG,
    referenceDir: fixture.referenceDir,
    wavPath: fixture.wavPath,
    outPath: join(fixture.root, outName),
  };
}

/** Читает созданный synthetic report без обращения к реальным датасетам. */
function readReport(path: string): LawScreeningReport {
  return JSON.parse(readFileSync(path, 'utf8')) as LawScreeningReport;
}

/** Проверяет, что runner не оставил output или sibling temp. */
function assertNoOutput(path: string): void {
  assert.equal(existsSync(path), false);
  const parent = join(path, '..');
  const base = path.slice(parent.length + 1);
  const temporary = readdirSync(parent).filter(
    (entry) =>
      entry.startsWith(`.${base}.`) && entry.endsWith('.tmp'),
  );
  assert.deepEqual(temporary, []);
}

/** Рекурсивно хэширует входные файлы, чтобы доказать read-only обход. */
function hashTree(path: string): Record<string, string> {
  const output: Record<string, string> = {};
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) {
      Object.assign(output, hashTree(child));
    } else {
      output[child] = fileSha256(child);
    }
  }
  return output;
}

/** Проверяет обязательные null-поля и отсутствие выбора лучшего сида. */
function assertDiagnosticsOnly(report: LawScreeningReport): void {
  assert.equal(report.status, 'candidate-diagnostics-only');
  assert.equal(report.qualityLawScore, null);
  assert.equal(report.poorKick, null);
  assert.equal(report.q1Pass, null);
  assert.equal(report.q2Pass, null);
  assert.equal(report.q3Pass, null);
  assert.equal(report.q4Pass, null);
  assert.equal(report.q5Pass, null);
  assert.equal(report.independentConfirmations, 1);
  assert.equal(
    Object.prototype.hasOwnProperty.call(report, 'bestSeed'),
    false,
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(report, 'poorKickScore'),
    false,
  );
}

test('CLI writes four-seed diagnostics, explicit SHA and no quality verdict', (t) => {
  const fixture = createFixture(t);
  const before = hashTree(fixture.datasetDir);
  Object.assign(before, hashTree(fixture.referenceDir));
  const sourceBefore = fileSha256(fixture.wavPath);
  const outPath = options(fixture).outPath;
  const result = spawnSync(
    'npx',
    [
      'tsx',
      join(__dirname, 'law-screening-run.ts'),
      '--dataset',
      fixture.datasetDir,
      '--slug',
      SLUG,
      '--reference',
      fixture.referenceDir,
      '--wav',
      fixture.wavPath,
      '--out',
      outPath,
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
    `${JSON.stringify({
      seedCount: 4,
      status: 'candidate-diagnostics-only',
    })}\n`,
  );
  assert.equal(result.stdout.includes(fixture.root), false);

  const report = readReport(outPath);
  assert.equal(report.version, 1);
  assert.equal(report.codeRevision, CODE_REVISION);
  assert.deepEqual(
    report.seeds.map((seed) => seed.seed),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    report.medianMetrics,
    medianLawMetrics(report.seeds.map((seed) => seed.metrics)),
  );
  assert.ok(report.seeds.some((seed) => seed.violations.length > 0));
  assertDiagnosticsOnly(report);
  assert.equal(report.canonicalVerification, 'patch-to-result-pcm');
  assert.equal(report.sourceWav.sha256, sourceBefore);
  assert.equal(report.sourceWav.numSamples, SAMPLE_COUNT);
  assert.equal(
    report.manifest.sha256,
    fileSha256(join(fixture.datasetDir, 'manifest.json')),
  );
  assert.deepEqual(
    report.reference.features.map((feature) => feature.sha256),
    fixture.referenceFeatures.map(fileSha256),
  );
  for (const seed of report.seeds) {
    const seedDir = join(
      fixture.datasetDir,
      SLUG,
      `seed-${seed.seed}`,
    );
    assert.equal(
      seed.artifacts.run.sha256,
      fileSha256(join(seedDir, 'run.json')),
    );
    assert.equal(
      seed.artifacts.patch.sha256,
      fileSha256(join(seedDir, 'patch.json')),
    );
    assert.equal(
      seed.artifacts.result.sha256,
      fileSha256(join(seedDir, 'result.wav')),
    );
    assert.equal(
      seed.artifacts.features.sha256,
      fileSha256(join(seedDir, 'features.json')),
    );
  }
  assert.ok(
    report.warnings.some((warning) => warning.includes('osc.delay')),
  );
  assert.ok(
    report.warnings.some((warning) =>
      warning.includes('accepted law'),
    ),
  );
  assert.ok(
    report.warnings.some(
      (warning) =>
        warning.includes('snapshot') &&
        warning.includes('внешним ожидаемым хэшем'),
    ),
  );
  const after = hashTree(fixture.datasetDir);
  Object.assign(after, hashTree(fixture.referenceDir));
  assert.deepEqual(after, before);
  assert.equal(fileSha256(fixture.wavPath), sourceBefore);
});

test('same inputs produce byte-identical reports independent of out name', async (t) => {
  const fixture = createFixture(t);
  const firstPath = options(fixture, 'first.json').outPath;
  const secondPath = options(fixture, 'second.json').outPath;
  const first = await runLawScreening(options(fixture, 'first.json'));
  const second = await runLawScreening(
    options(fixture, 'second.json'),
  );
  assert.deepEqual(first, second);
  assert.equal(
    readFileSync(firstPath, 'utf8'),
    readFileSync(secondPath, 'utf8'),
  );
  assert.deepEqual(first.options.seeds, [1, 2, 3, 4]);
  assert.equal(
    Object.prototype.hasOwnProperty.call(first.options, 'outPath'),
    false,
  );
});

test('reference SHA follows bytes and malformed reference leaves no out', async (t) => {
  const fixture = createFixture(t);
  const first = await runLawScreening(
    options(fixture, 'before.json'),
  );
  const referencePath = fixture.referenceFeatures[0];
  assert.ok(referencePath !== undefined);
  const beforeSha = first.reference.features[0]?.sha256;
  const value = JSON.parse(readFileSync(referencePath, 'utf8')) as {
    oscillators: Array<{ freqBase: number }>;
  };
  const oscillator = value.oscillators[0];
  assert.ok(oscillator !== undefined);
  oscillator.freqBase = 52;
  writeJson(referencePath, value);
  const second = await runLawScreening(
    options(fixture, 'after.json'),
  );
  assert.notEqual(second.reference.features[0]?.sha256, beforeSha);
  assert.equal(
    second.reference.features[0]?.sha256,
    fileSha256(referencePath),
  );
  writeFileSync(referencePath, '{broken');
  const failedPath = options(fixture, 'broken.json').outPath;
  await assert.rejects(
    runLawScreening(options(fixture, 'broken.json')),
    /reference/,
  );
  assertNoOutput(failedPath);
});

test('missing, failed and extra seeds are rejected without partial out', async (t) => {
  await t.test('missing', async (t) => {
    const fixture = createFixture(t);
    rmSync(join(fixture.datasetDir, SLUG, 'seed-2'), {
      recursive: true,
    });
    const outPath = options(fixture).outPath;
    await assert.rejects(
      runLawScreening(options(fixture)),
      /exactly directories seed-1/,
    );
    assertNoOutput(outPath);
  });
  await t.test('failed', async (t) => {
    const fixture = createFixture(t);
    const runPath = join(
      fixture.datasetDir,
      SLUG,
      'seed-3',
      'run.json',
    );
    const run = JSON.parse(readFileSync(runPath, 'utf8')) as Record<
      string,
      unknown
    >;
    run.status = 'failed';
    run.error = 'synthetic failure';
    writeJson(runPath, run);
    const outPath = options(fixture).outPath;
    await assert.rejects(
      runLawScreening(options(fixture)),
      /must be completed/,
    );
    assertNoOutput(outPath);
  });
  await t.test('extra', async (t) => {
    const fixture = createFixture(t);
    mkdirSync(join(fixture.datasetDir, SLUG, 'seed-5'));
    const outPath = options(fixture).outPath;
    await assert.rejects(
      runLawScreening(options(fixture)),
      /exactly directories seed-1/,
    );
    assertNoOutput(outPath);
  });
});

test('manifest and run configuration mismatches are strict', async (t) => {
  const base = {
    targetsDir: '/synthetic',
    targets: [TARGET],
    seeds: [1, 2, 3, 4],
    maxIterations: 300,
    numOscillators: 50,
    phaseModel: 'integral',
    attackBoost: 1,
    codeRevision: CODE_REVISION,
  };
  assert.equal(
    parseLawScreeningManifest(base).codeRevision,
    CODE_REVISION,
  );
  const mismatches = [
    [{ phaseModel: 'legacy' }, /phaseModel/],
    [{ attackBoost: 2 }, /attackBoost/],
    [{ maxIterations: 299 }, /maxIterations/],
    [{ numOscillators: 49 }, /numOscillators/],
    [{ seeds: [1, 2, 3] }, /seeds/],
    [{ codeRevision: 'A'.repeat(40) }, /codeRevision/],
  ] as const;
  for (const [override, expected] of mismatches) {
    assert.throws(
      () => parseLawScreeningManifest({ ...base, ...override }),
      expected,
    );
  }

  const fixture = createFixture(t);
  const runPath = join(
    fixture.datasetDir,
    SLUG,
    'seed-2',
    'run.json',
  );
  const run = JSON.parse(readFileSync(runPath, 'utf8')) as Record<
    string,
    unknown
  >;
  run.attackBoost = 2;
  writeJson(runPath, run);
  const outPath = options(fixture).outPath;
  await assert.rejects(
    runLawScreening(options(fixture)),
    /seed-2 run\.attackBoost must be 1/,
  );
  assertNoOutput(outPath);
});

test('same-dimensions wrong source WAV leaves no out', async (t) => {
  const fixture = createFixture(t);
  const wrongPath = join(fixture.root, 'wrong-source.wav');
  const wrong = parseWav(readFileSync(fixture.wavPath));
  wrong.samples[0] =
    (wrong.samples[0] ?? 0) === 32767
      ? 32766
      : (wrong.samples[0] ?? 0) + 1;
  writeWav({
    samples: wrong.samples,
    sampleRate: SAMPLE_RATE,
    filePath: wrongPath,
  });
  const wrongOptions = {
    ...options(fixture),
    wavPath: wrongPath,
  };
  await assert.rejects(
    runLawScreening(wrongOptions),
    /source WAV bytes\/SHA-256 do not match manifest target/,
  );
  assertNoOutput(wrongOptions.outPath);
});

test('noncanonical result WAV is rejected before publication', async (t) => {
  const fixture = createFixture(t);
  const resultPath = join(
    fixture.datasetDir,
    SLUG,
    'seed-4',
    'result.wav',
  );
  const wav = parseWav(readFileSync(resultPath));
  wav.samples[0] =
    (wav.samples[0] ?? 0) === 32767
      ? 32766
      : (wav.samples[0] ?? 0) + 1;
  writeWav({
    samples: wav.samples,
    sampleRate: SAMPLE_RATE,
    filePath: resultPath,
  });
  const outPath = options(fixture).outPath;
  await assert.rejects(
    runLawScreening(options(fixture)),
    /patch\.json не совпадает с result\.wav/,
  );
  assertNoOutput(outPath);
});

test('existing out is never replaced and failed validation leaves no temp', async (t) => {
  const fixture = createFixture(t);
  const outPath = options(fixture).outPath;
  writeFileSync(outPath, 'keep');
  await assert.rejects(
    runLawScreening(options(fixture)),
    /--out must name a new file/,
  );
  assert.equal(readFileSync(outPath, 'utf8'), 'keep');
  const temporary = readdirSync(fixture.root).filter(
    (entry) =>
      entry.startsWith('.report.json.') && entry.endsWith('.tmp'),
  );
  assert.deepEqual(temporary, []);
});

test('CLI parser requires exact safe options', () => {
  assert.throws(
    () => parseLawScreeningArgs(['--dataset', '.']),
    /Missing required argument/,
  );
  assert.throws(
    () =>
      parseLawScreeningArgs([
        '--dataset',
        '.',
        '--slug',
        '../bad',
        '--reference',
        '.',
        '--wav',
        'in.wav',
        '--out',
        'out.json',
      ]),
    /safe path segment/,
  );
  assert.throws(
    () =>
      parseLawScreeningArgs([
        '--dataset',
        '.',
        '--dataset',
        '.',
        '--slug',
        SLUG,
        '--reference',
        '.',
        '--wav',
        'in.wav',
        '--out',
        'out.json',
      ]),
    /Duplicate argument/,
  );
});
