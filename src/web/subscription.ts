import 'server-only';
import { requireOwner } from './owner-data.ts';
import { webMongoClient } from '../infrastructure/web-mongo.ts';
import { TestSubscription } from '../infrastructure/test-subscription.ts';

export async function currentSubscription() {
  const session = await requireOwner();
  const client = await webMongoClient(process.env.MONGODB_URI ?? '');
  return new TestSubscription(client.db(process.env.MONGODB_DATABASE || undefined), session.user.id);
}
