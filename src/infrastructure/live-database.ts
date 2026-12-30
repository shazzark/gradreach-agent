import { MongoClient } from 'mongodb';

let pool: MongoClient | undefined;

// One bounded pool per process, including when a scheduler writes on a different machine.
export function liveDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri?.trim()) throw new Error('Live updates unavailable');
  pool ??= new MongoClient(uri, {
    maxPoolSize: 8, serverSelectionTimeoutMS: 4000, connectTimeoutMS: 4000,
    waitQueueTimeoutMS: 4000, socketTimeoutMS: 6000,
  });
  return pool.db(process.env.MONGODB_DATABASE || undefined);
}

export async function closeLiveDatabase() {
  const current = pool;
  pool = undefined;
  await current?.close();
}
