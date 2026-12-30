import assert from 'node:assert/strict';
import test from 'node:test';
import { GeminiSearchError, GeminiSearchProvider } from '../src/infrastructure/gemini-search-provider.ts';
import { SanitizedIntegrationError } from '../src/infrastructure/sanitized-failure.ts';

const model = 'gemini-2.5-flash';
const key = 'fixture-key';
const query = 'site:example.edu MSc computing';
const wrapper = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/token';
const source = 'https://example.edu/msc';

function grounded(...uris: string[]) {
  return Response.json({ candidates: [{
    content: { parts: [{ text: 'Invented claim https://fabricated.invalid' }] },
    groundingMetadata: {
      groundingSupports: [{ segment: { text: 'Generated answer' } }],
      groundingChunks: uris.map(uri => ({ web: { uri, title: 'Computing', ...(uri === source ? { snippet: 'Official snippet' } : {}) } })),
    },
  }] });
}

test('Gemini uses Google Search and returns only bounded HTTPS web chunks, never generated answers', async () => {
  let calls = 0;
  const provider = new GeminiSearchProvider(key, model, async (url, init) => {
    calls++;
    assert.equal(String(url), 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal);
    assert.equal(new Headers(init.headers).get('x-goog-api-key'), key);
    const payload = JSON.parse(String(init.body));
    assert.deepEqual(payload.tools, [{ google_search: {} }]);
    assert.equal(payload.contents[0].parts[0].text, query);
    return grounded('http://example.edu', 'https://name:pass@example.edu/', 'invalid', source, source, source + '/a', wrapper);
  });
  assert.deepEqual(await provider.search(query, { count: 2 }), [
    { provider: 'gemini', title: 'Computing', url: source, snippet: 'Official snippet', excerpt: 'Official snippet', resultNumber: 4 },
    { provider: 'gemini', title: 'Computing', url: source + '/a', snippet: 'Computing', excerpt: 'Computing', resultNumber: 6 },
  ]);
  assert.equal(calls, 1);
});

test('Gemini resolves only the exact Google redirect path without credentials or following the destination', async () => {
  for (const location of [source, wrapper, 'https://169.254.169.254/', 'https://localhost/', 'http://example.edu', 'https://secret@example.edu']) {
    let calls = 0;
    const provider = new GeminiSearchProvider(key, model, async (url, init) => {
      if (++calls === 1) return grounded('https://vertexaisearch.cloud.google.com/other', wrapper);
      assert.equal(String(url), wrapper);
      assert.equal(init?.redirect, 'manual');
      assert.equal(init?.credentials, 'omit');
      assert.ok(init?.signal);
      assert.equal(init.headers, undefined);
      return new Response(null, { status: 302, headers: { location } });
    });
    assert.deepEqual((await provider.search(query)).map(item => item.url), location === source ? [source] : []);
    assert.equal(calls, 2);
  }
});

test('Gemini refuses missing credentials, unsafe model IDs, oversized queries and pagination before network access', async () => {
  let calls = 0;
  const never = async () => { calls++; return grounded(); };
  await assert.rejects(new GeminiSearchProvider('', model, never).search(query), SanitizedIntegrationError);
  await assert.rejects(new GeminiSearchProvider(key, '../other', never).search(query), SanitizedIntegrationError);
  const provider = new GeminiSearchProvider(key, model, never);
  await assert.rejects(provider.search('x'.repeat(601)), SanitizedIntegrationError);
  await assert.rejects(provider.search(query, { offset: 1 }), SanitizedIntegrationError);
  assert.equal(calls, 0);
});

test('Gemini distinguishes empty grounding from malformed, oversized and failed responses without retries or disclosure', async () => {
  assert.deepEqual(await new GeminiSearchProvider(key, model, async () => grounded()).search(query), []);
  for (const [kind, request] of [
    ['rate_limited', async () => new Response(key + query, { status: 429 })],
    ['http_status', async () => new Response(key + query, { status: 403 })],
    ['invalid_content', async () => new Response(key + query)],
    ['invalid_content', async () => grounded('x'.repeat(300_000))],
    ['network_error', async () => { throw new Error(key + query); }],
  ] as const) {
    let calls = 0;
    const provider = new GeminiSearchProvider(key, model, async () => { calls++; return request(); });
    await assert.rejects(provider.search(query), (error: unknown) => {
      assert.ok(error instanceof SanitizedIntegrationError);
      assert.equal(error.failure.kind, kind);
      assert.ok(!JSON.stringify(error).includes(key));
      assert.ok(!JSON.stringify(error).includes(query));
      return true;
    });
    assert.equal(calls, 1);
  }
});

test('Gemini exposes explicit billing, quota and key issues with sanitized HTTP diagnostics', async () => {
  const errorInfo = 'type.googleapis.com/google.rpc.ErrorInfo';
  for (const [status, issue, detail] of [
    [403, 'billing', { '@type': errorInfo, reason: 'BILLING_DISABLED' }],
    [429, 'quota', { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ subject: key }] }],
    [403, 'quota', { reason: 'QUOTA_EXCEEDED' }],
    [429, 'limited', { '@type': errorInfo, reason: 'RATE_LIMIT_EXCEEDED' }],
    [400, 'key', { '@type': errorInfo, reason: 'API_KEY_INVALID' }],
    [403, 'key', { '@type': errorInfo, reason: 'API_KEY_SERVICE_BLOCKED' }],
  ] as const) {
    const provider = new GeminiSearchProvider(key, model, async () => Response.json({
      error: { message: key + query, details: [{ ...detail, metadata: { consumer: key } }] },
    }, { status }));
    await assert.rejects(provider.search(query), (error: unknown) => {
      assert.ok(error instanceof GeminiSearchError);
      assert.equal(error.issue, issue);
      assert.equal(error.failure.statusCode, status);
      assert.equal(error.failure.kind, status === 429 ? 'rate_limited' : 'http_status');
      assert.equal(error.failure.responseReceived, true);
      assert.ok(!JSON.stringify(error).includes(key));
      assert.ok(!JSON.stringify(error).includes(query));
      return true;
    });
  }
});

test('Gemini does not infer billing, quota or key issues from free text, unknown reasons or oversized errors', async () => {
  for (const body of [
    { error: { message: 'BILLING_DISABLED API_KEY_INVALID QUOTA_EXCEEDED', status: 'PERMISSION_DENIED' } },
    { error: { details: [{ reason: 'SERVICE_DISABLED' }, { '@type': 'unknown', reason: 'API_KEY_INVALID' }] } },
    { error: { details: [{ reason: 'BILLING_DISABLED' }], message: 'x'.repeat(16 * 1024) } },
  ]) {
    const provider = new GeminiSearchProvider(key, model, async () => Response.json(body, { status: 403 }));
    await assert.rejects(provider.search(query), (error: unknown) => {
      assert.ok(error instanceof SanitizedIntegrationError);
      assert.ok(!(error instanceof GeminiSearchError));
      assert.equal(error.failure.statusCode, 403);
      return true;
    });
  }
});
