import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { JobRecord } from '../api/services/job-store';
import { SAMPLE_RATE } from '../consts';
import { parseWav } from '../read-wav';
import type { ArgCreateSynth, PhaseModel } from '../synth';
import { writeWav } from '../write-wav';
import {
  createEnhanceBlindTournamentPlan,
  type EnhanceBlindSeed,
} from './enhance-blind-tournament';
import {
  parseEnhanceBlindTournamentArgs,
  parseEnhanceQ5Manifest,
  prepareEnhanceBlindTournament,
  prepareEnhanceBlindTournamentWithDependencies,
  type EnhanceBlindTournamentCliOptions,
  type EnhanceBlindTournamentMapping,
  type EnhanceBlindTournamentReport,
  type EnhanceQ5InputManifest,
} from './enhance-blind-tournament-run';
import { renderSamples } from './shared';

const SAMPLE_COUNT = 512;
const PROTOCOL_SEED = 17;
const PHASE: PhaseModel = 'integral';
const CODE_REVISION = '0123456789abcdef0123456789abcdef01234567';
const SEEDS: readonly EnhanceBlindSeed[] = [1, 2, 3, 4];

/** Полностью синтетический вход; он не адресует реальные jobs или dataset. */
interface SyntheticFixture {
  root: string;
  jobsDir: string;
  priorsPath: string;
  manifestPath: string;
  manifest: EnhanceQ5InputManifest;
  originalBytes: Map<number, Buffer>;
  resultBytes: Map<string, Buffer>;
}

