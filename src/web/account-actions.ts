'use server';

import { headers } from 'next/headers';
import { AuthError } from '../application/account-auth.ts';
import { accountRequestContext, reportAccountFailure, withAccountAuth } from './account-service.ts';

type FormState = { message: string; ok?: boolean; conflict?: boolean; next?: 'verify' | 'login'; email?: string };
function data(form: FormData) {
  return Object.fromEntries(['name', 'email', 'password', 'code', 'ticket'].map((key) => [key, form.get(key)]));
}

async function requestAction(
  form: FormData,
  action: 'signup' | 'verify' | 'resend' | 'forgot' | 'reset',
  success: string,
): Promise<FormState> {
  try {
    const context = accountRequestContext(await headers());
    await withAccountAuth(context, (service) => service[action](data(form)));
    return { message: success, ok: true };
  } catch (error) {
    if (action === 'signup' && error instanceof AuthError) {
      if (error.status === 409) return { conflict: true, message: 'An account already exists for this email address.' };
      if (error.status === 429) return { message: 'Please wait a minute before trying to create an account again.' };
    }
    if (error instanceof AuthError && error.status === 400) {
      return { message: action === 'signup'
        ? 'Check the name, email and password, then try again.'
        : action === 'verify' ? 'The code is invalid or expired. Check it or request another code.'
        : 'The code or account details are invalid or expired.' };
    }
    if (!(error instanceof AuthError) || error.status >= 500) reportAccountFailure(action, error);
    return { message: 'The service is currently unavailable. Please try again later.' };
  }
}

export async function signupAction(_state: FormState, form: FormData): Promise<FormState> {
  const result = await requestAction(form, 'signup', 'If the account can be created, a verification code will be sent.');
  if (!result.ok) return result;
  const email = form.get('email');
  return { ...result, next: 'verify', ...(typeof email === 'string' ? { email: email.trim() } : {}) };
}
export async function verifyAction(_state: FormState, form: FormData): Promise<FormState> {
  const result = await requestAction(form, 'verify', 'Email verified. You can sign in.');
  return result.ok ? { ...result, next: 'login' } : result;
}
export async function resendAction(_state: FormState, form: FormData): Promise<FormState> {
  return requestAction(form, 'resend', 'If the account needs verification, a code will be sent.');
}
export async function forgotAction(_state: FormState, form: FormData): Promise<FormState> {
  return requestAction(form, 'forgot', 'If the account exists, a reset code will be sent.');
}
export async function resetVerifyAction(_state: { message: string; ticket?: string }, form: FormData): Promise<{ message: string; ticket?: string }> {
  try {
    const context = accountRequestContext(await headers());
    const result = await withAccountAuth(context, (service) => service.verifyReset(data(form)));
    return { message: 'Code verified. Choose a new password.', ticket: result.ticket };
  } catch (error) {
    if (!(error instanceof AuthError) || error.status >= 500) reportAccountFailure('verify_reset', error);
    return { message: error instanceof AuthError && error.status === 400
      ? 'The code is invalid or expired.' : 'The service is currently unavailable. Please try again later.' };
  }
}
export async function resetAction(_state: FormState, form: FormData): Promise<FormState> {
  const password = form.get('password');
  if (typeof password !== 'string' || password !== form.get('confirmPassword')) {
    return { message: 'The passwords do not match.' };
  }
  if (password.length < 8 || Buffer.byteLength(password) > 72 || !/\p{L}/u.test(password) || !/\d/.test(password)) {
    return { message: 'Use 8–72 characters with a letter and number. Try a shorter password if using special characters.' };
  }
  return requestAction(form, 'reset', 'Password reset. You can sign in.');
}
