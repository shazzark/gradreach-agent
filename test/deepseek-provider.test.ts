import assert from 'node:assert/strict';
import test from 'node:test';
import { completeDeepSeek, extractionConfigured, useDeepSeek } from '../src/infrastructure/deepseek.ts';
import { safeFailureRecord } from '../src/infrastructure/sanitized-failure.ts';

const env = { DEEPSEEK_API_KEY:'fixture-secret' };

test('provider rollback is explicit and extraction does not require a search key', async () => {
  assert.equal(useDeepSeek({}),false);
  assert.equal(useDeepSeek(env),true);
  assert.equal(extractionConfigured(env),true);
  assert.equal(useDeepSeek({...env,GRADREACH_AI_PROVIDER:'gemini'}),false);
  assert.throws(()=>useDeepSeek({...env,GRADREACH_AI_PROVIDER:'unknown'}));
  let calls=0;
  await assert.rejects(completeDeepSeek('hello',{env:{GRADREACH_AI_PROVIDER:'deepseek',LLM_PROVIDER_API_KEY:'other-provider'},fetchImpl:async()=>{
    calls++;
    return Response.json({});
  }}));
  assert.equal(calls,0);
});

test('provider HTTP failures preserve the code without exposing prompts or credentials', async () => {
  await assert.rejects(completeDeepSeek('fixture-question',{env,fetchImpl:async (_,init)=>{
    assert.equal(init?.redirect,'error');
    return new Response('fixture-secret fixture-question',{status:402});
  }}),error=>{
    assert.equal(safeFailureRecord(error).statusCode,402);
    assert.doesNotMatch(JSON.stringify(error),/fixture/);
    return true;
  });
});
