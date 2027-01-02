'use client';

import { StudioIcon } from './studio-icon.tsx';
import { useRef, useState } from 'react';
import { askGradReach } from './assistant-action.ts';
import type { AssistantReply } from './assistant.ts';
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

export function AskGradReach() {
  const input = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<Focus>();
  const [question, setQuestion] = useState('');
  const panel = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState<Array<{ text: string; reply: AssistantReply }>>([]);
  const [busy, setBusy] = useState(false);

  function reset(next?: Focus) {
    setScope(next);
    setQuestion('');
    input.current?.focus();
  }

  async function ask(value: string) {
    const text = value.trim();
    if (busy || !text) return;
    setBusy(true);
    setQuestion('');
    const reply = await askGradReach(text, scope?.id).catch(() => ({
      message: 'Couldn’t load your records. Check your connection and try again.', answers: [],
    }));
    setTurns(previous => [...previous.slice(-9), { text, reply }]);
    setBusy(false);
    requestAnimationFrame(() => {
      log.current?.lastElementChild?.scrollIntoView({ block: 'start' });
      if (panel.current?.open) input.current?.focus({ preventScroll: true });
    });
  }

  return <>
    <button className="studio-ask" aria-label="Ask GradReach" aria-haspopup="dialog" onClick={() => {
      panel.current?.showModal();
      input.current?.focus();
    }}>
      <StudioIcon name="chat"/> <span>Ask<span className="hidden xl:inline"> GradReach</span></span>
    </button>
    <dialog ref={panel} aria-label="Ask GradReach" className="studio-dialog">
      <header className="flex items-center gap-3 bg-[#123f35] p-5 text-white">
        <StudioIcon name="chat"/>
        <h2 className="mr-auto text-lg font-semibold">Ask GradReach</h2>
        <button aria-label="Close chat" className="grid size-11 place-items-center rounded-full bg-white/10" onClick={() => panel.current?.close()}><StudioIcon name="close"/></button>
      </header>
      <div className="min-h-0 grow overflow-y-auto p-5">
        <h3 className="text-2xl font-semibold tracking-tight">What would you like to check?</h3>
        <p className="my-3 text-sm text-muted">I use your profile and reviewed opportunities. For new results, <a href="/workspace#find-online" className="underline">search the web</a>.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
          {prompts.map(([label, prompt]) => <button key={label} disabled={busy} title={prompt}
            className="min-h-11 rounded-full bg-green-soft px-4 text-sm font-semibold text-green-dark hover:underline"
            onClick={() => ask(prompt)}>{label}</button>)}
        </div>
        <div ref={log}>
          {turns.map((turn,index) => <div key={index} className="space-y-3 pt-5 text-sm [overflow-wrap:anywhere]">
            <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-tr-none bg-green px-4 py-3 text-white">{turn.text}</p>
            <p>{turn.reply.message}</p>
            {!turn.reply.answers.length && <div className="flex flex-wrap gap-4 text-sm font-semibold text-green underline">
              <a href="/profile">Check profile</a>
              <a href="/programs">Review sources</a>
            </div>}
            {turn.reply.answers.map(answer => <article key={answer.id} className="min-w-0 space-y-3 rounded-2xl rounded-tl-none bg-paper p-4 text-sm [overflow-wrap:anywhere]">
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
                <button type="button" className={ui.secondaryButton} disabled={busy} onClick={() => reset({ id: answer.id, name: answer.name })}>Ask a follow-up</button>
              </div>
            </article>)}
          </div>)}
        </div>
      </div>
      <form className="grid gap-2 border-t border-line p-4" onSubmit={event => {
        event.preventDefault();
        void ask(question);
      }}>
        <p role="status" className={busy ? ui.note : 'sr-only'}>{busy ? 'Checking reviewed sources…' : turns.at(-1)?.reply.message}</p>
        {scope && <button type="button" disabled={busy} className="truncate text-left text-sm font-semibold" onClick={() => reset()}>× {scope.name} · Clear focus</button>}
        <div className="flex gap-2">
          <input className={ui.input} ref={input} aria-label="Your question" placeholder="Ask about your matches…" autoComplete="off" maxLength={300} required readOnly={busy} value={question} onChange={e => setQuestion(e.target.value)}/>
          <button aria-label="Send question" className={ui.primaryButton} disabled={busy || !question.trim()}><StudioIcon name="/outreach"/></button>
        </div>
        {turns.length > 0 && <button type="button" className="min-h-10 text-sm text-muted underline" disabled={busy} onClick={() => { setTurns([]); reset(); }}>Clear chat</button>}
      </form>
    </dialog>
  </>;
}
