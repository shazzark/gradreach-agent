import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';
import { TestSubscription, subscriptionConfig, reconcileTestPayment } from '../src/infrastructure/test-subscription.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });
test('Paystack test checkout rejects cross-account, duplicate, wrong currency, live, expired and forged transactions', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const alice = randomUUID();
  const bob = randomUUID();
  t.after(async () => {
    try {
      await client.db().collection<{ _id: string }>('test_subscriptions').deleteMany({ _id: { $in: [alice, bob] } });
    } finally { await client.close(); }
  });
  const config = subscriptionConfig({ PAYSTACK_TEST_SECRET_KEY: 'sk_test_fixture', GRADREACH_PLUS_KOBO: '50000',
    AUTH_URL: 'https://example.org' })!;
  let now = new Date('2029-01-01T00:00:00Z');
  let reference = '';
  let email = '';
  let altered = {};
  let init = 0;
  const request: typeof fetch = async (url, options) => {
    assert.equal(options?.redirect, 'error');
    if (options?.method === 'POST') {
      init++;
      const body = JSON.parse(String(options.body));
      assert.equal(body.callback_url, 'https://example.org/profile/plan');
      assert.equal(body.amount, 50000);
      assert.equal(body.currency, 'NGN');
      reference = body.reference;
      email = body.email;
      return Response.json({ status: true, data: { authorization_url: 'https://checkout.paystack.com/abc', reference } });
    }
    assert.equal(url, 'https://api.paystack.co/transaction/verify/' + reference);
    return Response.json({ status: true, data: { status: 'success', reference, amount: 50000, domain: 'test',
      currency: 'NGN', customer: { email }, paid_at: now.toISOString(), ...altered } });
  };
  const open = (id: string) => new TestSubscription(client.db(), id, request, () => now);
  const a = open(alice);
  assert.equal(await a.begin(config), 'https://checkout.paystack.com/abc');
  await assert.rejects(a.begin(config));
  assert.equal(init, 1);
  assert.equal(await open(bob).verify(config), false);
  for (altered of [{ domain: 'live' }, { amount: 1 }, { currency: 'USD' }, { reference: 'wrong' },
    { status: 'failed' }, { customer: { email: 'other@example.org' } }]) {
    assert.equal(await a.verify(config).catch(() => false), false);
    assert.equal((await a.status()).activeUntil, null);
  }
  altered = {};
  assert.ok(await a.verify(config));
  const expires = (await open(alice).status()).activeUntil!;
  assert.equal(expires.toISOString(), '2029-01-31T00:00:00.000Z');
  now = new Date('2029-01-02');
  assert.ok(await a.verify(config));
  assert.deepEqual((await a.status()).activeUntil, expires);
  await assert.rejects(a.begin(config));
  now = expires;
  assert.equal((await a.status()).activeUntil, null);
  await a.begin(config);
  const renewal = reference;
  const notify = (type: 'charge.success' | 'refund.processed', ref = renewal) =>
    reconcileTestPayment(client.db(), config, { type, reference: ref }, request, () => now);
  altered = { amount: 1 };
  await notify('charge.success');
  assert.equal((await a.status()).activeUntil, null);
  altered = {};
  await Promise.all([notify('charge.success'), notify('charge.success'), a.verify(config)]);
  const renewed = (await a.status()).activeUntil!;
  assert.equal(renewed.toISOString(), '2029-03-02T00:00:00.000Z');
  await notify('charge.success');
  assert.deepEqual((await a.status()).activeUntil, renewed);
  await notify('refund.processed');
  await notify('charge.success');
  assert.equal((await a.status()).activeUntil, null);
  assert.equal((await a.status()).lastEvent, 'refunded');
  await a.begin(config);
  await notify('refund.processed');
  assert.ok(await a.verify(config));
  assert.equal(await a.end(renewal, 'cancelled'), false);
  assert.equal(await open(bob).end(reference, 'cancelled'), false);
  assert.equal(await a.end(reference, 'cancelled'), true);
  assert.equal(await a.verify(config), false);
  await a.begin(config);
  await notify('refund.processed', reference);
  await notify('charge.success', reference);
  assert.equal(await a.verify(config), false);
  await a.begin(config);
  now = new Date('2029-02-01');
  assert.equal(await a.verify(config), false);
});