/** Считает SHA-256 fixture-байтов для закрепления в manifest. */
function sha256ForTest(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Создаёт изолированный temp root и удаляет его после теста. */
async function createTempRoot(t: TestContext): Promise<string> {
  const root = await mkdtemp(
    join('/tmp/opencode', 'enhance-blind-test-'),
  );
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

/** Ключ fixture-map, не попадающий в публичный пакет. */
function resultKey(targetIndex: number, seed: number): string {
  return `${targetIndex}:${seed}`;
}

/** Возвращает явный synthetic job id, который public файлы обязаны скрыть. */
function syntheticJobId(targetIndex: number, seed: number): string {
  return `synthetic-private-job-${targetIndex}-${seed}`;
}

/** Возвращает путь к одному артефакту synthetic job. */
function jobArtifact(
  fixture: SyntheticFixture,
  targetIndex: number,
  seed: number,
  suffix: string,
): string {
  return join(
    fixture.jobsDir,
    `${syntheticJobId(targetIndex, seed)}${suffix}`,
  );
}

/**
 * Строит разные patches с delay, attack, hardStop и quadrature.
 * Это known-answer PCM, а не результат запуска match или enhance.
 */
function knownPatch(
  variant: number,
  enhanced: boolean,
): ArgCreateSynth {
  const base = 70 + variant * 9 + (enhanced ? 3 : 0);
  return {
    oscillators: [
      {
        osc: {
          freqBase: base,
          freqStart: base + 24,
          duration: 0.04,
          slope: 1.2,
          phase: variant * 0.03,
          on: true,
          delay: (variant % 3) / SAMPLE_RATE,
        },
        ampEnv: {
          startLevel: 0.11 + variant * 0.002 + (enhanced ? 0.01 : 0),
          endLevel: 0.001,
          duration: 0.008,
          slope: 1,
          attack: 2 / SAMPLE_RATE,
          hardStop: true,
          quadrature: {
            times: [0, 0.004, 0.008],
            sine: [0.8, 0.6, 0.2],
            cosine: [0.2, enhanced ? 0.4 : 0.3, 0.1],
          },
        },
      },
    ],
  };
}

/** Рендерит fixture через тот же core helper, не запуская оптимизацию. */
function fixtureSamples(patch: ArgCreateSynth): Int16Array {
  return renderSamples(patch, (SAMPLE_COUNT + 0.5) / SAMPLE_RATE, {
    phaseModel: PHASE,
  });
}

/**
 * Добавляет валидный пустой unknown chunk, сохраняя весь PCM без изменений.
 * RIFF size увеличивается на восемь байтов заголовка нового chunk.
 */
function appendEmptyUnknownChunk(bytes: Buffer): Buffer {
  const extended = Buffer.alloc(bytes.length + 8);
  bytes.copy(extended);
  extended.writeUInt32LE(bytes.readUInt32LE(4) + 8, 4);
  extended.write('JUNK', bytes.length, 'ascii');
  extended.writeUInt32LE(0, bytes.length + 4);
  return extended;
}

/** Создаёт completed job JSON с обязательными полями настоящего enhance. */
function syntheticJobRecord(arg: {
  targetIndex: number;
  seed: EnhanceBlindSeed;
  matchPatch: ArgCreateSynth;
  enhancedPatch: ArgCreateSynth;
}): JobRecord {
  const jobId = syntheticJobId(arg.targetIndex, arg.seed);
  return {
    id: jobId,
    name: `private synthetic name ${arg.targetIndex} ${arg.seed}`,
    status: 'completed',
    progress: [],
    params: {
      numOscillators: 2,
      maxIterations: 7,
      seed: arg.seed,
      enhancementStrength: 0.5,
      refineIterations: 0,
      phaseModel: PHASE,
    },
    inputFileName: 'private-synthetic-source.wav',
    resultFileName: `${jobId}_result.wav`,
    errorMessage: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    suppressionPercent: 900 + arg.targetIndex * 10 + arg.seed,
    globalSuppressionPercent: -300 + arg.seed,
    enhanceGlobalSuppressionPercent: -200 + arg.seed,
    targetInfo: {
      sampleRate: SAMPLE_RATE,
      numSamples: SAMPLE_COUNT,
      bitsPerSample: 16,
      numChannels: 1,
    },
    bestVector: null,
    synthConfig: arg.enhancedPatch,
    matchSynthConfig: arg.matchPatch,
    enhanceAudit: [
      {
        name: 'syntheticEnhance',
        detail: 'Только механическая fixture, не прогон сервиса',
      },
    ],
  };
}

/** Записывает manifest после возможной synthetic-порчи. */
async function writeManifest(
  fixture: SyntheticFixture,
): Promise<void> {
  await writeFile(
    fixture.manifestPath,
    `${JSON.stringify(fixture.manifest, null, 2)}\n`,
  );
}

/** Читает JSON только из нового synthetic fixture или созданного пакета. */
async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

/** Строит один или два независимо обозначенных synthetic target. */
async function createFixture(
  t: TestContext,
  targetCount = 1,
): Promise<SyntheticFixture> {
  const root = await createTempRoot(t);
  const jobsDir = join(root, 'synthetic-jobs');
  await mkdir(jobsDir);
  const priorsPath = join(root, 'synthetic-priors.json');
  const priorsBytes = Buffer.from('{"syntheticPriors":true}\n');
  await writeFile(priorsPath, priorsBytes);
  const manifestPath = join(root, 'private-manifest.json');
  const originalBytes = new Map<number, Buffer>();
  const resultBytes = new Map<string, Buffer>();
  const targets: EnhanceQ5InputManifest['targets'] = [];
  for (
    let targetIndex = 0;
    targetIndex < targetCount;
    targetIndex += 1
  ) {
    const sourcePath = join(
      root,
      `synthetic-source-${targetIndex}.wav`,
    );
    writeWav({
      samples: fixtureSamples(knownPatch(30 + targetIndex, false)),
      sampleRate: SAMPLE_RATE,
      filePath: sourcePath,
    });
    const sourceBytes = await readFile(sourcePath);
    originalBytes.set(targetIndex, sourceBytes);
    const jobs: EnhanceQ5InputManifest['targets'][number]['jobs'] =
      [];
    for (const seed of SEEDS) {
      const jobId = syntheticJobId(targetIndex, seed);
      const variant = targetIndex * 10 + seed;
      const matchPatch = knownPatch(variant, false);
      const enhancedPatch = knownPatch(variant, true);
      const record = syntheticJobRecord({
        targetIndex,
        seed,
        matchPatch,
        enhancedPatch,
      });
      await writeFile(
        join(jobsDir, `${jobId}.json`),
        `${JSON.stringify(record, null, 2)}\n`,
      );
      await writeFile(
        join(jobsDir, `${jobId}_input.wav`),
        sourceBytes,
      );
      writeWav({
        samples: fixtureSamples(matchPatch),
        sampleRate: SAMPLE_RATE,
        filePath: join(jobsDir, `${jobId}_match.wav`),
      });
      const resultPath = join(jobsDir, `${jobId}_result.wav`);
      writeWav({
        samples: fixtureSamples(enhancedPatch),
        sampleRate: SAMPLE_RATE,
        filePath: resultPath,
      });
      resultBytes.set(
        resultKey(targetIndex, seed),
        await readFile(resultPath),
      );
      jobs.push({ jobId, seed });
    }
    targets.push({
      id: `PRIVATE synthetic target ${targetIndex}`,
      inputSha256: sha256ForTest(sourceBytes),
      jobs,
    });
  }
  const manifest: EnhanceQ5InputManifest = {
    version: 1,
    protocolSeed: PROTOCOL_SEED,
    independenceConfirmed: true,
    codeRevision: CODE_REVISION,
    priors: {
      path: 'synthetic-priors.json',
      sha256: sha256ForTest(priorsBytes),
    },
    numOscillators: 2,
    maxIterations: 7,
    enhancementStrength: 0.5,
    refineIterations: 0,
    phaseModel: PHASE,
    targets,
  };
  const fixture: SyntheticFixture = {
    root,
    jobsDir,
    priorsPath,
    manifestPath,
    manifest,
    originalBytes,
    resultBytes,
  };
  await writeManifest(fixture);
  return fixture;
}

/** Формирует опции для нового out внутри synthetic temp root. */
function optionsFor(
  fixture: SyntheticFixture,
  outName = 'out',
): EnhanceBlindTournamentCliOptions {
  return {
    manifestPath: fixture.manifestPath,
    jobsDir: fixture.jobsDir,
    outDir: join(fixture.root, outName),
  };
}

/** Формирует полный CLI argv из программных options. */
function cliArgs(
  options: EnhanceBlindTournamentCliOptions,
): string[] {
  return [
    '--manifest',
    options.manifestPath,
    '--jobs',
    options.jobsDir,
    '--out',
    options.outDir,
  ];
}

/** Запускает настоящий CLI только против synthetic temp jobs. */
function executeCli(args: string[]): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(
    'npx',
    [
      'tsx',
      join(__dirname, 'enhance-blind-tournament-run.ts'),
      ...args,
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
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

/** Изменяет один synthetic job JSON, не обращаясь к production jobs. */
async function mutateJob(
  fixture: SyntheticFixture,
  targetIndex: number,
  seed: EnhanceBlindSeed,
  mutate: (job: JobRecord) => void,
): Promise<void> {
  const path = jobArtifact(fixture, targetIndex, seed, '.json');
  const job = await readJson<JobRecord>(path);
  mutate(job);
  await writeFile(path, `${JSON.stringify(job, null, 2)}\n`);
}

/** Рекурсивно перечисляет файлы созданного пакета по относительным путям. */
async function listFiles(
  directory: string,
  prefix = '',
): Promise<string[]> {
  const entries = await readdir(join(directory, prefix), {
    withFileTypes: true,
  });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(directory, path)));
    } else {
      files.push(path);
    }
  }
  return files.sort();
}

