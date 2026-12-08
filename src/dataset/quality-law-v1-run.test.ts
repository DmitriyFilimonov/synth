import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { writeWav } from '../write-wav';
import { runQualityLawV1Screening } from './quality-law-v1-run';

interface TestArtifact {
  output: string;
  implementation: unknown;
}

interface TestEvaluation {
  reference: Record<string, unknown>;
  artifacts: TestArtifact[];
}

interface TestReport {
  referenceEvaluations: TestEvaluation[];
  corruptionPairs: unknown[];
  weakElectronic: unknown[];
  enhanceStarted: boolean;
  productionConnected: boolean;
  poorKick: null;
  q1Pass: null;
  q5Pass: null;
  protocolRevision: string;
  inputManifest: { path: string; sha256: string };
  screeningGo: boolean;
}

function sha(path: string): string {
  return createHash('sha256')
    .update(readFileSync(path))
    .digest('hex');
}

function writeTone(
  path: string,
  fundamental: number,
  high: number,
): void {
  const sampleRate = 44100;
  const samples = new Int16Array(Math.round(sampleRate * 0.3));
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const decay = Math.exp(-4 * time);
    const attack = 1 - Math.exp(-time / 0.003);
    const value =
      decay *
      attack *
      (0.55 * Math.sin(2 * Math.PI * fundamental * time) +
        0.15 * Math.sin(2 * Math.PI * (fundamental + 70) * time) +
        0.08 * Math.sin(2 * Math.PI * high * time));
    samples[index] = Math.round(value * 28000);
  }
  writeWav({ samples, sampleRate, filePath: path });
}

function assertNoSamples(value: unknown): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      assertNoSamples(entry);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      assert.notEqual(key, 'samples');
      assertNoSamples(entry);
    }
  }
}

test('runner creates 24 corruptions plus controls and refuses overwrite', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1-run-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const targets = join(root, 'targets');
  const k01 = join(root, 'K01.wav');
  const k02 = join(root, 'K02.wav');
  const out = join(root, 'out');
  mkdirSync(targets, { recursive: true });
  for (let index = 0; index < 8; index += 1) {
    writeTone(
      join(targets, `reference-${index}.wav`),
      45 + index * 3,
      1800 + index * 100,
    );
  }
  writeTone(k01, 90, 1500);
  writeTone(k02, 55, 2000);
  const inputManifestPath = join(root, 'inputs.json');
  const manifest = {
    version: 1,
    enhanceStarted: false,
    referenceTargetsDir: targets,
    references: readdirSync(targets)
      .filter((file) => file.endsWith('.wav'))
      .sort()
      .map((name) => ({
        name,
        path: join(targets, name),
        sha256: sha(join(targets, name)),
      })),
    weakElectronic: [
      { id: 'K01', path: k01, sha256: sha(k01) },
      { id: 'K02', path: k02, sha256: sha(k02) },
    ],
  };
  writeFileSync(inputManifestPath, JSON.stringify(manifest));
  const options = {
    referenceTargetsDir: targets,
    k01Path: k01,
    k02Path: k02,
    outDir: out,
    codeRevision: 'known-answer-test',
    inputManifestPath,
    inputManifestSha256: sha(inputManifestPath),
  };
  const result = runQualityLawV1Screening(options);
  assert.equal(result.outDir, out);
  const report = JSON.parse(
    readFileSync(join(out, 'report.json'), 'utf8'),
  ) as TestReport;
  assertNoSamples(report);
  assert.equal(report.referenceEvaluations.length, 8);
  assert.equal(report.corruptionPairs.length, 24);
  assert.equal(report.weakElectronic.length, 2);
  assert.equal(report.enhanceStarted, false);
  assert.equal(report.productionConnected, false);
  assert.equal(report.poorKick, null);
  assert.equal(report.q1Pass, null);
  assert.equal(report.q5Pass, null);
  assert.equal(report.protocolRevision, '1.1');
  assert.equal(report.inputManifest.path, inputManifestPath);
  assert.equal(report.inputManifest.sha256, sha(inputManifestPath));
  assert.equal(typeof report.screeningGo, 'boolean');
  for (const evaluation of report.referenceEvaluations) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        evaluation.reference,
        'samples',
      ),
      false,
    );
    assert.equal(evaluation.artifacts.length, 4);
    for (const artifact of evaluation.artifacts) {
      assert.equal(existsSync(artifact.output), true);
      assert.ok(artifact.implementation);
    }
  }
  assert.equal(readdirSync(join(out, 'corruptions')).length, 8);
  const before = readFileSync(join(out, 'report.json'));
  assert.throws(
    () => runQualityLawV1Screening(options),
    /Output already exists/,
  );
  assert.deepEqual(readFileSync(join(out, 'report.json')), before);
  const wrongShaOut = join(root, 'wrong-sha-out');
  assert.throws(
    () =>
      runQualityLawV1Screening({
        ...options,
        outDir: wrongShaOut,
        inputManifestSha256: '0'.repeat(64),
      }),
    /Input manifest SHA mismatch/,
  );
  assert.equal(existsSync(wrongShaOut), false);
  writeTone(join(targets, 'extra.wav'), 70, 1700);
  const invalidOut = join(root, 'invalid-out');
  assert.throws(
    () =>
      runQualityLawV1Screening({ ...options, outDir: invalidOut }),
    /Reference file list differs from the frozen manifest/,
  );
  assert.equal(existsSync(invalidOut), false);
});
