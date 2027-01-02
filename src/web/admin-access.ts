import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { adminFactor, factorVersion, mfaKey } from '../infrastructure/admin-mfa.ts';
import { usageOwner } from '../infrastructure/usage.ts';
import { webMongoClient } from '../infrastructure/web-mongo.ts';
import { requireOwner } from './owner-data.ts';

export const proofName = process.env.NODE_ENV === 'production' ? '__Host-gr-admin' : 'gr-admin';

// Only the authenticator challenge may use this first-factor check directly.
export async function adminChallenge() {
  const { user } = await requireOwner();
  if (!usageOwner(user.id) || !Number.isSafeInteger(user.tokenVersion)) redirect('/recovery/forbidden');
  const client = await webMongoClient(process.env.MONGODB_URI ?? '');
  const db = client.db(process.env.MONGODB_DATABASE || undefined);
  const active = await db.collection<{ _id: string; suspendedAt?: Date | null; tokenVersion: number; emailVerifiedAt: Date }>('users')
    .findOne({ _id: user.id, tokenVersion: user.tokenVersion, suspendedAt: null, emailVerifiedAt: { $type: 'date' } },
      { projection: { _id: 1 } });
  if (!active) redirect('/recovery/forbidden');
  const version = await factorVersion(db, user.id);
  const key = mfaKey();
  const factor = key && user.loginNonce ? adminFactor(db, user, key, version) : undefined;
  const unlocked = version === null || !!factor?.valid((await cookies()).get(proofName)?.value);
  return { user, db, factor, enrolled: version !== null, unlocked };
}

export async function requireAdmin() {
  const { user, db, unlocked } = await adminChallenge();
  if (!unlocked) redirect('/admin/mfa');
  return { user, db };
}
