import assert from 'node:assert/strict';
import test from 'node:test';
import { checkModels } from '../src/interfaces/check-gemini-models.ts';

test('model check lists once per key, follows pages and checks the two model IDs independently', async () => {
  const logs:string[]=[];
  let calls=0;
  const ok=await checkModels({NODE_ENV:'test',GEMINI_SEARCH_API_KEY:'synthetic-key',GEMINI_SEARCH_MODEL:'gemini-search',LLM_PROVIDER_MODEL:'gemini-text'},
    async (url, init) => {
      calls++;
      assert.equal(new URL(String(url)).pathname,'/v1beta/models');
      assert.equal(init?.method ?? 'GET','GET');
      assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'synthetic-key');
      return Response.json(calls===1 ? {nextPageToken:'next',models:[{name:'models/gemini-search',supportedGenerationMethods:['embedContent']}]} :
        {models:[{name:'models/gemini-text',supportedGenerationMethods:['generateContent']}]});
    }, message=>logs.push(message));
  assert.equal(ok,false);
  assert.equal(calls,2);
  assert.match(logs.join(' '),/gemini-search unconfirmed.*gemini-text listed/);
  assert.doesNotMatch(logs.join(' '),/synthetic-key/);
});