/** Возвращает SHA-256 дерева с относительными, а не абсолютными ключами. */
async function hashTree(
  directory: string,
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  for (const path of await listFiles(directory)) {
    hashes[path] = sha256ForTest(
      await readFile(join(directory, path)),
    );
  }
  return hashes;
}

/** Проверяет, что sibling staging удалён после отказа. */
async function assertStagingRemoved(
  fixture: SyntheticFixture,
  options: EnhanceBlindTournamentCliOptions,
): Promise<void> {
  const prefix = `.${basename(options.outDir)}.incomplete-`;
  assert.equal(
    (await readdir(fixture.root)).some((name) =>
      name.startsWith(prefix),
    ),
    false,
  );
}

/** Проверяет, что отказ не оставил final out или sibling staging. */
async function assertNoPartialOutput(
  fixture: SyntheticFixture,
  options: EnhanceBlindTournamentCliOptions,
): Promise<void> {
  assert.equal(existsSync(options.outDir), false);
  await assertStagingRemoved(fixture, options);
}

/** Проверяет отказ программного запуска и отсутствие частичного пакета. */
async function assertPreparationFails(
  fixture: SyntheticFixture,
  pattern: RegExp,
): Promise<void> {
  const options = optionsFor(fixture);
  await assert.rejects(
    prepareEnhanceBlindTournament(options),
    pattern,
  );
  await assertNoPartialOutput(fixture, options);
}

