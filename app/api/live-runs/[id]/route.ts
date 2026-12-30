import { liveMatchNames } from '../../../../src/infrastructure/live-discovery.ts';
import { auth } from '../../../../auth.ts';
import { liveDatabase } from '../../../../src/infrastructure/live-database.ts';
import { resolveLiveRun } from '../../../../src/infrastructure/live-discovery.ts';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = (await auth())?.user;
    if (!user?.id) return new Response(null, { status: 401 });
    const run = await resolveLiveRun(liveDatabase(), user.id, (await params).id);
    if (!run) return new Response(null, { status: 404 });
    if (new URL(request.url).searchParams.get('preview') === '1') {
      return Response.json(await liveMatchNames(liveDatabase(), user.id, run), {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    const key = encodeURIComponent(run.key);
    const location = run.kind === 'opportunity' ? '/programs?state=discovered&run=' + key : '/discovery/runs/' + key;
    return new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'private, no-store' } });
  } catch { return new Response(null, { status: 503 }); }
}
