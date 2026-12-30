import '../infrastructure/local-env.ts';
import { createWorkspaceIndexes } from '../infrastructure/workspace-collection.ts';
import { MongoClient } from 'mongodb';
import { createPhase2Indexes, createPhase4Indexes } from '../infrastructure/mongo-storage.ts';

const uri = process.env.MONGODB_URI;
if (!uri?.trim()) {
  throw new Error('MONGODB_URI must be configured before creating MongoDB indexes');
}

let client: MongoClient | undefined;
try {
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const databaseName = process.env.MONGODB_DATABASE;
  const db = databaseName ? client.db(databaseName) : client.db();
  await createPhase2Indexes(db);
  await createPhase4Indexes(db);
  await createWorkspaceIndexes(db);
  process.stdout.write('GradReach indexes are ready.\n');
} catch {
  process.stderr.write('Could not create GradReach indexes; confirm the MongoDB URI and access permissions.\n');
  process.exitCode = 1;
} finally {
  await client?.close();
}