test('CLI and pure manifest parser require explicit safe arguments', () => {
  assert.throws(
    () => parseEnhanceBlindTournamentArgs([]),
    /required/,
  );
  assert.throws(
    () =>
      parseEnhanceBlindTournamentArgs([
        '--manifest',
        'manifest.json',
        '--jobs',
        'jobs',
        '--out',
      ]),
    /Missing value/,
  );
  const options = parseEnhanceBlindTournamentArgs([
    '--manifest',
    'manifest.json',
    '--jobs',
    'jobs',
    '--out',
    'out',
  ]);
  assert.ok(options.manifestPath.endsWith('manifest.json'));
  assert.throws(
    () =>
      parseEnhanceQ5Manifest({
        version: 1,
        protocolSeed: PROTOCOL_SEED,
        independenceConfirmed: false,
      }),
    /independenceConfirmed must be true/,
  );
});

test('hardStop fixture ends inside SAMPLE_COUNT and changes known PCM', () => {
  const stoppedPatch = knownPatch(2, false);
  const runningPatch = knownPatch(2, false);
  const runningGroup = runningPatch.oscillators[0];
  const stoppedGroup = stoppedPatch.oscillators[0];
  assert.ok(runningGroup !== undefined);
  assert.ok(stoppedGroup !== undefined);
  runningGroup.ampEnv.hardStop = false;
  assert.equal(stoppedGroup.osc.delay, 2 / SAMPLE_RATE);
  assert.equal(stoppedGroup.ampEnv.attack, 2 / SAMPLE_RATE);
  assert.ok(stoppedGroup.ampEnv.quadrature !== undefined);
  const stopped = fixtureSamples(stoppedPatch);
  const running = fixtureSamples(runningPatch);
  assert.notDeepEqual(stopped, running);
  assert.ok(stopped.slice(400).every((sample) => sample === 0));
  assert.ok(running.slice(400).some((sample) => sample !== 0));
});

