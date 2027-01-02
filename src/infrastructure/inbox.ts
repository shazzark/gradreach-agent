import { createHash, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { usageOwner } from './usage.ts';
import type { JourneyItem } from './mongo-storage.ts';
import type { Match } from '../web/journey-model.ts';

export const topics = {
  discovery: 'Search failed or results are missing',
  account: 'Profile or account settings',
  plan: 'Plan or payment issue',
  access: 'Accessibility issue',
};
type Ticket = {
  _id: string; account: string; topic: keyof typeof topics; reference: string;
  opened: Date; closed?: Date; resolvedBy?: string;
};
type Settings = { _id: string; reminders?: boolean; read?: string[] };

export function dueSoon(items: Pick<Match, 'id'|'name'|'reviewed'|'date'|'rejected'>[], progress: JourneyItem[], today: string) {
  const end = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0,10);
  const byId = new Map(progress.map(item => [item.id, item]));
  return items.flatMap(item => {
    const state = byId.get(item.id);
    if (item.rejected || !state || (!state.saved && !state.started)) return [];
    const plan = state.started ? state.plan : undefined;
    if (plan && ['withdrawn','unsuccessful','accepted'].includes(plan.stage)) return [];
    const dates = [
      ['Personal target', plan?.target ?? ''],
      ['Reviewed deadline', item.reviewed && (!plan || plan.stage === 'preparing') ? item.date.slice(0,10) : ''],
    ] as const;
    return dates.filter(([,date]) => date >= today && date <= end).map(([label,date]) => ({
      id: createHash('sha256').update(JSON.stringify([item.id,label,date])).digest('hex'),
      title: item.name, label, date, href: '/workspace?view=' + (state.started ? 'applications' : 'saved') + '&match=' + encodeURIComponent(item.id),
    }));
  }).sort((a,b) => a.date.localeCompare(b.date));
}

export function inbox(db: Db, account: string) {
  if (!account) throw new Error('Missing account');
  const prefs = db.collection<Settings>('inbox_preferences');
  const cases = db.collection<Ticket>('support_cases');
  return {
    async load() {
      const [settings, mine, queue] = await Promise.all([
        prefs.findOne({ _id: account }), cases.find({ account }).toArray(),
        usageOwner(account) ? cases.find({ closed: { $exists: false } }).sort({ opened: 1 }).limit(50).toArray() : [],
      ]);
      return { reminders: settings?.reminders ?? true, read: settings?.read ?? [], mine, queue };
    },
    async change(action: string, value: string) {
      if (action === 'reminders' && ['on','off'].includes(value)) {
        await prefs.updateOne({ _id: account }, { $set: { reminders: value === 'on' } }, { upsert: true });
      } else if (action === 'read' && /^[a-f0-9]{64}$/.test(value)) {
        await prefs.updateOne({ _id: account }, { $push: { read: { $each: [value], $slice: -500 } } }, { upsert: true });
      } else if (action === 'open' && Object.hasOwn(topics, value)) {
        // One current case per topic. Concurrent retries cannot flood the support queue.
        const _id = account + '/' + value;
        const ticket = { account, topic: value as keyof typeof topics, reference: randomUUID(), opened: new Date() };
        const reopened = await cases.updateOne({ _id, closed: { $exists: true } },
          { $set: ticket, $unset: { closed: '', resolvedBy: '' } });
        if (!reopened.matchedCount) await cases.updateOne({ _id }, { $setOnInsert: ticket }, { upsert: true });
      } else if (action === 'resolve' && usageOwner(account) && /^[a-f0-9-]{36}$/.test(value)) {
        await cases.updateOne({ reference: value, closed: { $exists: false } }, { $set: { closed: new Date(), resolvedBy: account } });
      } else throw new Error('Invalid inbox action');
    },
  };
}
