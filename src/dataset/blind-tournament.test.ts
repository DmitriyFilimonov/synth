import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { SAMPLE_RATE } from '../consts';
import { parseWav } from '../read-wav';
import type { ArgCreateSynth, PhaseModel } from '../synth';
import { writeWav } from '../write-wav';
import { createBlindTournamentPlan } from './blind-tournament';
import {
  parseBlindTournamentArgs,
  prepareBlindTournament,
  type BlindTournamentCliOptions,
  type BlindTournamentMapping,
} from './blind-tournament-run';
import { renderSamples } from './shared';

const SAMPLE_COUNT = 1024;
const TOURNAMENT_SEED = 17;
const PHASE: PhaseModel = 'integral';

/** Сравнивает именно исходные байты, а не PCM или путь. */
function sha256ForTest(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Создаёт изолированный temp root и удаляет его после теста. */
async function createTempRoot(t: TestContext): Promise<string> {
  const root = await mkdtemp(
    join('/tmp/opencode', 'blind-tournament-test-'),
  );
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

/** Возвращает разные canonical patches с известным PCM для original и сидов. */
function knownPatch(variant: number): ArgCreateSynth {
  return {
    oscillators: [
      {
        osc: {
          freqBase: 110 + variant * 31,
          freqStart: 110 + variant * 31,
          duration: 0.04,
          slope: 1,
          phase: variant * 0.07,
          on: true,
          delay: variant === 4 ? 3 / SAMPLE_RATE : 0,
        },
        ampEnv: {
          startLevel: 0.08 + variant * 0.015,
          endLevel: 0.001,
          duration: 0.04,
          slope: 1,
        },
      },
    ],
  };
}

/** Возвращает обязательный candidate path из контракта structural run. */
function candidateDirectory(
  options: BlindTournamentCliOptions,
  seed: number,
): string {
  return join(
    options.run,
    options.slug,
    `seed-${seed}`,
    options.branch,
  );
}

/** Сохраняет canonical patch/result пару с заданными PCM-длиной и sampleRate. */
async function writeCandidate(arg: {
  options: BlindTournamentCliOptions;
  seed: number;
  patch: ArgCreateSynth;
  sampleCount?: number;
  sampleRate?: number;
}): Promise<void> {
  const directory = candidateDirectory(arg.options, arg.seed);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, 'patch.json'),
    `${JSON.stringify(arg.patch, null, 2)}\n`,
  );
  const sampleCount = arg.sampleCount ?? SAMPLE_COUNT;
  const samples = renderSamples(
    arg.patch,
    (sampleCount + 0.5) / SAMPLE_RATE,
    { phaseModel: PHASE },
  );
  writeWav({
    samples,
    sampleRate: arg.sampleRate ?? SAMPLE_RATE,
    filePath: join(directory, 'result.wav'),
  });
}

/** Строит original и четыре known-answer candidate без запуска solver. */
async function createFixture(root: string): Promise<{
  options: BlindTournamentCliOptions;
  originalBytes: Buffer;
  candidateBytes: Map<number, Buffer>;
}> {
  const options: BlindTournamentCliOptions = {
    original: join(root, 'original.wav'),
    run: join(root, 'structural-run'),
    slug: 'Known Synthetic',
    branch: 'beam',
    outDir: join(root, 'out'),
    seed: TOURNAMENT_SEED,
    title: 'Слепой known-answer турнир',
    phase: PHASE,
  };
  const originalSamples = renderSamples(
    knownPatch(9),
    (SAMPLE_COUNT + 0.5) / SAMPLE_RATE,
    { phaseModel: PHASE },
  );
  writeWav({
    samples: originalSamples,
    sampleRate: SAMPLE_RATE,
    filePath: options.original,
  });
  const candidateBytes = new Map<number, Buffer>();
  for (const seed of [1, 2, 3, 4]) {
    await writeCandidate({
      options,
      seed,
      patch: knownPatch(seed),
    });
    candidateBytes.set(
      seed,
      await readFile(
        join(candidateDirectory(options, seed), 'result.wav'),
      ),
    );
  }
  return {
    options,
    originalBytes: await readFile(options.original),
    candidateBytes,
  };
}

/** Формирует полный CLI argv из программных options. */
function cliArgs(options: BlindTournamentCliOptions): string[] {
  return [
    '--original',
    options.original,
    '--run',
    options.run,
    '--slug',
    options.slug,
    '--branch',
    options.branch,
    '--out',
    options.outDir,
    '--seed',
    String(options.seed),
    '--title',
    options.title,
    '--phase',
    options.phase,
  ];
}

