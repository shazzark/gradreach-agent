import { identifyRequest } from '../../../../src/infrastructure/monitor-events.ts';
import { encode } from 'next-auth/jwt';
import { NextResponse, type NextRequest } from 'next/server';
import { AuthError } from '../../../../src/application/account-auth.ts';
import { accountRequestContext, reportAccountFailure, withAccountAuth } from '../../../../src/web/account-service.ts';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const url = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  let trustedOrigin: string;
  try {
    if (process.env.NODE_ENV === 'production' && !url) throw new Error('Missing canonical origin');
    trustedOrigin = new URL(url || request.url).origin;
  } catch {
    console.error('[account] action=login failure=invalid_auth_url');
    return NextResponse.json({ error: 'Sign-in is unavailable.' }, { status: 503 });
  }
  const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (request.headers.get('origin') !== trustedOrigin || contentType !== 'application/json') {
    return NextResponse.json({ error: 'Invalid request' }, { status: 403 });
  }
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > 4096) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  let input: unknown;
  try {
    if (!request.body) throw new Error('Missing request body');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 4096) throw new Error('Too large');
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel();
    }
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }
  try {
    if (!process.env.AUTH_SECRET) {
      console.error('[account] action=login failure=invalid_auth_secret');
      return NextResponse.json({ error: 'Sign-in is unavailable.' }, { status: 503 });
    }
    const user = await withAccountAuth(accountRequestContext(request.headers), (service) => service.login(input));
    identifyRequest(user.id);
    const secure = process.env.NODE_ENV === 'production' || trustedOrigin.startsWith('https://');
    const name = secure ? '__Secure-authjs.session-token' : 'authjs.session-token';
    const maxAge = 8 * 60 * 60;
    const token = await encode({
      token: { loginNonce: crypto.randomUUID(), accountId: user.id, tokenVersion: user.tokenVersion, name: user.name, email: user.email, role: user.role },
      secret: process.env.AUTH_SECRET, salt: name, maxAge,
    });
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(name, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge });
    return response;
  } catch (error) {
    if (error instanceof AuthError && error.status === 403) {
      return NextResponse.json({ error: 'verification_required' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    if (error instanceof AuthError && error.status === 429 && error.lockedUntil) {
      const retryAfter = Math.max(1, Math.ceil((error.lockedUntil.getTime() - Date.now()) / 1000));
      return NextResponse.json({ error: 'Invalid email or password', lockedUntil: error.lockedUntil.toISOString() },
        { status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' } });
    }
    if (error instanceof AuthError && error.status === 401) return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    reportAccountFailure('login', error);
    return NextResponse.json({ error: 'Sign-in is unavailable.' }, { status: 503 });
  }
}
