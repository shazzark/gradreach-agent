'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { forgotAction, resetAction, resetVerifyAction } from './account-actions.ts';
import { ui } from './ui-classes.ts';

const link = 'text-sm font-semibold text-green underline disabled:opacity-60';
const initial = { message: '' };

export function PasswordRecovery({ direct }: { direct: boolean }) {
  const [step, setStep] = useState<'request' | 'code' | 'password' | 'done'>(direct ? 'code' : 'request');
  const [needsAddress, setNeedsAddress] = useState(direct);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const busy = useRef(false);
  const pin = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!direct) return;
    // Only prefill incoming links. Opening a link must never consume a code.
    const query = new URLSearchParams(window.location.search);
    const value = query.get('code') ?? '';
    if (/^\d{6}$/.test(value)) setCode(value);
    const address = query.get('email')?.trim();
    if (address && address.length <= 254) {
      setEmail(address);
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) setNeedsAddress(false);
    }
    if (query.has('code') || query.has('email')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [direct]);

  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage('');
    try { await action(); }
    catch { setMessage('The service is currently unavailable. Please try again later.'); }
    finally {
      busy.current = false;
      setPending(false);
    }
  }

  function requestCode() {
    if (seconds) return;
    void run(async () => {
      const form = new FormData();
      form.set('email', email);
      const result = await forgotAction(initial, form);
      if (result.ok) {
        setNeedsAddress(false);
        setSeconds(60);
        setCode('');
        setStep('code');
      }
      setMessage(result.message);
    });
  }

  function checkCode(value: string) {
    void run(async () => {
      const form = new FormData();
      form.set('email', email);
      form.set('code', value);
      const result = await resetVerifyAction(initial, form);
      setCode('');
      if (result.ticket) {
        setTicket(result.ticket);
        setStep('password');
      } else {
        setMessage(result.message);
        pin.current?.focus();
      }
    });
  }

  if (step === 'done') return <p className={ui.note} role="status">Password updated. Sign in with your new password.</p>;
  const request = step === 'request';
  const verify = step === 'code';
  const visibleEmail = request || (needsAddress && verify);
  const button = request ? 'Send reset code' : verify ? 'Verify code' : 'Set new password';

  return <form key={step} className="grid gap-4" onSubmit={(event) => {
    event.preventDefault();
    if (request) return requestCode();
    if (verify) return checkCode(code);
    const form = new FormData(event.currentTarget);
    form.set('ticket', ticket);
    void run(async () => {
      const result = await resetAction(initial, form);
      if (result.ok) {
        setTicket('');
        setStep('done');
      } else setMessage(result.message);
    });
  }}>
    <div aria-hidden="true" className="flex gap-2 pt-2">
      {[1, 2, 3].map(n => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= (request ? 1 : verify ? 2 : 3) ? 'bg-green' : 'bg-line'}`}/>)}
    </div>
    <p className="rounded-xl bg-green-soft px-4 py-3 text-sm font-semibold text-green-dark" role="status">
      {request ? '1 of 3 · Enter your account email.' : verify ? '2 of 3 · Enter your six-digit code within 15 minutes.' : '3 of 3 · Choose a new password.'}
    </p>
    {visibleEmail && <label className={ui.formLabel}>Email address
      <input className={ui.input} type="email" autoComplete="email" maxLength={254} required readOnly={pending}
        value={email} onChange={(event) => setEmail(event.target.value)}/>
    </label>}
    {verify && <label className={ui.formLabel}>Six-digit code
      <input ref={pin} className={ui.input + ' text-center font-mono tracking-widest'} type="text"
        autoFocus={!direct} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        required readOnly={pending} value={code} onChange={(event) => {
          const value = event.target.value.replace(/\s/g, '');
          if (!/^\d{0,6}$/.test(value)) return;
          setCode(value);
          if (value.length === 6 && event.target.form?.checkValidity()) checkCode(value);
        }}/>
    </label>}
    {!request && !verify && <>
      <label className={ui.formLabel}>New password
        <input className={ui.input} autoFocus name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/>
        <span className="text-xs font-normal text-muted">Use 8–72 characters, including at least one letter and one number.</span>
      </label>
      <label className={ui.formLabel}>Confirm password
        <input className={ui.input} name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/>
      </label>
    </>}
    {message && <p role="status" className={ui.note}>{message}</p>}
    <button type="submit" className={ui.primaryButton} disabled={pending || (request && seconds > 0)}>
      {pending ? 'Please wait…' : request && seconds ? 'Try again in ' + seconds + 's' : button}
    </button>
    {request && <Link className={link} href="/reset-password">Already have a code?</Link>}
    {verify && <button className={link} type="button" disabled={pending || seconds > 0} onClick={(event) => {
      if (!visibleEmail || event.currentTarget.form?.querySelector('input')?.reportValidity()) requestCode();
    }}>{seconds ? 'Resend code in ' + seconds + 's' : 'Resend code'}</button>}
    {!request && <button type="button" className={link} disabled={pending} onClick={() => {
      setTicket('');
      setMessage('');
      setCode('');
      setStep('request');
    }}>Start over</button>}
  </form>;
}
