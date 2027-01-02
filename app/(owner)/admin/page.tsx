import { sections } from '../../../src/infrastructure/monitor-query.ts';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { AccessDenied, Administration } from '../../../src/infrastructure/administration.ts';
import { requireAdmin } from '../../../src/web/admin-access.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import { ui } from '../../../src/web/ui-classes.ts';

export const metadata = { title: 'Administration', robots: { index: false, follow: false } };

async function withAdmin<T>(operation: (admin: Administration) => Promise<T>) {
  const { user, db } = await requireAdmin();
  try {
    await db.collection('monitor_access').insertOne({at:new Date(), userId:user.id, action:'overview'});
    return await operation(new Administration(db, user));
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
function Arrow() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="inline-block size-4" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 16 16 4M5 4h11v11"/></svg>;
}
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
  const month = '?month='+d.now.toISOString().slice(0,7);
  const destinations = ['discovery'+month,'professors','programs','support?status=open','payments'+month,'subscriptions','email'+month,'scholarships','system/database'];
  const metrics = [

    ['Discovery runs', d.runs?.total ?? 0, (d.runs?.failed ?? 0) + ' failed · ' + (d.runs?.running ?? 0) + ' running · updated this month'],
    ['Professor leads', d.sources?.trusted ?? 0, 'Trusted host · ' + (d.sources?.unverified ?? 0) + ' unverified host · all time'],
    ['Extracted programs', d.extracted?.programs ?? 0, (d.extracted?.scholarships ?? 0) + ' scholarships · all saved extractions including repeats'],
    ['Support', d.unresolved, 'Open cases · review in Inbox'],
    ['Test payments', d.payments?.verified ?? 0, 'Verified this month · ' + (d.payments?.refunded ?? 0) + ' refunds recorded'],
    ['Active test passes', d.plans, 'Current Paystack test entitlements'],
    ['Mail failures', d.mailFailures, 'Recorded account email failures this month'],
    ['Scholarships', d.extracted?.scholarships ?? 0, 'All saved extractions including repeats'],
    ['Database', 'Connected', 'Last read at ' + stamp(d.now)],
  ];
  const requests = d.history.map(row => ({
    month: row.month,
    total: row.models.reduce((sum, model) => sum + model.calls, 0),
  })).reverse();
  const peak = Math.max(1, ...requests.map(r => r.total));
  return <main>
    <ResearchHeading title="Administration" description="Owner access only. Monthly figures follow UTC. Reload for the latest activity."
      href="/profile/usage/admin" action="Project usage"/>
    <nav aria-label="Administration sections" className="mb-6 flex flex-wrap gap-2">
      <a href="/inbox" className={ui.secondaryButton}>Support inbox</a>
      <a href="#research" className={ui.secondaryButton}>AI and search spending</a>
      <a href="#accounts" className={ui.secondaryButton}>Manage accounts</a>
      <a href="#activity" className={ui.secondaryButton}>Security log</a>
    </nav>
    <section aria-label="Service overview" className="grid gap-4 xl:grid-cols-[3fr_2fr]">
      <div className="flex min-w-0 flex-col justify-between rounded-3xl bg-[#103e33] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm text-[#bfead9]">Active accounts this month</h2>
          <span className="rounded-full bg-[#bfead9] px-3 py-1 text-xs font-semibold text-[#103e33]">{d.now.toISOString().slice(0,7)}</span>
        </div>
        <p className="mb-6 mt-2 break-words text-5xl font-semibold tracking-tight"><a href="/admin/users?filter=active">{(d.signins?.active ?? 0).toLocaleString('en')} <Arrow/></a></p>
        <div className="grid grid-cols-2 gap-4 border-t border-white/25 pt-4">
          <div><p className="text-2xl font-semibold"><a href={'/admin/users'+month}>{d.members} <Arrow/></a></p><p className="text-sm text-[#bfead9]">New registrations</p></div>
          <div><p className="text-2xl font-semibold">{d.signins?.returning ?? 0} / {d.signins?.previous ?? 0}</p><p className="text-sm text-[#bfead9]"><a href="/admin/users?filter=returning">Returned from last month <Arrow/></a></p></div>
        </div>
      </div>
      <div className={ui.panel}>
        <h2 className={ui.sectionTitle}><a href="/admin/ai/requests">AI and search requests <Arrow/></a></h2>
        <ul className="space-y-3">
          {requests.map(({month, total}) => <li key={month}>
            <div className="mb-1 flex justify-between gap-2 text-sm tabular-nums"><a href={'/admin/ai/requests?month='+month}>{month} <Arrow/></a><strong>{total}</strong></div>
            <div className="h-2 rounded-full bg-paper" aria-hidden="true">
              <div className="h-full rounded-full bg-green" style={{ width: (100 * total / peak) + '%' }}/>
            </div>
          </li>)}
        </ul>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:col-span-2 xl:grid-cols-4">
        {metrics.map(([label, count, detail],index) => <a href={'/admin/'+destinations[index]} className="transition hover:shadow-lg hover:border-green min-w-0 rounded-2xl border border-line bg-white p-4" key={label}>
          <h2 className="font-medium text-muted">{label} <Arrow/></h2>
          <p className="my-1 break-words text-2xl font-semibold tracking-tight">{count}</p>
          <p className="text-xs leading-5 text-muted">{detail}</p>
        </a>)}
      </div>
    </section>
    <details className={ui.panel}>
      <summary className="cursor-pointer font-semibold">Reports, logs and security</summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Object.entries({reports:'Daily reports',requests:sections.requests,errors:sections.errors,
          incidents:sections.incidents,security:sections.security,users:sections.users,
          authentication:sections.authentication,audit:sections.audit,jobs:sections.jobs,
          alerts:sections.alerts,mfa:'Two-step verification'}).map(([key,label]) =>
          <a key={key} href={'/admin/'+key} className="rounded-2xl border border-line p-4 font-medium hover:border-green hover:shadow-sm">{label} <Arrow/></a>)}
      </div>
    </details>
    <section id="research" className={ui.section + ' scroll-mt-28'}>
      <h2 className={ui.sectionTitle}><a href="/admin/ai/costs">AI and search spending <Arrow/></a></h2>
      <p role="status" className={d.signal === 'available' ? ui.note : ui.warning}>{signalMessage[d.signal]}</p>
      <form action={update} className="my-5 flex flex-wrap items-end gap-3">
        <label className={ui.formLabel}>Dashboard alert at % of monthly project budget
          <input type="number" min={1} max={100} required className={ui.input} name="percent" defaultValue={d.percent}/>
        </label>
        <button className={ui.primaryButton} name="action" value="threshold">Set alert</button>
      </form>
      <p className={ui.pageDescription}>Enter the combined total from your provider report for the same project and UTC month. This only compares costs. It never changes limits or authorizes payments. Counts include reported tokens and queries only.</p>
      <div className={ui.actions + ' items-stretch'}>
        {d.history.map(row => <article className={ui.panel + ' flex-1 basis-72'} key={row.month}>
          <h3 className={ui.sectionTitle}>{row.month}</h3>
          <p>{row.unknown && row.models.every(m=>m.unknown===m.calls) ? row.unknown+' unpriced requests' : 'Estimated '+usd(row.estimate)+(row.unknown?' + '+row.unknown+' unpriced requests':'')}</p>
          <p>Reported {row.reported === undefined ? '—' : usd(row.reported)}</p>
          <p>Difference {row.difference === null ? '—' : usd(row.difference)}</p>
          {row.models.length === 0 && <p className="my-4 text-sm text-muted">No recorded usage</p>}
          {row.models.map(m => <div key={m._id.model} className="my-4 border-t border-line pt-3 text-sm">
            <h4 className="break-all font-semibold">{m._id.model}</h4>
            <p>{m.calls} requests · {m.failed} failed · {m.pending} pending</p>
            <p>{m.input} input · {m.output} output · {m.queries} grounding queries</p>
            {m.quota > 0 && <p className={ui.warning}>{m.quota} quota or rate errors. Check provider limits.</p>}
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
      <p className={ui.note + ' mb-3'}>Owner access follows the account ID configured on the server. Changing a database role alone cannot grant it.</p>
      <p className={ui.pageDescription}>Match the account ID before changing access. Suspension prevents new sessions and scheduled searches. Revoking sessions lets the account sign in again.</p>
      <div className={ui.list + ' mt-4'}>
        {d.accounts.map(user => <details className={ui.leadCard} key={user._id}>
          <summary className="cursor-pointer break-all font-mono text-sm">
            {user._id} · {user._id === d.owner ? 'Owner' : user.suspendedAt ? 'Suspended' : user.emailVerifiedAt ? 'Verified' : 'Unverified'}
          </summary>
          <a className={ui.secondaryButton} href={'/admin/users/'+user._id}>Account timeline →</a>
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
      <ol>{d.audit.map((event, i) => <li className="border-b border-line py-3 text-sm [overflow-wrap:anywhere]" key={i}>
        {stamp(event.at)} · <strong>{event.action}</strong> · {event.target}
        {event.value !== undefined && (event.action === 'threshold' ? ' · ' + event.value + '%' : ' · ' + usd(event.value))}
      </li>)}</ol>
    </section>
  </main>;
}
