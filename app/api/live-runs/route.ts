import { auth } from '../../../auth.ts';
import { liveDatabase } from '../../../src/infrastructure/live-database.ts';
import { markLiveRead, readLiveRuns } from '../../../src/infrastructure/live-discovery.ts';

export const dynamic = 'force-dynamic';

async function handle(request?: Request) {
  try {
    const session = await auth();
    const id = session?.user?.id;
    if (!id) return new Response(null, { status: 401 });
    if (!request) return Response.json(await readLiveRuns(liveDatabase(), id), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
    const base = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
    if ((!base && process.env.NODE_ENV === 'production') ||
        request.headers.get('origin') !== new URL(base || request.url).origin ||
        request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return new Response(null, { status: 403 });
    }
    if (Number(request.headers.get('content-length')) > 256) return new Response(null, { status: 413 });
    const body = await request.json().catch(() => null);
    if (typeof body?.id !== 'string' || !/^[a-f0-9]{64}$/.test(body.id)) return new Response(null, { status: 400 });
    await markLiveRead(liveDatabase(), id, body.id);
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 503 }); }
}

export function GET() { return handle(); }
export function POST(request: Request) { return handle(request); }
