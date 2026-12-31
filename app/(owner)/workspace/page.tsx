import { searchConfigured } from '../../../src/infrastructure/search-provider.ts';
import { randomUUID } from 'node:crypto';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { loadMatchFeed } from '../../../src/web/journey-model.ts';
import { Journey } from '../../../src/web/journey.tsx';

export const metadata = { title: { absolute: 'GradReach | Find matches' } };

export default async function Workspace({ searchParams }: { searchParams: Promise<{ view?: string; match?: string }> }) {
  const [feed, { view, match }] = await Promise.all([withOwnerData(loadMatchFeed), searchParams]);
  // Keep private notes out of the serialized match feed and shortlist.
  feed.progress = feed.progress.map(entry => !entry.plan || (view === 'applications' && entry.started)
    ? entry : { ...entry, plan: { ...entry.plan, notes: '' } });
  const selected = feed.items.find(item => !item.rejected && item.id === match);
  return <Journey key={JSON.stringify([view, selected?.id])} view={view === 'saved' || view === 'applications' ? view : 'find'}
    {...feed} selected={selected?.id ?? ''} requestId={randomUUID()}
    configured={searchConfigured()} today={new Date().toISOString().slice(0, 10)}/>;
}
