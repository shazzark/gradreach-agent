import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import type { LiveRun } from '../src/domain/live-run.ts';
import { reconcileRuns, startLiveFeed } from '../src/web/live-run-feed.ts';

const running: LiveRun = {
  id: 'a'.repeat(64), kind: 'professor', state: 'running', stage: 'searching',
  searched: 1, scanned: 3, saved: 0, seq: 4, unread: false,
};
const done: LiveRun = { ...running, state: 'completed', stage: 'completed', seq: 20000, unread: true, saved: 1 };

class Channel extends EventEmitter {
  disconnected = false;
  disconnect() { this.disconnected = true; this.emit('disconnect'); }
}

test('run snapshots deduplicate, ignore older progress and never reopen an acknowledged result', () => {
  const read = { ...done, unread: false, seq: done.seq + 1 };
  assert.deepEqual(reconcileRuns([], [running, done, running]), [done]);
  assert.deepEqual(reconcileRuns([read], [done]), [read]);
  assert.deepEqual(reconcileRuns([read], []), []);
});

test('one fallback polls during pending searches and active runs, then stops after completion', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const socket = new Channel();
  const opportunity = { ...running, kind: 'opportunity' as const };
  const snapshots = [[], [opportunity], [{ ...done, kind: 'opportunity' as const }]];
  const get = t.mock.method(globalThis, 'fetch', async () => Response.json(snapshots.shift()));
  const refresh = t.mock.fn();
  let current: LiveRun[] = [];
  const feed = startLiveFeed(socket, runs => { current = runs; }, refresh);
  feed.setPending(true);
  feed.probe();
  for (const calls of [1, 2, 3]) {
    t.mock.timers.tick(3000);
    await setImmediate();
    assert.equal(get.mock.callCount(), calls);
    if (calls === 2) feed.setPending(false);
  }
  assert.equal(current[0]?.state, 'completed');
  assert.equal(refresh.mock.callCount(), 2);
  t.mock.timers.tick(30000);
  assert.equal(get.mock.callCount(), 3);
  feed.stop();
});

test('socket snapshots cancel fallback, refresh saved records and reconcile after reconnect', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const socket = new Channel();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json([running]));
  const refresh = t.mock.fn();
  let current: LiveRun[] = [];
  const feed = startLiveFeed(socket, runs => { current = runs; }, refresh);
  feed.setPending(true);
  socket.emit('runs', [running]);
  socket.emit('runs', [{ ...running, saved: 1, seq: 5 }]);
  socket.emit('runs', [running]);
  assert.equal(current[0]?.saved, 1);
  t.mock.timers.tick(30000);
  assert.equal(fetchMock.mock.callCount(), 0);
  socket.emit('disconnect');
  t.mock.timers.tick(3000);
  socket.emit('runs', [done]);
  socket.emit('runs', [done]);
  await setImmediate();
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(refresh.mock.callCount(), 3);
  assert.deepEqual(current, [done]);
  assert.ok(await feed.dismiss(done.id));
  assert.equal(current[0]?.unread, false);
  assert.equal(fetchMock.mock.calls[1]?.arguments[1]?.body, JSON.stringify({ id: done.id }));
  feed.stop();
  socket.emit('runs', [done]);
  t.mock.timers.tick(30000);
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.deepEqual(current, []);
});

test('a server disconnect probes session status even if idle and clears notices on revocation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const socket = new Channel();
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  let current: LiveRun[] = [];
  startLiveFeed(socket, runs => { current = runs; }, () => {});
  socket.emit('runs', [done]);
  socket.emit('disconnect');
  t.mock.timers.tick(3000);
  await setImmediate();
  assert.equal(socket.disconnected, true);
  assert.deepEqual(current, []);
});
