import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import type { ProgramRecord } from '../src/domain/program-assessment.ts';
import { compareMatches, matchItem } from '../src/web/journey-model.ts';

const now = new Date('2027-02-01T12:00:00Z');
const evidence = { sourceUrl: 'https://example.edu/course', checkedAt: '2027-01-15', verification: 'reviewed' as const,
  excerpt: 'Robotics. Motion planning.', uncertainty: '' };
const base: ProgramRecord = { id: 'match', country: 'Canada', name: 'MSc Robotics', institution: 'Example',
  field: 'Robotics', reviewStatus: 'approved', sourceEvidence: evidence, intake: 'Fall 2027' };

function applicant() {
  const profile = createEmptyApplicantProfile();
  Object.assign(profile.applicant.target, { countries: ['Canada'], fields: ['Robotics'], researchInterests: ['robotics', 'motion planning'],
    intake: 'Fall 2027', maxAnnualTuition: 9000, tuitionCurrency: 'CAD' });
  Object.assign(profile.applicant.degree, { gpa: 3, gpaScale: 4 });
  return profile;
}

test('reviewed matches precede pending, gaps, mismatches, uncertain hosts and expired opportunities', () => {
  const profile = applicant();
  const options: ProgramRecord[] = [
    { ...base, id: 'expired', deadline: { date: '2027-01-01', evidence } },
    { ...base, id: 'uncertain', sourceEvidence: { ...evidence, uncertainty: 'Unverified web source.' } },
    { ...base, id: 'outside', country: 'Italy' },
    { ...base, id: 'gap', admissions: { minimumGpa: { value: 3.4, scale: 4 }, evidence } },
    { ...base, id: 'pending', reviewStatus: 'pending' },
    { ...base, id: 'one', sourceEvidence: { ...evidence, excerpt: 'Robotics.' } }, base,
  ];
  const rows = options.map(item => matchItem(item, profile, now)).sort(compareMatches);
  assert.deepEqual(rows.map(row => row.id), ['match', 'one', 'pending', 'gap', 'outside', 'uncertain', 'expired']);
  assert.match(rows[3]!.priority.gaps.join(), /grades/);
  assert.match(rows[6]!.priority.gaps.join(), /passed/);
  for (const index of [2, 5]) assert.deepEqual(rows[index]!.priority.strengths, []);
});

test('budget gaps update with profile changes and remain unknown for incompatible currencies', () => {
  const profile = applicant();
  const program = { ...base, sourceEvidence: { ...evidence, excerpt: 'Annual tuition: CAD 11000.' } };
  const compare = () => matchItem(program, profile, now).priority;
  assert.match(compare().gaps.join(), /CAD 2,000 before funding/);
  profile.applicant.target.maxAnnualTuition = 12000;
  assert.match(compare().strengths.join(), /Tuition fits/);
  profile.applicant.target.tuitionCurrency = 'EUR';
  assert.ok(compare().unknown.includes('annual tuition'));
  assert.deepEqual(compare().gaps, []);
});

test('scholarship comparison exposes the condition without copying private notes or residence', () => {
  const profile = applicant();
  profile.applicant.academicBackground = { researchExperience: 'sensitive', publications: 'private', residenceCountry: 'France', studyFormat: '' };
  const result = matchItem({ ...base, type: 'scholarship',
    sourceEvidence: { ...evidence, excerpt: 'Applicants must reside in Canada.' } }, profile, now);
  assert.match(result.priority.gaps.join(), /residence/);
  assert.doesNotMatch(JSON.stringify(result), /sensitive|private|France/);
  assert.ok(result.priority.unknown.includes('citizenship'));
});

test('future source checks cannot provide qualification claims and equal matches have stable order', () => {
  const profile = applicant();
  const row = matchItem(base, profile, new Date('2025-01-01'));
  assert.deepEqual(row.priority.strengths, []);
  assert.deepEqual(row.priority.gaps, []);
  assert.ok(compareMatches({ ...row, id: 'a' }, { ...row, id: 'b' }) < 0);
});
