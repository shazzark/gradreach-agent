import { webEvent } from '../infrastructure/monitor-events.ts';
import type { Server as HttpServer } from 'node:http';
import { getToken } from 'next-auth/jwt';
import { Server } from 'socket.io';
import type { LiveRun } from '../domain/live-run.ts';
import { liveDatabase } from '../infrastructure/live-database.ts';
import { readLiveRuns } from '../infrastructure/live-discovery.ts';

interface Identity { id: string; version: number; expires: number }
interface LiveSource {
  current(identity: Identity): Promise<boolean>;
  read(id: string): Promise<LiveRun[]>;
}

const source: LiveSource = {
  async current({ id, version }) {
    const account = await liveDatabase().collection<{ _id: string; tokenVersion: number; suspendedAt?: Date | null; emailVerifiedAt: Date | null }>('users')
      .findOne({ _id: id, tokenVersion: version, suspendedAt: null, emailVerifiedAt: { $ne: null } }, { projection: { _id: 1 } });
    return Boolean(account);
  },
  read: id => readLiveRuns(liveDatabase(), id),
};

export function attachLiveServer(server: HttpServer, store = source, interval = 1500) {
  const io = new Server<{}, { runs: (runs: LiveRun[]) => void }, {}, Identity>(server, {
    transports: ['websocket'], serveClient: false, maxHttpBufferSize: 4096, connectTimeout: 5000,
    allowRequest(req, done) {
      const base = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
      let allowed = false;
      try {
        allowed = Boolean(base && req.headers.origin === new URL(base).origin && req.headers.cookie);
      } catch { /* An invalid canonical origin disables upgrades. */ }
      done(null, allowed);
    },
  });

  io.use(async (socket, next) => {
    try {
      const secret = process.env.AUTH_SECRET;
      if (!secret || Buffer.byteLength(secret) < 32 || Object.keys(socket.handshake.auth ?? {}).length) throw new Error();
      // Only the encrypted, secure Auth.js cookie is accepted. No bearer or client account IDs.
      const token = await getToken({ req: { headers: { cookie: socket.handshake.headers.cookie ?? '' } }, secret, secureCookie: true });
      if (!token || typeof token.accountId !== 'string' || !token.accountId ||
          typeof token.tokenVersion !== 'number' || typeof token.exp !== 'number') throw new Error();
      const identity = { id: token.accountId, version: token.tokenVersion, expires: token.exp * 1000 };
      if (identity.expires <= Date.now() || !await store.current(identity)) throw new Error();
      socket.data = identity;
      next();
    } catch {
      if (store === source) void webEvent({ category: 'security', action: 'socket_connect', status: 'failed', reason: 'socket_unauthorized' });
      next(new Error('Unauthorized'));
    }
  });

  // A single non-overlapping reader per account and token version on this replica.
  // Never use shared broadcasts: each tab can expire independently.
  const readers = new Map<string, Set<string>>();
  io.on('connection', socket => {
    const identity = socket.data;
    if (store === source) void webEvent({ userId: identity.id, category: 'socket', action: 'connect', status: 'success' });
    const key = JSON.stringify([identity.id, identity.version]);
    const existing = readers.get(key);
    const members = existing ?? new Set<string>();
    members.add(socket.id);
    socket.on('disconnect', reason => {
      if (store === source && ['transport error', 'ping timeout'].includes(reason)) {
        void webEvent({ userId: identity.id, category: 'socket', action: 'disconnect', status: 'failed',
          reason: reason === 'ping timeout' ? 'timeout' : 'transport_error' });
      }
      members.delete(socket.id);
      if (!members.size) readers.delete(key);
    });
    if (existing) return;
    readers.set(key, members);
    const delivered = new Map<string, string>();
    async function sync() {
      if (!members.size) return;
      try {
        const runs = await store.read(identity.id);
        if (!await store.current(identity)) throw new Error();
        const snapshot = JSON.stringify(runs);
        for (const id of members) {
          const tab = io.sockets.sockets.get(id);
          if (!tab) continue;
          if (tab.data.expires <= Date.now()) tab.disconnect(true);
          else if (delivered.get(id) !== snapshot) {
            tab.emit('runs', runs);
            delivered.set(id, snapshot);
          }
        }
        for (const id of delivered.keys()) if (!members.has(id)) delivered.delete(id);
      } catch {
        if (store === source) void webEvent({ userId: identity.id, category: 'socket', action: 'sync', status: 'failed', reason: 'sync_unavailable' });
        for (const id of members) io.sockets.sockets.get(id)?.disconnect(true);
      }
      if (members.size) setTimeout(sync, interval).unref();
    }
    void sync();
  });
  return io;
}
