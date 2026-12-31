'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { applicationStages, planReminder, type ApplicationPlan } from '../domain/application-plan.ts';
import { saveApplicationPlan } from './journey-actions.ts';
import { ui } from './ui-classes.ts';

export function JourneyPlanner({ id, plan, today }: { id: string; plan: ApplicationPlan | undefined; today: string }) {
  const [pending, start] = useTransition();
  const [revision, setRevision] = useState(plan?.revision ?? 0);
  const [feedback, setFeedback] = useState('');
  const reminder = plan && planReminder(plan, today);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const details = { revision, stage: form.get('stage'), target: form.get('target'),
      nextStep: form.get('nextStep'), notes: form.get('notes') };
    setFeedback('');
    start(async () => {
      try {
        const outcome = await saveApplicationPlan(id, details);
        if (outcome === 'expired') return location.assign('/recovery/session-expired');
        if (outcome === 'saved') setRevision(revision + 1);
        if (outcome === 'conflict') setFeedback('This application changed elsewhere. Copy any unsaved edits and reload to see the latest version.');
        else setFeedback(outcome === 'saved' ? 'Application details saved.' : 'Could not save. Check your entries and try again.');
      } catch {
        setFeedback('Connection interrupted. Refresh to confirm your changes.');
      }
    });
  }

  return <section className="my-4 rounded-xl border border-line p-4">
    <div className={ui.cardTopline}>
      <h4 className="font-semibold">Your application plan</h4>
      {reminder?.date && <span className={ui.status}>{reminder.date}</span>}
    </div>
    <p className="my-2 text-sm text-muted">Record your progress here. Submit and confirm decisions directly with the provider.</p>
    <form onSubmit={submit} onChange={() => setFeedback('')}>
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className={ui.formLabel}>My status
          <select className={ui.input} defaultValue={plan?.stage ?? 'preparing'} name="stage">
            {Object.entries(applicationStages).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={ui.formLabel}>Personal target date
          <input className={ui.input} type="date" name="target" defaultValue={plan?.target ?? ''} max="9999-12-31"/>
        </label>
        <label className={ui.formLabel + ' sm:col-span-2'}>Next step
          <input className={ui.input} name="nextStep" maxLength={160} defaultValue={plan?.nextStep ?? ''}
            placeholder={reminder?.step ?? 'Request a reference'}/>
        </label>
        <label className={ui.formLabel + ' sm:col-span-2'}>Private notes
          <textarea className={ui.input} name="notes" rows={3} maxLength={2000} defaultValue={plan?.notes ?? ''}
            placeholder="Leave out passwords, payment details and identity numbers."/>
        </label>
        <button type="submit" className={ui.secondaryButton}>{pending ? 'Saving…' : 'Save application details'}</button>
      </fieldset>
      {feedback && <p role="status" className="mt-2 text-sm">{feedback}</p>}
    </form>
  </section>;
}