test('CLI publishes exact enhanced bytes, hides secrets and stays deterministic', async (t) => {
  const fixture = await createFixture(t);
  const options = optionsFor(
    fixture,
    `out-PRIVATE-${fixture.manifest.priors.sha256}`,
  );
  await mkdir(options.outDir);
  const cli = executeCli(cliArgs(options));
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /пар: 4/);
  assert.match(cli.stdout, /targets: 1/);
  assert.match(cli.stdout, /awaiting-human-votes/);
  assert.equal(cli.stderr, '');
  assert.equal(cli.stdout.includes(options.outDir), false);
  assert.equal(cli.stdout.includes(fixture.root), false);
  assert.equal(cli.stdout.includes('mapping'), false);
  assert.equal(cli.stdout.includes('orientation'), false);
  assert.equal(cli.stdout.includes('original-a-enhanced-b'), false);

  const plan = createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 1);
  const readme = await readFile(
    join(options.outDir, 'README.md'),
    'utf8',
  );
  const html = await readFile(
    join(options.outDir, 'index.html'),
    'utf8',
  );
  const publicText = `${readme}\n${html}`;
  const mapping = await readJson<EnhanceBlindTournamentMapping>(
    join(options.outDir, 'mapping.json'),
  );
  const report = await readJson<EnhanceBlindTournamentReport>(
    join(options.outDir, 'report.json'),
  );
  assert.equal(mapping.pairs.length, 4);
  assert.equal(report.status, 'awaiting-human-votes');
  assert.equal(report.q5Pass, null);
  assert.equal(report.pairVotes, null);
  assert.equal(report.independenceSource, 'manifest-attestation');
  assert.equal(report.priorsSource, 'manifest-attestation');
  assert.equal(report.codeRevisionSource, 'manifest-attestation');
  assert.equal(report.jobProvenanceSource, 'manifest-attestation');
  assert.ok(
    report.warnings.some((warning) =>
      warning.includes(
        'не доказывает, что production enhance создал job',
      ),
    ),
  );
  assert.ok(
    report.warnings.some((warning) =>
      warning.includes('одному независимому звуку'),
    ),
  );
  assert.equal((await listFiles(options.outDir)).length, 13);

  for (const [index, pair] of plan.entries()) {
    const original = fixture.originalBytes.get(pair.targetIndex);
    const enhanced = fixture.resultBytes.get(
      resultKey(pair.targetIndex, pair.candidateSeed),
    );
    assert.ok(original !== undefined);
    assert.ok(enhanced !== undefined);
    const a = await readFile(join(options.outDir, pair.id, 'A.wav'));
    const b = await readFile(join(options.outDir, pair.id, 'B.wav'));
    assert.ok(a.equals(pair.a === 'original' ? original : enhanced));
    assert.ok(b.equals(pair.b === 'original' ? original : enhanced));
    const mappingPair = mapping.pairs[index];
    assert.ok(mappingPair !== undefined);
    assert.equal(mappingPair.seed, pair.candidateSeed);
    assert.equal(mappingPair.files.A.role, pair.a);
    assert.equal(mappingPair.files.B.role, pair.b);
    assert.equal(mappingPair.files.A.sha256, sha256ForTest(a));
    assert.equal(mappingPair.files.B.sha256, sha256ForTest(b));
    assert.ok(html.includes(`src="${pair.id}/A.wav"`));
    assert.ok(html.includes(`src="${pair.id}/B.wav"`));
  }
  const secrets = [
    ...fixture.manifest.targets.map((target) => target.id),
    ...fixture.manifest.targets.flatMap((target) =>
      target.jobs.map((job) => job.jobId),
    ),
    ...fixture.manifest.targets.map((target) => target.inputSha256),
    ...mapping.pairs.flatMap((pair) => [
      pair.files.A.sha256,
      pair.files.B.sha256,
      pair.match.sha256,
      pair.jobJson.sha256,
    ]),
    fixture.manifest.codeRevision,
    fixture.manifest.priors.sha256,
    fixture.manifestPath,
    fixture.priorsPath,
    fixture.jobsDir,
    fixture.root,
    options.outDir,
    String(PROTOCOL_SEED),
    'seed',
    'orientation',
    'protocolSeed',
    'candidateSeed',
    'suppression',
    'original-a-enhanced-b',
    'enhanced-a-original-b',
  ];
  for (const secret of secrets) {
    assert.equal(publicText.includes(secret), false);
    assert.equal(cli.stdout.includes(secret), false);
    assert.equal(cli.stderr.includes(secret), false);
  }
  assert.ok(
    publicText.includes('Какой вариант вы оставили бы в миксе?'),
  );

  const before = await hashTree(options.outDir);
  await assert.rejects(
    prepareEnhanceBlindTournament(options),
    /absent or an empty directory/,
  );
  assert.deepEqual(await hashTree(options.outDir), before);

  const secondOptions = optionsFor(fixture, 'second-out');
  await prepareEnhanceBlindTournament(secondOptions);
  assert.deepEqual(await hashTree(secondOptions.outDir), before);
});

test('two explicit targets produce eight balanced pairs and no single-target warning', async (t) => {
  const fixture = await createFixture(t, 2);
  const options = optionsFor(fixture);
  const prepared = await prepareEnhanceBlindTournament(options);
  assert.equal(prepared.pairCount, 8);
  assert.equal(prepared.targetCount, 2);
  const plan = createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 2);
  const mapping = await readJson<EnhanceBlindTournamentMapping>(
    join(options.outDir, 'mapping.json'),
  );
  const report = await readJson<EnhanceBlindTournamentReport>(
    join(options.outDir, 'report.json'),
  );
  assert.equal(report.targets.length, 2);
  assert.equal(
    report.warnings.some((warning) =>
      warning.includes('одному независимому звуку'),
    ),
    false,
  );
  for (const targetIndex of [0, 1]) {
    const pairs = plan.filter(
      (pair) => pair.targetIndex === targetIndex,
    );
    assert.equal(pairs.length, 4);
    assert.equal(
      pairs.filter((pair) => pair.a === 'original').length,
      2,
    );
  }
  for (const pair of plan) {
    const original = fixture.originalBytes.get(pair.targetIndex);
    const enhanced = fixture.resultBytes.get(
      resultKey(pair.targetIndex, pair.candidateSeed),
    );
    assert.ok(original !== undefined);
    assert.ok(enhanced !== undefined);
    const expectedA = pair.a === 'original' ? original : enhanced;
    assert.ok(
      (await readFile(join(options.outDir, pair.id, 'A.wav'))).equals(
        expectedA,
      ),
    );
  }
  assert.equal(mapping.targets.length, 2);
});

