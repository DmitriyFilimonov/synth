import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
import { fitQualityLawV1Reference } from './quality-law-v1';
import { runQualityLawV12Screening } from './quality-law-v1_2-run';

function sha(path: string): string {
  return createHash('sha256')
    .update(readFileSync(path))
    .digest('hex');
}

function writeTone(path: string, fundamental: number): void {
  const sampleRate = 44100;
  const samples = new Int16Array(Math.round(sampleRate * 0.3));
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const decay = Math.exp(-4 * time);
    const value =
      decay *
      (0.5 * Math.sin(2 * Math.PI * fundamental * time) +
        0.2 * Math.sin(2 * Math.PI * 120 * time) +
        0.1 * Math.sin(2 * Math.PI * 2000 * time));
    samples[index] = Math.round(value * 26000);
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

interface TestReport {
  holdoutEvaluations: Array<{
    artifacts: Array<{ output: string }>;
  }>;
  gate: {
    separatedCorruptionPairs: number;
    previousScreeningGo: boolean;
    overallScreeningGo: boolean;
  };
  enhanceStarted: boolean;
  acceptedQualityLaw: boolean;
  poorKick: null;
  q1Pass: null;
  q5Pass: null;
  protocolSpec: { sha256: string };
  thresholds: { corruptionPairs: number; loudnessControls: number };
}

test('v1.2 runner preserves previous NO GO and publishes a valid holdout', (context) => {
  const root = mkdtempSync('/tmp/opencode/quality-law-v1_2-');
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const previousReportPath = join(root, 'previous.json');
  const previousVerificationPath = join(
    root,
    'previous-verification.json',
  );
  const conversionVerificationPath = join(root, 'conversion.json');
  const protocolSpecPath = join(root, 'spec.md');
  const holdoutManifestPath = join(root, 'provenance.json');
  const outDir = join(root, 'out');
  const fit = fitQualityLawV1Reference(
    Array.from({ length: 8 }, (_, index) => ({
      bodySubShare: 0.7 + index * 0.01,
      attackLowMidShare: 0.3 + index * 0.01,
      attackHighShare: 0.05 + index * 0.005,
    })),
  );
  writeFileSync(
    previousReportPath,
    JSON.stringify({
      codeRevision: '8790d36c1df54156695bb566e59df1b5d088f339',
      protocolRevision: '1.1',
      allReferenceFit: fit,
      gate: { screeningGo: false },
      acceptedQualityLaw: false,
      enhanceStarted: false,
    }),
  );
  writeFileSync(
    previousVerificationPath,
    JSON.stringify({
      status: 'verified-screening-no-go',
      screeningGo: false,
      canonicalArtifacts: 32,
    }),
  );
  writeFileSync(
    conversionVerificationPath,
    JSON.stringify({
      entries: 14,
      featureAnalysisStarted: false,
      enhanceStarted: false,
    }),
  );
  writeFileSync(protocolSpecPath, '# frozen v1.2 test spec\n');
  const wavDir = join(root, 'wav');
  mkdirSync(wavDir, { recursive: true });
  const entries = Array.from({ length: 14 }, (_, index) => {
    const id = `holdout-${index + 1}`;
    const output = `wav/${id}.wav`;
    const file = join(root, output);
    writeTone(file, 40 + index * 3);
    return {
      id,
      group:
        index < 12
          ? 'octal-house-core'
          : index === 12
            ? 'fischer-tr808'
            : 'sonic-pi-electro',
      output,
      outputSha256: sha(file),
    };
  });
  writeFileSync(
    holdoutManifestPath,
    JSON.stringify({
      enhanceStarted: false,
      featureAnalysisStarted: false,
      entries,
    }),
  );
  const options = {
    previousReportPath,
    previousReportSha256: sha(previousReportPath),
    previousVerificationPath,
    previousVerificationSha256: sha(previousVerificationPath),
    holdoutManifestPath,
    holdoutManifestSha256: sha(holdoutManifestPath),
    conversionVerificationPath,
    conversionVerificationSha256: sha(conversionVerificationPath),
    protocolSpecPath,
    protocolSpecSha256: sha(protocolSpecPath),
    outDir,
    codeRevision: 'known-v1.2-test',
  };
  const preexistingStaging = `${outDir}.staging-preexisting`;
  mkdirSync(preexistingStaging);
  writeFileSync(join(preexistingStaging, 'sentinel'), 'keep');
  const result = runQualityLawV12Screening(options);
  assert.equal(result.outDir, outDir);
  assert.equal(
    readFileSync(join(preexistingStaging, 'sentinel'), 'utf8'),
    'keep',
  );
  const report = JSON.parse(
    readFileSync(join(outDir, 'report.json'), 'utf8'),
  ) as TestReport;
  assertNoSamples(report);
  assert.equal(report.holdoutEvaluations.length, 14);
  assert.equal(report.gate.separatedCorruptionPairs >= 0, true);
  assert.equal(report.gate.previousScreeningGo, false);
  assert.equal(report.gate.overallScreeningGo, false);
  assert.equal(report.enhanceStarted, false);
  assert.equal(report.acceptedQualityLaw, false);
  assert.equal(report.poorKick, null);
  assert.equal(report.q1Pass, null);
  assert.equal(report.q5Pass, null);
  assert.equal(report.protocolSpec.sha256, sha(protocolSpecPath));
  assert.equal(report.thresholds.corruptionPairs, 42);
  assert.equal(report.thresholds.loudnessControls, 14);
  let artifacts = 0;
  for (const evaluation of report.holdoutEvaluations) {
    artifacts += evaluation.artifacts.length;
    for (const artifact of evaluation.artifacts) {
      assert.equal(existsSync(artifact.output), true);
    }
  }
  assert.equal(artifacts, 56);
  assert.throws(
    () => runQualityLawV12Screening(options),
    /Output already exists/,
  );
  const manifestValue = JSON.parse(
    readFileSync(holdoutManifestPath, 'utf8'),
  ) as {
    entries: Array<{
      id: string;
      output: string;
      outputSha256: string;
    }>;
  };
  const writeManifestVariant = (
    name: string,
    mutate: (
      entries: Array<{
        id: string;
        output: string;
        outputSha256: string;
      }>,
    ) => void,
  ): string => {
    const variantPath = join(root, name);
    const entries = manifestValue.entries.map(
      (entry: {
        id: string;
        output: string;
        outputSha256: string;
      }) => ({ ...entry }),
    );
    mutate(entries);
    writeFileSync(
      variantPath,
      JSON.stringify({ ...manifestValue, entries }),
    );
    return variantPath;
  };
  const traversalManifest = writeManifestVariant(
    'traversal.json',
    (entries) => {
      const first = entries[0];
      assert.ok(first !== undefined);
      first.id = '../../outside';
    },
  );
  const traversalOut = join(root, 'traversal-out');
  assert.throws(
    () =>
      runQualityLawV12Screening({
        ...options,
        holdoutManifestPath: traversalManifest,
        holdoutManifestSha256: sha(traversalManifest),
        outDir: traversalOut,
      }),
    /Unsafe holdout id/,
  );
  assert.equal(existsSync(traversalOut), false);
  assert.equal(existsSync(join(root, 'outside')), false);
  const duplicateManifest = writeManifestVariant(
    'duplicate.json',
    (entries) => {
      const first = entries[0];
      const second = entries[1];
      assert.ok(first !== undefined && second !== undefined);
      second.output = first.output;
      second.outputSha256 = first.outputSha256;
    },
  );
  const duplicateOut = join(root, 'duplicate-out');
  assert.throws(
    () =>
      runQualityLawV12Screening({
        ...options,
        holdoutManifestPath: duplicateManifest,
        holdoutManifestSha256: sha(duplicateManifest),
        outDir: duplicateOut,
      }),
    /Duplicate holdout output/,
  );
  assert.equal(existsSync(duplicateOut), false);
  const aliasManifest = writeManifestVariant(
    'alias.json',
    (entries) => {
      const first = entries[0];
      assert.ok(first !== undefined);
      first.id = 'a//b';
    },
  );
  const aliasOut = join(root, 'alias-out');
  assert.throws(
    () =>
      runQualityLawV12Screening({
        ...options,
        holdoutManifestPath: aliasManifest,
        holdoutManifestSha256: sha(aliasManifest),
        outDir: aliasOut,
      }),
    /Unsafe holdout id/,
  );
  assert.equal(existsSync(aliasOut), false);
  const reportIdManifest = writeManifestVariant(
    'report-id.json',
    (entries) => {
      const first = entries[0];
      assert.ok(first !== undefined);
      first.id = 'report.json';
    },
  );
  const reportIdOut = join(root, 'report-id-out');
  runQualityLawV12Screening({
    ...options,
    holdoutManifestPath: reportIdManifest,
    holdoutManifestSha256: sha(reportIdManifest),
    outDir: reportIdOut,
  });
  const reportIdReport = JSON.parse(
    readFileSync(join(reportIdOut, 'report.json'), 'utf8'),
  ) as TestReport;
  let reportIdArtifacts = 0;
  for (const evaluation of reportIdReport.holdoutEvaluations) {
    reportIdArtifacts += evaluation.artifacts.length;
    for (const artifact of evaluation.artifacts) {
      assert.equal(existsSync(artifact.output), true);
    }
  }
  assert.equal(reportIdArtifacts, 56);
  const cliOut = join(root, 'cli-invalid-out');
  const cli = spawnSync(
    'npx',
    [
      'tsx',
      'src/dataset/quality-law-v1_2-run.ts',
      '--previous-report',
      previousReportPath,
      '--previous-report-sha',
      sha(previousReportPath),
      '--previous-verification',
      previousVerificationPath,
      '--previous-verification-sha',
      sha(previousVerificationPath),
      '--holdout-manifest',
      holdoutManifestPath,
      '--holdout-sha',
      '0'.repeat(64),
      '--conversion-verification',
      conversionVerificationPath,
      '--conversion-sha',
      sha(conversionVerificationPath),
      '--protocol-spec',
      protocolSpecPath,
      '--protocol-spec-sha',
      sha(protocolSpecPath),
      '--out',
      cliOut,
      '--code-revision',
      'known-v1.2-cli-test',
    ],
    { cwd: process.cwd(), encoding: 'utf8', timeout: 120000 },
  );
  assert.equal(cli.status, 2, `${cli.stdout}${cli.stderr}`);
  assert.match(`${cli.stdout}${cli.stderr}`, /status=invalid/);
  assert.equal(existsSync(cliOut), false);
  assert.equal(
    readdirSync(root).some((name) =>
      name.startsWith('cli-invalid-out.staging-'),
    ),
    false,
  );
});
