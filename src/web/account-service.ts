import 'server-only';
import { MongoClient, MongoNetworkError, MongoParseError, MongoServerError, MongoServerSelectionError } from 'mongodb';
import { AuthError, createAccountAuth } from '../application/account-auth.ts';

class AccountConfigurationError extends Error {
  readonly code: 'missing_mongodb_uri' | 'invalid_auth_secret' | 'mongodb_uri_changed_restart_required';
  constructor(code: 'missing_mongodb_uri' | 'invalid_auth_secret' | 'mongodb_uri_changed_restart_required') { super(code); this.code = code; }
}

let pool: { uri: string; client: Promise<MongoClient> } | undefined;

// Call only when the server is shutting down or isolated tests are finished.
export async function closeAccountClient(): Promise<void> {
  const current = pool;
  pool = undefined;
  if (current) await (await current.client).close();
}

function accountClient(uri: string): Promise<MongoClient> {
  if (pool?.uri === uri) return pool.client;
  // Closing an old pool here could interrupt requests using it. Configuration
  // changes require a process restart rather than leaking or mixing clients.
  if (pool) throw new AccountConfigurationError('mongodb_uri_changed_restart_required');
  const client = new MongoClient(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
    waitQueueTimeoutMS: 5000,
    socketTimeoutMS: 10000,
  });
  const pending = client.connect().catch(async (error: unknown) => {
    if (pool?.client === pending) pool = undefined;
    await client.close().catch(() => undefined);
    throw error;
  });
  pool = { uri, client: pending };
  return pending;
}

// Deliberately log categories only: connection strings, database error messages,
// email addresses, and provider responses can contain credentials or personal data.
export function reportAccountFailure(action: string, error: unknown): void {
  let code = 'unexpected_failure';
  if (error instanceof AccountConfigurationError) code = error.code;
  else if (error instanceof MongoParseError) code = 'invalid_mongodb_uri';
  else if (error instanceof MongoServerSelectionError) code = 'mongodb_server_selection_failed';
  else if (error instanceof MongoNetworkError) code = 'mongodb_network_failed';
  else if (error instanceof MongoServerError) {
    code = error.code === 18 ? 'mongodb_authentication_failed'
      : error.code === 13 ? 'mongodb_permission_denied' : 'mongodb_operation_failed';
  } else if (error instanceof AuthError && error.status >= 500) code = 'authentication_service_unavailable';
  console.error('[account] action=%s failure=%s', action, code);
}

export async function withAccountAuth<T>(
  context: { ip: string; userAgent: string },
  operation: (service: Awaited<ReturnType<typeof createAccountAuth>>) => Promise<T>,
): Promise<T> {
  const uri = process.env.MONGODB_URI;
  if (!uri?.trim()) throw new AccountConfigurationError('missing_mongodb_uri');
  if (!process.env.AUTH_SECRET || Buffer.byteLength(process.env.AUTH_SECRET, 'utf8') < 32) {
    throw new AccountConfigurationError('invalid_auth_secret');
  }
  const client = await accountClient(uri);
  const service = await createAccountAuth(client.db(process.env.MONGODB_DATABASE || undefined), context);
  return operation(service);
}

export function accountRequestContext(headers: Headers) {
  // Only accept forwarding headers when the deployment explicitly enables its trusted proxy.
  const ip = process.env.AUTH_TRUST_PROXY === 'true'
    ? headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    : 'unknown';
  return { ip, userAgent: headers.get('user-agent')?.slice(0, 512) || 'unknown' };
}
