import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOnboardingStep } from '../src/web/onboarding.ts';

test('onboarding resumes from saved profile and checklist state', () => {
  const initial = { profileIncomplete: true, hasTargets: false, opportunityCount: 0, progress: [] };
  assert.equal(nextOnboardingStep(initial)?.step.label, 'Complete your academic profile');
  assert.equal(nextOnboardingStep({ ...initial, profileIncomplete: false })?.step.label, 'Choose interests and countries');
  assert.equal(nextOnboardingStep({ ...initial, profileIncomplete: false, hasTargets: true })?.step.label, 'Start discovery');
  assert.equal(nextOnboardingStep({ ...initial, profileIncomplete: false, hasTargets: true, opportunityCount: 1 })?.step.label, 'Review and save an opportunity');
  assert.equal(nextOnboardingStep({ ...initial, profileIncomplete: false, hasTargets: true, opportunityCount: 1,
    progress: [{ saved: true, started: false }] })?.step.label, 'Start an application checklist');
  assert.equal(nextOnboardingStep({ ...initial, profileIncomplete: false, hasTargets: true, opportunityCount: 1,
    progress: [{ saved: true, started: true }] }), null);
});
