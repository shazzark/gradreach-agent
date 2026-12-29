import 'server-only';
import { MongoClient } from 'mongodb';
import { createAccountAuth } from '../application/account-auth.ts';

export async function withAccountAuth<T>(
  context: { ip: string; userAgent: string },
  operation: (service: Awaited<ReturnType<typeof createAccountAuth>>) => Promise<T>,
): Promise<T> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Authentication unavailable');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const service = await createAccountAuth(client.db(process.env.MONGODB_DATABASE || undefined), context);
    return await operation(service);
  } finally {
    await client.close();
  }
}

export function accountRequestContext(headers: Headers) {
  // Only accept forwarding headers when the deployment explicitly enables its trusted proxy.
  const ip = process.env.AUTH_TRUST_PROXY === 'true'
    ? headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    : 'unknown';
  return { ip, userAgent: headers.get('user-agent')?.slice(0, 512) || 'unknown' };
}
