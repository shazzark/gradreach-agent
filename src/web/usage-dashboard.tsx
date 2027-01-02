import { requireAdmin } from './admin-access.ts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { usageOwner, type UsageRow } from '../infrastructure/usage.ts';
import { requireOwner, withOwnerData } from './owner-data.ts';
import { ResearchHeading } from './research-heading.tsx';
import { ui } from './ui-classes.ts';

const money = (value: number) => (value / 1e6).toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6,
});
const status: Record<UsageRow['state'], string> = {
  pending: 'Awaiting response', ok: 'Responded', limited: 'Rate limited', billing: 'Check billing',
  quota: 'Quota exhausted', key: 'Check API key', access: 'Access denied', model: 'Model unavailable',
  timeout: 'Timed out', unavailable: 'Request failed',
};
const number = (n: number) => n.toLocaleString('en-US');

export async function UsageDashboard({ project }: { project: boolean }) {
  const session = await requireOwner();
  const owner = usageOwner(session.user.id);
  if (project && !owner) redirect('/recovery/forbidden');
  if (project) await requireAdmin();
  const data = await withOwnerData(async repositories => {
    if (!repositories.usage) throw new Error('Missing account');
    return repositories.usage.snapshot(project);
  }).catch(() => null);
  if (!data) redirect('/recovery/unavailable');
  const { rows, month, configuration, budget } = data;
  const calls = rows.reduce((n, row) => n + row.calls, 0);
  const searches = rows.filter(row => row.kind === 'search').reduce((n, row) => n + row.calls, 0);
  const chats = rows.filter(row => row.kind === 'chat' || row.kind === 'web_chat').reduce((n, row) => n + row.calls, 0);
  const unknown = rows.reduce((n, row) => n + row.unknownCost, 0);
  const estimated = rows.reduce((n, row) => n + row.estimate, 0);
  const blocked = data.projectBlocked || budget?.status === 'blocked';
  const path = project ? '/profile/usage/admin' : '/profile/usage';
  return <main className="mx-auto max-w-6xl pb-8">
    <ResearchHeading title={project ? 'Project usage' : 'My usage'}
      description={`Gemini research activity for ${month} · UTC. ${project ? 'All accounts, identified by private references.' : 'Only your account is shown.'}`}
      action={project ? 'My usage' : 'Find opportunities'} href={project ? '/profile/usage' : '/programs'}/>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <a href={path} className={ui.secondaryButton}>Refresh usage</a>
      {owner && !project && <Link href="/profile/usage/admin" className={ui.primaryButton}>View project usage →</Link>}
    </div>
    {configuration === 'invalid' && <p role="alert" className={ui.warning}>Research paused. Ask the owner to check the pricing configuration.</p>}
    {blocked && <p role="alert" className={ui.warning}>The remaining budget cannot cover another request. Research is paused until the monthly reset or a limit change.</p>}
    {!blocked && budget?.status === 'warning' && <p role="alert" className={ui.warning}>At least 80% of this month’s budget is in use.</p>}
    <section className={ui.grid} aria-label="Monthly totals">
      {[
        ['Search requests', number(searches)], ['Extraction requests', number(calls - searches - chats)], ['Chat requests', number(chats)],
        ['Estimated cost', calls === unknown && calls > 0 ? 'Unknown' : money(estimated) + (unknown ? ' + unknown' : '')],
      ].map(([label, value]) => <div key={label} className={ui.stat}><p className={ui.eyebrow}>{label}</p>
        <p className="mt-2 text-2xl font-bold text-green-dark">{value}</p></div>)}
    </section>
    <section className={ui.section + ' ' + ui.panel}>
      <h2 className={ui.sectionTitle}>Monthly spending limit</h2>
      {budget ? <>
        <p><strong>{money(budget.remaining)} remaining</strong> · {money(budget.used)} used or reserved against {money(budget.limit)}</p>
        <progress className="my-3 h-2 w-full accent-green" aria-label="Budget used" value={Math.min(budget.used, budget.limit)} max={budget.limit || 1}/>
        <p>Requests reserve funds before dispatch. Missing usage keeps that reservation. Provider charges can differ.</p>
      </> : <p>{configuration === 'invalid' ? 'Configuration unavailable.' : 'No monthly spending limit configured. Daily search limits still apply.'}</p>}
      {unknown > 0 && <p className="mt-2">{number(unknown)} requests have no cost estimate.</p>}
    </section>
    <h2 className={ui.sectionTitle}>Provider activity</h2>
    <p className="mb-4 text-sm text-muted">Latest observed response per model and task. Refresh to check for changes. Token counts include only reported values.</p>
    {!rows.length && <p className={ui.panel}>No requests recorded this month. Provider availability is unknown.</p>}
    <div className="grid gap-4 md:grid-cols-2">
      {rows.map(r => <article className={ui.panel} key={r.account + r.kind + r.model}>
        <p className={ui.eyebrow}>{project ? 'Account ' + r.account + ' · ' : ''}{r.kind === 'web_chat' ? 'Web chat' : r.kind}</p>
        <h3 className="my-2 break-all text-lg font-bold">{r.model}</h3>
        <p className="text-sm"><strong>{status[r.state]}</strong> · {r.updatedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC</p>
        <dl className="my-4 grid grid-cols-2 gap-3">
          {[
            ['Requests', number(r.calls)], ['Failed / pending', number(r.failed) + ' / ' + number(r.pending)],
            ['Input tokens', r.input || !r.missingTokens ? number(r.input) : 'Unknown'],
            ['Output tokens', r.output || !r.missingTokens ? number(r.output) : 'Unknown'],
            ['Thinking tokens', r.thinking ? number(r.thinking) : 'None reported'],
            ['Estimated cost', r.unknownCost === r.calls ? 'Unknown' : money(r.estimate) + (r.unknownCost ? ' partial' : '')],
          ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
        </dl>
        {(r.kind === 'search' || r.kind === 'web_chat') && <p>Grounding queries · {r.missingQueries === r.calls ? 'Unknown' : number(r.queries) + (r.missingQueries ? ' reported' : '')}</p>}
        {!!r.missingTokens && <p className="text-sm text-muted">Incomplete token data for {r.missingTokens} requests.</p>}
      </article>)}
    </div>
    <p className="mt-6 text-sm text-muted">Covers manual and scheduled Gemini research, chat and extraction retries since tracking began. Local tools and offline assistant answers are excluded.</p>
  </main>;
}
