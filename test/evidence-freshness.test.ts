import assert from 'node:assert/strict';
import test from 'node:test';
import { canRefresh, needsRecheck } from '../src/domain/evidence-freshness.ts';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import { matchItem } from '../src/web/journey-model.ts';
import type { ProgramRecord } from '../src/domain/program-assessment.ts';

const source = { checkedAt: '2027-01-01T00:00:00Z', sourceUrl: 'https://example.edu/msc',
  verification: 'reviewed' as const, uncertainty: '', excerpt: 'Annual tuition: CAD 2000.' };
const program: ProgramRecord = { id: 'opportunity-' + 'a'.repeat(32), name: 'MSc', country: 'Canada',
  institution: 'Example', reviewStatus: 'approved', intake: '', sourceEvidence: source };
const now = new Date('2027-01-31T00:00:00Z');

test('30-day boundary pauses recommendations, including future and invalid check dates', () => {
  assert.equal(needsRecheck(program, new Date(now.getTime() - 1)), false);
  assert.equal(needsRecheck(program, now), true);
  const profile = createEmptyApplicantProfile();
  Object.assign(profile.applicant.target, { maxAnnualTuition: 2500, tuitionCurrency: 'CAD' });
  assert.deepEqual(matchItem(program, profile, now).priority.strengths, []);
  for (const checkedAt of ['invalid', '2028-01-01']) {
    const bad = { ...program, sourceEvidence: { ...source, checkedAt } };
    assert.ok(needsRecheck(bad, now));
    assert.ok(!canRefresh(bad, now));
  }
});

test('older supporting facts remain stale and curated or uncertain records cannot be replaced', () => {
  const curated = { ...program, sourceEvidence: { ...source, checkedAt: now.toISOString() },
    tuition: { amount: 2000, period: 'annual', currency: 'CAD', evidence: source } };
  assert.ok(needsRecheck(curated, now));
  assert.ok(canRefresh(program, now));
  assert.ok(!canRefresh({ ...curated, sourceEvidence: source }, now));
  assert.ok(!canRefresh({ ...program, reviewStatus: 'rejected' }, now));
  assert.ok(!canRefresh({ ...program, sourceEvidence: { ...source, uncertainty: 'Unverified web source.' } }, now));
});
