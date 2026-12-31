import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion } from '../src/web/assistant.ts';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import type { ProgramRecord } from '../src/domain/program-assessment.ts';

const now = new Date('2027-01-10T10:00:00Z');
const source = { checkedAt: '2027-01-01', verification: 'reviewed' as const, uncertainty: '',
  sourceUrl: 'https://example.edu/course?private=yes',
  excerpt: 'Minimum GPA: 3.2/4. Annual tuition: EUR 6000. Upload your transcript. Apply online through the portal.' };
const course: ProgramRecord = {
  type: 'msc_program', id: 'course', name: 'MSc Design', country: 'Canada', institution: 'Design School',
  intake: '2027', sourceEvidence: source, reviewStatus: 'approved',
  deadline: { date: '2027-02-01', evidence: { ...source, sourceUrl: 'https://example.edu/dates', checkedAt: '2027-01-02' } },
};
function fixture(records = [course]) {
  const profile = createEmptyApplicantProfile();
  profile.applicant.email = 'private@example.invalid';
  profile.applicant.degree.gpa = 3.4;
  profile.applicant.degree.gpaScale = 4;
  profile.applicant.target.maxAnnualTuition = 5000;
  profile.applicant.target.tuitionCurrency = 'EUR';
  return { profiles: { async get() { return profile; } },
    opportunities: { async list() { return records; }, async get(id: string) { return records.find(row => row.id === id); } } };
}

test('answers cite the relevant dated source and never include profile email or URL query data', async () => {
  for (const [prompt, expected] of [
    ['Will my CGPA work?', /Grades · Met/],
    ['Can I afford the fees?', /exceeds/],
    ['What paperwork is required?', /Upload your transcript/],
    ['What qualifications am I missing?', /English · Unknown/],
  ] as const) {
    const response = await answerQuestion(fixture(), prompt, undefined, now);
    assert.match(response.answers[0]!.lines.join(' '), expected);
    assert.equal(response.answers[0]?.citations[0]?.url, 'https://example.edu/course');
    assert.equal(response.answers[0]?.citations[0]?.date, '2027-01-01');
    assert.doesNotMatch(JSON.stringify(response), /private/);
  }
});

test('deadline follow-ups check the current date, use their own source and stay scoped', async () => {
  const other = { ...course, id: 'other', name: 'MSc Data', deadline: { ...course.deadline!, date: '2027-01-03' } };
  const data = fixture([other, course]);
  const reply = await answerQuestion(data, 'Upcoming deadlines?', undefined, now);
  assert.deepEqual(reply.answers.map(row => row.id), ['course']);
  assert.deepEqual(reply.answers[0]?.citations, [{ url: 'https://example.edu/dates', date: '2027-01-02' }]);
  assert.match((await answerQuestion(data, 'Deadline?', 'other', now)).answers[0]!.lines[0]!, /passed/);
  assert.deepEqual((await answerQuestion(data, 'GPA?', 'foreign', now)).answers, []);
});

test('unreviewed, rejected, uncertain, stale or unsafe evidence never answers a question', async () => {
  for (const edit of [{ reviewStatus: 'pending' }, { reviewStatus: 'rejected' },
    ...[{ uncertainty: 'Unverified web source.' }, { verification: 'unreviewed' }, { sourceUrl: 'javascript:void(0)' },
      { checkedAt: '2025-12-11' }].map(change => ({ sourceEvidence: { ...source, ...change } }))] as Partial<ProgramRecord>[]) {
    assert.deepEqual((await answerQuestion(fixture([{ ...course, ...edit }]), 'Grades?', undefined, now)).answers, []);
  }
});

test('scholarships are separated from MSc programs and full funding is never inferred', async () => {
  const data = fixture([course, { ...course, type: 'scholarship', id: 'grant', name: 'Design Award' }]);
  assert.deepEqual((await answerQuestion(data, 'Which scholarships can I apply for?', undefined, now)).answers.map(row => row.id), ['grant']);
  for (const prompt of ['Fully funded MSc?', 'Send an email', 'GPA'.repeat(120)]) {
    assert.deepEqual((await answerQuestion(data, prompt, undefined, now)).answers, []);
  }
});

test('country-specific requests do not substitute other countries', async () => {
  assert.equal((await answerQuestion(fixture(), 'Which programs match my GPA in Canada?', undefined, now)).answers.length, 1);
  assert.equal((await answerQuestion(fixture(), 'Which programs match my GPA in Brazil?', undefined, now)).answers.length, 0);
});

test('MSc award requests require reviewed degree-specific evidence and exclude negative wording', async () => {
  const awards = ['Bursary for MSc students.', 'No MSc scholarships.', 'PhD scholarships.', 'General student aid.']
    .map((excerpt, i): ProgramRecord => ({ ...course, id: 'aid-' + i, type: 'scholarship',
      sourceEvidence: { ...source, excerpt } }));
  const workspace = fixture([course, ...awards]);
  for (const question of ['Which MSc scholarships match?', 'Any MSc bursary?']) {
    const reply = await answerQuestion(workspace, question, undefined, now);
    assert.deepEqual(reply.answers.map(a => a.id), ['aid-0']);
  }
  const programs = await answerQuestion(workspace, 'Which MSc programs match?', undefined, now);
  assert.deepEqual(programs.answers.map(a => a.id), ['course']);
});
