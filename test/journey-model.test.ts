import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import { matchItem } from '../src/web/journey-model.ts';

const record = {
  id: 'msc', name: 'MSc Robotics', country: 'Canada', institution: 'Example University', intake: '',
  field: 'Robotics',
  sourceEvidence: { sourceUrl: 'https://example.edu/program?tracking=private', checkedAt: '2026-11-20T00:00:00Z',
    verification: 'unreviewed' as const, excerpt: 'Students study robot motion planning.', uncertainty: '' },
};

test('match feed recomputes fit from current preferences and separates interest from eligibility', () => {
  const profile = createEmptyApplicantProfile();
  const target = profile.applicant.target;
  target.countries = ['Canada'];
  target.fields = ['Robotics'];
  target.researchInterests = ['motion planning'];
  const item = matchItem(record, profile);
  assert.equal(item.rank, 0);
  assert.match(item.reason, /motion planning.*eligibility separately/);
  assert.equal(item.source, 'https://example.edu/program');
  target.researchInterests = ['genomics'];
  assert.equal(matchItem(record, profile).rank, 1);
  target.countries = ['Japan'];
  assert.equal(matchItem(record, profile).rank, 4);
});

test('application instructions preserve source dates and review state, unsafe URLs stay hidden', () => {
  const profile = createEmptyApplicantProfile();
  const instructions = { summary: 'Submit through the central portal.', evidence: record.sourceEvidence };
  const program = { ...record, applicationInstructions: instructions };
  assert.deepEqual(matchItem(program, profile).instructions, {
    text: instructions.summary, url: 'https://example.edu/program', checked: '2026-11-20', reviewed: false,
  });
  assert.equal(matchItem({ ...program, applicationInstructions: { ...instructions,
    evidence: { ...instructions.evidence, sourceUrl: 'javascript:void(0)' } } }, profile).instructions, null);
});
