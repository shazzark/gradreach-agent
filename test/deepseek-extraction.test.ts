import assert from 'node:assert/strict';
import test from 'node:test';
import { createExtractionGenerator, extractPage } from '../src/application/structured-extraction.ts';
import { GeminiDraftProvider } from '../src/infrastructure/gemini-draft-provider.ts';
import { deepSeekModel } from '../src/infrastructure/deepseek.ts';

function configure(t: import('node:test').TestContext) {
  const original = process.env;
  process.env = { ...original, GRADREACH_AI_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'synthetic-fixture-key' };
  delete process.env.GEMINI_SEARCH_API_KEY;
  delete process.env.LLM_PROVIDER_API_KEY;
  t.after(() => { process.env = original; });
}

function response(content: string) {
  return Response.json({
    choices: [{ finish_reason: 'stop', message: { content } }],
    usage: { prompt_tokens: 300, completion_tokens: 60, total_tokens: 360 },
  });
}

test('DeepSeek extraction validates JSON, meters both attempts and sends the correction only to DeepSeek', async t => {
  configure(t);
  const reports: unknown[] = [];
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: URL | string, init: RequestInit) => {
    calls++;
    assert.equal(new URL(url).hostname, 'api.deepseek.com');
    const body = JSON.parse(String(init.body));
    assert.equal(body.response_format.type, 'json_object');
    if (calls === 2) assert.match(JSON.stringify(body.messages), /Correct these validation errors/);
    return response(calls === 1 ? '{}' : '{"programs":[],"professors":[],"scholarships":[]}');
  });
  const generate = createExtractionGenerator({
    async measure(kind, model, operation) {
      assert.equal(kind, 'extraction');
      assert.equal(model, deepSeekModel());
      return operation(metadata => reports.push(metadata));
    },
  });
  const page = { sourceUrl: 'https://example.edu', fetchedAt: new Date().toISOString(), text: 'Welcome' };
  assert.deepEqual(await extractPage(page, generate), { programs: [], professors: [], scholarships: [] });
  assert.equal(calls, 2);
  assert.deepEqual(reports, Array(2).fill({ promptTokenCount: 300, candidatesTokenCount: 60 }));
});

test('DeepSeek drafts and triage enforce bounded inputs and reject malformed drafts', async t => {
  configure(t);
  const draft = { subject: 'Research interest', body: 'Example' };
  let calls = 0;
  const provider = new GeminiDraftProvider({ fetchImpl: async (url, init) => {
    calls++;
    assert.equal(new URL(String(url)).hostname, 'api.deepseek.com');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.response_format.type, 'json_object');
    return response(JSON.stringify(calls === 1 ? draft : { recommendations: [] }));
  } });
  const input = { applicantName: 'A', academicBackground: 'BSc', interest: 'AI', professorName: 'Prof',
    institution: 'Test', verifiedExcerpt: 'AI research', sourceUrl: 'https://example.edu', intake: 'Fall' };
  await assert.rejects(provider.generate({ ...input, sourceUrl: 'http://example.edu' }), /safe HTTPS/);
  assert.deepEqual(await provider.generate(input), draft);
  await assert.rejects(provider.generate(input), /subject and body/);
  assert.deepEqual(await provider.triageEvidence({ researchCriteria: ['AI'], leads: [{
    leadName: 'Prof', leadNumber: 1, evidence: [{ sourceUrl: input.sourceUrl, excerpt: 'AI research' }],
  }] }), { recommendations: [] });
  assert.equal(calls, 3);
});

test('DeepSeek retries an incomplete extraction once but propagates quota errors without retry', async t => {
  configure(t);
  const page = { sourceUrl: 'https://example.edu', fetchedAt: new Date().toISOString(), text: 'Welcome' };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return Response.json({ choices: [] });
    if (calls === 2) return response('{"programs":[],"professors":[],"scholarships":[]}');
    return new Response(null, { status: 429 });
  });
  assert.ok(await extractPage(page));
  assert.equal(calls, 2);
  await assert.rejects(extractPage(page), { statusCode: 429 });
  assert.equal(calls, 3);
});
