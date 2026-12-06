import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createEnhanceBlindTournamentPlan,
  renderEnhanceBlindHtml,
  renderEnhanceBlindReadme,
} from './enhance-blind-tournament';

const PROTOCOL_SEED = 17;

test('enhance plan has known order and two original-A pairs per target', () => {
  const expected = [
    {
      id: 'pair-01',
      targetIndex: 0,
      candidateSeed: 3,
      a: 'original',
      b: 'enhanced',
    },
    {
      id: 'pair-02',
      targetIndex: 0,
      candidateSeed: 2,
      a: 'original',
      b: 'enhanced',
    },
    {
      id: 'pair-03',
      targetIndex: 0,
      candidateSeed: 4,
      a: 'enhanced',
      b: 'original',
    },
    {
      id: 'pair-04',
      targetIndex: 0,
      candidateSeed: 1,
      a: 'enhanced',
      b: 'original',
    },
  ];
  const plan = createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 1);
  assert.deepEqual(plan, expected);
  assert.deepEqual(
    createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 1),
    plan,
  );
  assert.notDeepEqual(createEnhanceBlindTournamentPlan(18, 1), plan);
  assert.throws(
    () => createEnhanceBlindTournamentPlan(1.5, 1),
    /safe integer/,
  );
  assert.throws(
    () => createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 0),
    /positive safe integer/,
  );
});

test('two-target plan keeps local and global balance without leaking ids', () => {
  const plan = createEnhanceBlindTournamentPlan(PROTOCOL_SEED, 2);
  assert.equal(plan.length, 8);
  assert.deepEqual(
    plan.map((pair) => pair.id),
    Array.from(
      { length: 8 },
      (_, index) => `pair-${String(index + 1).padStart(2, '0')}`,
    ),
  );
  for (const targetIndex of [0, 1]) {
    const targetPairs = plan.filter(
      (pair) => pair.targetIndex === targetIndex,
    );
    assert.equal(targetPairs.length, 4);
    assert.deepEqual(
      targetPairs.map((pair) => pair.candidateSeed).sort(),
      [1, 2, 3, 4],
    );
    assert.equal(
      targetPairs.filter((pair) => pair.a === 'original').length,
      2,
    );
  }
  assert.equal(
    plan.filter((pair) => pair.a === 'original').length,
    4,
  );
  const publicIds = plan.map((pair) => pair.id).join(' ');
  assert.equal(publicIds.includes('target'), false);
  assert.equal(publicIds.includes('seed'), false);
});

test('public documents contain only the question and four strict answers', () => {
  const pairIds = createEnhanceBlindTournamentPlan(
    PROTOCOL_SEED,
    1,
  ).map((pair) => pair.id);
  const readme = renderEnhanceBlindReadme(pairIds);
  const html = renderEnhanceBlindHtml(pairIds);
  for (const text of [readme, html]) {
    assert.ok(text.includes('Какой вариант вы оставили бы в миксе?'));
    assert.ok(text.includes('равны'));
    assert.ok(text.includes('оба непригодны'));
    assert.equal(text.includes('protocolSeed'), false);
    assert.equal(text.includes('candidateSeed'), false);
    assert.equal(text.includes('suppression'), false);
    assert.equal(text.includes('orientation'), false);
    assert.equal(text.includes('original-a-enhanced-b'), false);
  }
  for (const pairId of pairIds) {
    assert.ok(html.includes(`src="${pairId}/A.wav"`));
    assert.ok(html.includes(`src="${pairId}/B.wav"`));
  }
  assert.equal((html.match(/<audio controls/g) ?? []).length, 8);
  assert.equal((html.match(/type="radio"/g) ?? []).length, 16);
});
