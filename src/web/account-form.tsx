'use client';

import Link from 'next/link';
import { Campus } from './seo/campus.tsx';
import { startTransition, useActionState, useEffect, useId, useState } from 'react';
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

const symbols = {
  name: 'M15.5 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM4 21a8 7 0 0 1 16 0Z',
  email: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM3 7l9 7 9-7',
  password: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM7 10V7a5 5 0 0 1 10 0v3M12 14v3',
  show: 'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  hide: 'M3 3l18 18M9 5q7-3 13 7l-3 4M5 7l-3 5q6 10 15 6M10 10q-2 5 4 4',
  home: 'M20 12H4m7-7-7 7 7 7',
};

function FieldIcon({ name }: { name: keyof typeof symbols }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path d={symbols[name]}/>
  </svg>;
}

function AccountFields({ signup = false, email, onEmail }: { signup?: boolean; email?: string; onEmail?: (value: string) => void }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const input = ui.input + ' pl-11 text-base font-normal';
  const prefix = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted';
  return <>
    {signup && <label className={ui.formLabel}>Name
      <span className="relative">
        <span className={prefix}><FieldIcon name="name"/></span>
        <input className={input} type="text" name="name" autoComplete="name" maxLength={100} placeholder="Your full name" required/>
      </span>
    </label>}
    <label className={ui.formLabel}>Email address
      <span className="relative">
        <span className={prefix}><FieldIcon name="email"/></span>
        <input className={input} type="email" name="email" autoComplete="email" maxLength={254} placeholder="you@example.com"
          value={email} onChange={e => onEmail?.(e.target.value)} required/>
      </span>
    </label>
    <div className={ui.formLabel}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <label htmlFor={id}>Password</label>
        {!signup && <Link href="/forgot-password" className="font-medium text-green hover:underline">Forgot password?</Link>}
      </div>
      <div className="relative">
        <span className={prefix}><FieldIcon name="password"/></span>
        <input className={input + ' pr-12'} id={id} name="password" type={visible ? 'text' : 'password'}
          autoComplete={signup ? 'new-password' : 'current-password'} aria-describedby={signup ? id + '-hint' : undefined}
          minLength={signup ? 8 : undefined} maxLength={72} required/>
        <button type="button" className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-muted hover:text-green"
          aria-label={visible ? 'Hide password' : 'Show password'} aria-controls={id} onClick={() => setVisible(!visible)}>
          <FieldIcon name={visible ? 'hide' : 'show'}/>
        </button>
      </div>
      {signup && <span id={id + '-hint'} className="text-xs font-normal text-muted">Use 8–72 characters, including at least one letter and one number.</span>}
    </div>
  </>;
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
    <AccountFields/>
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
    <AccountFields signup email={email} onEmail={setEmail}/>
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
  signup: { title: 'Create your account', description: 'Start with a study goal. We’ll help you find MSc programs and funding.' },
  login: { title: 'Welcome back', description: 'Sign in to revisit your matches and see what’s due next.' },
  verify: { title: 'Verify your email', description: 'Enter the six-digit code from your inbox to finish setting up your account. It expires in 15 minutes.' },
  forgot: { title: 'Reset your password', description: 'Request a code to reset your password.' },
  reset: { title: 'Reset your password', description: 'First verify the code sent to your email. Then choose a new password.' },
} as const;

export function AccountPage({ kind, children, notice }: { kind: keyof typeof pages; children?: React.ReactNode; notice?: React.ReactNode }) {
  const page = pages[kind];
  const entry = kind === 'signup' || kind === 'login';
  const signup = kind === 'signup';
  return <main className="min-h-dvh bg-paper px-3 pb-8 sm:px-8">
    <header className="mx-auto flex max-w-5xl items-center justify-between py-3 sm:py-5">
      <Link href="/" className="inline-flex items-center gap-2 rounded-full py-1 pr-2 font-display text-xl font-extrabold tracking-tight text-green-dark">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-green text-white">G</span>
        GradReach
      </Link>
      <Link className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-green hover:bg-green-soft" href="/">
        <FieldIcon name="home"/>Home
      </Link>
    </header>
    <section className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-2 lg:pt-3">
      <aside className="hidden self-stretch overflow-hidden rounded-[2rem] bg-[#103f34] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="p-10">
          <p className="text-sm font-semibold text-[#c5ebd1]">{signup ? 'Start your search' : 'Your study planner'}</p>
          <p className="mt-5 text-balance text-[2.75rem] font-semibold leading-[1.07] tracking-tight">
            {signup ? <>Find a program that <span className="font-serif italic text-[#ffbd8e]">fits your goals.</span></>
              : <>From first search to <span className="font-serif italic text-[#ffbd8e]">final checklist.</span></>}
          </p>
          <p className="mt-5 max-w-sm text-base text-[#e0f5e9]">{signup
            ? 'Explore universities, compare scholarships and discover professors working in your field.'
            : 'Keep your shortlist, funding options and application dates together.'}</p>
        </div>
        <Campus/>
      </aside>
      <div className="mx-auto w-full min-w-0 max-w-lg rounded-[1.75rem] border border-line bg-white p-5 shadow-soft sm:p-8">
        {entry && <nav aria-label="Account access" className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-paper p-1">
          {([['login', 'Sign in'], ['signup', 'Sign up']] as const).map(([route, label]) =>
            <Link key={route} href={'/' + route} aria-current={kind === route ? 'page' : undefined}
              className="grid min-h-11 place-items-center rounded-full text-sm font-semibold text-muted hover:text-ink aria-[current=page]:bg-green-dark aria-[current=page]:text-white">
              {label}
            </Link>)}
        </nav>}
        <h1 className="mb-2 text-balance font-display text-[1.65rem] font-semibold leading-tight tracking-tight text-green-dark sm:text-4xl">{page.title}</h1>
        {kind !== 'forgot' && kind !== 'reset' && <p className="mb-5 text-sm leading-6 text-muted">{page.description}</p>}
        {notice}
        <AccountForm kind={kind}/>
        {children}
        {entry ? <p className="mt-5 text-center text-xs leading-5 text-muted">
          {signup ? 'By creating an account, you agree to our ' : 'Read our '}
          <Link className="underline" href="/terms">Terms</Link> and <Link className="underline" href="/privacy">Privacy Policy</Link>.
        </p> : <nav aria-label="Account links" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-sm">
          <Link className="font-semibold text-green underline" href="/login">Sign in</Link>
          <Link className="font-semibold text-green underline" href="/signup">Create account</Link>
        </nav>}
      </div>
    </section>
  </main>;
}
