import type { ConnectedMongoStorage, GradReachRepositories } from '../infrastructure/mongo-storage.ts';

export class OwnerAccessDenied extends Error {
  constructor() {
    super('Authentication is required');
    this.name = 'OwnerAccessDenied';
  }
}

/** Authorizes before connecting to a user's data and always closes the client. */
export async function withUserRepositories<Result>(input: {
  getSession(): Promise<{ user?: { id?: string } } | null>;
  connect(userId: string): Promise<ConnectedMongoStorage>;
}, operation: (repositories: GradReachRepositories) => Promise<Result>): Promise<Result> {
  const session = await input.getSession();
  const id = session?.user?.id;
  if (typeof id !== 'string' || !id.trim()) throw new OwnerAccessDenied();
  const storage = await input.connect(id);
  try {
    return await operation(storage.repositories);
  } finally {
    await storage.close();
  }
}
