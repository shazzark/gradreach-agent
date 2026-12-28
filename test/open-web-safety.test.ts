import assert from 'node:assert/strict';
import dns from 'node:dns';
import test from 'node:test';
import { isSafeOpenWebUrl, safeOpenWebFetch } from '../src/application/open-web-safety.ts';
import { SanitizedIntegrationError } from '../src/infrastructure/sanitized-failure.ts';

function blocked(error: unknown): boolean {
  return error instanceof SanitizedIntegrationError && error.failure.kind === 'disallowed_host';
}

test('open web rejects private and special-use destinations before fetching', async () => {
  let calls = 0;
  const fetchPage = async () => { calls++; return new Response(); };
  for (const host of [
    'localhost', 'sub.localhost.', 'metadata.google.internal', '127.0.0.1', '127.1', '0x7f000001',
    '2130706433', '10.0.0.8', '169.254.169.254', '169.254.170.2', '100.100.100.200',
    '168.63.129.16', '172.31.255.255', '192.168.1.1', '0.0.0.0', '[::]', '[::1]', '[fe80::1]',
    '[fd00:ec2::254]', '[fc00::1]', '[::ffff:127.0.0.1]', '[64:ff9b::a9fe:a9fe]', '[2002:7f00:1::]',
  ]) await assert.rejects(safeOpenWebFetch('https://' + host, {}, fetchPage), blocked, host);
  await assert.rejects(safeOpenWebFetch('http://campus.example', {}, fetchPage), blocked);
  await assert.rejects(safeOpenWebFetch('https://user@campus.example', {}, fetchPage), blocked);
  assert.equal(calls, 0);
  assert.ok(isSafeOpenWebUrl('https://campus.example'));
  assert.ok(isSafeOpenWebUrl('https://8.8.8.8'));
  assert.ok(isSafeOpenWebUrl('https://[2606:4700:4700::1111]'));
});

test('native fetch rejects a mixed DNS answer at connection time', async (t) => {
  const lookup = t.mock.method(dns, 'lookup', (_host: string, _options: unknown, done: (error: null, answers: dns.LookupAddress[]) => void) => {
    process.nextTick(done, null, [{ address: '127.0.0.1', family: 4 }, { address: '8.8.8.8', family: 4 }]);
  });
  await assert.rejects(safeOpenWebFetch('https://mixed.example/', {}, fetch), blocked);
  assert.equal(lookup.mock.callCount(), 1);
});
