/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE } from './consts';
import { dualWindowInitVector } from './dual-window-init-vector';
import { OSC_PARAMS_PER_OSCILLATOR } from './synth';

/** Вызывает init с захватом diagnostics и обязательно восстанавливает console. */
function captureInit(
  samples: Int16Array,
  log?: boolean,
): { vector: number[]; lines: string[] } {
  const lines: string[] = [];
  const originalLog = console.log;
  try {
    console.log = (...args: unknown[]): void => {
      lines.push(args.map(String).join(' '));
    };
    const vector =
      log === undefined
        ? dualWindowInitVector(samples, SAMPLE_RATE, 2)
        : dualWindowInitVector(samples, SAMPLE_RATE, 2, log);
    return { vector, lines };
  } finally {
    console.log = originalLog;
  }
}

test('quiet init is bitwise identical and only removes diagnostics', () => {
  const samples = new Int16Array(512);
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.round(
      Math.sin((2 * Math.PI * 1000 * index) / SAMPLE_RATE) *
        0.5 *
        32767,
    );
  }

  const logged = captureInit(samples);
  const quiet = captureInit(samples, false);
  assert.deepEqual(logged.lines, [
    'Dual-window init: 1 sustain + 1 transient oscillators (effectiveDur=0.012s, transientDur=0.040s)',
    '  Osc[0] sustain: 1000.0Hz amp=0.4928 dur=0.012s slope=0.8',
    '  Osc[1] transient: 850.0Hz amp=0.0723 dur=0.040s slope=2.0',
  ]);
  assert.deepEqual(quiet.lines, []);
  assert.equal(logged.vector.length, 2 * OSC_PARAMS_PER_OSCILLATOR);
  assert.equal(quiet.vector.length, logged.vector.length);

  let activeFlags = 0;
  for (let index = 0; index < logged.vector.length; index += 1) {
    const value = logged.vector[index];
    assert.ok(value !== undefined && Number.isFinite(value));
    assert.ok(value >= 0 && value <= 1);
    assert.ok(
      Object.is(value, quiet.vector[index]),
      `quiet vector differs at ${index}`,
    );
    if (index % OSC_PARAMS_PER_OSCILLATOR === 0) {
      assert.ok(value === 0 || value === 1);
      activeFlags += value;
    }
  }
  assert.equal(activeFlags, 2);
});
