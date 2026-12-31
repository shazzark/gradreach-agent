import { z } from 'zod';
import { isSafeOpenWebUrl } from '../application/open-web-safety.ts';

const label = z.string().trim().min(1).max(500);
const id = label.max(100);
const list = z.array(label).max(50);
const url = z.string().max(2048).refine(isSafeOpenWebUrl, 'Expected a public HTTPS URL');
const meta = { id, sourceUrl: url, fetchedAt: z.iso.datetime(), lastVerifiedAt: z.iso.datetime() };
const money = z.strictObject({ amount: z.number().nonnegative(), currency: z.string().regex(/^[A-Z]{3}$/) });
export const MScProgram = z.strictObject({
  ...meta, university: label, programName: label, country: label, degreeType: label,
  tuitionFees: money.extend({ perYear: z.boolean() }).nullable(), applicationFees: money.nullable(),
  minimumGpa: z.number().min(0).max(100).nullable(), acceptedDegreeClassifications: list,
  englishRequirements: z.array(z.strictObject({ test: label, score: z.number().nonnegative() })).max(20),
  scholarshipIds: z.array(id).max(20), applicationDeadline: z.iso.date().nullable(), intake: list,
  requiredDocuments: list, applicationPortalUrl: url.nullable(), researchAreas: list,
  fundingAvailable: z.boolean().nullable(), howToApply: label.nullable(),
  eligibilityStatus: z.enum(['meets', 'needs_verification', 'does_not_meet']),
});
export const Professor = z.strictObject({
  ...meta, name: label, title: label, institution: label, department: label,
  email: z.email().nullable(), profileUrl: url.nullable(), researchAreas: list,
  acceptingStudents: z.boolean().nullable(), publications: list, programIds: z.array(id).max(20),
});
export const Scholarship = z.strictObject({
  ...meta, title: label, provider: label, deadline: z.iso.date().nullable(), amount: money.nullable(),
  eligibility: list, fields: list, countries: list, degreeLevels: list, programIds: z.array(id).max(20),
});
export type MScProgram = z.infer<typeof MScProgram>;
export type Professor = z.infer<typeof Professor>;
export type Scholarship = z.infer<typeof Scholarship>;

export const PageRecords = z.strictObject({
  programs: z.array(MScProgram).max(20), professors: z.array(Professor).max(20),
  scholarships: z.array(Scholarship).max(20),
}).refine(({ programs, professors, scholarships }) => {
  const all = [...programs, ...professors, ...scholarships];
  return new Set(all.map(x => x.id)).size === all.length &&
    programs.every(p => p.eligibilityStatus === 'needs_verification' &&
      p.scholarshipIds.every(id => scholarships.some(s => s.id === id && s.programIds.includes(p.id)))) &&
    professors.every(p => p.programIds.every(id => programs.some(m => m.id === id))) &&
    scholarships.every(s => s.programIds.every(id => programs.some(m => m.id === id && m.scholarshipIds.includes(s.id))));
}, 'Use unique IDs and reciprocal, resolved scholarship links. Eligibility requires verification.');
export type PageRecords = z.infer<typeof PageRecords>;
