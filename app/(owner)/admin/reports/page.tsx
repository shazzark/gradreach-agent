import { notFound, redirect } from 'next/navigation';
import { requireAdmin } from '../../../../src/web/admin-access.ts';
import { reportZone, sendTelegram } from '../../../../src/infrastructure/monitor-alerts.ts';
import { buildReport, history, loadReport, localDay, reportRange, reportRows, reportText, saveReport, reportPresets }
  from '../../../../src/infrastructure/monitor-reports.ts';
import { ui } from '../../../../src/web/ui-classes.ts';
import { PrintReport } from './print.tsx';

export const metadata = { title: 'Reports', robots: { index: false, follow: false } };
type Query = { from?: string; to?: string; saved?: string; delivery?: string };

async function readReport(query: Query, action: string) {
  const { user, db } = await requireAdmin();
  const zone = reportZone();
  const today = localDay(new Date(), zone);
  await db.collection('monitor_access').insertOne({ at: new Date(), userId: user.id, action });
  if (query.saved) {
    if (typeof query.saved !== 'string' || query.saved.length > 160) notFound();
    const report = await loadReport(db, query.saved);
    if (!report) notFound();
    return { report, db, today };
  }
  const period = reportRange(query.from ?? today, query.to ?? today, zone);
  if (!period || period.to > today) redirect('/admin/reports?delivery=dates');
  return { report: await buildReport(db, period), db, today };
}

async function submit(form: FormData) {
  'use server';
  const send = form.get('action') === 'send';
  const saved = String(form.get('saved') ?? '');
  const { report, db } = await readReport({
    from: String(form.get('from')), to: String(form.get('to')), saved,
  }, send ? 'report_send' : 'report_save');
  const id = saved || await saveReport(db, report);
  const delivery = !send ? 'saved' : await sendTelegram(reportText(report)) ? 'sent' : 'unavailable';
  redirect('/admin/reports?' + new URLSearchParams({ saved: id, delivery }));
}

const notices = new Map([
  ['saved', 'Report saved to history.'],
  ['sent', 'Report delivered to Telegram.'],
  ['unavailable', 'Report saved. Telegram delivery was unavailable. Check alert settings.'],
  ['dates', 'Choose a valid range of up to 366 days ending today or earlier.'],
]);

export default async function Reports({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { report, db, today } = await readReport(query, 'report');
  const { from, to, previousFrom, previousTo, zone } = report;
  const rows = reportRows(report);
  const snapshots = await history(db);
  const notice = notices.get(query.delivery ?? '');
  const range = (start: string, end: string) => start === end ? start : start + ' – ' + end;
  const current = range(from, to);
  const previous = range(previousFrom, previousTo);
  const csv = [['Metric (' + zone + ')', current, previous, 'Change'],
    ...rows.map(row => [row.label, row.current, row.previous, row.change])]
    .map(line => line.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n');
  return <main className="my-6 space-y-5">
    <style>{'@media print { body *:has(#report-sheet) > :not(#report-sheet):not(:has(#report-sheet)) {display:none!important} #report-sheet {border:none;box-shadow:none;padding:0} }'}</style>
    <header>
      <a className="text-sm font-semibold text-green underline" href="/admin">← Administration</a>
      <h1 className={ui.pageTitle}>Activity reports</h1>
      <p className={ui.pageDescription}>Compare a period with the same number of days just before it. Today includes activity so far.</p>
    </header>
    {notice && <p role="status" className={ui.note}>{notice}</p>}
    <section className={ui.panel} aria-label="Report period">
      <div className="flex flex-wrap gap-2">
        {reportPresets(today).map(({ label, start, end }) =>
          <a key={label} className={!query.saved && from === start && to === end ? ui.primaryButton : ui.secondaryButton}
            href={'/admin/reports?from=' + start + '&to=' + end}>{label}</a>)}
      </div>
      <form method="get" action="/admin/reports" className="mt-4 flex flex-wrap items-end gap-3" key={from + to}>
        <label className={ui.formLabel}>From<input type="date" name="from" defaultValue={from} max={today} required className={ui.input}/></label>
        <label className={ui.formLabel}>Through<input type="date" name="to" defaultValue={to} max={today} required className={ui.input}/></label>
        <button className={ui.secondaryButton}>Apply dates</button>
      </form>
    </section>
    <article id="report-sheet" className={ui.panel}>
      <p className={ui.eyebrow}>GradReach · {query.saved ? 'Saved report' : 'Live report'} · {zone}</p>
      <h2 className="mt-2 text-xl font-bold">{current}</h2>
      <p className="mb-5 text-sm text-muted">Compared with {previous} · Generated {report.at.toISOString().slice(0, 16).replace('T', ' ')} UTC</p>
      <div className="overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="bg-green-soft text-green-dark"><tr>
            <th className="px-2 py-3 text-left">Metric</th><th className="px-2">Selected</th>
            <th className="px-2">Previous</th><th className="px-2">Change</th>
          </tr></thead>
          <tbody>{rows.map(row => <tr className="border-b border-line hover:bg-paper" key={row.key}>
            <th scope="row" className="px-2 py-3 text-left"><a className="text-green hover:underline" href={row.href}>{row.label} ↗</a></th>
            <td className="px-2 font-semibold">{row.current}</td><td className="px-2 text-muted">{row.previous}</td>
            <td className="px-2">{row.change}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">Active users are distinct successful sign-ins. Search and extraction counts use last update dates and can include repeat extractions. HTTP totals use retained events only. Unresolved counts cover incidents opened during the period and still open when calculated. Links open current records.</p>
    </article>
    <form action={submit} className={ui.actions}>
      <input type="hidden" name="from" value={from}/><input type="hidden" name="to" value={to}/>
      <input type="hidden" name="saved" value={query.saved ?? ''}/>
      {!query.saved && <button className={ui.primaryButton} name="action" value="save">Save snapshot</button>}
      <button className={ui.secondaryButton} name="action" value="send">Send to Telegram</button>
      <a className={ui.secondaryButton} href={'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)} download={'gradreach-' + from + '-' + to + '.csv'}>Download CSV</a>
      <PrintReport/>
    </form>
    <section className={ui.panel}>
      <h2 className={ui.sectionTitle}>Recent snapshots</h2>
      {!snapshots.length && <p>Save your first report or schedule a daily summary.</p>}
      {snapshots.map(item => <a key={item._id} className="flex flex-wrap justify-between gap-2 border-t border-line py-3 text-sm hover:underline"
        href={'/admin/reports?saved=' + encodeURIComponent(item._id)}>
        <strong>{range(item.from, item.to)} ↗</strong>
        <span className="text-muted">{item.at.toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
      </a>)}
    </section>
  </main>;
}
