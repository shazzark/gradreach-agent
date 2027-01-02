import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { getLocalDateKey } from '../domain/outreach-queue.ts';

const day = 86_400_000;
const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const localDay = (now: Date, zone: string) => getLocalDateKey(now.toISOString(), zone);
export const shiftDay = (date: string, days: number) => dateOnly(Date.parse(date) + days * day);

// Locate the first instant of this civil day. Local days can span 23 or 25 hours.
function midnight(date: string, zone: string) {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  let low = Date.parse(date) - day, high = low + 2 * day;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (format.format(mid) < date) low = mid + 1;
    else high = mid;
  }
  return new Date(low);
}

export function reportRange(from: string, to: string, zone: string) {
  if (![from, to].every(d => typeof d === 'string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(d)
    && Number.isFinite(Date.parse(d)) && dateOnly(Date.parse(d)) === d)) return null;
  const days = (Date.parse(to) - Date.parse(from)) / day + 1;
  if (days < 1 || days > 366 || to === '9999-12-31') return null;
  const previousFrom = shiftDay(from, -days);
  return { from, to, zone, previousFrom, previousTo: shiftDay(from, -1),
    start: midnight(from, zone), end: midnight(shiftDay(to, 1), zone), previousStart: midnight(previousFrom, zone) };
}
type Period = NonNullable<ReturnType<typeof reportRange>>;

async function totals(db: Db, start: Date, end: Date) {
  const dates = { $gte: start, $lt: end };
  const count = (collection: string, filter: object) => db.collection(collection).countDocuments(filter, { maxTimeMS: 5000 });
  const sum = (collection: string, filter: object, fields: Record<string, unknown>) =>
    db.collection(collection).aggregate<Record<string, number>>([
      { $match: filter }, { $group: { _id: null, ...fields } },
    ], { maxTimeMS: 5000 }).next();
  const [registrations, active, runs, extracted, ai, success, failed, security, open, mail] = await Promise.all([
    count('users', { createdAt: dates }),
    db.collection('auth_audit_logs').aggregate<{ n: number }>([
      { $match: { action: 'login_success', createdAt: dates, userId: { $type: 'string' } } },
      { $group: { _id: '$userId' } }, { $count: 'n' },
    ], { maxTimeMS: 5000 }).next(),
    sum('workspace_discovery_job_runs', { updatedAt: dates }, {
      searches: { $sum: '$run.counts.searches' }, professors: { $sum: '$run.counts.professorsSaved' },
    }),
    sum('extraction_pages', { updatedAt: dates }, {
      programs: { $sum: { $size: { $ifNull: ['$programs', []] } } },
      scholarships: { $sum: { $size: { $ifNull: ['$scholarships', []] } } },
    }),
    sum('research_usage', { updatedAt: dates }, { requests: { $sum: 1 }, cost: { $sum: '$estimate' },
      unknown: { $sum: { $cond: [{ $isNumber: '$estimate' }, 0, 1] } } }),
    count('monitor_events', { category: 'http', status: 'success', at: dates }),
    count('monitor_events', { category: 'http', status: 'failed', at: dates }),
    count('monitor_incidents', { category: 'security', openedAt: dates }),
    count('monitor_incidents', { status: { $in: ['open', 'acknowledged'] }, openedAt: dates }),
    count('auth_audit_logs', { action: 'mail_failure', createdAt: dates }),
  ]);
  return { registrations, active: active?.n ?? 0, searches: runs?.searches ?? 0, professors: runs?.professors ?? 0,
    programs: extracted?.programs ?? 0, scholarships: extracted?.scholarships ?? 0,
    gemini: ai?.requests ?? 0, cost: ai?.cost ?? 0, unknown: ai?.unknown ?? 0, success, failed, security, open, mail };
}
type Totals = Awaited<ReturnType<typeof totals>>;
export type Report = Period & { current: Totals; previous: Totals; at: Date };
const snapshots = (db: Db) => db.collection<Report & { _id: string }>('monitor_reports');
export async function buildReport(db: Db, range: Period, at = new Date()): Promise<Report> {
  const current = await totals(db, range.start, range.end);
  const previous = await totals(db, range.previousStart, range.start);
  return { ...range, at, current, previous };
}

