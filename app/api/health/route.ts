import { MongoClient } from 'mongodb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  const uri = process.env.MONGODB_URI;
  if (!uri?.trim()) return Response.json({ ok: false }, { status: 503 });
  let client: MongoClient | undefined;
  try {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000, connectTimeoutMS: 3000, socketTimeoutMS: 3000 });
    await client.connect();
    await client.db(process.env.MONGODB_DATABASE || undefined).command({ ping: 1 }, { timeoutMS: 3000 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  } finally {
    await client?.close().catch(() => undefined);
  }
}
