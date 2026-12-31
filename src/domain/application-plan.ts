/** These are the applicant's records, never an assertion by an institution. */
export const applicationStages = {
  preparing: ['Preparing', 'Check remaining requirements'],
  submitted: ['Submitted', 'Confirm receipt in the official portal'],
  interview: ['Interview', 'Prepare for the interview'],
  waitlisted: ['Waitlisted', 'Confirm your place on the waitlist'],
  offer: ['Offer received', 'Check the reply deadline and offer conditions'],
  accepted: ['Offer accepted', 'Review enrolment instructions'],
  unsuccessful: ['Unsuccessful', 'Review feedback and other options'],
  withdrawn: ['Withdrawn', 'Keep your withdrawal confirmation'],
} as const;

export type ApplicationStage = keyof typeof applicationStages;
export interface ApplicationPlan {
  stage: ApplicationStage;
  target: string;
  nextStep: string;
  notes: string;
  revision: number;
}

export function planInput(value: unknown): ApplicationPlan {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid plan');
  const { stage, target, nextStep, notes, revision } = value as Record<string, unknown>;
  if (typeof stage !== 'string' || !Object.hasOwn(applicationStages, stage) ||
      typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER ||
      typeof target !== 'string' || (target !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(target) || target.startsWith('0000') ||
        !Number.isFinite(Date.parse(target)) || new Date(target).toISOString().slice(0, 10) !== target)) ||
      typeof nextStep !== 'string' || nextStep.length > 160 || /[\u0000-\u001f]/.test(nextStep) ||
      typeof notes !== 'string' || notes.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(notes)) {
    throw new Error('Invalid application details');
  }
  return { stage: stage as ApplicationStage, target, nextStep: nextStep.trim(), notes: notes.trim(), revision };
}

export function planReminder(plan: ApplicationPlan, today: string) {
  const [label, suggestion] = applicationStages[plan.stage];
  const when = plan.target < today ? 'Overdue' : plan.target === today ? 'Today' : 'Target';
  return { label, step: plan.nextStep || suggestion, date: plan.target ? when + ' · ' + plan.target : '' };
}
