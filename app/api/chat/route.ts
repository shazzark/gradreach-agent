import { z } from 'zod';
import { auth } from '../../../auth.ts';
import { webRepositories } from '../../../src/web/web-repositories.ts';
import { answerQuestion } from '../../../src/web/assistant.ts';
import { conversations, type ChatTurn } from '../../../src/infrastructure/chat-store.ts';
import { chatConfigured, ChatError, generateChat } from '../../../src/infrastructure/gemini-chat.ts';
import { useDeepSeek } from '../../../src/infrastructure/deepseek.ts';
import { UsageLimitError } from '../../../src/infrastructure/usage.ts';
import { DEFAULT_DISCOVERY_SCHEDULE, MAX_DAILY_SEARCHES, searchesUsedOnDay } from '../../../src/application/automatic-discovery.ts';
import { getLocalDateKey } from '../../../src/domain/outreach-queue.ts';

export const dynamic = 'force-dynamic';
const target = z.strictObject({ id: z.uuid() });
const prompt = z.strictObject({
  id: z.uuid().optional(), question: z.string().trim().min(1).max(300),
  programId: z.string().trim().min(1).max(200).optional(),
  web: z.boolean(), gemini: z.boolean(),
}).refine(input => !input.web || input.gemini);
const headers = { 'Cache-Control': 'private, no-store' };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const missing = () => fail('Conversation not found.', 404);
const invalid = () => fail('Check your question and try again.', 400);
const unavailable = 'Could not reach your workspace. Please try again.';

async function handle(request: Request) {
  try {
    const userId = (await auth())?.user?.id;
    if (!userId) return fail('Sign in again to use chat.', 401);
    const url = new URL(request.url);
    if (request.method !== 'GET') {
      const base = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
      if ((!base && process.env.NODE_ENV === 'production') || request.headers.get('origin') !== new URL(base || url.origin).origin)
        return fail('Refresh the page and try again.', 403);
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return invalid();
      if (Number(request.headers.get('content-length')) > 8192) return fail('Message too large.', 413);
    }
    const { client, repositories } = await webRepositories(userId);
    const store = conversations(client.db(process.env.MONGODB_DATABASE || undefined), userId);
    if (request.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id === null) return Response.json({ threads: await store.list(), configured: chatConfigured(false),
        webConfigured: chatConfigured(true) }, { headers });
      if (!z.uuid().safeParse(id).success) return invalid();
      const turns = await store.load(id);
      return turns ? Response.json({ turns }, { headers }) : missing();
    }
    const body: unknown = await request.json().catch(() => null);
    if (request.method === 'DELETE') {
      const parsed = target.safeParse(body);
      if (!parsed.success) return invalid();
      return await store.remove(parsed.data.id) ? Response.json({ ok: true }, { headers }) : missing();
    }
    const parsed = prompt.safeParse(body);
    if (!parsed.success) return invalid();
    // Keep the existing wire flag for older clients. Provider selection stays server-side.
    const { id, question, programId, web, gemini: useAI } = parsed.data;
    const turns = id ? await store.load(id) : [];
    if (!turns) return missing();
    if (useAI && !chatConfigured(web)) return fail('AI is unavailable. Try asking about saved sources.', 503);
    const local = await answerQuestion(repositories, question, programId);
    if (web) {
      const now = new Date();
      const schedule = await repositories.discoverySchedule.get() ?? DEFAULT_DISCOVERY_SCHEDULE;
      const used = searchesUsedOnDay(schedule, await repositories.discoveryRuns.list(100), now);
      const day = getLocalDateKey(now.toISOString(), schedule.timeZone);
      if (!await repositories.discoverySchedule.reserveSearch(day, used, MAX_DAILY_SEARCHES))
        return fail('Daily web search budget reached. Try a question without web search.', 429);
    }
    const abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, request.signal]);
    const stream = new ReadableStream<Uint8Array>({
      cancel() { abort.abort(); },
      async start(controller) {
        const encoder = new TextEncoder();
        function send(value: unknown) {
          if (!signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(value) + '\n'));
        }
        try {
          const textMode = useDeepSeek() ? 'deepseek' : 'gemini';
          const webMode = textMode === 'deepseek' ? 'deepseek_web' : 'web';
          const turn: ChatTurn = { ...local, question, mode: web ? webMode : useAI ? textMode : 'local', sources: [] };
          if (useAI) {
            const meter = repositories.usage;
            if (!meter) throw new UsageLimitError();
            const goals = (await repositories.profiles.get('primary'))?.applicant.target;
            const history = turns.filter(t => t.mode === textMode || t.mode === webMode).slice(-5)
              .map(({ question, message }) => ({ question, message }));
            const result = await generateChat({ question, local, history, web, meter, signal,
              goals: { countries: goals?.countries ?? [], fields: goals?.fields ?? [], interests: goals?.researchInterests ?? [] },
              emit: delta => send({ delta }) });
            turn.message = result.message;
            turn.sources = result.sources;
          }
          if (!signal.aborted) send({ id: await store.append(id, turn), turn });
        } catch (error) {
          send({ error: error instanceof ChatError ? error.message : error instanceof UsageLimitError
            ? 'AI spending or pricing settings blocked this request. Try saved sources only.' : unavailable });
        } finally {
          if (!abort.signal.aborted) controller.close();
        }
      },
    });
    return new Response(stream, { headers: { ...headers, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' } });
  } catch { return fail(unavailable, 503); }
}

export { handle as GET, handle as POST, handle as DELETE };
