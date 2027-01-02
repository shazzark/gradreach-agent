import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { AccessDenied, Administration } from '../../../src/infrastructure/administration.ts';
import { usageOwner } from '../../../src/infrastructure/usage.ts';
import { webMongoClient } from '../../../src/infrastructure/web-mongo.ts';
import { requireOwner } from '../../../src/web/owner-data.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import { ui } from '../../../src/web/ui-classes.ts';

export const metadata = { title: 'Administration', robots: { index: false, follow: false } };

async function withAdmin<T>(operation: (admin: Administration) => Promise<T>) {
  const { user } = await requireOwner();
  if (!usageOwner(user.id)) redirect('/recovery/forbidden');
  try {
    const client = await webMongoClient(process.env.MONGODB_URI ?? '');
    return await operation(new Administration(client.db(process.env.MONGODB_DATABASE || undefined), user));
  } catch (error) {
    if (error instanceof AccessDenied) redirect('/recovery/forbidden');
    redirect('/recovery/unavailable');
  }
}

async function update(data: FormData) {
  'use server';
  const action = data.get('action');
  const input = action === 'report' ? { action, month: data.get('month'), usd: data.get('usd') }
    : action === 'threshold' ? { action, percent: data.get('percent') }
    : { action, version: data.get('version'), target: data.get('target'), confirmed: data.get('confirmed') };
  const changed = await withAdmin(admin => admin.apply(input));
  revalidatePath('/admin');
  redirect(changed ? '/admin?status=updated#activity' : '/admin?status=unchanged#activity');
}

