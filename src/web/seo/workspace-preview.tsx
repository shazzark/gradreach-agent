'use client';

import { useState } from 'react';
import { Campus } from './campus.tsx';

const examples = [
  ['Programs', 'MSc in Environmental Science', 'Look for programs that mention your interest in water quality.'],
  ['Funding', 'Tuition and scholarships', 'Compare the annual fee with your budget and check who qualifies for funding.'],
  ['Checklist', 'Prepare your documents', 'Check the university’s requirements before requesting your transcript.'],
] as const;

export function WorkspacePreview() {
  const [selection, select] = useState(0);
  const [, title, hint] = examples[selection]!;
  return <section aria-label="Example workspace" className="overflow-hidden rounded-[2rem] border border-[#164737]/15 bg-[#def2e5] text-[#12392f] shadow-[0_28px_60px_-28px_#12392f50]">
    <p className="px-6 pt-5 text-xs font-bold uppercase tracking-[0.13em]">Sample workspace</p>
    <Campus/>
    <div className="bg-[#fffef9] p-4 sm:p-6">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Preview a feature">
        {examples.map(([label], i) => <button key={label} type="button" aria-pressed={selection === i}
          onClick={() => select(i)} className="min-h-11 rounded-full px-2 text-xs font-semibold hover:bg-[#e8efe9] aria-pressed:bg-[#12392f] aria-pressed:text-white sm:px-5 sm:text-sm">{label}</button>)}
      </div>
      <div aria-live="polite" className="mt-4 min-h-28">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-[#445e51]">{hint}</p>
      </div>
    </div>
  </section>;
}
