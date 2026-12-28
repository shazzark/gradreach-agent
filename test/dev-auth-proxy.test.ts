import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';
import { NextRequest } from 'next/server.js';

// Native Node ESM needs extensions on Auth.js's unbundled Next.js imports.
// Resolve the real modules so the test exercises the actual authorization callback.
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(specifier, context, next) {
    if (['next/server', 'next/headers', 'next/navigation'].includes(specifier)) specifier += '.js';
    return next(specifier, context);
  }
`));

test('proxy passes development requests through only with explicit bypass and otherwise keeps Auth.js redirects', async (t) => {
  const original = process.env;
  process.env = { ...original, NODE_ENV: 'development', AUTH_TRUST_HOST: 'true', AUTH_SECRET: randomBytes(32).toString('hex') };
  t.after(() => { process.env = original; });
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;
  delete process.env.GRADREACH_DEV_BYPASS_AUTH;
  const { proxy } = await import('../proxy.ts');
  const request = () => new NextRequest('https://gradreach.example/workspace', { headers: { host: 'gradreach.example' } });
  async function checkRedirect() {
    const response = await proxy(request());
    assert.equal(response.status, 307);
    const location = new URL(response.headers.get('location')!);
    assert.equal(location.pathname, '/sign-in');
    assert.equal(location.searchParams.get('callbackUrl'), request().url);
  }

  await checkRedirect();
  process.env.GRADREACH_DEV_BYPASS_AUTH = 'true';
  const allowed = await proxy(request());
  assert.equal(allowed.headers.get('x-middleware-next'), '1');
  assert.equal(allowed.headers.has('location'), false);
  Object.assign(process.env, { NODE_ENV: 'production' });
  await checkRedirect();
});
