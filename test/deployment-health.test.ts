import assert from 'node:assert/strict';
import test from 'node:test';
import { GET } from '../app/api/health/route.ts';
import { register } from '../instrumentation.ts';

test('health fails closed without a MongoDB URI or with an invalid URI', async (t) => {
  const original = process.env.MONGODB_URI;
  t.after(() => { if (original === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = original; });
  for (const uri of ['', 'invalid-uri']) {
    process.env.MONGODB_URI = uri;
    const response = await GET();
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  }
});

test('production startup refuses the obsolete dev bypass', (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, NODE_ENV: 'production', GRADREACH_DEV_BYPASS_AUTH: 'true' };
  assert.throws(register, /GRADREACH_DEV_BYPASS_AUTH/);
  process.env.GRADREACH_DEV_BYPASS_AUTH = 'false';
  assert.doesNotThrow(register);
});
