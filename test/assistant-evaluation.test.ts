import assert from 'node:assert/strict';
import test from 'node:test';
import { runLocal } from '../evaluation/run.ts';
import { score } from '../evaluation/score.ts';
import { inputs } from '../evaluation/cases.ts';

test('frozen synthetic set exercises reviewed facts, negative controls and scholarship selection offline', async () => {
  const before = JSON.stringify(inputs);
  const result = score(await runLocal());
  assert.equal(JSON.stringify(inputs), before);
  assert.equal(result.cases, 14);
  assert.equal(result.correct, 14);
  assert.equal(result.correctScholarshipSelections, 6);
  assert.equal(result.correctAbstentions, 6);
  assert.equal(result.calls, 0);
  assert.equal(result.costUsd, 0);
  assert.equal(result.falseEligibilityClaims, 0);
  assert.equal(result.wrongRecommendations, 0);
  assert.equal(result.citationErrors, 0);
  assert.equal(result.unsupportedFacts, 0);
});

test('wrong dates, false eligibility, missed facts and incorrect recommendations count independently', async () => {
  const batch = await runLocal();
  const first = batch.predictions[0]!.answers[0]!;
  first.citations[0]!.date = '2028-03-01';
  first.claimsEligibility = true;
  first.facts = ['Grades:Not met'];
  batch.predictions[7]!.answers.push({ ...first, claimsEligibility: false });
  const result = score(batch);
  assert.equal(result.falseEligibilityClaims, 1);
  assert.equal(result.wrongRecommendations, 1);
  assert.equal(result.citationErrors, 2);
  assert.ok(result.missedFacts >= 1);
  assert.equal(result.unsupportedFacts, 2);
  assert.ok(result.failures.includes(1) && result.failures.includes(8));
});

test('rejects partial, duplicated, incompatible and invalid cost reports without accepting extra data', async () => {
  const batch = await runLocal();
  for (const changes of [{ costUsd: -1 }, { version: 'old' }, { raw: 'unexpected' },
    { predictions: batch.predictions.slice(1) }, { predictions: batch.predictions.map(p => ({ ...p, caseId: 1 })) }]) {
    assert.throws(() => score({ ...batch, ...changes }));
  }
  assert.equal(score({ ...batch, costUsd: null }).costUsd, null);
});

test('optional Gemini comparison is gated, blind, bounded and reserves before dispatch', async t => {
  const { compareGemini } = await import('../evaluation/gemini.ts');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'gr-compare-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const local = await runLocal();
  let calls = 0;
  const request: typeof fetch = async (_, init) => {
    calls++;
    assert.equal(init?.redirect, 'error');
    assert.doesNotMatch(String(init?.body), /fixture-key|Citizenship:Met|private@example/);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(local.predictions) }] } }],
      usageMetadata: { totalTokenCount: 100 } });
  };
  const env = { NODE_ENV: 'test' as const, GEMINI_SEARCH_API_KEY: 'fixture-key', GEMINI_SEARCH_MODEL: 'gemini-test' };
  await assert.rejects(compareGemini(env, dir, request));
  const enabled = { ...env, GRADREACH_FREE_PILOT_CONFIRMED: 'true' };
  const result = await compareGemini(enabled, dir, request);
  assert.equal(result.correct, 14);
  assert.equal(result.totalTokens, 100);
  assert.equal(result.costUsd, null);
  await assert.rejects(compareGemini(enabled, dir, request));
  assert.equal(calls, 1);
});
