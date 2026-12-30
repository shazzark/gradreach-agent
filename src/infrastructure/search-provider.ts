import { BraveSearchProvider, type SearchOptions, type SearchPage, type SearchProvider } from './brave-search-provider.ts';
import { GeminiSearchProvider } from './gemini-search-provider.ts';
import { SanitizedIntegrationError } from './sanitized-failure.ts';

export function searchConfigured(): boolean {
  return Boolean(process.env.GEMINI_SEARCH_API_KEY?.trim() || process.env.SEARCH_PROVIDER_API_KEY?.trim());
}

async function page(provider: SearchProvider, query: string, options: SearchOptions): Promise<SearchPage> {
  if (provider.searchPage) return provider.searchPage(query, options);
  return { results: await provider.search(query, options), moreResultsAvailable: false, paginationKnown: true };
}

export class SearchWithBackup implements SearchProvider {
  readonly primary: SearchProvider;
  readonly backup: SearchProvider;

  constructor(primary: SearchProvider, backup: SearchProvider) {
    this.primary = primary;
    this.backup = backup;
  }

  async search(query: string, options?: SearchOptions) {
    return (await this.searchPage(query, options)).results;
  }

  async searchPage(query: string, options: SearchOptions = {}): Promise<SearchPage> {
    let result: SearchPage;
    try {
      result = await page(this.primary, query, options);
    } catch (error) {
      if (!await options.reserveFallback?.()) throw error;
      return page(this.backup, query, { ...options, singleAttempt: true });
    }
    if (result.results.some(item => !options.acceptsUrl || options.acceptsUrl(item.url))) return result;
    if (!await options.reserveFallback?.()) return result;
    return page(this.backup, query, { ...options, singleAttempt: true });
  }
}

export function createSearchProvider(): SearchProvider {
  const key = process.env.GEMINI_SEARCH_API_KEY?.trim();
  const brave = process.env.SEARCH_PROVIDER_API_KEY?.trim();
  if (!key) return new BraveSearchProvider(brave);
  const model = process.env.GEMINI_SEARCH_MODEL?.trim() || 'gemini-2.5-flash';
  if (!/^gemini-[a-z0-9.-]+$/.test(model)) throw new SanitizedIntegrationError('invalid_request');
  const primary = new GeminiSearchProvider(key, model);
  return brave ? new SearchWithBackup(primary, new BraveSearchProvider(brave)) : primary;
}
