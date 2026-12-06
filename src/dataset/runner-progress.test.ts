import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  createRunnerProgressReporter,
  type RunnerProgressSnapshot,
} from './runner-progress';

/** Создаёт изолированный output под одобренным tmp/opencode. */
function tempRoot(t: TestContext): string {
  const base = join(tmpdir(), 'opencode');
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, 'runner-progress-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('reporter writes one JSON line and atomically replaces progress.json', (t) => {
  const root = tempRoot(t);
  const outDir = join(root, 'nested', 'out');
  const lines: string[] = [];
  const reporter = createRunnerProgressReporter({
    outDir,
    logger: (line) => lines.push(line),
  });

  reporter.report({ event: 'seed-start', slug: 'Water', seed: 15 });
  reporter.report({
    event: 'evaluator-end',
    slug: 'Water',
    seed: 15,
    branch: 'beam',
    depth: 1,
    parentKey: 'native-root',
    candidateIndex: 2,
    groupSize: 2,
    estimatedWork: 1200,
    slots: [0, 3],
    origin: 'carrier-modulation',
    globalSuppressionPercent: 91.25,
    windowedSuppressionPercent: 90.5,
    cost: 900,
  });

  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.equal(line.includes('\r'), false);
    assert.equal(line.includes('\n'), false);
  }
  const lastLine = JSON.parse(lines[1] ?? '{}') as unknown;
  const snapshot = JSON.parse(
    readFileSync(join(outDir, 'progress.json'), 'utf8'),
  ) as RunnerProgressSnapshot;
  assert.deepEqual(snapshot, lastLine);
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.event, 'evaluator-end');
  assert.equal(snapshot.seed, 15);
  assert.equal(snapshot.branch, 'beam');
  assert.deepEqual(snapshot.slots, [0, 3]);
  assert.equal(typeof snapshot.updatedAt, 'string');
  assert.deepEqual(readdirSync(outDir), ['progress.json']);
});

test('writer and logger failures stay side-only and later events recover', () => {
  let writeAttempts = 0;
  let logAttempts = 0;
  const writes: RunnerProgressSnapshot[] = [];
  const lines: string[] = [];
  const reporter = createRunnerProgressReporter({
    outDir: '/unused/progress-test',
    writer: (_path, snapshot) => {
      writeAttempts += 1;
      if (writeAttempts === 1) {
        throw new Error('synthetic writer failure');
      }
      writes.push(snapshot);
    },
    logger: (line) => {
      logAttempts += 1;
      if (logAttempts === 1) {
        throw new Error('synthetic logger failure');
      }
      lines.push(line);
    },
  });

  assert.doesNotThrow(() =>
    reporter.report({ event: 'seed-start', seed: 1 }),
  );
  assert.doesNotThrow(() =>
    reporter.report({ event: 'seed-completed', seed: 1 }),
  );

  assert.equal(writeAttempts, 2);
  assert.equal(logAttempts, 2);
  assert.equal(writes.length, 1);
  assert.equal(writes[0]?.event, 'seed-completed');
  assert.equal(lines.length, 1);
  assert.equal(
    (JSON.parse(lines[0] ?? '{}') as RunnerProgressSnapshot).event,
    'seed-completed',
  );
});
