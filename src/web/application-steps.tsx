import type { applicationGuidance } from './application-guidance.ts';

type Guidance = ReturnType<typeof applicationGuidance>;

function Step({ label, fact }: { label: string; fact: Guidance['instructions'] }) {
  return <div className="mt-3">
    <dt className="font-semibold">{label}</dt>
    <dd className="break-words">{fact ? <>
      <blockquote className="my-1">{fact.text}</blockquote>
      <a href={fact.url} className="text-green underline" target="_blank" rel="noopener noreferrer">Check source ↗</a>
      {' · '}{fact.checked} · {fact.reviewed ? 'Reviewed source' : 'Needs review'}
    </> : 'Unclear from the saved evidence. Check the official page.'}</dd>
  </div>;
}

export function ApplicationSteps({ instructions, documents, quotedRoute }: Guidance) {
  return <details className="my-3 rounded-xl bg-paper p-4 text-sm">
    <summary className="cursor-pointer font-semibold text-green-dark">How to apply</summary>
    <dl>
      <Step label="Where to apply" fact={quotedRoute ? instructions : null}/>
      <Step label="Documents mentioned" fact={documents}/>
    </dl>
    <p className="mt-3 text-muted">Confirm the complete list and current deadline before submitting.</p>
  </details>;
}
