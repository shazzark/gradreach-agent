import assert from 'node:assert/strict';
import test from 'node:test';
import { ChatError, generateChat } from '../src/infrastructure/gemini-chat.ts';
import { tokenUsage, type UsageMeter } from '../src/infrastructure/usage.ts';

const env = { ...process.env, GRADREACH_AI_PROVIDER: 'gemini', LLM_PROVIDER_API_KEY: 'chat-key', LLM_PROVIDER_MODEL: 'gemini-test',
  GEMINI_SEARCH_API_KEY: 'web-key', GEMINI_SEARCH_MODEL: 'gemini-search' };

function setup(web = false) {
  const emitted: string[] = [];
  const usage: unknown[] = [];
  const meter: UsageMeter = {
    async measure(kind, model, operation) {
      usage.push(kind, model);
      return operation(value => usage.push(tokenUsage(value, kind)));
    },
  };
  const input = {
    question: 'What can I study?', history: [], goals: { countries: ['Italy'], fields: [], interests: [] },
    local: { message: '', answers: [{ id: 'private-id', name: 'MSc', lines: ['Verified'], citations: [] }] },
    web, meter, signal: new AbortController().signal, emit: (text: string) => emitted.push(text),
  };
  return { input, emitted, usage };
}

function stream(links?: string[], finish = true) {
  const events = [
    { candidates: [{ content: { parts: [{ thought: true, text: 'private' }, { text: 'Café' }] } }] },
    { candidates: [{ content: { parts: [{ text: ' in Italy' }] }, finishReason: finish ? 'STOP' : undefined,
      groundingMetadata: links && { webSearchQueries: ['private'], groundingChunks: links.map(uri => ({ web: { uri } })) } }] },
    { usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 10 } },
  ];
  const bytes = new TextEncoder().encode(events.map(x => 'data: ' + JSON.stringify(x) + '\r\n\r\n').join(''));
  return new Response(new ReadableStream({ start(c) {
    const split = bytes.indexOf(195) + 1;
    c.enqueue(bytes.slice(0, split));
    c.enqueue(bytes.slice(split));
    c.close();
  } }));
}

test('Gemini streams normal chat with reviewed context, without search or internal IDs', async () => {
  const { input, emitted, usage } = setup();
  const result = await generateChat(input, { env, fetchImpl: async (url, init) => {
    assert.match(String(url), /gemini-test:streamGenerateContent/);
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'chat-key');
    assert.match(String(init?.body), /Verified/);
    assert.doesNotMatch(String(init?.body), /google_search|private-id/);
    return stream();
  } });
  assert.deepEqual(emitted, ['Café', ' in Italy']);
  assert.equal(result.message, emitted.join(''));
  assert.deepEqual(usage, ['chat', 'gemini-test', { input: 30, output: 10, thinking: null, queries: 0 }]);
});

test('explicit web chat meters grounding and returns only safe, deduplicated Google sources', async () => {
  const { input, emitted, usage } = setup(true);
  const result = await generateChat(input, { env, fetchImpl: async (_, init) => {
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), 'web-key');
    assert.match(String(init?.body), /google_search/);
    return stream(['http://unsafe.test', 'https://127.0.0.1/', 'https://example.edu/?token=private', 'https://example.edu/']);
  } });
  assert.deepEqual(result.sources, [{ url: 'https://example.edu/', title: 'example.edu' }]);
  assert.deepEqual(emitted, [result.message]);
  assert.deepEqual(usage.slice(0, 2), ['web_chat', 'gemini-search']);
  assert.deepEqual(usage.at(-1), { input: 30, output: 10, thinking: null, queries: 1 });
});

test('web chat withholds ungrounded or incomplete answers', async () => {
  for (const response of [stream(['javascript:alert(1)']), stream(['https://example.edu/'], false)]) {
    const { input, emitted } = setup(true);
    await assert.rejects(generateChat(input, { env, fetchImpl: async () => response }), ChatError);
    assert.deepEqual(emitted, []);
  }
});

test('chat fails safely for missing credentials, malformed model and provider billing errors', async () => {
  const { input, usage } = setup(true);
  for (const invalid of [{ GEMINI_SEARCH_API_KEY: '' }, { GEMINI_SEARCH_MODEL: '../test' }]) {
    await assert.rejects(generateChat(input, { env: { ...env, ...invalid }, fetchImpl: async () => stream() }), /configuration/);
  }
  assert.deepEqual(usage, []);
  await assert.rejects(generateChat(input, { env, fetchImpl: async () => Response.json({
    error: { message: 'secret', details: [{ reason: 'BILLING_DISABLED' }] },
  }, { status: 403 }) }), (e: unknown) => e instanceof ChatError && /billing/.test(e.message) && !e.message.includes('secret'));
});

const deepEnv = { ...env, GRADREACH_AI_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'deep-key',
  DEEPSEEK_MODEL: 'deepseek-v4-flash', SEARCH_PROVIDER_API_KEY: 'brave-key' };

for (const web of [false, true]) {
  test('DeepSeek chat meters generation and isolates credentials ' + (web ? 'with explicit web search' : 'without search'), async () => {
    const { input, usage, emitted } = setup(web);
    if (web) input.question = 'Search the web for MSc economics';
    const calls: string[] = [];
    const result = await generateChat(input, { env: deepEnv, fetchImpl: async (url, init) => {
      const endpoint = new URL(String(url));
      calls.push(endpoint.host);
      const headers = new Headers(init?.headers);
      if (endpoint.host === 'api.search.brave.com') {
        assert.equal(headers.get('x-subscription-token'), 'brave-key');
        assert.equal(headers.get('authorization'), null);
        assert.equal(endpoint.searchParams.get('q'), 'MSc economics');
        assert.equal(init?.redirect, 'error');
        return Response.json({ web: { results: ['https://127.0.0.1/', 'https://example.edu/?secret=data', 'https://example.edu/']
          .map(url => ({ url, title: 'MSc', description: 'Public snippet' })) } });
      }
      assert.equal(headers.get('authorization'), 'Bearer deep-key');
      assert.equal(headers.get('x-subscription-token'), null);
      assert.match(String(init?.body), /Verified/);
      assert.equal(String(init?.body).includes('Public snippet'), web);
      assert.doesNotMatch(String(init?.body), /private-id|secret=data|brave-key|web-key|chat-key/);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Guidance' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 } });
    } });
    assert.deepEqual(calls, web ? ['api.search.brave.com', 'api.deepseek.com'] : ['api.deepseek.com']);
    assert.deepEqual(result.sources, web ? [{ url: 'https://example.edu/', title: 'example.edu' }] : []);
    assert.deepEqual(emitted, ['Guidance']);
    assert.deepEqual(usage.slice(0, 2), [web ? 'web_chat' : 'chat', deepEnv.DEEPSEEK_MODEL]);
    assert.deepEqual(usage.at(-1), { input: 10, output: 5, thinking: null, queries: web ? 1 : 0 });
  });
}

test('DeepSeek web chat never guesses sources or falls back to Google', async () => {
  const { input, emitted } = setup(true);
  const calls: string[] = [];
  for (const SEARCH_PROVIDER_API_KEY of ['', 'brave-key']) {
    await assert.rejects(generateChat(input, { env: { ...deepEnv, SEARCH_PROVIDER_API_KEY }, fetchImpl: async url => {
      calls.push(new URL(String(url)).host);
      return Response.json({ web: { results: [] } });
    } }), ChatError);
  }
  assert.deepEqual(calls, ['api.search.brave.com']);
  assert.deepEqual(emitted, []);
});
