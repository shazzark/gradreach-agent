'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { adminChallenge, proofName } from '../../../../src/web/admin-access.ts';
import { accountRequestContext, withAccountAuth } from '../../../../src/web/account-service.ts';
import { proofSeconds } from '../../../../src/infrastructure/admin-mfa.ts';
import { recordEvent } from '../../../../src/infrastructure/monitor-events.ts';

export type State = { error?: string; setup?: { secret: string; ticket: string }; codes?: string[] };

export async function verify(_: State, form: FormData): Promise<State> {
  const { db, user, factor, unlocked, enrolled } = await adminChallenge();
  if (!factor) return { error: 'Sign in again or check the server configuration.' };
  const op = form.get('operation');
  const action = op === 'check' ? 'mfa_challenge' : 'mfa_enrollment';
  const audit = (reason?: string) => recordEvent(db, {
    userId: user.id, category: 'security', action, status: reason ? 'failed' : 'success',
    ...(reason ? { reason } : {}),
  }).catch(() => {});
  if (!await factor.reserve()) {
    await audit('rate_limited');
    return { error: 'Too many attempts. Wait five minutes before trying again.' };
  }
  if (op === 'begin' && unlocked) {
    const context = accountRequestContext(await headers());
    const proof = await withAccountAuth(context, service =>
      service.login({ email: user.email, password: form.get('password') })).catch(() => null);
    if (proof?.id !== user.id || proof.tokenVersion !== user.tokenVersion) {
      await audit('password_check_failed');
      return { error: 'Could not confirm your password. Try again later.' };
    }
    return { setup: factor.begin() };
  }
  const code = String(form.get('code') ?? '').trim();
  const jar = await cookies();
  const options = { path: '/', secure: process.env.NODE_ENV === 'production', httpOnly: true, sameSite: 'strict', maxAge: proofSeconds } as const;
  if (op === 'confirm' && unlocked) {
    const result = await factor.confirm(String(form.get('ticket') ?? ''), code);
    if (result) {
      jar.set(proofName, result.cookie, options);
      await audit();
      return { codes: result.codes };
    }
  }
  if (op === 'check' && enrolled) {
    const proof = await factor.check(code);
    if (proof) {
      jar.set(proofName, proof, options);
      await audit();
      redirect(code.length === 32 ? '/admin/mfa' : '/admin');
    }
  }
  await audit('invalid_code');
  return { error: 'The code was invalid, expired or already used. Try a fresh code or restart setup.' };
}
