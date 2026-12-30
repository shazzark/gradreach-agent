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