export function reportPresets(today: string) {
  const lastSunday = shiftDay(today, -(new Date(today).getUTCDay() || 7));
  const monthStart = today.slice(0, 8) + '01';
  const lastMonthEnd = shiftDay(monthStart, -1);
  return [
    { label: 'Today', start: today, end: today },
    { label: 'Yesterday', start: shiftDay(today, -1), end: shiftDay(today, -1) },
    { label: 'Last 7 days', start: shiftDay(today, -6), end: today },
    { label: 'Last week', start: shiftDay(lastSunday, -6), end: lastSunday },
    { label: 'Month to date', start: monthStart, end: today },
    { label: 'Last month', start: lastMonthEnd.slice(0, 8) + '01', end: lastMonthEnd },
  ];
}

export async function saveReport(db: Db, report: Report, id: string = randomUUID()) {
  await snapshots(db).createIndex({ at: -1 }, { expireAfterSeconds: 365 * 86400 });
  await snapshots(db).updateOne({ _id: id }, { $setOnInsert: report }, { upsert: true });
  return id;
}

export const history = (db: Db) => snapshots(db).find({}, { projection: { _id: 1, from: 1, to: 1, at: 1 } })
  .sort({ at: -1 }).limit(31).toArray();
export const loadReport = (db: Db, id: string) => snapshots(db).findOne({ _id: id });

const metrics: [keyof Totals, string, string][] = [
  ['registrations', 'New registrations', 'users'], ['active', 'Active users', 'users?filter=active'],
  ['searches', 'Searches performed', 'discovery'], ['professors', 'Professors saved', 'professors'],
  ['programs', 'Programs extracted', 'programs'], ['scholarships', 'Scholarships extracted', 'scholarships'],
  ['gemini', 'AI and search requests', 'ai/requests'], ['cost', 'Estimated AI cost (USD)', 'ai/costs'],
  ['unknown', 'Unpriced requests', 'ai/requests?filter=unpriced'], ['success', 'Successful HTTP requests', 'requests?category=http&status=success'],
  ['failed', 'Failed HTTP requests', 'requests?category=http&status=failed'], ['mail', 'Mail failures', 'email'],
  ['security', 'Security incidents', 'incidents?category=security'], ['open', 'Unresolved incidents opened', 'incidents?filter=unresolved'],
];

export function reportRows(report: Report) {
  const { current, previous, from, to } = report;
  return metrics.map(([key, label, path]) => {
    const format = (row: Totals) => {
      if (key !== 'cost') return String(row[key]);
      if (row.unknown > 0 && row.unknown === row.gemini) return 'Unpriced';
      return '$' + (row.cost / 1e6).toFixed(6) + (row.unknown ? ' + unpriced' : '');
    };
    const delta = current[key] - previous[key];
    const change = key === 'cost' && (current.unknown || previous.unknown) ? 'Unknown'
      : !delta ? '0%' : previous[key] === 0 ? 'New' : (delta > 0 ? '+' : '') + (100 * delta / previous[key]).toFixed(1) + '%';
    const href = '/admin/' + path + (path.includes('?') ? '&' : '?') + new URLSearchParams({ from, to });
    return { key, label, current: format(current), previous: format(previous), change, href };
  });
}

export function reportText(report: Report) {
  return ['GradReach · ' + report.from + (report.from === report.to ? '' : ' – ' + report.to) + ' · ' + report.zone,
    ...reportRows(report).map(row => row.label + ' · ' + row.current)].join('\n');
}

export async function dailyReport(db: Db, now: Date, zone: string) {
  const date = localDay(now, zone);
  const key = 'daily-' + date + '-' + encodeURIComponent(zone);
  const report = await loadReport(db, key) ?? await buildReport(db, reportRange(date, date, zone)!, now);
  await saveReport(db, report, key);
  return reportText(report);
}
