import { databaseReady } from '../../../src/infrastructure/web-mongo.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  const ok = await databaseReady();
  return Response.json({ ok }, {
    status: ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}