/** Запускает настоящий CLI через локальный tsx и собирает stdout/stderr. */
function executeCli(args: string[]): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(
    'npx',
    ['tsx', join(__dirname, 'blind-tournament-run.ts'), ...args],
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

/** Читает JSON только из temp fixture или созданного temp package. */
async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

/** Рекурсивно перечисляет файлы для сравнения пакета до и после отказа. */
async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else {
      files.push(path);
    }
  }
  return files.sort();
}

/** Возвращает SHA-256 всех файлов дерева, не раскрывая их содержимое. */
async function hashTree(
  directory: string,
): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  for (const path of await listFiles(directory)) {
    hashes[path] = createHash('sha256')
      .update(await readFile(path))
      .digest('hex');
  }
  return hashes;
}

test('pure plan has known orientations, four seeds and balanced sides', () => {
  const expected = [
    {
      id: 'pair-01',
      candidateSeed: 1,
      a: 'candidate',
      b: 'original',
    },
    {
      id: 'pair-02',
      candidateSeed: 2,
      a: 'original',
      b: 'candidate',
    },
    {
      id: 'pair-03',
      candidateSeed: 3,
      a: 'original',
      b: 'candidate',
    },
    {
      id: 'pair-04',
      candidateSeed: 4,
      a: 'candidate',
      b: 'original',
    },
  ];
  const plan = createBlindTournamentPlan(TOURNAMENT_SEED);
  assert.deepEqual(plan, expected);
  assert.deepEqual(createBlindTournamentPlan(TOURNAMENT_SEED), plan);
  assert.notDeepEqual(createBlindTournamentPlan(7), plan);
  assert.equal(
    plan.filter((pair) => pair.a === 'original').length,
    2,
  );
  assert.throws(() => createBlindTournamentPlan(1.5), /safe integer/);
});

test('CLI requires every argument and validates branch and phase', () => {
  assert.throws(() => parseBlindTournamentArgs([]), /required/);
  const parsed = parseBlindTournamentArgs([
    '--original',
    'original.wav',
    '--run',
    'run',
    '--slug',
    'Known',
    '--branch',
    'width1',
    '--out',
    'out',
    '--seed',
    '17',
    '--title',
    'Known title',
    '--phase',
    'legacy',
  ]);
  assert.equal(parsed.branch, 'width1');
  assert.equal(parsed.phase, 'legacy');
  assert.throws(
    () =>
      parseBlindTournamentArgs([
        ...cliArgs(parsed).slice(0, -2),
        '--phase',
        'other',
      ]),
    /legacy or integral/,
  );
});

test('buffer parser keeps PCM and copied bytes on one version', async (t) => {
  const root = await createTempRoot(t);
  const path = join(root, 'original.wav');
  const expected = renderSamples(
    knownPatch(9),
    (SAMPLE_COUNT + 0.5) / SAMPLE_RATE,
    { phaseModel: PHASE },
  );
  writeWav({
    samples: expected,
    sampleRate: SAMPLE_RATE,
    filePath: path,
  });
  const bytes = await readFile(path);
  const pooled = Buffer.allocUnsafe(bytes.length + 29);
  bytes.copy(pooled, 13);
  const packed = pooled.subarray(13, 13 + bytes.length);
  writeWav({
    samples: renderSamples(
      knownPatch(1),
      (SAMPLE_COUNT + 0.5) / SAMPLE_RATE,
      { phaseModel: PHASE },
    ),
    sampleRate: SAMPLE_RATE,
    filePath: path,
  });
  assert.deepEqual(parseWav(packed).samples, expected);
  assert.equal(sha256ForTest(packed), sha256ForTest(bytes));
});

