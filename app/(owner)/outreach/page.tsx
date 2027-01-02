import { ManualDownload } from '../../../src/web/manual-download.tsx';
import { pendingManual } from '../../../src/web/manual-outreach.ts';
import { recordManualSend } from '../../../src/web/manual-outreach-actions.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import type { Metadata } from 'next';
import { queueApprovedDraftsAction, recordOutcomeAction, togglePauseAction } from '../../actions.ts';
import { getOwnerWorkspace, withOwnerData } from '../../../src/web/owner-data.ts';
import { ui } from '../../../src/web/ui-classes.ts';
import { getOutreachRuntimeStatus } from '../../../src/web/outreach-runtime-status.ts';

export const metadata: Metadata = { title: { absolute: 'GradReach | Outreach' } };

export default async function OutreachPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const [{ control, attempts, candidates }, heartbeat, query] = await Promise.all([
    getOwnerWorkspace(),
    withOwnerData((repositories) => repositories.schedulerHeartbeat.getSchedulerHeartbeat('outreach')),
    searchParams,
  ]);
  const deliveryRuntime = getOutreachRuntimeStatus({
    sendingEnabled: process.env.OUTREACH_SENDING_ENABLED === 'true',
    control,
    heartbeat,
  });
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return <main className="mx-auto min-w-0 max-w-6xl">
    <ResearchHeading title="Outreach"
      description="Plan follow-ups and track replies. Preparing a queue does not send messages or connect Gmail."
      action="Review drafts" href="/drafts"/>
    {query.state === 'manual' && <p className={ui.note} role="status">Manual send recorded. You can now track replies and follow-ups below.</p>}
    {deliveryRuntime.state === 'worker_down' ? <p className={`${ui.danger} mb-4`} role="alert"><strong>Worker is not running. Please start the scheduler process.</strong><br/>{deliveryRuntime.detail}</p> : null}
    {query.state === 'unavailable' ? <p className={ui.warning} role="status">Outreach control operation could not be completed. No sending was initiated by this website.</p> : query.state === 'saved' ? <p className={ui.note} role="status">Outreach queue settings updated.</p> : null}

    <dl className="grid grid-cols-2 gap-4 rounded-3xl bg-[#103e33] p-5 text-white sm:grid-cols-4 sm:p-7">
      {[
        ['Queued', attempts.filter(a => a.state === 'queued').length],
        ['Sent', attempts.filter(a => a.state === 'sent').length],
        ['Replied', attempts.filter(a => a.replyStatus === 'replied').length],
        ['Follow-ups due', attempts.filter(a => a.followUpStatus === 'due').length],
      ].map(([label, count]) => <div key={label}>
        <dt className="text-sm text-[#bfead9]">{label}</dt>
        <dd className="text-3xl font-semibold">{count}</dd>
      </div>)}
    </dl>
    <section className={`${ui.grid} ${ui.section}`}>
      <article className={`${ui.panel} flex min-w-0 flex-col`}><p className={ui.eyebrow}>Planning</p><h2 className="mb-1 mt-2 font-display text-2xl font-bold">{control.paused ? 'Planning is paused' : 'Planning is active'}</h2><p className="mb-5 text-sm text-muted">Timezone: {control.timeZone}<br/>Daily limit: {control.dailyLimit} (maximum 5)</p><form action={togglePauseAction} className="mt-auto"><button className={control.paused ? ui.primaryButton : ui.dangerButton} type="submit">{control.paused ? 'Resume queue planning' : 'Pause queue planning'}</button></form></article>
      <article className={ui.panel}><p className={ui.eyebrow}>Delivery safeguards</p><h2 className="mb-2 mt-2 font-display text-xl font-bold">{deliveryRuntime.label}</h2><p className="text-sm text-muted">{deliveryRuntime.detail}</p><p className="mb-0 rounded-xl bg-paper p-3 text-sm font-medium">Downloading a draft does not send it. Use your own mail app to send and confirm here.</p></article>
      <article className={`${ui.panel} flex min-w-0 flex-col`}><p className={ui.eyebrow}>Queue preparation</p><h2 className="mb-2 mt-2 font-display text-xl font-bold">Plan approved drafts</h2><p className="mb-5 text-sm text-muted">Uses existing individual approvals, duplicate checks, source checks, and the configured daily cap. Planning records eligible items without sending.</p><form action={queueApprovedDraftsAction} className="mt-auto"><button className={ui.secondaryButton} type="submit">Prepare eligible queue</button></form></article>
    </section>

    <section className={ui.section}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><p className={ui.eyebrow}>History</p><h2 className={`${ui.sectionTitle} mb-0 mt-1`}>Your outreach history</h2></div><span className={ui.tag}>{attempts.length} records</span></div>
      {attempts.length ? <div className={ui.list}>{attempts.map((attempt, index) => {
        const candidate = byId.get(attempt.candidateId);
        const pending = attempt.state === 'uncertain' && attempt.failureCode === pendingManual;
        const manual = 'manualConfirmation' in attempt && attempt.manualConfirmation === true;
        return <article className={`${ui.panel} min-w-0`} key={`${attempt.candidateId}-${attempt.scheduledFor}-${index}`}>
          <div className={ui.cardTopline}><div className="min-w-0"><p className={ui.eyebrow}>Professor name</p><h3 className="mb-0 mt-1 break-words font-display text-lg font-bold">{candidate?.professorName?.trim() || 'Not established'}</h3>{candidate?.name ? <p className="mb-0 mt-1 break-words text-sm text-muted"><strong>Saved page title:</strong> {candidate.name}</p> : null}</div><span className={`${ui.status} ${attempt.state === 'sent' ? 'bg-green-soft text-green-dark' : ''}`}>{pending ? 'Awaiting manual confirmation' : manual ? 'Sent manually' : attempt.state}</span></div>
          <dl className="mt-4 grid min-w-0 grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2"><div className="min-w-0"><dt className={ui.eyebrow}>Recipient</dt><dd className="mb-0 mt-1 break-all">{attempt.recipientEmail}</dd></div><div className="min-w-0"><dt className={ui.eyebrow}>Scheduled</dt><dd className="mb-0 mt-1 break-words">{attempt.scheduledFor}</dd></div>{attempt.sentAt ? <div><dt className={ui.eyebrow}>Sent at</dt><dd className="mb-0 mt-1 break-words">{attempt.sentAt}</dd></div> : null}{attempt.failureCode && !pending ? <div><dt className={ui.eyebrow}>Safe status</dt><dd className="mb-0 mt-1 break-words">{attempt.failureCode}</dd></div> : null}</dl>
          {attempt.state === 'queued' && !control.paused && <ManualDownload id={attempt.candidateId} scheduledFor={attempt.scheduledFor}/>}
          {pending && <form action={recordManualSend} className={ui.stack + ' mt-4'}>
            <input type="hidden" name="candidateId" value={attempt.candidateId}/><input type="hidden" name="scheduledFor" value={attempt.scheduledFor}/>
            <p>This draft was released for manual delivery. Check Sent in your mail app before confirming. Only confirm on the day of download ({control.timeZone}).</p>
            <label><input type="checkbox" name="confirmed" value="yes" required/> I sent this message myself today.</label>
            <button className={ui.primaryButton}>Record manual send</button>
          </form>}
          {attempt.state === 'sent' ? <form action={recordOutcomeAction} className={`${ui.formGrid} mt-5 border-t border-line pt-5`}><input type="hidden" name="candidateId" value={attempt.candidateId}/><label className={ui.formLabel}>Reply status<select className={ui.input} name="replyStatus" defaultValue={attempt.replyStatus ?? 'no-response'}><option value="replied">Replied</option><option value="no-response">No response</option><option value="declined">Declined</option></select></label><label className={ui.formLabel}>Follow-up status<select className={ui.input} name="followUpStatus" defaultValue={attempt.followUpStatus ?? 'not-planned'}><option value="not-planned">Not planned</option><option value="due">Due</option><option value="scheduled">Scheduled</option><option value="closed">Closed</option></select></label><label className={ui.formLabel}>Follow-up date and time<input className={ui.input} name="followUpScheduledFor" type="datetime-local" defaultValue={attempt.followUpScheduledFor?.slice(0, 16)} aria-describedby={`follow-up-help-${index}`}/><span id={`follow-up-help-${index}`} className={`${ui.muted} text-xs font-normal`}>Required when follow-up status is scheduled.</span></label><div className="flex items-end"><button className={ui.secondaryButton} type="submit">Save manual status</button></div></form> : null}
        </article>;
      })}</div> : <div className={`${ui.panel} ${ui.muted}`}>No messages to track yet. <a href="/drafts" className="font-semibold text-green underline">Review your drafts</a></div>}
    </section>
  </main>;
}
