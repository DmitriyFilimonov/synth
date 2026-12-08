import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { publishQualityLawV12Directory } from './quality-law-v1_2-publish';

function stagingWithFiles(root: string): string {
  const staging = join(root, 'staging');
  mkdirSync(join(staging, 'corruptions', 'nested'), {
    recursive: true,
  });
  writeFileSync(
    join(staging, 'corruptions', 'nested', 'artifact.wav'),
    Buffer.from([1, 2, 3]),
  );
  writeFileSync(join(staging, 'report.md'), '# report\n');
  writeFileSync(join(staging, 'report.json'), '{}\n');
  return staging;
}

test('publisher links all files and leaves staging cleanup to the runner', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1_2-publish-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = stagingWithFiles(root);
  const out = join(root, 'out');
  const result = publishQualityLawV12Directory(staging, out);
  assert.equal(result.filesLinked, 3);
  assert.deepEqual(
    readFileSync(join(out, 'corruptions', 'nested', 'artifact.wav')),
    Buffer.from([1, 2, 3]),
  );
  assert.equal(
    readFileSync(join(out, 'report.json'), 'utf8'),
    '{}\n',
  );
  assert.equal(existsSync(join(staging, 'report.json')), true);
});

test('publisher keeps nested directories named report.json', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1_2-publish-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = join(root, 'staging');
  mkdirSync(join(staging, 'corruptions', 'report.json'), {
    recursive: true,
  });
  writeFileSync(
    join(staging, 'corruptions', 'report.json', 'artifact.wav'),
    Buffer.from([4, 5, 6]),
  );
  writeFileSync(join(staging, 'report.md'), '# report\n');
  writeFileSync(join(staging, 'report.json'), '{}\n');
  const out = join(root, 'out');
  const result = publishQualityLawV12Directory(staging, out);
  assert.equal(result.filesLinked, 3);
  assert.deepEqual(
    readFileSync(
      join(out, 'corruptions', 'report.json', 'artifact.wav'),
    ),
    Buffer.from([4, 5, 6]),
  );
  assert.equal(
    readFileSync(join(out, 'report.json'), 'utf8'),
    '{}\n',
  );
});

test('publisher refuses an existing output without replacing its bytes', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1_2-publish-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = stagingWithFiles(root);
  const out = join(root, 'out');
  mkdirSync(out);
  writeFileSync(join(out, 'report.json'), 'original');
  assert.throws(
    () => publishQualityLawV12Directory(staging, out),
    /EEXIST/,
  );
  assert.equal(
    readFileSync(join(out, 'report.json'), 'utf8'),
    'original',
  );
  assert.equal(existsSync(join(out, 'report.md')), false);
  assert.equal(existsSync(join(out, 'corruptions')), false);
});

test('fault injection between check and publication cannot clobber output', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1_2-publish-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const staging = stagingWithFiles(root);
  const out = join(root, 'out');
  assert.throws(
    () =>
      publishQualityLawV12Directory(staging, out, () => {
        mkdirSync(out);
        writeFileSync(join(out, 'injected'), 'other-process');
      }),
    /EEXIST/,
  );
  assert.equal(
    readFileSync(join(out, 'injected'), 'utf8'),
    'other-process',
  );
  assert.equal(existsSync(join(out, 'report.json')), false);
  assert.equal(existsSync(join(out, 'corruptions')), false);
});
