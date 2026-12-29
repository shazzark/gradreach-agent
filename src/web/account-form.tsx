'use client';

import Link from 'next/link';
import { startTransition, useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  forgotAction, resendAction, resetAction, resetVerifyAction, signupAction, verifyAction,
} from './account-actions.ts';
import { ui } from './ui-classes.ts';

type FormKind = 'signup' | 'login' | 'verify' | 'forgot' | 'reset';
const initial: { message: string; ok?: boolean; next?: 'verify' | 'login'; email?: string } = { message: '' };

const verificationEmail = 'gradreach-verification-email';
const resendDeadline = 'gradreach-resend-deadline';

function rememberEmail(email: string, justRequested: boolean) {
  try {
    if (sessionStorage.getItem(verificationEmail) !== email) sessionStorage.removeItem(resendDeadline);
    sessionStorage.setItem(verificationEmail, email);
    if (justRequested) sessionStorage.setItem(resendDeadline, String(Date.now() + 60_000));
  } catch { /* Manual email entry remains available. */ }
}

function LoginForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    try {
      if (sessionStorage.getItem('gradreach-email-verified') === 'true') {
        sessionStorage.removeItem('gradreach-email-verified');
        setMessage('Email verified. You can sign in.');
      }
    } catch { /* Sign-in remains available if storage is disabled. */ }
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    try {
      const response = await fetch('/api/account/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (response.ok) {
        router.push('/workspace');
        router.refresh();
        return;
      }
      if (response.status === 403 && (await response.json()).error === 'verification_required') {
        rememberEmail(String(form.get('email')).trim(), false);
        router.push('/verify-email');
        return;
      }
      if (response.status === 429) setMessage('Invalid email or password. Please try again later.');
      else if (response.status >= 500) setMessage('Sign in is unavailable. Please try again.');
      else setMessage('Invalid email or password');
    } catch {
      setMessage('Sign in is unavailable. Please try again.');
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="grid gap-4">
    <label className={ui.formLabel}>Email address<input className={ui.input} name="email" type="email" autoComplete="email" maxLength={254} required/></label>
    <label className={ui.formLabel}>Password<input className={ui.input} name="password" type="password" autoComplete="current-password" maxLength={72} required/></label>
    {message && <p className={ui.warning} role="alert">{message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : 'Sign in'}</button>
  </form>;
}

function ResetPasswordForm({ ticket }: { ticket: string }) {
  const [state, dispatch, pending] = useActionState(resetAction, initial);
  function submit(form: FormData) {
    form.set('ticket', ticket);
    dispatch(form);
  }
  return <form action={submit} className="grid gap-4">
    <label className={ui.formLabel}>New password
      <input className={ui.input} name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/>
      <span className="text-xs font-normal text-muted">Use 8–72 characters, including at least one letter and one number.</span>
    </label>
    {state.message && <p className={ui.note} role="status" aria-live="polite">{state.message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : 'Set new password'}</button>
  </form>;
}

function ResetForm() {
  const [state, dispatch, pending] = useActionState(resetVerifyAction, initial as { message: string; ticket?: string });
  if (state.ticket) return <ResetPasswordForm ticket={state.ticket}/>;
  return <form action={dispatch} className="grid gap-4">
    <label className={ui.formLabel}>Email address
      <input className={ui.input} type="email" name="email" autoComplete="email" maxLength={254} required/>
    </label>
    <label className={ui.formLabel}>Six-digit code
      <input className={ui.input} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required/>
    </label>
    {state.message && <p className={ui.note} role="status" aria-live="polite">{state.message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : 'Verify reset code'}</button>
  </form>;
}

function VerificationForm() {
  const router = useRouter();
  const [state, verify, verifying] = useActionState(verifyAction, initial);
  const [resendState, resend, resending] = useActionState(resendAction, initial);
  const [context, setContext] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [lastAction, setLastAction] = useState<'verify' | 'resend'>('verify');
  useEffect(() => {
    try {
      setContext(sessionStorage.getItem(verificationEmail)?.trim() || '');
      const remaining = Number(sessionStorage.getItem(resendDeadline)) - Date.now();
      if (remaining > 0) setSeconds(Math.min(60, Math.ceil(remaining / 1000)));
    } catch { setContext(''); }
  }, []);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  useEffect(() => {
    if (state.next !== 'login') return;
    try {
      sessionStorage.removeItem(verificationEmail);
      sessionStorage.removeItem(resendDeadline);
      sessionStorage.setItem('gradreach-email-verified', 'true');
    } catch { /* Sign-in does not depend on storage. */ }
    router.replace('/login');
  }, [state.next, router]);

  function requestAnother(form: HTMLFormElement) {
    if (seconds || verifying || resending) return;
    const address = form.elements.namedItem('email');
    if (!(address instanceof HTMLInputElement) || !address.reportValidity()) return;
    const data = new FormData();
    data.set('email', address.value);
    rememberEmail(address.value, true);
    setSeconds(60);
    setLastAction('resend');
    startTransition(() => resend(data));
  }

  const message = lastAction === 'verify' ? state.message : resendState.message;
  return <form action={verify} onSubmit={() => setLastAction('verify')} className="grid gap-4">
    {context === '' ? <label className={ui.formLabel}>Email address
      <input className={ui.input} type="email" name="email" autoComplete="email" maxLength={254}
        value={email} onChange={(event) => setEmail(event.target.value)} required/>
    </label> : <input type="hidden" name="email" value={context ?? ''}/>}
    <label className={ui.formLabel}>Six-digit code
      <input className={ui.input + ' text-center font-mono tracking-widest'} name="code" type="text"
        autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required/>
    </label>
    {message && <p className={ui.note} role="status">{message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={context === null || verifying || resending}>
      {verifying ? 'Verifying…' : 'Verify email'}
    </button>
    <button type="button" className="justify-self-center text-sm font-semibold text-green underline disabled:opacity-60"
      disabled={context === null || verifying || resending || seconds > 0}
      onClick={(event) => requestAnother(event.currentTarget.form!)}>
      {resending ? 'Requesting code…' : seconds ? `Resend code in ${seconds}s` : 'Resend code'}
    </button>
  </form>;
}

function AccountForm({ kind }: { kind: FormKind }) {
  if (kind === 'login') return <LoginForm/>;
  if (kind === 'reset') return <ResetForm/>;
  if (kind === 'verify') return <VerificationForm/>;
  return <AccountActionForm kind={kind}/>;
}

function AccountActionForm({ kind }: { kind: 'signup' | 'forgot' }) {
  const router = useRouter();
  const action = kind === 'signup' ? signupAction : forgotAction;
  const [state, dispatch, pending] = useActionState(action, initial);
  const [email, setEmail] = useState('');
  useEffect(() => {
    if (state.next === 'verify' && state.email) {
      rememberEmail(state.email, true);
      router.push('/verify-email');
    }
  }, [state.next, state.email, router]);
  const password = kind === 'signup';
  const label = password ? 'Create account' : 'Send reset code';

  return <form action={dispatch} className="grid gap-4">
    {kind === 'signup' && <label className={ui.formLabel}>Name
      <input className={ui.input} type="text" name="name" autoComplete="name" maxLength={100} required/>
    </label>}
    <label className={ui.formLabel}>Email address
      <input className={ui.input} type="email" name="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required/>
    </label>
    {password && <label className={ui.formLabel}>Password
      <input className={ui.input} name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/>
      <span className="text-xs font-normal text-muted">Use 8–72 characters, including at least one letter and one number.</span>
    </label>}
    {state.message && <p className={ui.note} role="status" aria-live="polite">{state.message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : label}</button>
  </form>;
}

const pages = {
  signup: { title: 'Create your account', description: 'Start organizing your graduate research and outreach.' },
  login: { title: 'Welcome back', description: 'Sign in to continue your research.' },
  verify: { title: 'Verify your email', description: 'Verify your email before signing in. Enter the six-digit code from your inbox.' },
  forgot: { title: 'Reset your password', description: 'Request a code to reset your password.' },
  reset: { title: 'Reset your password', description: 'First verify the code sent to your email. Then choose a new password.' },
} as const;

export function AccountPage({ kind }: { kind: keyof typeof pages }) {
  const page = pages[kind];
  return <main className="mx-auto w-full max-w-lg px-4 py-12 sm:py-20">
    <Link className={ui.brand} href="/">GradReach</Link>
    <section className={`${ui.panel} mt-6 p-6 sm:p-9`}>
      <h1 className="mb-2 font-display text-3xl font-bold tracking-tight text-ink">{page.title}</h1>
      <p className="mb-6 text-sm leading-6 text-muted">{page.description}</p>
      <AccountForm kind={kind}/>
      <nav aria-label="Account links" className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {kind !== 'login' && <Link className="font-semibold text-green underline" href="/login">Sign in</Link>}
        {kind !== 'signup' && <Link className="font-semibold text-green underline" href="/signup">Create account</Link>}
        {kind === 'login' && <Link className="font-semibold text-green underline" href="/forgot-password">Forgot password?</Link>}
        {kind === 'forgot' && <Link className="font-semibold text-green underline" href="/reset-password">Enter reset code</Link>}
        {kind === 'signup' && <Link className="font-semibold text-green underline" href="/verify-email">Verify email</Link>}
        {kind === 'login' && <Link className="font-semibold text-green underline" href="/verify-email">Verify email</Link>}
      </nav>
    </section>
  </main>;
}
