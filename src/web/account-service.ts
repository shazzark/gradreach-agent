import 'server-only';
import { webEvent } from '../infrastructure/monitor-events.ts';
import { closeWebMongo, webMongoClient } from '../infrastructure/web-mongo.ts';
import { MongoNetworkError, MongoParseError, MongoServerError, MongoServerSelectionError } from 'mongodb';
import { AuthError, createAccountAuth } from '../application/account-auth.ts';

class AccountConfigurationError extends Error {
  readonly code: 'missing_mongodb_uri' | 'invalid_auth_secret' | 'mongodb_uri_changed_restart_required';
  constructor(code: 'missing_mongodb_uri' | 'invalid_auth_secret' | 'mongodb_uri_changed_restart_required') { super(code); this.code = code; }
}

export const closeAccountClient = closeWebMongo;

// Deliberately log categories only: connection strings, database error messages,
// email addresses, and provider responses can contain credentials or personal data.
export function reportAccountFailure(action: string, error: unknown): void {
  let code = 'unexpected_failure';
  if (error instanceof AccountConfigurationError) code = error.code;
  else if (error instanceof Error && error.message === 'mongodb_uri_changed_restart_required') code = error.message;
  else if (error instanceof MongoParseError) code = 'invalid_mongodb_uri';
  else if (error instanceof MongoServerSelectionError) code = 'mongodb_server_selection_failed';
  else if (error instanceof MongoNetworkError) code = 'mongodb_network_failed';
  else if (error instanceof MongoServerError) {
    code = error.code === 18 ? 'mongodb_authentication_failed'
      : error.code === 13 ? 'mongodb_permission_denied' : 'mongodb_operation_failed';
  } else if (error instanceof AuthError && error.status >= 500) code = 'authentication_service_unavailable';
  void webEvent({ category: 'auth', action, status: 'failed', reason: code });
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
  const client = await webMongoClient(uri);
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
