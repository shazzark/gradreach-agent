import { MongoClient } from 'mongodb';

// Next may compile each route separately from the Node launcher. Share only the
// connection promise across bundles. Sessions and repositories stay per request.
const key = Symbol.for('gradreach.web-mongo.v1');
type Pool = { uri: string; database: string | undefined; client: Promise<MongoClient> };
const registry = globalThis as typeof globalThis & { [key]?: Pool };

export function webMongoClient(uri: string) {
  const database = process.env.MONGODB_DATABASE || undefined;
  const current = registry[key];
  if (current) {
    if (current.uri !== uri || current.database !== database) throw new Error('mongodb_uri_changed_restart_required');
    return current.client;
  }
  if (!uri.trim()) throw new Error('missing_mongodb_uri');
  const client = new MongoClient(uri, {
    maxPoolSize: 10, minPoolSize: 0, maxIdleTimeMS: 60000,
    serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, waitQueueTimeoutMS: 5000, socketTimeoutMS: 10000,
  });
  const pending = client.connect().catch(async (error: unknown) => {
    if (registry[key]?.client === pending) delete registry[key];
    await client.close().catch(() => undefined);
    throw error;
  });
  registry[key] = { uri, database, client: pending };
  return pending;
}

// Process shutdown and isolated tests only. Never close a shared pool in a request.
export async function closeWebMongo() {
  const current = registry[key];
  delete registry[key];
  if (current) await (await current.client).close();
}

export async function databaseReady(
  ping: () => Promise<unknown> = async () => {
    const client = await webMongoClient(process.env.MONGODB_URI ?? '');
    return client.db(process.env.MONGODB_DATABASE || undefined).command({ ping: 1 }, { timeoutMS: 3000 });
  },
  timeoutMs = 6000,
) {
  // Cover DNS and the initial handshake as well as the driver's command deadline.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ping().then(() => true),
      new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
