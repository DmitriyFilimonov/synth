import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { JobRecord } from '../api/services/job-store';
import { parseWav } from '../read-wav';
import { writeWav } from '../write-wav';
import {
  createBlindPublicationJob,
  parseBlindTournamentPublishArgs,
  parseBlindUiPublication,
  publishBlindTournament,
  renderBlindPublicationHtml,
  type BlindPublicationJob,
  type BlindPublicationPair,
  type BlindPublicationSide,
  type BlindTournamentPublishOptions,
  type BlindUiPublication,
} from './blind-tournament-publish';

const PUBLISHED_AT = '2026-12-06T17:26:25.016Z';
const TEST_PAIRS: readonly BlindPublicationPair[] = [
  'pair-01',
  'pair-02',
  'pair-03',
  'pair-04',
];
const TEST_SIDES: readonly BlindPublicationSide[] = ['A', 'B'];

/** Изолированный пакет и ожидаемые исходные байты восьми WAV. */
interface PublishFixture {
  root: string;
  options: BlindTournamentPublishOptions;
  publication: BlindUiPublication;
  wavBytes: Map<string, Buffer>;
}

/** Создаёт temp root и удаляет его после завершения теста. */
async function createTempRoot(t: TestContext): Promise<string> {
  const root = await mkdtemp(
    join('/tmp/opencode', 'blind-publish-test-'),
  );
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

/** Возвращает ключ temp-фикстуры без раскрытия каких-либо ролей. */
function wavKey(
  pair: BlindPublicationPair,
  side: BlindPublicationSide,
): string {
  return `${pair}/${side}`;
}

/** Создаёт валидный package с восемью маленькими различимыми mono16 WAV. */
async function createFixture(
  t: TestContext,
): Promise<PublishFixture> {
  const root = await createTempRoot(t);
  const packageDir = join(root, 'package');
  const jobsDir = join(root, 'jobs');
  const webDist = join(root, 'web-dist');
  const jobs: BlindPublicationJob[] = [];
  const wavBytes = new Map<string, Buffer>();
  let variant = 0;
  for (const pair of TEST_PAIRS) {
    await mkdir(join(packageDir, pair), { recursive: true });
    for (const side of TEST_SIDES) {
      const id = `job-${pair}-${side.toLowerCase()}`;
      jobs.push({
        id,
        pair,
        side,
        name: `Q5 test ${pair} — ${side}`,
      });
      const samples = Int16Array.from(
        { length: 24 },
        (_, index) =>
          (index % 2 === 0 ? 1 : -1) * (100 + variant * 20 + index),
      );
      const path = join(packageDir, pair, `${side}.wav`);
      writeWav({ samples, sampleRate: 8000, filePath: path });
      wavBytes.set(wavKey(pair, side), await readFile(path));
      variant += 1;
    }
  }
  const publication: BlindUiPublication = {
    version: 1,
    publishedAt: PUBLISHED_AT,
    jobs,
  };
  await writeFile(
    join(packageDir, 'ui-publication.json'),
    `${JSON.stringify(publication, null, 2)}\n`,
  );
  return {
    root,
    options: {
      packageDir,
      jobsDir,
      webDist,
      listenName: 'onset-water15.html',
      phaseModel: 'integral',
    },
    publication,
    wavBytes,
  };
}

/** Читает JobRecord только из temp jobs-dir. */
async function readJob(path: string): Promise<JobRecord> {
  return JSON.parse(await readFile(path, 'utf8')) as JobRecord;
}

/** Возвращает все семнадцать конечных output-путей фикстуры. */
function outputPaths(fixture: PublishFixture): string[] {
  const paths = fixture.publication.jobs.flatMap((job) => [
    join(fixture.options.jobsDir, `${job.id}.json`),
    join(fixture.options.jobsDir, `${job.id}_result.wav`),
  ]);
  paths.push(
    join(fixture.options.webDist, fixture.options.listenName),
  );
  return paths;
}

/** Фиксирует байты, inode и mtime, чтобы заметить даже эквивалентную перезапись. */
async function snapshotOutputs(
  fixture: PublishFixture,
): Promise<Record<string, string>> {
  const snapshot: Record<string, string> = {};
  for (const path of outputPaths(fixture)) {
    const bytes = await readFile(path);
    const stats = await stat(path, { bigint: true });
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    snapshot[path] = `${stats.ino}:${stats.mtimeNs}:${sha256}`;
  }
  return snapshot;
}

test('recovers eight completed jobs, exact WAV bytes and standalone HTML', async (t) => {
  const fixture = await createFixture(t);
  const parsed = parseBlindTournamentPublishArgs([
    '--package',
    fixture.options.packageDir,
    '--jobs-dir',
    fixture.options.jobsDir,
    '--web-dist',
    fixture.options.webDist,
    '--listen-name',
    fixture.options.listenName,
    '--phase-model',
    'integral',
  ]);
  assert.deepEqual(parsed, fixture.options);

  const result = await publishBlindTournament(fixture.options);
  assert.deepEqual(result, {
    jobCount: 8,
    createdFiles: 17,
    unchangedFiles: 0,
    htmlPath: join(
      fixture.options.webDist,
      fixture.options.listenName,
    ),
  });
  assert.equal((await readdir(fixture.options.jobsDir)).length, 16);
  assert.deepEqual(await readdir(fixture.options.webDist), [
    fixture.options.listenName,
  ]);

  for (const job of fixture.publication.jobs) {
    const expectedBytes = fixture.wavBytes.get(
      wavKey(job.pair, job.side),
    );
    assert.ok(expectedBytes !== undefined);
    const resultBytes = await readFile(
      join(fixture.options.jobsDir, `${job.id}_result.wav`),
    );
    assert.ok(resultBytes.equals(expectedBytes));
    const wav = parseWav(expectedBytes);
    const record = await readJob(
      join(fixture.options.jobsDir, `${job.id}.json`),
    );
    assert.deepEqual(record, {
      id: job.id,
      name: `Onset diagnostic water15 ${job.pair} — ${job.side}`,
      status: 'completed',
      progress: [],
      params: {
        numOscillators: 0,
        maxIterations: 0,
        phaseModel: 'integral',
        diagnosticOnly: true,
      },
      inputFileName: '',
      resultFileName: `${job.id}_result.wav`,
      errorMessage: null,
      createdAt: PUBLISHED_AT,
      updatedAt: PUBLISHED_AT,
      suppressionPercent: 0,
      globalSuppressionPercent: null,
      targetInfo: {
        sampleRate: 8000,
        numSamples: 24,
        bitsPerSample: 16,
        numChannels: 1,
      },
      bestVector: null,
      synthConfig: null,
    });
    assert.deepEqual(
      record,
      createBlindPublicationJob(job, wav, PUBLISHED_AT, 'integral'),
    );
    assert.equal(record.name.includes('Q5'), false);
    assert.notEqual(record.name, job.name);
  }

  const html = await readFile(result.htmlPath, 'utf8');
  assert.equal(html, renderBlindPublicationHtml(fixture.publication));
  assert.equal(html.match(/<audio controls/g)?.length ?? 0, 8);
  assert.ok(html.includes('Голосование Q5 отозвано'));
  assert.equal(html.includes('Выберите лучший'), false);
  assert.equal(html.includes('оба хуже'), false);
  for (const job of fixture.publication.jobs) {
    assert.ok(
      html.includes(`src="/api/match/jobs/${job.id}/download"`),
    );
    assert.equal(html.includes(job.name), false);
  }
  for (const pair of TEST_PAIRS) {
    assert.ok(html.includes(`<section class="pair" id="${pair}">`));
  }
  for (const forbidden of [
    'mapping',
    'orientation',
    'source-a-candidate-b',
    'candidate-a-source-b',
    'suppressionPercent',
    'globalSuppressionPercent',
    'bestVector',
    'synthConfig',
  ]) {
    assert.equal(html.includes(forbidden), false);
  }
});

test('rerun is idempotent and accepts semantically equal job JSON', async (t) => {
  const fixture = await createFixture(t);
  await publishBlindTournament(fixture.options);
  const before = await snapshotOutputs(fixture);

  const repeated = await publishBlindTournament(fixture.options);
  assert.equal(repeated.createdFiles, 0);
  assert.equal(repeated.unchangedFiles, 17);
  assert.deepEqual(await snapshotOutputs(fixture), before);

  const firstJob = fixture.publication.jobs[0];
  assert.ok(firstJob !== undefined);
  const jobPath = join(
    fixture.options.jobsDir,
    `${firstJob.id}.json`,
  );
  const compact = JSON.stringify(await readJob(jobPath));
  await writeFile(jobPath, compact);
  const beforeCompactRerun = await snapshotOutputs(fixture);
  const compactRerun = await publishBlindTournament(fixture.options);
  assert.equal(compactRerun.createdFiles, 0);
  assert.equal(compactRerun.unchangedFiles, 17);
  assert.deepEqual(
    await snapshotOutputs(fixture),
    beforeCompactRerun,
  );
  assert.equal(await readFile(jobPath, 'utf8'), compact);
});

test('a conflict in the middle leaves no partial outputs', async (t) => {
  const fixture = await createFixture(t);
  const conflictJob = fixture.publication.jobs.find(
    (job) => job.pair === 'pair-03' && job.side === 'B',
  );
  assert.ok(conflictJob !== undefined);
  await mkdir(fixture.options.jobsDir, { recursive: true });
  const conflictPath = join(
    fixture.options.jobsDir,
    `${conflictJob.id}_result.wav`,
  );
  const foreignBytes = Buffer.from('foreign result');
  await writeFile(conflictPath, foreignBytes);

  await assert.rejects(
    publishBlindTournament(fixture.options),
    /Output conflict/,
  );
  assert.deepEqual(await readdir(fixture.options.jobsDir), [
    basename(conflictPath),
  ]);
  assert.ok((await readFile(conflictPath)).equals(foreignBytes));
  assert.equal(existsSync(fixture.options.webDist), false);
  for (const path of outputPaths(fixture)) {
    if (path !== conflictPath) {
      assert.equal(existsSync(path), false, path);
    }
  }
});

test('malformed publication is rejected before any output write', async (t) => {
  const fixture = await createFixture(t);
  const malformed = {
    ...fixture.publication,
    jobs: fixture.publication.jobs.slice(0, 7),
  };
  await writeFile(
    join(fixture.options.packageDir, 'ui-publication.json'),
    JSON.stringify(malformed),
  );

  assert.throws(
    () => parseBlindUiPublication(malformed),
    /exactly 8 jobs/,
  );
  await assert.rejects(
    publishBlindTournament(fixture.options),
    /exactly 8 jobs/,
  );
  assert.equal(existsSync(fixture.options.jobsDir), false);
  assert.equal(existsSync(fixture.options.webDist), false);
  assert.deepEqual(await readdir(fixture.root), ['package']);
});

for (const mismatch of ['length', 'sampleRate'] as const) {
  test(`rejects incompatible WAV ${mismatch} before output writes`, async (t) => {
    const fixture = await createFixture(t);
    const changedJob = fixture.publication.jobs.find(
      (job) => job.pair === 'pair-04' && job.side === 'B',
    );
    assert.ok(changedJob !== undefined);
    const path = join(
      fixture.options.packageDir,
      changedJob.pair,
      `${changedJob.side}.wav`,
    );
    const wav = parseWav(await readFile(path));
    writeWav({
      samples:
        mismatch === 'length'
          ? wav.samples.slice(0, wav.samples.length - 1)
          : wav.samples,
      sampleRate: mismatch === 'sampleRate' ? 16000 : wav.sampleRate,
      filePath: path,
    });

    await assert.rejects(
      publishBlindTournament(fixture.options),
      /Incompatible WAV dimensions/,
    );
    assert.equal(existsSync(fixture.options.jobsDir), false);
    assert.equal(existsSync(fixture.options.webDist), false);
    assert.deepEqual(await readdir(fixture.root), ['package']);
  });
}
