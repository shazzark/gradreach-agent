import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion } from '../src/web/assistant.ts';
import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import type { ProgramRecord } from '../src/domain/program-assessment.ts';
import { labels, matchItem } from '../src/web/journey-model.ts';

// Independent question set for retrieval. Phase 15's workspace filter required every word.
test('held-out question retrieval improves over the literal feed filter with correct fact citations', async t => {
  const now = new Date('2028-03-10');
  const profile = createEmptyApplicantProfile();
  profile.applicant.degree.gpa = 3.6;
  profile.applicant.degree.gpaScale = 4;
  profile.applicant.englishEvidence = { ...profile.applicant.englishEvidence,
    testName: 'IELTS', testStatus: 'complete', score: '6.5' };
  const fact = (path: string, excerpt: string) => ({ sourceUrl: 'https://example.edu/' + path,
    excerpt, checkedAt: '2028-03-03', verification: 'reviewed' as const, uncertainty: '' });
  const page: ProgramRecord = {
    id: 'water', name: 'MSc Hydrology', institution: 'Water Institute', country: 'Spain', intake: '',
    sourceEvidence: fact('course', 'MSc Hydrology. Provide your portfolio.'), reviewStatus: 'approved',
    admissions: { minimumGpa: { value: 3, scale: 4 }, evidence: fact('grades', 'Minimum GPA: 3/4.') },
    english: { acceptedTests: [{ name: 'IELTS', minimumScore: 7 }], evidence: fact('language', 'Minimum IELTS score is 7.') },
    deadline: { date: '2028-04-25', evidence: fact('dates', 'Applications close 25 April 2028.') },
  };
  const workspace = { profiles: { async get() { return profile; } },
    opportunities: { async list() { return [page]; }, async get() { return page; } } };
  const item = matchItem(page, profile, now);
  const filterText = [item.name, item.institution, item.field, item.country, labels[item.kind], ...item.interests].join(' ').toLowerCase();
  const cases = [
    ['Is my IELTS sufficient?', 'language', 'below'],
    ['When do applications close?', 'dates', '2028-04-25'],
    ['How does my GPA compare?', 'grades', 'meets'],
    ['Which documents should I prepare?', 'course', 'Provide your portfolio.'],
  ] as const;
  let hits = 0;
  let baseline = 0;
  for (const [question, path, expected] of cases) {
    if (question.toLowerCase().replace(/[?]/g, '').split(' ').every(word => filterText.includes(word))) baseline++;
    const response = await answerQuestion(workspace, question, undefined, now);
    const result = response.answers[0];
    assert.deepEqual(result?.citations, [{ url: 'https://example.edu/' + path, date: '2028-03-03' }]);
    if (result.lines.join(' ').includes(expected)) hits++;
  }
  assert.equal(hits, cases.length);
  assert.ok(hits > baseline);
  t.diagnostic(JSON.stringify({ questions: cases.length, baseline, hits }));
});