test('match WAV cannot masquerade as enhanced result', async (t) => {
  const fixture = await createFixture(t);
  await copyFile(
    jobArtifact(fixture, 0, 2, '_match.wav'),
    jobArtifact(fixture, 0, 2, '_result.wav'),
  );
  await assertPreparationFails(fixture, /must not reuse match WAV/);
});

test('empty enhance audit is rejected before packaging', async (t) => {
  const fixture = await createFixture(t);
  await mutateJob(fixture, 0, 1, (job) => {
    job.enhanceAudit = [];
  });
  await assertPreparationFails(
    fixture,
    /enhanceAudit must be a non-empty/,
  );
});

test('malformed enhance audit entries are rejected while patches still differ', async (t) => {
  const malformedAudits: unknown[][] = [
    [null],
    [[]],
    [{}],
    [{ name: '   ', detail: 'valid detail' }],
    [{ name: 'validName', detail: '' }],
  ];
  for (const enhanceAudit of malformedAudits) {
    const fixture = await createFixture(t);
    await mutateJob(fixture, 0, 1, (job) => {
      job.enhanceAudit = enhanceAudit;
      assert.equal(
        isDeepStrictEqual(job.synthConfig, job.matchSynthConfig),
        false,
      );
    });
    await assertPreparationFails(fixture, /enhanceAudit\[0\]/);
  }
});

test('noncompleted job and equal patches are rejected', async (t) => {
  const running = await createFixture(t);
  await mutateJob(running, 0, 1, (job) => {
    job.status = 'running';
  });
  await assertPreparationFails(running, /must be completed/);

  const equal = await createFixture(t);
  await mutateJob(equal, 0, 1, (job) => {
    job.synthConfig = job.matchSynthConfig ?? null;
  });
  await assertPreparationFails(equal, /enhanced patch must differ/);
});

test('mismatched job seed is rejected', async (t) => {
  const fixture = await createFixture(t);
  await mutateJob(fixture, 0, 1, (job) => {
    job.params.seed = 2;
  });
  await assertPreparationFails(
    fixture,
    /params or seed do not match/,
  );
});

test('manifest rejects codeRevision outside exact lowercase git hex', async (t) => {
  const fixture = await createFixture(t);
  fixture.manifest.codeRevision = 'ABC123';
  await writeManifest(fixture);
  await assertPreparationFails(
    fixture,
    /codeRevision must be exactly 40 lowercase git hex/,
  );
});

test('duplicate manifest seed is rejected before reading jobs', async (t) => {
  const fixture = await createFixture(t);
  const target = fixture.manifest.targets[0];
  assert.ok(target !== undefined);
  const secondJob = target.jobs[1];
  assert.ok(secondJob !== undefined);
  secondJob.seed = 1;
  await writeManifest(fixture);
  await assertPreparationFails(fixture, /seeds 1, 2, 3, 4 once/);
});

test('input SHA mismatch is rejected and final out stays absent', async (t) => {
  const fixture = await createFixture(t);
  const replacement = await readFile(
    jobArtifact(fixture, 0, 2, '_result.wav'),
  );
  await writeFile(
    jobArtifact(fixture, 0, 2, '_input.wav'),
    replacement,
  );
  await assertPreparationFails(
    fixture,
    /input SHA-256 does not match/,
  );
});

test('bad priors SHA is rejected independently of nonempty audits', async (t) => {
  const fixture = await createFixture(t);
  await writeFile(fixture.priorsPath, '{"changed":true}\n');
  await assertPreparationFails(
    fixture,
    /priors SHA-256 does not match/,
  );
});

test('noncanonical match PCM is rejected independently of result check', async (t) => {
  const fixture = await createFixture(t);
  const path = jobArtifact(fixture, 0, 2, '_match.wav');
  const wav = parseWav(await readFile(path));
  const samples = new Int16Array(wav.samples);
  samples[20] = (samples[20] ?? 0) + 1;
  writeWav({ samples, sampleRate: SAMPLE_RATE, filePath: path });
  await assertPreparationFails(
    fixture,
    /match canonical PCM mismatch/,
  );
});