const usd = (value: number) => (value / 1e6).toLocaleString('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 6,
});
const stamp = (value: Date) => value.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const signalMessage = {
  invalid: 'Research paused. Check your pricing configuration.',
  unpriced: 'No spending limit configured. Estimates require a usage policy.',
  blocked: 'No room for the next reservation. Check monthly limits.',
  warning: 'Project spending or reservations reached your alert threshold.',
  available: 'Spending and reservations are below your threshold.',
};

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ after?: string; status?: string }>;
}) {
  const { after, status } = await searchParams;
  const d = await withAdmin(admin => admin.dashboard(after));
  const metrics = [
    ['Registrations', d.members, 'Accounts created this month'],
    ['Signed in', d.signins?.active ?? 0, 'Distinct accounts this month'],
    ['Returned', (d.signins?.returning ?? 0) + ' / ' + (d.signins?.previous ?? 0), 'Last month’s users who signed in again'],
    ['Discovery runs', d.runs?.total ?? 0, (d.runs?.failed ?? 0) + ' failed · ' + (d.runs?.running ?? 0) + ' running · updated this month'],
    ['Professor leads', d.sources?.trusted ?? 0, 'Trusted host · ' + (d.sources?.unverified ?? 0) + ' unverified host · all time'],
    ['Extracted programs', d.extracted?.programs ?? 0, (d.extracted?.scholarships ?? 0) + ' scholarships · all saved extractions including repeats'],
    ['Support', d.unresolved, 'Open cases · review in Inbox'],
    ['Test payments', d.payments?.verified ?? 0, 'Verified this month · ' + (d.payments?.refunded ?? 0) + ' refunds recorded'],
    ['Active test passes', d.plans, 'Current Paystack test entitlements'],
    ['Mail failures', d.mailFailures, 'Recorded account email failures this month'],
    ['Database', 'Connected', 'Last read at ' + stamp(d.now)],
  ];
  return <main>
    <ResearchHeading title="Administration" description="Owner access only. Monthly figures follow UTC. Reload for the latest activity."
      href="/profile/usage/admin" action="Project usage"/>
    <nav aria-label="Administration sections" className="mb-6 flex flex-wrap gap-2">
      <a href="/inbox" className={ui.secondaryButton}>Support inbox</a>
      <a href="#research" className={ui.secondaryButton}>Gemini spending</a>
      <a href="#accounts" className={ui.secondaryButton}>Manage accounts</a>
      <a href="#activity" className={ui.secondaryButton}>Security log</a>
    </nav>
    <section aria-label="Service overview" className={ui.grid}>
      {metrics.map(([label, count, detail]) => <article className={ui.stat} key={label}>
        <h2 className={ui.eyebrow}>{label}</h2>
        <p className="my-2 text-2xl font-bold">{count}</p>
        <p className={ui.pageDescription}>{detail}</p>
      </article>)}
    </section>
    <section id="research" className={ui.section + ' scroll-mt-28'}>
      <h2 className={ui.sectionTitle}>Gemini spending</h2>
      <p role="status" className={d.signal === 'available' ? ui.note : ui.warning}>{signalMessage[d.signal]}</p>
      <form action={update} className="my-5 flex flex-wrap items-end gap-3">
        <label className={ui.formLabel}>Dashboard alert at % of monthly project budget
          <input type="number" min={1} max={100} required className={ui.input} name="percent" defaultValue={d.percent}/>
        </label>
        <button className={ui.primaryButton} name="action" value="threshold">Set alert</button>
      </form>
      <p className={ui.pageDescription}>Enter the Gemini total from your provider report for the same project and UTC month. This only compares costs. It never changes limits or authorizes payments. Counts include reported tokens and queries only.</p>
      <div className={ui.actions + ' items-stretch'}>
        {d.history.map(row => <article className={ui.panel + ' flex-1 basis-72'} key={row.month}>
          <h3 className={ui.sectionTitle}>{row.month}</h3>
          <p>Estimated {usd(row.estimate)}{row.unknown ? ' + ' + row.unknown + ' unpriced requests' : ''}</p>
          <p>Reported {row.reported === undefined ? '—' : usd(row.reported)}</p>
          <p>Difference {row.difference === null ? '—' : usd(row.difference)}</p>
          {row.models.length === 0 && <p className="my-4 text-sm text-muted">No recorded usage</p>}
          {row.models.map(m => <div key={m._id.model} className="my-4 border-t border-line pt-3 text-sm">
            <h4 className="break-all font-semibold">{m._id.model}</h4>
            <p>{m.calls} requests · {m.failed} failed · {m.pending} pending</p>
            <p>{m.input} input · {m.output} output · {m.queries} grounding queries</p>
            {m.quota > 0 && <p className={ui.warning}>{m.quota} quota or rate errors. Check AI Studio limits.</p>}
            {m.billing > 0 && <p className={ui.warning}>{m.billing} billing errors. Check project billing.</p>}
          </div>)}
          <form action={update} className={ui.list}>
            <input type="hidden" name="month" value={row.month}/>
            <label className={ui.formLabel}>{row.month} provider total in USD
              <input required className={ui.input} type="number" min={0} max="9999999.999999" step="0.000001" name="usd"/>
            </label>
            <button name="action" value="report" className={ui.secondaryButton}>Record total</button>
          </form>
        </article>)}
      </div>
    </section>
    <section id="accounts" className={ui.section + ' scroll-mt-28'}>
      <h2 className={ui.sectionTitle}>Account access</h2>
      <p className={ui.pageDescription}>Match the account ID before changing access. Suspension prevents new sessions and scheduled searches. Revoking sessions lets the account sign in again.</p>
      <div className={ui.list + ' mt-4'}>
        {d.accounts.map(user => <details className={ui.leadCard} key={user._id}>
          <summary className="cursor-pointer break-all font-mono text-sm">
            {user._id} · {user._id === d.owner ? 'Owner' : user.suspendedAt ? 'Suspended' : user.emailVerifiedAt ? 'Verified' : 'Unverified'}
          </summary>
          <p className={ui.pageDescription}>Joined {stamp(user.createdAt)}</p>
          {user._id !== d.owner && <form action={update} className={ui.actions}>
            <input type="hidden" name="target" value={user._id}/>
            <input type="hidden" name="version" value={user.tokenVersion}/>
            <label className={ui.checkRow}><input type="checkbox" name="confirmed" value="yes" required/>
              I checked the account ID. This will end all sessions.</label>
            <button className={ui.secondaryButton} name="action" value="revoke">Revoke sessions</button>
            <button className={user.suspendedAt ? ui.primaryButton : ui.dangerButton} name="action" value={user.suspendedAt ? 'restore' : 'suspend'}>
              {user.suspendedAt ? 'Restore access' : 'Suspend account'}
            </button>
          </form>}
        </details>)}
      </div>
      <div className={ui.actions}>
        {after && <a className={ui.secondaryButton} href="/admin#accounts">First accounts</a>}
        {d.next && <a className={ui.secondaryButton} href={'/admin?after=' + encodeURIComponent(d.next) + '#accounts'}>Next accounts</a>}
      </div>
    </section>
    <section id="activity" className={ui.panel + ' scroll-mt-28'}>
      <h2 className={ui.sectionTitle}>Recent owner actions</h2>
      {status === 'updated' && <p role="status" className={ui.note}>Change saved.</p>}
      {status === 'unchanged' && <p role="alert" className={ui.warning}>Nothing changed. Refresh and check the details.</p>}
      {!d.audit.length && <p>No actions recorded yet.</p>}
      <ol>{d.audit.map((event, i) => <li className="break-words border-b border-line py-3 text-sm" key={i}>
        {stamp(event.at)} · <strong>{event.action}</strong> · {event.target}
        {event.value !== undefined && (event.action === 'threshold' ? ' · ' + event.value + '%' : ' · ' + usd(event.value))}
      </li>)}</ol>
    </section>
  </main>;
}
