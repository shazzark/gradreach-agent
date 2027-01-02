'use client';

import Link from 'next/link';
import { Campus } from './seo/campus.tsx';
import { startTransition, useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  resendAction, signupAction, verifyAction,
} from './account-actions.ts';
import { PasswordRecovery } from './password-recovery.tsx';
import { accountDestination, safeWorkspaceReturnPath } from './owner-access.ts';
import { loginFailure, recovery, type RecoveryState } from './recovery.ts';
import { ui } from './ui-classes.ts';

type FormKind = 'signup' | 'login' | 'verify' | 'forgot' | 'reset';
const initial: { message: string; ok?: boolean; conflict?: boolean; next?: 'verify' | 'login'; email?: string } = { message: '' };

const verificationEmail = 'gradreach-verification-email';
const resendDeadline = 'gradreach-resend-deadline';

function rememberEmail(email: string, justRequested: boolean) {
  try {
    if (sessionStorage.getItem(verificationEmail) !== email) sessionStorage.removeItem(resendDeadline);
    sessionStorage.setItem(verificationEmail, email);
    if (justRequested) sessionStorage.setItem(resendDeadline, String(Date.now() + 60_000));
  } catch { /* Manual email entry remains available. */ }
}

function returnAfterLogin() {
  return safeWorkspaceReturnPath(new URLSearchParams(window.location.search).get('callbackUrl'), window.location.origin);
}

function LoginForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<RecoveryState>();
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
    setFailure(undefined);
    try {
      const response = await fetch('/api/account/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (response.ok) {
        router.replace(returnAfterLogin());
        router.refresh();
        return;
      }
      if (response.status === 403 && (await response.json()).error === 'verification_required') {
        rememberEmail(String(form.get('email')).trim(), false);
        router.push(accountDestination('/verify-email', returnAfterLogin()));
        return;
      }
      const state = loginFailure(response.status);
      if (state) setFailure(state);
      else setMessage('Invalid email or password');
    } catch {
      setFailure('offline');
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="grid gap-4">
    <label className={ui.formLabel}>Email address<input className={ui.input} name="email" type="email" autoComplete="email" maxLength={254} required/></label>
    <label className={ui.formLabel}>Password<input className={ui.input} name="password" type="password" autoComplete="current-password" maxLength={72} required/></label>
    {failure && <div role="alert" className={ui.warning}>
      <strong>{recovery[failure][1]}</strong> {recovery[failure][2]}{' '}
      <Link className="underline" href={`/recovery/${failure}?from=login`}>Recovery options</Link>
    </div>}
    {message && <p className={message.startsWith('Email verified') ? ui.note : ui.warning} role="status">{message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : 'Sign in'}</button>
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
    router.replace(accountDestination('/login', returnAfterLogin()));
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
  if (kind === 'forgot' || kind === 'reset') return <PasswordRecovery direct={kind === 'reset'}/>;
  if (kind === 'verify') return <VerificationForm/>;
  return <SignupForm/>;
}

function SignupForm() {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(signupAction, initial);
  const [email, setEmail] = useState('');
  useEffect(() => {
    if (state.next === 'verify' && state.email) {
      rememberEmail(state.email, true);
      router.push('/verify-email');
    }
  }, [state.next, state.email, router]);

  return <form action={dispatch} className="grid gap-4">
    <label className={ui.formLabel}>Name
      <input className={ui.input} type="text" name="name" autoComplete="name" maxLength={100} required/>
    </label>
    <label className={ui.formLabel}>Email address
      <input className={ui.input} type="email" name="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} required/>
    </label>
    <label className={ui.formLabel}>Password
      <input className={ui.input} name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/>
      <span className="text-xs font-normal text-muted">Use 8–72 characters, including at least one letter and one number.</span>
    </label>
    {state.conflict ? <div role="alert" className="rounded-xl border border-amber/20 bg-amber-soft p-4 text-sm text-ink">
      <p className="font-semibold">{state.message}</p>
      <div className="mt-3 flex flex-wrap gap-5 font-semibold text-green-dark underline">
        <Link href="/login">Sign in</Link>
        <Link href="/forgot-password">Reset password</Link>
      </div>
    </div> : state.message && <p className={state.ok ? ui.note : ui.warning} role="status">{state.message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending}>{pending ? 'Please wait…' : 'Create account'}</button>
  </form>;
}

const pages = {
  signup: { title: 'Create your account', description: 'Save MSc programs, compare funding and track deadlines.' },
  login: { title: 'Welcome back', description: 'Sign in to pick up your shortlist and application checklists.' },
  verify: { title: 'Verify your email', description: 'Enter the six-digit code from your inbox to finish setting up your account. It expires in 15 minutes.' },
  forgot: { title: 'Reset your password', description: 'Request a code to reset your password.' },
  reset: { title: 'Reset your password', description: 'First verify the code sent to your email. Then choose a new password.' },
} as const;

export function AccountPage({ kind, children }: { kind: keyof typeof pages; children?: React.ReactNode }) {
  const page = pages[kind];
  return <main className="min-h-screen bg-paper pb-12">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-10">
      <Link href="/" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight text-green-dark no-underline">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-green text-white">G</span>
        GradReach
      </Link>
      <Link className="text-sm font-semibold text-green hover:underline" href="/">Home</Link>
    </header>
    <section className="mx-auto grid max-w-6xl items-center gap-6 px-4 pt-4 sm:px-10 lg:grid-cols-2 lg:gap-14 lg:pt-10">
      <aside className="hidden self-stretch overflow-hidden rounded-[2.5rem] bg-[#103f34] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="p-10">
          <p className="text-sm font-semibold text-[#c5ebd1]">Your study planner</p>
          <p className="mt-5 text-balance text-5xl font-semibold leading-[1.05] tracking-tight">From first search to <span className="font-serif italic text-[#ffbd8e]">final checklist.</span></p>
          <p className="mt-5 max-w-sm text-base text-[#e0f5e9]">Keep your shortlist, funding options and application dates together.</p>
        </div>
        <Campus/>
      </aside>
      <div className="mx-auto w-full min-w-0 max-w-lg rounded-[2rem] border border-line bg-white p-5 shadow-soft sm:p-9">
      <h1 className="mb-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-green-dark sm:text-4xl">{page.title}</h1>
      {kind !== 'forgot' && kind !== 'reset' && <p className="mb-6 text-sm leading-6 text-muted">{page.description}</p>}
      {children}
      <AccountForm kind={kind}/>
      <nav aria-label="Account links" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm">
        {kind !== 'login' && <Link className="font-semibold text-green underline" href="/login">Sign in</Link>}
        {kind !== 'signup' && <Link className="font-semibold text-green underline" href="/signup">Create account</Link>}
        {kind === 'login' && <Link className="font-semibold text-green underline" href="/forgot-password">Forgot password?</Link>}
        {kind === 'signup' && <Link className="font-semibold text-green underline" href="/verify-email">Verify email</Link>}
        {kind === 'login' && <Link className="font-semibold text-green underline" href="/verify-email">Verify email</Link>}
      </nav>
      </div>
    </section>
  </main>;
}
