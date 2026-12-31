import type { Collection, Db, Document, FindOptions, UpdateOptions } from 'mongodb';

type WorkspaceDocument = Document & { _id: { userId: string; key: string } };

// Only expose operations used by repositories. No fall-through to an unscoped
// collection, even if a new method is later added to the Mongo driver.
export type RepositoryCollection<T extends Document> = Pick<Collection<T>,
  'find' | 'findOne' | 'insertOne' | 'replaceOne' | 'updateOne' | 'updateMany' | 'deleteOne'>;

export function workspaceCollection<T extends Document>(db: Db, name: string, userId: string): RepositoryCollection<T> {
  if (!userId?.trim()) throw new Error('Missing authenticated account');
  const collection = db.collection<WorkspaceDocument>('workspace_' + name);
  function id(key: unknown) {
    if (typeof key !== 'string' || !key) throw new Error('Expected a workspace record key');
    return { userId, key };
  }
  function scope(filter: Document = {}): Document {
    const { _id, ...rest } = filter;
    if (rest.$or !== undefined) {
      if (!Array.isArray(rest.$or)) throw new Error('Invalid workspace filter');
      rest.$or = rest.$or.map(scope);
    }
    if (typeof _id === 'string') return { ...rest, _id: id(_id) };
    if (_id !== undefined) {
      if (!_id || typeof _id !== 'object' || Array.isArray(_id) ||
          Object.keys(_id).length !== 1 || typeof _id.$ne !== 'string') {
        throw new Error('Unsupported workspace record filter');
      }
      rest._id = { $ne: id(_id.$ne) };
    }
    return { ...rest, '_id.userId': userId };
  }
  function encode(document: Document): WorkspaceDocument {
    return { ...document, _id: id(document._id) };
  }
  function decode(document: WorkspaceDocument) {
    if (document._id.userId !== userId) throw new Error('Unexpected workspace record');
    return { ...document, _id: document._id.key };
  }
  function update(changes: Document) {
    return changes.$setOnInsert?._id !== undefined
      ? { ...changes, $setOnInsert: encode(changes.$setOnInsert) }
      : changes;
  }

  // Driver overloads refer to the logical record type. Only this boundary
  // translates its string identifier to/from the immutable composite key.
  return {
    find: (filter?: Document, options?: FindOptions) => collection.find(scope(filter), options).map(decode),
    async findOne(filter: Document, options?: FindOptions) {
      const record = await collection.findOne(scope(filter), options);
      return record ? decode(record) : null;
    },
    insertOne: (record: Document) => collection.insertOne(encode(record)),
    replaceOne: (filter: Document, record: Document, options?: UpdateOptions) =>
      collection.replaceOne(scope(filter), encode(record), options),
    updateOne: (filter: Document, changes: Document, options?: UpdateOptions) => {
      if (options?.upsert) id(filter._id);
      return collection.updateOne(scope(filter), update(changes), options);
    },
    updateMany: (filter: Document, changes: Document) => collection.updateMany(scope(filter), update(changes)),
    deleteOne: (filter: Document) => collection.deleteOne(scope(filter)),
  } as unknown as RepositoryCollection<T>;
}

export async function createWorkspaceIndexes(db: Db): Promise<void> {
  await db.collection("research_usage").createIndex({ month: 1, account: 1, updatedAt: -1 });
  await db.collection("research_usage").createIndex({ month: 1, updatedAt: -1 });
  const names = [
    'applicant_profiles', 'discovery_leads', 'lead_triage_recommendations', 'outreach_attempts',
    'opportunities', 'journey', 'program_assessments', 'outreach_control', 'scheduler_heartbeat',
    'discovery_schedule', 'discovery_job_runs', 'discovery_evidence_checks',
    'saved_lead_reprocess_runs', 'confirmed_professors',
  ];
  const unique = async (name: string, field: string) => db.collection('workspace_' + name).createIndex(
    { '_id.userId': 1, [field]: 1 }, { unique: true, partialFilterExpression: { [field]: { $exists: true } } },
  );
  await Promise.all([
    ...names.map((name) => db.collection('workspace_' + name).createIndex({ '_id.userId': 1 }, { name: 'workspace_owner' })),
    unique('discovery_leads', 'normalizedEmail'),
    unique('opportunities', 'canonicalIdentityClaimHash'),
    unique('opportunities', 'canonicalSourceClaimHash'),
  ]);
}
