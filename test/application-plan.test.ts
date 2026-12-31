import assert from 'node:assert/strict';
import test from 'node:test';
import { planInput, planReminder } from '../src/domain/application-plan.ts';
import { applicationHandoff, matchItem, tasks } from '../src/web/journey-model.ts';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';

const plan = { stage: 'submitted', target: '2028-02-29', nextStep: '  Request receipt ', notes: ' Example ', revision: 0 };

test('application records validate allowed stages, dates, revisions and private input bounds', () => {
  const validated = planInput({ ...plan, userId: 'discard' });
  assert.deepEqual(validated, { ...plan, notes: 'Example', nextStep: 'Request receipt' });
  for (const value of [{ stage: '__proto__' }, { stage: 'confirmed' }, { revision: 1.5 }, { revision: -1 },
    { target: '2027-02-29' }, { target: '2027-01-01T00:00:00Z' }, { notes: 'a'.repeat(2001) },
    { nextStep: {} }, { nextStep: 'a'.repeat(161) }, { notes: 'bad\0data' }]) {
    assert.throws(() => planInput({ ...plan, ...value }), /Invalid application details/);
  }
  assert.equal(planReminder(validated, '2028-03-01').date, 'Overdue · 2028-02-29');
  assert.equal(planReminder(validated, plan.target).step, 'Request receipt');
  assert.match(planReminder({ ...validated, nextStep: '' }, plan.target).step, /receipt/);
});

test('recording a submission suppresses preparation handoff without altering the opportunity', () => {
  const item = matchItem({ id: 'fixture', name: 'Sample', institution: 'Example', country: 'Canada', intake: '' }, createEmptyApplicantProfile());
  const checklist = { started: true, done: tasks.map(([task]) => task) };
  assert.ok(applicationHandoff(item, checklist, '2028-01-01'));
  assert.equal(applicationHandoff(item, { ...checklist, plan: planInput(plan) }, '2028-01-01'), null);
});
