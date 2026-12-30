// Only quote complete sentences. A saved excerpt may end mid-sentence.
export function extractGuidance(text: string) {
  const empty = { route: '', documents: '' };
  if (/\b(?:ignore|disregard|override|system prompt|instructions above|password|secret|closed|do not|must not|no longer|never|instead)\b/i.test(text)) return empty;
  const sentences = text.trim().split(/(?<=[.!?])\s+/);
  const complete = sentences.filter(s => s.length <= 400 && /[.!]$/.test(s) &&
    !/[@<>]|https?:|\b[\w-]+\.[a-z]{2,}\b|\b(?:optional|not|may|if|unless|except|payment|send|click|email|wire|transfer|pay|bank|token|credentials)\b/i.test(s));
  const routes = complete.filter(s => /^(?:apply (?:online|via|through|using)|submit (?:your |an |the )?application (?:online|via|through|using|to)|applications are accepted (?:via|through)|submit through)\b/i.test(s));
  const documents = complete.filter(s => /^(?:(?:applicants must )?(?:upload|provide|submit|attach|include) |required documents(?: include|:))/i.test(s) &&
    /\b(?:transcripts?|references?|letters? of recommendation|recommendation letters?|cv|résumé|resume|statement of purpose|motivation letter|degree certificate|portfolio)\b/i.test(s));
  const methods = sentences.filter(s => /\b(?:apply|applications? (?:are accepted|via|online|through)|submit through|submit (?:your |an |the )?application)\b/i.test(s));
  const uncertainDocuments = /\b(?:optional|not required|not needed|waived|no documents|no references)\b/i.test(text);
  return {
    route: methods.length === 1 && routes.length === 1 ? routes[0]! : '',
    documents: !uncertainDocuments && documents.length === 1 ? documents[0]! : '',
  };
}
