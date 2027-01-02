import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { adminFactor, base32, factorVersion, mfaKey, proofSeconds, totp } from '../src/infrastructure/admin-mfa.ts';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';

test('administrator authenticator matches RFC 6238 SHA-1 six-digit profile and rejects malformed keys', () => {
  const key = Buffer.from('12345678901234567890');
  assert.equal(base32(key), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(totp(key, 1), '287082');
  assert.equal(totp(key, Math.floor(1111111109 / 30)), '081804');
  assert.equal(mfaKey('a'.repeat(63)), undefined);
  assert.equal(mfaKey('z'.repeat(64)), undefined);
  assert.equal(mfaKey('a'.repeat(64))?.length, 32);
});

function seed(secret: string) {
  const bits = [...secret].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g)!.map(byte => Number.parseInt(byte, 2)));
}

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });
test('MFA seals setup, binds proof to login, consumes factors once across races and invalidates prior recovery codes', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const actor = { id: randomUUID(), tokenVersion: 1, loginNonce: randomUUID() };
  t.after(async () => {
    try {
      for (const name of ['admin_factors', 'admin_factor_attempts']) {
        await db.collection<{ _id: string }>(name).deleteOne({ _id: actor.id });
      }
    } finally { await client.close(); }
  });
  const key = randomBytes(32);
  const now = 1_800_000_000_000;
  const first = adminFactor(db, actor, key, null, now);
  assert.equal(await factorVersion(db, actor.id), null);
  assert.equal(first.valid('forged'), false);
  const setup = first.begin();
  const code = totp(seed(setup.secret), now / 30000);
  assert.equal(await first.confirm(setup.ticket, 'invalid'), undefined);
  assert.equal(await adminFactor(db, actor, key, null, now + 300001).confirm(setup.ticket, code), undefined);
  const result = await first.confirm(setup.ticket, code);
  assert.ok(result);
  const revision = await factorVersion(db, actor.id);
  assert.ok(revision);
  const stored = JSON.stringify(await db.collection<{ _id: string }>('admin_factors').findOne({ _id: actor.id }));
  assert.ok(!stored.includes(setup.secret) && !stored.includes(result.codes[0]!));
  const challenge = adminFactor(db, actor, key, revision, now);
  assert.equal(challenge.valid(result.cookie), true);
  assert.equal(adminFactor(db, { ...actor, loginNonce: randomUUID() }, key, revision, now).valid(result.cookie), false);
  assert.equal(adminFactor(db, actor, key, revision, now + proofSeconds * 1000).valid(result.cookie), false);
  assert.equal(await challenge.check(code), undefined);
  const next = totp(seed(setup.secret), now / 30000 + 1);
  const attempts = await Promise.all([challenge.check(next), challenge.check(next)]);
  assert.equal(attempts.filter(Boolean).length, 1);
  const recovery = await Promise.all([challenge.check(result.codes[0]!), challenge.check(result.codes[0]!)]);
  assert.equal(recovery.filter(Boolean).length, 1);
  const replacement = challenge.begin();
  assert.ok(await challenge.confirm(replacement.ticket, totp(seed(replacement.secret), now / 30000)));
  const current = adminFactor(db, actor, key, await factorVersion(db, actor.id), now);
  assert.equal(current.valid(result.cookie), false);
  assert.equal(await current.check(result.codes[1]!), undefined);
  const reservations = await Promise.all(Array.from({ length: 9 }, () => current.reserve()));
  assert.equal(reservations.filter(Boolean).length, 6);
  assert.ok(await adminFactor(db, actor, key, revision, now + 300001).reserve());
});
