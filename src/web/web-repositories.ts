import { createUserRepositories, type ConnectedMongoStorage } from '../infrastructure/mongo-storage.ts';
import { createWorkspaceIndexes } from '../infrastructure/workspace-collection.ts';
import { webMongoClient } from '../infrastructure/web-mongo.ts';
import type { MongoClient } from 'mongodb';

const indexed = new WeakMap<MongoClient, Promise<void>>();

// Called after the gateway verifies the session. CLI and worker clients keep
// their separate lifetimes. The gateway releases only this request's lease.
export async function webRepositories(userId: string): Promise<ConnectedMongoStorage> {
  if (!userId?.trim()) throw new Error('Missing authenticated account');
  const client = await webMongoClient(process.env.MONGODB_URI ?? '');
  const db = client.db(process.env.MONGODB_DATABASE || undefined);
  let ready = indexed.get(client);
  if (!ready) {
    ready = createWorkspaceIndexes(db).catch((error: unknown) => {
      indexed.delete(client);
      throw error;
    });
    indexed.set(client, ready);
  }
  await ready;
  return { client, repositories: createUserRepositories(db, userId), async close() {} };
}
