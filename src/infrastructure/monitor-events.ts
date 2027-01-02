import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { webMongoClient } from './web-mongo.ts';
import { observeFailure } from './monitor-alerts.ts';

export interface MonitorInput {
  category: string;
  action: string;
  status: 'success' | 'failed' | 'pending' | 'cancelled';
  userId?: string;
  requestId?: string;
  reason?: string;
  durationMs?: number;
  httpStatus?: number;
  model?: string;
  input?: number;
  output?: number;
  thinking?: number;
  queries?: number;
  cost?: number; // micro USD, absent if unpriced
}
export interface MonitorEvent extends MonitorInput { _id: string; at: Date }

type Trace = { requestId: string; userId?: string };
const key = Symbol.for('gradreach.monitor.trace');
const registry = globalThis as typeof globalThis & { [key]?: AsyncLocalStorage<Trace> };
// The custom server and bundled Next routes must share one request context.
// Never trust a client header to determine identity or correlation.
export const requestTrace = registry[key] ??= new AsyncLocalStorage<Trace>();
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function identifyRequest(userId: string) {
  const trace = requestTrace.getStore();
  if (trace && uuid.test(userId)) trace.userId = userId;
}

// Only internal, fixed operation labels are passed here. Project fields individually
// so that headers, errors, query strings and arbitrary metadata cannot be persisted.
function label(value: string) {
  return typeof value === 'string' && /^[a-z][a-z0-9_]{0,63}$/i.test(value) ? value : 'unknown';
}
export function monitorDocument(input: MonitorInput): MonitorEvent {
  const trace = requestTrace.getStore();
  const event: MonitorEvent = {
    _id: randomUUID(), at: new Date(), action: label(input.action), category: label(input.category),
    status: ['success', 'failed', 'pending', 'cancelled'].includes(input.status) ? input.status : 'failed',
  };
  const userId = input.userId ?? trace?.userId;
  const requestId = input.requestId ?? trace?.requestId;
  if (userId && uuid.test(userId)) event.userId = userId;
  if (requestId && uuid.test(requestId)) event.requestId = requestId;
  if (input.reason) event.reason = label(input.reason);
  if (input.model && /^(?:(?:gemini|deepseek)-[a-z0-9.-]{1,93}|brave-search)$/.test(input.model)) event.model = input.model;
  for (const field of ['durationMs', 'httpStatus', 'input', 'output', 'thinking', 'queries', 'cost'] as const) {
    const value = input[field];
    if (value !== undefined && Number.isSafeInteger(value) && value >= 0) event[field] = value;
  }
  return event;
}

const ready = new WeakMap<MongoClient, Map<string, Promise<unknown>>>();
async function ensureIndexes(db: Db) {
  const cache = ready.get(db.client) ?? new Map<string, Promise<unknown>>();
  ready.set(db.client, cache);
  let pending = cache.get(db.databaseName);
  if (!pending) {
    pending = db.collection('monitor_events').createIndexes([
      { key: { at: 1 }, expireAfterSeconds: 30 * 86400 },
      { key: { userId: 1, at: -1 } }, { key: { requestId: 1 }, sparse: true },
      { key: { category: 1, action: 1, reason: 1, status: 1, at: -1 } },
    ]).catch((error: unknown) => { cache.delete(db.databaseName); throw error; });
    cache.set(db.databaseName, pending);
  }
  await pending;
}

export async function recordEvent(db: Db, input: MonitorInput, usageId?: string) {
  try {
    const event = monitorDocument(input);
    if (['gemini','brave','deepseek'].includes(input.category) && usageId && uuid.test(usageId)) event._id = usageId;
    await ensureIndexes(db);
    await db.collection<MonitorEvent>('monitor_events').insertOne(event, { timeoutMS: 1500 });
    if (event.status === 'failed') await observeFailure(db, event);
  } catch {
    console.warn('[monitor] event_recording_unavailable');
  }
}

export async function webEvent(input: MonitorInput) {
  if (!process.env.MONGODB_URI) return;
  try {
    const client = await webMongoClient(process.env.MONGODB_URI);
    await recordEvent(client.db(process.env.MONGODB_DATABASE || undefined), input);
  } catch { console.warn('[monitor] database_unavailable'); }
}
