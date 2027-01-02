import { auth } from '../../../auth.ts';
import { webRepositories } from '../../../src/web/web-repositories.ts';
import { calendar } from '../../../src/domain/application-calendar.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const id = (await auth())?.user?.id;
  if (!id) return Response.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const { repositories } = await webRepositories(id);
    const [items, records] = await Promise.all([repositories.journey.list(), repositories.opportunities.list()]);
    const names = new Map(records.filter(r => r.reviewStatus !== 'rejected').map(r => [r.id, r.name]));
    return new Response(calendar(items, names), { headers: {
      'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment; filename="gradreach-targets.ics"',
    } });
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503 });
  }
}
