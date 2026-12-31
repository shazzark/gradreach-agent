const messages = {
  usage_limit: 'GradReach blocked this search because of a spending limit or missing pricing. Check your usage at /profile/usage.',
  billing: 'Google reported a billing problem. Ask the operator to check Gemini billing in Google AI Studio.',
  quota: 'Gemini reached a usage quota. Try again after it resets or ask the operator to check the project limits.',
  limited: 'Gemini reached a rate or quota limit. Wait before retrying. If it continues, check usage in Google AI Studio.',
  key: 'Gemini rejected the API key. The operator should check the search key and its restrictions.',
  access: 'Google denied access to Gemini. The operator should check API access and model permissions.',
  model: 'The configured Gemini model or endpoint was unavailable. Check the exact model ID and Google Search support in AI Studio.',
  request: 'Gemini rejected the request. Check the model ID and whether it supports Google Search.',
  timeout: 'Gemini did not respond in time. Try again later.',
  unavailable: 'Gemini search failed. Try again later.',
  no_sources: 'Gemini returned no usable sources for this search.',
  backup: 'Brave handled a backup search.',
  backup_failed: 'Brave backup also failed. Try again later.',
  backup_blocked: 'Brave backup could not run within the remaining search budget.',
  brave_failed: 'Brave search failed. Try again later.',
  brave_limited: 'Brave reached a rate or quota limit. Try again later.',
} as const;

export type SearchNotice = keyof typeof messages;
export interface SearchNotices { searchNotices?: SearchNotice[] }

export function safeNotices(values: unknown): SearchNotice[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((code): code is SearchNotice =>
    typeof code === 'string' && Object.hasOwn(messages, code)))];
}

export function recordNotice(run: SearchNotices, code: SearchNotice): void {
  run.searchNotices = safeNotices([...(run.searchNotices ?? []), code]);
}

export function searchGuidance(run: SearchNotices): string {
  return safeNotices(run.searchNotices).map(code => messages[code]).join(' ');
}