test('noncanonical enhanced PCM is rejected before output write', async (t) => {
  const fixture = await createFixture(t);
  const path = jobArtifact(fixture, 0, 3, '_result.wav');
  const wav = parseWav(await readFile(path));
  const samples = new Int16Array(wav.samples);
  samples[20] = (samples[20] ?? 0) + 1;
  writeWav({ samples, sampleRate: SAMPLE_RATE, filePath: path });
  await assertPreparationFails(
    fixture,
    /result canonical PCM mismatch/,
  );
});

test('canonical WAV guard rejects unknown chunk with unchanged PCM', async (t) => {
  const fixture = await createFixture(t);
  const path = jobArtifact(fixture, 0, 3, '_result.wav');
  const originalBytes = await readFile(path);
  const extended = appendEmptyUnknownChunk(originalBytes);
  assert.deepEqual(
    parseWav(extended).samples,
    parseWav(originalBytes).samples,
  );
  assert.equal(extended.equals(originalBytes), false);
  await writeFile(path, extended);
  await assertPreparationFails(
    fixture,
    /result canonical WAV bytes differ/,
  );
});

test('different result sampleRate is rejected', async (t) => {
  const fixture = await createFixture(t);
  const path = jobArtifact(fixture, 0, 4, '_result.wav');
  const wav = parseWav(await readFile(path));
  writeWav({
    samples: wav.samples,
    sampleRate: 48000,
    filePath: path,
  });
  await assertPreparationFails(
    fixture,
    /result sampleRate 48000 != 44100/,
  );
});

test('different result length is rejected', async (t) => {
  const fixture = await createFixture(t);
  const path = jobArtifact(fixture, 0, 2, '_result.wav');
  const wav = parseWav(await readFile(path));
  const samples = new Int16Array(wav.samples.length + 1);
  samples.set(wav.samples);
  writeWav({ samples, sampleRate: SAMPLE_RATE, filePath: path });
  await assertPreparationFails(
    fixture,
    /result numSamples 513 != 512/,
  );
});

test('independenceConfirmed false is rejected even for valid synthetic jobs', async (t) => {
  const fixture = await createFixture(t);
  await writeFile(
    fixture.manifestPath,
    JSON.stringify({
      ...fixture.manifest,
      independenceConfirmed: false,
    }),
  );
  await assertPreparationFails(
    fixture,
    /independenceConfirmed must be true/,
  );
});

test('empty existing out remains empty after a validation failure', async (t) => {
  const fixture = await createFixture(t);
  const options = optionsFor(fixture);
  await mkdir(options.outDir);
  await mutateJob(fixture, 0, 1, (job) => {
    job.params.refineIterations = 1;
  });
  await assert.rejects(
    prepareEnhanceBlindTournament(options),
    /refineIterations must be 0/,
  );
  assert.deepEqual(await readdir(options.outDir), []);
});

test('writeAtomic failure after staging leaves no final out or staging', async (t) => {
  const fixture = await createFixture(t);
  const options = optionsFor(fixture);
  let attemptedPath = '';
  await assert.rejects(
    prepareEnhanceBlindTournamentWithDependencies(options, {
      writeAtomic: (path): Promise<void> => {
        attemptedPath = path;
        return Promise.reject(
          new Error('forced writeAtomic failure'),
        );
      },
    }),
    /forced writeAtomic failure/,
  );
  assert.ok(attemptedPath.includes('.out.incomplete-'));
  await assertNoPartialOutput(fixture, options);
});

test('final rename failure preserves empty out and removes complete staging', async (t) => {
  const fixture = await createFixture(t);
  const options = optionsFor(fixture);
  await mkdir(options.outDir);
  let publishAttempted = false;
  await assert.rejects(
    prepareEnhanceBlindTournamentWithDependencies(options, {
      publishDirectory: async (staging) => {
        publishAttempted = true;
        assert.ok((await readdir(staging)).includes('report.json'));
        throw new Error('forced final rename failure');
      },
    }),
    /forced final rename failure/,
  );
  assert.equal(publishAttempted, true);
  assert.deepEqual(await readdir(options.outDir), []);
  await assertStagingRemoved(fixture, options);
});
