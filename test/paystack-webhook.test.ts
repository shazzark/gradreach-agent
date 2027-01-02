import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import test from 'node:test';
import { readTestWebhook } from '../src/infrastructure/paystack-webhook.ts';

test('Paystack test webhook verifies the raw bytes, rejects forged or oversized notifications and ignores live events', async () => {
  const reference = 'gr-' + randomUUID();
  const key = 'sk_test_fixture';
  const signed = (body: string, original = body, secret = key) => readTestWebhook(new Request('https://example.org', {
    method: 'POST', body, headers: { 'x-paystack-signature': createHmac('sha512', secret).update(original).digest('hex') },
  }), secret);
  const charge = JSON.stringify({ event: 'charge.success', data: { reference, domain: 'test' } });
  assert.deepEqual(await signed(charge), { type: 'charge.success', reference });
  assert.equal(await signed(charge + ' ', charge), 401);
  assert.equal(await signed(charge, charge, 'sk_live_fixture'), 401);
  assert.equal(await signed('x'.repeat(65537)), 413);
  assert.equal(await signed('invalid'), 400);
  assert.equal(await signed(charge.replace('test', 'live')), 200);
  assert.equal(await signed(charge.replace('charge.success', 'refund.pending')), 200);
  for (const data of [{ transaction_reference: reference }, { transaction: { reference } }]) {
    assert.deepEqual(await signed(JSON.stringify({ event: 'refund.processed', data })), { type: 'refund.processed', reference });
  }
});
