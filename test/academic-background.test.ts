import assert from 'node:assert/strict';
import test from 'node:test';
import { readAcademicBackground, validateAcademicNumbers } from '../src/application/profile-preferences.ts';
import { parseApplicantProfile } from '../src/domain/applicant-profile.ts';

test('academic edits preserve absent fields on older forms and allow explicit clearing', () => {
  const form = new FormData();
  assert.equal(parseApplicantProfile({}).applicant.academicBackground, undefined);
  form.set('researchExperience', '  Lab project  ');
  form.set('publications', 'Poster A\nPaper B');
  form.set('residenceCountry', 'Japan');
  form.set('studyFormat', 'research');
  const academicBackground = readAcademicBackground(form);
  const saved = parseApplicantProfile({ applicant: { academicBackground } });
  assert.equal(saved.applicant.academicBackground?.researchExperience, 'Lab project');
  const edit = new FormData();
  edit.set('publications', '');
  assert.deepEqual(readAcademicBackground(edit, saved.applicant.academicBackground), { ...academicBackground, publications: '' });
});

test('reject invalid formats, duplicated fields and oversized academic notes without echoing their contents', () => {
  for (const academicBackground of [{ studyFormat: 'constructor' }, { studyFormat: 'private' },
    { publications: 'private'.repeat(300) }, { researchExperience: ['private'] }, { residenceCountry: 42 }]) {
    assert.throws(() => parseApplicantProfile({ applicant: { academicBackground } }),
      (error: unknown) => error instanceof Error && !error.message.includes('private'));
  }
  const form = new FormData();
  form.append('studyFormat', 'mixed');
  form.append('studyFormat', 'either');
  assert.throws(() => readAcademicBackground(form), /Duplicate/);
});

test('profile edits respect GPA scale and require currency even for zero tuition', () => {
  validateAcademicNumbers(4.5, 5, 0, 'USD');
  validateAcademicNumbers(3, null, null, '');
  assert.throws(() => validateAcademicNumbers(4.5, 4, null, ''), /GPA/);
  assert.throws(() => validateAcademicNumbers(0, 0, null, ''), /GPA/);
  assert.throws(() => validateAcademicNumbers(null, null, 0, ''), /currency/);
});