test('CLI publishes exact four pairs, hides secrets and rejects repeat unchanged', async (t) => {
  const root = await createTempRoot(t);
  const fixture = await createFixture(root);
  await mkdir(fixture.options.outDir);
  const result = executeCli(cliArgs(fixture.options));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /пар: 4/);
  assert.equal(result.stdout.includes('mapping.json'), false);
  assert.equal(
    result.stdout.includes(fixture.options.original),
    false,
  );
  assert.equal(result.stdout.includes(fixture.options.run), false);
  assert.equal(result.stdout.includes('source-a-candidate-b'), false);
  assert.equal(result.stdout.includes('candidate-a-source-b'), false);

  const plan = createBlindTournamentPlan(TOURNAMENT_SEED);
  const readme = await readFile(
    join(fixture.options.outDir, 'README.md'),
    'utf8',
  );
  assert.ok(readme.includes(fixture.options.title));
  assert.ok(readme.includes('равенство'));
  assert.ok(readme.includes('оба варианта'));
  assert.ok(readme.includes('Не открывайте `mapping.json`'));
  assert.equal(readme.includes(fixture.options.original), false);
  assert.equal(readme.includes(fixture.options.run), false);
  assert.equal(readme.includes('source-a-candidate-b'), false);
  assert.equal(readme.includes('candidate-a-source-b'), false);
  assert.equal(readme.includes('patchSha256'), false);

  const mapping = await readJson<BlindTournamentMapping>(
    join(fixture.options.outDir, 'mapping.json'),
  );
  assert.equal(mapping.seed, TOURNAMENT_SEED);
  assert.equal(mapping.source.path, fixture.options.original);
  assert.equal(mapping.pairs.length, 4);
  for (const [index, pair] of plan.entries()) {
    const expectedCandidate = fixture.candidateBytes.get(
      pair.candidateSeed,
    );
    assert.ok(expectedCandidate !== undefined);
    const a = await readFile(
      join(fixture.options.outDir, pair.id, 'A.wav'),
    );
    const b = await readFile(
      join(fixture.options.outDir, pair.id, 'B.wav'),
    );
    assert.ok(
      a.equals(
        pair.a === 'original'
          ? fixture.originalBytes
          : expectedCandidate,
      ),
    );
    assert.ok(
      b.equals(
        pair.b === 'original'
          ? fixture.originalBytes
          : expectedCandidate,
      ),
    );
    const mappingPair = mapping.pairs[index];
    assert.ok(mappingPair !== undefined);
    assert.equal(mappingPair.candidateSeed, pair.candidateSeed);
    assert.equal(mappingPair.files.A.role, pair.a);
    assert.equal(mappingPair.files.B.role, pair.b);
    assert.equal(
      mappingPair.candidate.path,
      join(
        candidateDirectory(fixture.options, pair.candidateSeed),
        'result.wav',
      ),
    );
    assert.equal(
      mappingPair.candidate.sha256,
      createHash('sha256').update(expectedCandidate).digest('hex'),
    );
    assert.equal(
      readme.includes(mappingPair.candidate.sha256),
      false,
    );
    assert.equal(
      result.stdout.includes(mappingPair.candidate.sha256),
      false,
    );
  }
  assert.equal((await listFiles(fixture.options.outDir)).length, 10);

  const before = await hashTree(fixture.options.outDir);
  await assert.rejects(
    prepareBlindTournament(fixture.options),
    /absent or an empty directory/,
  );
  assert.deepEqual(await hashTree(fixture.options.outDir), before);
});

test('broken canonical candidate leaves no completed package', async (t) => {
  const root = await createTempRoot(t);
  const fixture = await createFixture(root);
  const patchPath = join(
    candidateDirectory(fixture.options, 3),
    'patch.json',
  );
  const patch = await readJson<ArgCreateSynth>(patchPath);
  const group = patch.oscillators[0];
  assert.ok(group !== undefined);
  group.ampEnv.startLevel += 0.01;
  await writeFile(patchPath, JSON.stringify(patch));

  await assert.rejects(
    prepareBlindTournament(fixture.options),
    /seed-3 canonical/,
  );
  assert.equal(existsSync(fixture.options.outDir), false);
  assert.equal(
    (await readdir(root)).some((name) =>
      name.startsWith('.out.incomplete-'),
    ),
    false,
  );
});

test('different sample count is rejected and empty out stays empty', async (t) => {
  const root = await createTempRoot(t);
  const fixture = await createFixture(root);
  await mkdir(fixture.options.outDir);
  await writeCandidate({
    options: fixture.options,
    seed: 2,
    patch: knownPatch(2),
    sampleCount: SAMPLE_COUNT + 1,
  });

  await assert.rejects(
    prepareBlindTournament(fixture.options),
    /seed-2: length 1025 != 1024/,
  );
  assert.deepEqual(await readdir(fixture.options.outDir), []);
});

test('different sampleRate is rejected before any output write', async (t) => {
  const root = await createTempRoot(t);
  const fixture = await createFixture(root);
  await writeCandidate({
    options: fixture.options,
    seed: 4,
    patch: knownPatch(4),
    sampleRate: 48000,
  });

  await assert.rejects(
    prepareBlindTournament(fixture.options),
    /seed-4: sampleRate 48000 != 44100/,
  );
  assert.equal(existsSync(fixture.options.outDir), false);
});
