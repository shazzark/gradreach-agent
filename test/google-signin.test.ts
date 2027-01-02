import assert from 'node:assert/strict';
import test from 'node:test';
import { verifiedGoogleIdentity } from '../src/application/account-auth.ts';
import { authFailureCategory, googleConfigured } from '../src/web/google-config.ts';

test('Google sign-in requires both OAuth client credentials', t => {
  const before = { AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET };
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.AUTH_GOOGLE_ID = 'test-client';
  delete process.env.AUTH_GOOGLE_SECRET;
  assert.equal(googleConfigured(), false);
  process.env.AUTH_GOOGLE_SECRET = ' ';
  assert.equal(googleConfigured(), false);
  process.env.AUTH_GOOGLE_SECRET = 'test-secret';
  assert.equal(googleConfigured(), true);
  delete process.env.AUTH_GOOGLE_ID;
  assert.equal(googleConfigured(), false);
});

test('Google identity requires the verified address and matching subject and discards privileges', () => {
  const profile = { sub: 'abc', email: ' GOOGLE@example.test ', email_verified: true, role: 'admin' };
  assert.deepEqual(verifiedGoogleIdentity(profile, 'abc'), {
    sub: 'abc', email: 'google@example.test', email_verified: true, name: 'Student',
  });
  assert.equal(verifiedGoogleIdentity(profile, 'different'), null);
  for (const email_verified of [false, 'true', undefined]) {
    assert.equal(verifiedGoogleIdentity({ ...profile, email_verified }, 'abc'), null);
  }
});

test('OAuth diagnostics expose only recognized categories', () => {
  assert.equal(authFailureCategory({ type: 'InvalidCheck' }), 'InvalidCheck');
  assert.equal(authFailureCategory({ type: 'CallbackRouteError', cause: { err: { error: 'invalid_client' } } }), 'invalid_client');
  assert.equal(authFailureCategory({ type: 'private', cause: { err: { error: 'private' } } }), 'unknown');
});
