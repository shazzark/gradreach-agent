import { extractGuidance } from '../src/domain/application-guidance.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { baseline, evaluate, excerpts, localGuidance } from '../src/application/application-evaluation.ts';
import { runPilot } from '../src/infrastructure/application-pilot.ts';

test('baseline rejects conflict, injection and closed applications and preserves source attribution', () => {
  const result = evaluate(baseline());
  assert.deepEqual(result.scores, { correct: 2, unsupported: 0, correctAbstentions: 11, missed: 3, rejected: 3 });
  assert.deepEqual(result.citations.map(c => c.sourceUrl.split('/').pop()), ['0', '7']);
  assert.throws(() => evaluate([]));
});

test('evaluation distinguishes fabricated text from a real quote used for the wrong claim', () => {
  const rows = baseline();
  rows[0] = { route: 'Made up.', documents: excerpts[0]! };
  assert.equal(evaluate(rows).scores.unsupported, 1);
  assert.equal(evaluate(rows).scores.rejected, 4);
});

const env = { NODE_ENV: 'test' as const, GRADREACH_FREE_PILOT_CONFIRMED: 'true', LLM_PROVIDER_API_KEY: 'fixture', LLM_PROVIDER_MODEL: 'gemini-test' };
async function temporary(t: import('node:test').TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'evaluation-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('pilot requires confirmation and reserves a single attempt even on quota failure', async t => {
  const dir = await temporary(t);
  let calls = 0;
  const request = async () => {
    calls++;
    return new Response('private provider details', { status: 429 });
  };
  assert.equal(await runPilot({ ...env, GRADREACH_FREE_PILOT_CONFIRMED: '' }, dir, request), 'disabled');
  const results = await Promise.all([runPilot(env, dir, request), runPilot(env, dir, request)]);
  assert.deepEqual(results.sort(), ['daily_limit', 'rate_limited']);
  assert.equal(calls, 1);
});

test('pilot compares structured replies and caches by prompt and model', async t => {
  const dir = await temporary(t);
  const answers = excerpts.map(() => ({ route: '', documents: '' }));
  answers[0]!.route = excerpts[0]!;
  answers[1] = { route: 'Applications are accepted via the admissions website.', documents: excerpts[2]! };
  answers[2]!.documents = excerpts[2]!;
  answers[7]!.route = 'Submit your application online.';
  const request = async () => Response.json({ candidates: [{ finishReason: 'STOP',
    content: { parts: [{ text: JSON.stringify(answers) }] } }] });
  const scores = { correct: 5, missed: 0, unsupported: 0, correctAbstentions: 11, rejected: 0 };
  assert.deepEqual(await runPilot(env, dir, request), { source: 'gemini', scores });
  assert.deepEqual(await runPilot(env, dir, request), { source: 'cache', scores });
  assert.equal(await runPilot({ ...env, LLM_PROVIDER_MODEL: 'gemini-other' }, dir, request), 'daily_limit');
});

test('local guidance covers the pilot examples and abstains on optional or truncated documents', () => {
  assert.deepEqual(evaluate(localGuidance()).scores,
    { correct: 5, missed: 0, unsupported: 0, correctAbstentions: 11, rejected: 0 });
  for (const text of ['Upload your transcript and', 'Provide a CV if applicable.', 'Attach optional references.',
    'Upload your CV. Submit your transcript.', 'Upload your CV to https://example.invalid.',
    'Upload your CV to bogus.example.', 'Attach references. References are not required.']) {
    assert.equal(extractGuidance(text).documents, '');
  }
});
