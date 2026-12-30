export function manualSearchDisabledReason(input: {
  countries: string[]; fields: string[]; researchInterests: string[];
  providerConfigured: boolean; country: string; active: boolean;
}): string {
  if (input.active) return 'A professor search is already running.';
  if (!input.countries.length) return 'Add a target country to your profile to start searching.';
  if (![...input.fields, ...input.researchInterests].some(item => item.trim())) {
    return 'Add a field or research interest to your profile to start searching.';
  }
  if (!input.country || !input.countries.includes(input.country)) return 'Select a country from your profile.';
  if (!input.providerConfigured) return 'Gemini search is unavailable. The site operator needs to configure the search key.';
  return '';
}
