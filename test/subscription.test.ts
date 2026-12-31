import assert from 'node:assert/strict';
import test from 'node:test';
import { calendar } from '../src/domain/application-calendar.ts';
import { subscriptionConfig } from '../src/infrastructure/test-subscription.ts';

test('checkout stays disabled without valid test settings or with a live key', () => {
  const settings = { AUTH_URL: 'https://example.org', GRADREACH_PLUS_KOBO: '15000', PAYSTACK_TEST_SECRET_KEY: 'sk_test_fixture' };
  assert.equal(subscriptionConfig(settings)?.amount, 15000);
  assert.equal(subscriptionConfig({}), null);
  for (const changes of [{ AUTH_URL: 'http://example.org' }, { PAYSTACK_TEST_SECRET_KEY: 'sk_live_fixture' },
    { GRADREACH_PLUS_KOBO: '-1' }, { GRADREACH_PLUS_KOBO: '300.25' }]) {
    assert.equal(subscriptionConfig({ ...settings, ...changes }), null);
  }
});

test('calendar includes only personal targets, escapes control characters and omits notes', () => {
  const item = { id: 'a', started: true, saved: true, done: [],
    plan: { target: '2028-10-01', stage: 'preparing' as const, notes: 'private', nextStep: 'private', revision: 1 } };
  const result = calendar([item, { ...item, id: 'b', started: false }],
    new Map([['a', 'MSc\r\nATTENDEE:bad, ' + '文'.repeat(80)], ['b', 'Hidden']]));
  assert.match(result, /DTSTART;VALUE=DATE:20281001/);
  assert.doesNotMatch(result, /private|Hidden|\r\nATTENDEE/);
  assert.ok(result.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
});
