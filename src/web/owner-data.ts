import 'server-only';
import { redirect } from 'next/navigation';
import { connectUserMongoStorage } from '../infrastructure/mongo-storage.ts';
import type { GradReachRepositories } from '../infrastructure/mongo-storage.ts';
import { auth } from '../../auth.ts';
import { withUserRepositories } from './owner-repository-gateway.ts';
import { loadOwnerWorkspace } from './owner-workspace-loader.ts';
import type { OwnerWorkspace } from './owner-workspace-loader.ts';

export { loadOwnerWorkspace } from './owner-workspace-loader.ts';
export type { OwnerWorkspace } from './owner-workspace-loader.ts';

export async function requireOwner() {
  const session = await auth();
  if (!session?.user?.id) redirect('/recovery/unauthorized');
  return session;
}

export async function withOwnerData<Result>(operation: (repositories: GradReachRepositories) => Promise<Result>): Promise<Result> {
  return withUserRepositories({ getSession: auth, connect: connectUserMongoStorage }, operation);
}

export async function getOwnerWorkspace(): Promise<OwnerWorkspace> {
  return withOwnerData((repositories) => loadOwnerWorkspace(repositories));
}
