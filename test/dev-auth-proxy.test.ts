import { accountDestination, safeWorkspaceReturnPath } from '../src/web/owner-access.ts';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';
import { NextRequest } from 'next/server.js';

// Exercise the actual Auth.js proxy under Node's ESM resolver.
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
    if (['next/server', 'next/headers', 'next/navigation'].includes(specifier)) specifier += '.js';
    return next(specifier, context);
  }
`));

test('proxy redirects anonymous users and a legacy bypass variable cannot grant access', async (t) => {
  const original = process.env;
  process.env = { ...original, NODE_ENV: 'development', AUTH_TRUST_HOST: 'true', AUTH_SECRET: randomBytes(32).toString('hex'), GRADREACH_DEV_BYPASS_AUTH: 'true' };
  t.after(() => { process.env = original; });
  delete process.env.AUTH_URL;
  delete process.env.NEXTAUTH_URL;
  const { proxy } = await import('../proxy.ts');
  const authenticate = proxy as unknown as (request: NextRequest) => Promise<Response>;
  const request = new NextRequest('https://gradreach.example/workspace', { headers: { host: 'gradreach.example' } });
  const response = await authenticate(request);
  assert.equal(response.status, 307);
  const location = new URL(response.headers.get('location')!);
  assert.equal(location.pathname, '/login');
  assert.equal(location.searchParams.get('callbackUrl'), request.url);
  const protectedRequest = new NextRequest('https://gradreach.example/workspace?view=applications', { headers: { host: 'gradreach.example' } });
  const redirected = await authenticate(protectedRequest);
  const callback = new URL(redirected.headers.get('location')!).searchParams.get('callbackUrl');
  const destination = safeWorkspaceReturnPath(callback, protectedRequest.nextUrl.origin);
  assert.equal(destination, '/workspace?view=applications');
  const verification = new URL(accountDestination('/verify-email', destination), protectedRequest.nextUrl.origin);
  const login = new URL(accountDestination('/login', verification.searchParams.get('callbackUrl')!), protectedRequest.nextUrl.origin);
  assert.equal(safeWorkspaceReturnPath(login.searchParams.get('callbackUrl')), destination);
  const api = await authenticate(new NextRequest('https://gradreach.example/api/private', { headers: { host: 'gradreach.example' } }));
  assert.equal(api.status, 401);
});

test('anonymous missing pages reach the 404 without exposing protected routes or query data', async t => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, AUTH_TRUST_HOST: 'true', AUTH_SECRET: randomBytes(32).toString('hex') };
  const { proxy } = await import('../proxy.ts');
  const run = proxy as unknown as (request: NextRequest) => Promise<Response>;
  const request = (path: string) => new NextRequest('https://gradreach.example' + path, { headers: { host: 'gradreach.example' } });
  const missing = await run(request('/unknown-page?private=omitted'));
  const destination = new URL(missing.headers.get('x-middleware-rewrite')!);
  assert.equal(destination.pathname, '/404');
  assert.equal(destination.search, '');
  assert.equal((await run(request('/discovery/runs/example'))).status, 307);
  assert.equal((await run(request('/api/unknown'))).status, 401);
});

test('stale session redirects omit private paths and public recovery routes remain reachable', async t => {
  const previous = process.env;
  t.after(() => { process.env = previous; });
  process.env = { ...previous, AUTH_TRUST_HOST: 'true', AUTH_SECRET: randomBytes(32).toString('hex') };
  const { proxy } = await import('../proxy.ts');
  const run = proxy as unknown as (request: NextRequest) => Promise<Response>;
  const origin = 'https://gradreach.example';
  const headers = { host: 'gradreach.example' };
  const expired = await run(new NextRequest(origin + '/workspace?private=omitted', {
    headers: { ...headers, cookie: 'authjs.session-token=' },
  }));
  assert.equal(expired.headers.get('location'), origin + '/recovery/session-expired');
  for (const state of ['unauthorized', 'forbidden', 'session-expired', 'rate-limited', 'unavailable', 'offline']) {
    const response = await run(new NextRequest(origin + '/recovery/' + state, { headers }));
    assert.equal(response.headers.get('x-middleware-next'), '1');
  }
});
