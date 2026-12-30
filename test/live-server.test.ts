import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once as onceListening } from 'node:events';
import { encode } from 'next-auth/jwt';
import { io, type Socket } from 'socket.io-client';
import { attachLiveServer } from '../src/interfaces/live-server.ts';
import type { LiveRun } from '../src/domain/live-run.ts';

test('Socket.IO authenticates origin and cookie, isolates tabs and rechecks revocation', { timeout: 12000 }, async t => {
  const previous = process.env;
  const secret = 'synthetic-test-secret-used-only-for-this-test';
  const origin = 'https://example.test';
  process.env = { ...previous, AUTH_URL: origin, AUTH_SECRET: secret };
  const server = createServer();
  const accounts = new Set(['a', 'b']);
  const snapshots = new Map<string, LiveRun[]>();
  const hub = attachLiveServer(server, {
    async current({ id, version }) { return accounts.has(id) && version === 1; },
    async read(id) { return snapshots.get(id) ?? []; },
  }, 40);
  const clients: Socket[] = [];
  t.after(async () => {
    for (const client of clients) client.close();
    await hub.close();
    process.env = previous;
  });
  server.listen(0, '127.0.0.1');
  await onceListening(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const salt = '__Secure-authjs.session-token';
  async function cookie(accountId: string, tokenVersion = 1, maxAge = 300) {
    return salt + '=' + await encode({ secret, salt, token: { accountId, tokenVersion }, maxAge });
  }
  function open(value: string, source = origin, auth = {}) {
    const socket = io('http://127.0.0.1:' + addressPort, {
      auth, extraHeaders: { Origin: source, Cookie: value }, transports: ['websocket'],
      forceNew: true, reconnection: false, timeout: 1500,
    });
    clients.push(socket);
    return socket;
  }
  const addressPort = address.port;
  function once(socket: Socket, event: string) {
    return new Promise<unknown[]>(resolve => socket.once(event, (...args: unknown[]) => resolve(args)));
  }
  const a = await cookie('a');
  for (const bad of [() => open(a, 'https://evil.example'), () => open('bad'), () => open(a, origin, { accountId: 'b' })]) {
    await once(bad(), 'connect_error');
  }
  for (const invalid of [await cookie('unknown'), await cookie('a', 0), await cookie('a', 1, -5)]) {
    await once(open(invalid), 'connect_error');
  }
  const first = open(a);
  assert.deepEqual(await once(first, 'runs'), [[]]);
  const second = open(a);
  assert.deepEqual(await once(second, 'runs'), [[]]);
  const other = open(await cookie('b'));
  const seen: LiveRun[][] = [];
  other.on('runs', value => seen.push(value));
  await once(other, 'runs');
  const run: LiveRun = { id: 'a'.repeat(64), state: 'completed', kind: 'opportunity',
    seq: 20000, saved: 2, searched: 1, scanned: 2, unread: true, stage: 'completed' };
  snapshots.set('a', [run]);
  const events = await Promise.all([once(first, 'runs'), once(second, 'runs')]);
  assert.deepEqual(events, [[[run]], [[run]]]);
  first.close();
  const reopened = open(a);
  assert.deepEqual(await once(reopened, 'runs'), [[run]]);
  accounts.delete('a');
  await Promise.all([once(second, 'disconnect'), once(reopened, 'disconnect')]);
  assert.deepEqual(seen, [[]]);
  assert.ok(other.connected);
});
