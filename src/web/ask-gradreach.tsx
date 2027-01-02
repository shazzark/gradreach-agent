'use client';

import { useRef, useState } from 'react';
import { StudioIcon } from './studio-icon.tsx';
import type { ChatTurn as Turn } from '../infrastructure/chat-store.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';
import { ui } from './ui-classes.ts';

const prompts = [
  ['GPA', 'Which programs match my GPA?'],
  ['Scholarships', 'Which scholarships can I apply for?'],
  ['Deadlines', 'What deadlines are coming up?'],
  ['Tuition', 'Which programs fit my tuition budget?'],
  ['Documents', 'What documents do I need?'],
  ['Qualifications', 'What qualifications am I missing?'],
] as const;

type Focus = { id: string; name: string };
type Thread = { id: string; title: string };
type Event = { error: string } | { delta: string } | { id: string; turn: Turn };

const json = { 'Content-Type': 'application/json' };
const retry = 'Couldn’t reach your chat. Check your connection and try again.';

async function request(path = '', init?: RequestInit) {
  const res = await fetch('/api/chat' + path, { cache: 'no-store', signal: AbortSignal.timeout(90000), ...init });
  if (res.status === 401) {
    location.assign('/recovery/session-expired');
    throw new Error();
  }
  return res;
}

// Neither UTF-8 characters nor JSON lines necessarily align with HTTP chunks.
async function* events(response: Response): AsyncGenerator<Event> {
  if (!response.body) throw new Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + value).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
    }
    if (rest.trim()) yield JSON.parse(rest);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function Reply({ turn, busy, focus }: { turn: Turn; busy: boolean; focus: (next: Focus) => void }) {
  return <div className="space-y-3 pt-5 text-sm [overflow-wrap:anywhere]">
    <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-tr-none bg-green px-4 py-3 text-white">{turn.question}</p>
    <p className={ui.eyebrow}>{turn.mode === 'web' ? 'Gemini · Web search' : turn.mode === 'gemini' ? 'Gemini' : 'Local · Reviewed sources'}</p>
    <p className="whitespace-pre-wrap">{turn.message}</p>
    {turn.sources.length > 0 && <section className="space-y-2 rounded-2xl bg-paper p-4">
      <h3 className="font-bold">Web sources</h3>
      <p className="text-xs text-muted">Check details directly with each institution before applying.</p>
      {turn.sources.map(({ url, title }, index) => {
        const href = safeOfficialSourceUrl(url);
        return href && <a key={index} className="block text-green underline" href={href} target="_blank" rel="noopener noreferrer">
          {title} · {new URL(href).hostname} ↗
        </a>;
      })}
    </section>}
    {!turn.answers.length && <div className="flex flex-wrap gap-4 font-semibold text-green underline">
      <a href="/profile">Check profile</a>
      <a href="/programs">Review sources</a>
      <a href="/workspace#find-online">Find programs</a>
      <a href="/discovery">Find professors</a>
    </div>}
    {turn.answers.map(answer => <article key={answer.id} className="space-y-3 rounded-2xl rounded-tl-none bg-paper p-4">
      <h3 className="font-display text-base font-bold">{answer.name}</h3>
      <ul className="list-disc space-y-1 pl-5">{answer.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {answer.citations.map(({ url, date }, i) => {
          const href = safeOfficialSourceUrl(url);
          return href && <a key={i} className="text-green underline" href={href} target="_blank" rel="noopener noreferrer">
            {new URL(href).hostname} · checked {date.slice(0, 10)} ↗
          </a>;
        })}
      </div>
      <div className={ui.cardTopline}>
        <a className="py-3 font-semibold text-green underline" href={'/programs#program-' + encodeURIComponent(answer.id)}>Review evidence</a>
        <button type="button" className={ui.secondaryButton} disabled={busy} onClick={() => focus({ id: answer.id, name: answer.name })}>Ask a follow-up</button>
      </div>
    </article>)}
  </div>;
}

export function AskGradReach() {
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [scope, setScope] = useState<Focus>();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [id, setId] = useState<string>();
  const [options, setOptions] = useState<{ configured: boolean; webConfigured: boolean }>();
  const [mode, setMode] = useState<Turn['mode']>('local');
  const gemini = mode !== 'local';
  const web = mode === 'web';
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState<Pick<Turn, 'question' | 'message'>>();
  const [error, setError] = useState('');

  function focus(next?: Focus) {
    setScope(next);
    requestAnimationFrame(() => {
      if (panel.current?.open) input.current?.focus({ preventScroll: true });
    });
  }

  function showLast() {
    requestAnimationFrame(() => log.current?.lastElementChild?.scrollIntoView({ block: 'start' }));
  }

  function openChat(key?: string, rows: Turn[] = []) {
    setId(key);
    setTurns(rows);
    setHistory(false);
    setConfirm(false);
    if (web) setMode(options?.configured ? 'gemini' : 'local');
    setQuestion('');
    setError('');
    focus();
    showLast();
  }

  async function load(key?: string) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const response = await request(key ? '?id=' + encodeURIComponent(key) : '');
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (key) openChat(key, data.turns);
      else {
        setThreads(data.threads);
        setOptions({ configured: data.configured, webConfigured: data.webConfigured });
        if (!options) setMode(data.configured ? 'gemini' : 'local');
        else if ((web && !data.webConfigured) || (mode === 'gemini' && !data.configured)) setMode('local');
      }
    } catch {
      setError(retry);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const response = await request('', { method: 'DELETE', headers: json, body: JSON.stringify({ id }) });
      if (!response.ok) throw new Error();
      setThreads(previous => previous.filter(row => row.id !== id));
      openChat();
    } catch {
      setError('Couldn’t confirm deletion. Reopen history to check.');
    } finally {
      setBusy(false);
    }
  }

  async function ask(value: string) {
    const text = value.trim();
    if (busy || !text || !options) return;
    setBusy(true);
    setError('');
    setConfirm(false);
    setDraft({ question: text, message: '' });
    setQuestion('');
    showLast();
    try {
      const response = await request('', {
        method: 'POST', headers: json,
        body: JSON.stringify({ id, question: text, programId: scope?.id, web, gemini }),
      });
      for await (const event of events(response)) {
        if ('error' in event) {
          setError(event.error);
          setQuestion(text);
          return;
        }
        if ('turn' in event) {
          setTurns(previous => [...previous, event.turn]);
          setId(event.id);
          showLast();
          return;
        }
        setDraft(previous => previous && { ...previous, message: previous.message + event.delta });
      }
      throw new Error();
    } catch {
      setQuestion(text);
      setError('Connection interrupted. Check chat history before retrying.');
    } finally {
      setBusy(false);
      setDraft(undefined);
      focus(scope);
    }
  }

  const locked = busy || !options;
  const control = 'min-h-10 rounded-full px-3 text-xs font-semibold hover:bg-paper aria-pressed:bg-green-soft aria-pressed:text-green-dark';
  return <>
    <button className="studio-ask" aria-label="Ask GradReach" aria-haspopup="dialog" onClick={() => {
      panel.current?.showModal();
      if (!options) void load();
      input.current?.focus();
    }}>
      <StudioIcon name="chat"/> <span>Ask<span className="hidden xl:inline"> GradReach</span></span>
    </button>
    <dialog ref={panel} aria-label="Ask GradReach" className="studio-dialog">
      <header className="flex items-center gap-3 bg-[#123f35] px-5 py-3 text-white">
        <StudioIcon name="chat"/>
        <h2 className="mr-auto text-lg font-semibold">Ask GradReach</h2>
        <button aria-label="Close chat" className="grid size-11 place-items-center rounded-full bg-white/10" onClick={() => panel.current?.close()}><StudioIcon name="close"/></button>
      </header>
      <div className="flex flex-wrap items-center gap-1 border-b border-line p-2">
        <button className={control} disabled={busy} onClick={() => openChat()}>New chat</button>
        <button className={control} aria-expanded={history} disabled={busy} onClick={() => {
          if (!history) void load();
          setConfirm(false);
          setHistory(!history);
        }}>{history ? 'Back to chat' : 'History'}</button>
        {id && !history && <button disabled={busy} className={control + ' ml-auto text-red'} onClick={() => setConfirm(!confirm)}>Delete chat</button>}
      </div>
      {confirm && <div className="bg-red-soft p-3 text-sm">
        <p>Delete this entire conversation permanently?</p>
        <button disabled={busy} className={control + ' text-red'} onClick={remove}>Confirm deletion</button>
        <button disabled={busy} className={control} onClick={() => setConfirm(false)}>Cancel</button>
      </div>}
      {error && <p className={ui.warning} role="alert">{error}
        {!options && <button className="ml-2 underline" onClick={() => load()}>Retry</button>}
      </p>}
      {history ? <section className="grow space-y-2 overflow-y-auto p-5">
        <h3 className="text-xl font-semibold">Previous chats</h3>
        {busy ? <p>Loading…</p> : !threads.length ? <p>Your first question will start a saved chat.</p> :
          threads.map(thread => <button key={thread.id} className="block min-h-11 w-full rounded-xl bg-paper p-3 text-left text-sm hover:underline [overflow-wrap:anywhere]" onClick={() => load(thread.id)}>{thread.title}</button>)}
      </section> : <>
        <div className="min-h-0 grow overflow-y-auto p-5">
          <h3 className="text-2xl font-semibold tracking-tight">What would you like to check?</h3>
          <p className="my-3 text-sm text-muted">Chats are saved to your account. Leave out passwords and personal documents.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
            {prompts.map(([label, prompt]) => <button key={label} disabled={locked} title={prompt}
              className="min-h-11 rounded-full bg-green-soft px-4 text-sm font-semibold text-green-dark hover:underline"
              onClick={() => ask(prompt)}>{label}</button>)}
          </div>
          <div ref={log}>
            {turns.map((turn,index) => <Reply key={index} turn={turn} busy={busy} focus={focus}/>)}
            {draft && <div className="mt-5 space-y-3 text-sm [overflow-wrap:anywhere]">
              <p className="ml-auto w-fit max-w-[88%] rounded-2xl bg-green px-4 py-3 text-white">{draft.question}</p>
              <p className="whitespace-pre-wrap">{draft.message}</p>
            </div>}
          </div>
        </div>
        <form className="grid gap-2 border-t border-line p-4" onSubmit={event => {
          event.preventDefault();
          void ask(question);
        }}>
          <p role="status" className={draft && !draft.message ? ui.note : 'sr-only'}>{busy ? 'Checking reviewed sources…' : turns.at(-1)?.message}</p>
          {scope && <button type="button" disabled={busy} className="truncate text-left text-sm font-semibold" onClick={() => focus()}>× {scope.name} · Clear focus</button>}
          {(options?.configured || options?.webConfigured) && <div className="flex flex-wrap gap-1" role="group" aria-label="Answer sources">
            <button className={control} disabled={busy} type="button" aria-pressed={!gemini} onClick={() => setMode('local')}>Local</button>
            {options.configured && <button className={control} disabled={busy} type="button" aria-pressed={gemini && !web} onClick={() => setMode('gemini')}>Gemini</button>}
            {options.webConfigured && <button className={control} disabled={busy} type="button" aria-pressed={web} onClick={() => setMode('web')}>Gemini + Web</button>}
          </div>}
          <p className="text-xs text-muted">{!options ? 'Checking chat availability…' :
            gemini ? 'Gemini receives your question, recent Gemini turns, study goals and reviewed excerpts. ' + (web ? 'Uses your search budget.' : 'Web search is off.') :
            'Local answers use your profile and reviewed opportunities only.'}</p>
          <div className="flex gap-2">
            <input className={ui.input} ref={input} aria-label="Your question" placeholder="Ask about your matches…" autoComplete="off" maxLength={300} required readOnly={locked} value={question} onChange={e => setQuestion(e.target.value)}/>
            <button aria-label="Send question" className={ui.primaryButton} disabled={locked || !question.trim()}><StudioIcon name="/outreach"/></button>
          </div>
        </form>
      </>}
    </dialog>
  </>;
}
