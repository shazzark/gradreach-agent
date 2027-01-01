import type { JourneyItem } from '../infrastructure/mongo-storage.ts';

type Step = { label: string; detail: string; href: string; action: string };

// The guide derives completion from saved account data, so a browser restart cannot reset it.
export function nextOnboardingStep(input: {
  profileIncomplete: boolean;
  hasTargets: boolean;
  opportunityCount: number;
  progress: Pick<JourneyItem, 'saved' | 'started'>[];
}): { completed: number; step: Step } | null {
  const steps: Step[] = [
    { label: 'Complete your academic profile', detail: 'Add your qualifications and grading details so matches can show evidence gaps.', href: '/profile', action: 'Complete profile' },
    { label: 'Choose interests and countries', detail: 'Your study goals guide program and professor discovery.', href: '/profile#profile-2', action: 'Set study goals' },
    { label: 'Start discovery', detail: 'Search for programs and funding, or import a reviewed opportunity.', href: '/workspace#find-online', action: 'Start discovery' },
    { label: 'Review and save an opportunity', detail: 'Check the original source, dates and requirements, then keep a promising result in your shortlist.', href: '/workspace#matches', action: 'Review matches' },
    { label: 'Start an application checklist', detail: 'Track your preparation and confirm the official application route.', href: '/workspace?view=saved', action: 'Open saved opportunities' },
  ];
  const saved = input.progress.some(entry => entry.saved || entry.started);
  const started = input.progress.some(entry => entry.started);
  const completed = [!input.profileIncomplete, input.hasTargets, input.opportunityCount > 0, saved, started];
  const next = completed.findIndex(done => !done);
  return next < 0 ? null : { completed: next + 2, step: steps[next]! };
}
