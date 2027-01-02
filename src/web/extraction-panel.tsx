import { withOwnerData } from './owner-data.ts';
import { extractionConfigured, useDeepSeek } from '../infrastructure/deepseek.ts';
import { extractDiscovered } from './extraction-action.ts';
import { extractionSources } from './extraction-sources.ts';
import { ExtractionRefresh } from './extraction-refresh.tsx';
import { ui } from './ui-classes.ts';

export async function ExtractionPanel({ state }: { state: string | undefined }) {
  const snapshot = await withOwnerData(async r => {
    if (!r.extraction) return null;
    const [job, records, urls] = await Promise.all([r.extraction.latest(), r.extraction.records(), extractionSources(r)]);
    return { job, records, urls };
  }).catch(() => null);
  if (!snapshot) return <p className={ui.warning}>Source details are unavailable. Reload Programs to retry.</p>;
  const { job, records, urls } = snapshot;
  const running = job?.status === 'running';
  const resume = job?.status === 'failed';
  return <details id="extraction" className={ui.section} open={running || resume || state === 'extraction' || state === 'extraction-error' || state === 'extraction-limit'}>
    <summary className={ui.sectionTitle + ' cursor-pointer'}>Extract program, professor and scholarship details {running && '· running'}</summary>
    <p>Send public page excerpts to {useDeepSeek() ? 'DeepSeek' : 'Gemini'} for review. Each page may use up to two model calls and incur charges. Check all details against the original source.</p>
    {state === 'extraction-limit' && <p className={ui.warning} role="status">Extraction paused because of a spending limit or missing pricing. <a className="underline" href="/profile/usage">Check your usage</a> before resuming.</p>}
    {state === 'extraction-error' && <p className={ui.warning}>Extraction could not finish. Check provider access and quota, then reload before retrying.</p>}
    {job && <p role="status">Last batch · {job.status} · {job.progress}/{job.urls.length} pages processed · {job.skipped} skipped</p>}
    <form action={extractDiscovered}>
      <ExtractionRefresh running={running}/>
      {!running && (resume || urls.length > 0) && <>
        <input type="hidden" name="batch" value={JSON.stringify(urls)}/>
        <button disabled={!extractionConfigured()} className={ui.primaryButton} name="operation" value={resume ? 'resume' : 'start'}>
          {resume ? 'Resume interrupted batch' : 'Extract from ' + urls.length + ' new page(s)'}</button>
        {!extractionConfigured() && <p>AI provider credentials are required.</p>}
      </>}
    </form>
    {!running && !resume && !urls.length && <p>Run a new program or professor search to add sources.</p>}
    {records.map(page => {
      const entities = [...page.programs, ...page.professors, ...page.scholarships];
      const first = entities[0];
      if (!first) return null;
      return <details key={first.sourceUrl} className="my-3 break-words rounded-xl border border-line p-4">
        <summary className="cursor-pointer">{entities.map(e => 'programName' in e ? e.programName : 'name' in e ? e.name : e.title).join(' · ')}</summary>
        <a className="underline" href={first.sourceUrl} target="_blank" rel="noreferrer">Check source ↗</a> · {first.fetchedAt.slice(0, 10)} · Unreviewed
        <pre className="whitespace-pre-wrap break-all text-sm">{JSON.stringify(page, null, 2)}</pre>
      </details>;
    })}
  </details>;
}
