'use client';

import { useActionState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ui } from '../../../../src/web/ui-classes.ts';
import { verify } from './actions.ts';

export function Authenticator({ enrolled, unlocked }: { enrolled: boolean; unlocked: boolean }) {
  const [state, action, busy] = useActionState(verify, {});
  const { setup, codes } = state;
  if (codes) return <div className={ui.stack}>
    <h2 className={ui.sectionTitle}>Save your recovery codes now</h2>
    <p>Store these eight single-use codes in a password manager. They will not be shown again. Any previous codes have expired.</p>
    <ul className="text-sm font-mono break-all">{codes.map(code => <li key={code}>{code}</li>)}</ul>
    <a href="/admin" className={ui.primaryButton}>I saved my codes</a>
  </div>;
  return <form action={action} className={ui.stack}>
    {state.error && <p role="alert" className={ui.warning}>{state.error}</p>}
    {setup ? <>
      <h2 className={ui.sectionTitle}>Scan with your authenticator</h2>
      <QRCodeSVG title="Authenticator setup" value={'otpauth://totp/GradReach:Administrator?issuer=GradReach&secret=' + setup.secret}
        size={200} marginSize={4} className="mx-auto max-w-full"/>
      <p>Or enter this setup key manually. Keep it private.</p>
      <code className="break-all">{setup.secret}</code>
      <input type="hidden" name="ticket" value={setup.ticket}/>
      <label className={ui.formLabel}>Enter the six-digit code within five minutes
        <input required name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" className={ui.input}/>
      </label>
      <button disabled={busy} className={ui.primaryButton} name="operation" value="confirm">Activate authenticator</button>
    </> : !unlocked ? <>
      <p>Unlock administration for 30 minutes. If you lost your phone, use one recovery code and replace your authenticator.</p>
      <label className={ui.formLabel}>Six-digit authenticator code or recovery code
        <input required name="code" type="password" maxLength={32} autoComplete="one-time-code" className={ui.input}/>
      </label>
      <button disabled={busy} className={ui.primaryButton} name="operation" value="check">Verify</button>
    </> : <>
      <p>{enrolled ? 'Two-step verification is active. Replacing your authenticator invalidates the old device and all old recovery codes after confirmation.'
        : 'Require an authenticator code to open administration. You’ll receive recovery codes after confirmation.'}</p>
      <label className={ui.formLabel}>Confirm your GradReach password
        <input type="password" name="password" autoComplete="current-password" required className={ui.input}/>
      </label>
      <button disabled={busy} name="operation" value="begin" className={ui.primaryButton}>{enrolled ? 'Replace authenticator' : 'Set up authenticator'}</button>
      <a className="text-green underline" href="/forgot-password">Set or reset your password</a>
    </>}
  </form>;
}
