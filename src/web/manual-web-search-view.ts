export function manualSearchDisabledReason(input: {
  countries: string[]; verifiedCountries: string[]; providerConfigured: boolean;
  country: string; mode: string; active: boolean;
}): string {
  if (!input.countries.length) return 'Add a target country in your profile before searching.';
  if (!input.providerConfigured) return 'Web search is unavailable until a search provider is configured.';
  if (!input.country || !input.countries.includes(input.country)) return 'Select a country.';
  if (input.mode === 'allowlist' && !input.verifiedCountries.includes(input.country)) return 'This country has no reviewed official host. Choose open web or hybrid.';
  if (input.active) return 'A manual search is already running.';
  return '';
}
