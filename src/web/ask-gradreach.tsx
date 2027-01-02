'use client';

import Link from 'next/link';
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
  const [reply, setReply] = useState<AssistantReply>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  function reset(next?: Focus) {
    setScope(next);
    setQuestion('');
    setReply(undefined);
    setFailed(false);
    input.current?.focus();
  }

  async function ask(text: string) {
    if (busy || !text.trim()) return;
    setBusy(true);
    setQuestion(text);
    setReply(undefined);
    setFailed(false);
    try {
      setReply(await askGradReach(text.trim(), scope?.id));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <details className="mb-7 min-w-0 rounded-2xl border border-green/20 bg-white shadow-soft">
    <summary className="cursor-pointer rounded-2xl px-5 py-4 text-green-dark">
      <span className="font-display text-lg font-bold">Ask GradReach</span>
      <span className="mt-1 block text-sm text-muted sm:ml-3 sm:inline">Compare requirements, costs and deadlines</span>
    </summary>
    <div className="min-w-0 space-y-4 border-t border-line p-4 sm:p-5">
      <p className="text-sm text-muted">GradReach answers locally using your profile and reviewed records. Only a new Gemini web search uses your search budget.</p>
      <div className={ui.cardTopline}>
        <p className="min-w-0 break-words text-sm font-semibold" aria-live="polite">{scope ? 'Asking about ' + scope.name : 'All reviewed opportunities'}</p>
        {(scope || question || reply || failed) && <button type="button" disabled={busy} className="min-h-11 text-sm font-semibold text-green underline"
          onClick={() => reset()}>{scope ? 'Ask about all opportunities' : 'Clear question'}</button>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested questions">
        {prompts.map(([label, prompt]) => <button key={label} type="button" disabled={busy} title={prompt}
          className="min-h-11 rounded-full bg-green-soft px-3 text-sm font-semibold text-green-dark hover:bg-green hover:text-white disabled:opacity-60"
          onClick={() => ask(prompt)}>{label}</button>)}
      </div>
      <form className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={event => {
        event.preventDefault();
        void ask(question);
      }}>
        <input className={ui.input} ref={input} aria-label="Your question" placeholder="What documents do I need?"
          autoComplete="off" maxLength={300} required readOnly={busy} value={question}
          onChange={event => { setQuestion(event.target.value); setReply(undefined); setFailed(false); }}/>
        <button className={ui.primaryButton} disabled={busy || !question.trim()} type="submit">{busy ? 'Checking…' : 'Ask'}</button>
      </form>
      <p role="status" className={busy || reply ? ui.note : 'sr-only'}>{busy ? 'Checking reviewed sources…' : reply?.message}</p>
      {failed && <p className={ui.warning} role="alert">We couldn’t check your records. Please try again.</p>}
      {reply?.answers.map(answer => <article key={answer.id} className="min-w-0 space-y-3 rounded-2xl rounded-tl-none bg-paper p-4 text-sm [overflow-wrap:anywhere]">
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
          <Link className="py-3 font-semibold text-green underline" href={'/programs#program-' + encodeURIComponent(answer.id)}>Review evidence</Link>
          <button type="button" className={ui.secondaryButton} onClick={() => reset({ id: answer.id, name: answer.name })}>Ask a follow-up</button>
        </div>
      </article>)}
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-3 text-sm font-semibold text-green">
        <a className="underline" href="/discovery?settings=schedule#scheduled-research">Schedule research</a>
        <Link className="underline" href="/programs">Review opportunities</Link>
        <a className="underline" href="#find-online">Go to Gemini web search ↑</a>
      </div>
    </div>
  </details>;
}
