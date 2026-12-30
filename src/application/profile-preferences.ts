import { type AcademicBackground, parseAcademicBackground } from '../domain/academic-background.ts';
import { OFFICIAL_HOSTS_BY_REGION } from '../config/official-host-allowlist.ts';

const countryNames = new Map(Object.keys(OFFICIAL_HOSTS_BY_REGION).map(name => [name.toLowerCase(), name]));

export function normalizeCountry(value: string): string {
  const trimmed = value.trim();
  return countryNames.get(trimmed.toLowerCase()) ?? trimmed;
}

export function readProfilePreferenceList(form: FormData, repeatedName: string, legacyName: string): string[] {
  const repeatedValues = form.getAll(repeatedName);
  if (repeatedValues.length) {
    if (!repeatedValues.every((value): value is string => typeof value === 'string')) throw new Error(`Invalid ${repeatedName} values`);
    const unique = new Map<string, string>();
    for (const value of repeatedValues) {
      const item = repeatedName === 'targetCountry' ? normalizeCountry(value) : value.trim();
      if (item && !unique.has(item.toLowerCase())) unique.set(item.toLowerCase(), item);
    }
    const values = [...unique.values()];
    if (!values.length) throw new Error(`At least one ${repeatedName} value is required`);
    return values;
  }
  const legacyValue = form.get(legacyName);
  if (typeof legacyValue !== 'string') throw new Error(`At least one ${legacyName} value is required`);
  const values = legacyValue.split(',').map((value) => value.trim()).filter(Boolean);
  if (!values.length) throw new Error(`At least one ${legacyName} value is required`);
  return values;
}

export function readAcademicBackground(form: FormData, previous?: AcademicBackground): AcademicBackground {
  function read(key: keyof AcademicBackground) {
    const values = form.getAll(key);
    if (values.length > 1) throw new Error('Duplicate academic field');
    return values.length ? values[0] : previous?.[key];
  }
  return parseAcademicBackground({
    residenceCountry: read('residenceCountry'), researchExperience: read('researchExperience'),
    publications: read('publications'), studyFormat: read('studyFormat'),
  });
}

// Validate new edits without preventing an older imported profile from loading.
export function validateAcademicNumbers(gpa: number | null, scale: number | null, tuition: number | null, currency: string) {
  if (scale !== null && (scale <= 0 || (gpa !== null && gpa > scale))) throw new Error('Invalid GPA scale');
  if (tuition !== null && !/^[a-z]{3}$/i.test(currency)) throw new Error('Invalid tuition currency');
}
