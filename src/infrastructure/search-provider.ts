import { useDeepSeek } from './deepseek.ts';
import { UsageLimitError, type UsageMeter } from './usage.ts';
import { BraveSearchProvider, type SearchOptions, type SearchPage, type SearchProvider } from './brave-search-provider.ts';
import { GeminiSearchError, GeminiSearchProvider } from './gemini-search-provider.ts';
import type { SearchNotice } from '../domain/search-notices.ts';
import { safeFailureRecord } from './sanitized-failure.ts';

export function searchConfigured(): boolean {
  return Boolean((useDeepSeek() ? process.env.SEARCH_PROVIDER_API_KEY : process.env.GEMINI_SEARCH_API_KEY)?.trim());
}

async function page(provider: SearchProvider, query: string, options: SearchOptions): Promise<SearchPage> {
  if (provider.searchPage) return provider.searchPage(query, options);
  return { results: await provider.search(query, options), moreResultsAvailable: false, paginationKnown: true };
}

function geminiIssue(error: unknown): SearchNotice {
  if (error instanceof UsageLimitError) return 'usage_limit';
  if (error instanceof GeminiSearchError) return error.issue;
  const { kind, statusCode } = safeFailureRecord(error);
  if (statusCode === 429 || kind === 'rate_limited') return 'limited';
  if (statusCode === 401) return 'key';
  if (statusCode === 403) return 'access';
  if (statusCode === 404 || kind === 'missing_configuration') return 'model';
  if (statusCode === 400 || kind === 'invalid_request') return 'request';
  if (kind === 'timeout') return 'timeout';
  return 'unavailable';
}

class SingleProvider implements SearchProvider {
  readonly providerName: string;
  private readonly provider: SearchProvider;

  constructor(provider: SearchProvider) {
    this.provider = provider;
    this.providerName = provider.providerName ?? 'unknown';
  }

  async search(query: string, options?: SearchOptions) {
    return (await this.searchPage(query, options)).results;
  }

  async searchPage(query: string, options: SearchOptions = {}) {
    try {
      return await page(this.provider, query, options);
    } catch (error) {
      options.onNotice?.(error instanceof UsageLimitError ? 'usage_limit' : this.providerName === 'gemini' ? geminiIssue(error)
        : safeFailureRecord(error).kind === 'rate_limited' ? 'brave_limited' : 'brave_failed');
      throw error;
    }
  }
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
    let result: SearchPage | undefined;
    let failure: unknown;
    try {
      result = await page(this.primary, query, options);
    } catch (error) {
      failure = error;
      options.onNotice?.(geminiIssue(error));
    }
    if (result?.results.some(item => !options.acceptsUrl || options.acceptsUrl(item.url))) return result;
    if (result) options.onNotice?.('no_sources');
    if (!await options.reserveFallback?.()) {
      options.onNotice?.('backup_blocked');
      if (result) return result;
      throw failure;
    }
    try {
      const backup = await page(this.backup, query, { ...options, singleAttempt: true });
      options.onNotice?.('backup');
      return backup;
    } catch (error) {
      options.onNotice?.(safeFailureRecord(error).kind === 'rate_limited' ? 'brave_limited' : 'backup_failed');
      throw error;
    }
  }
}

// Web and scheduled searches reserve one request per dispatch. No retries outside the meter.
class MeteredBraveSearch extends BraveSearchProvider {
  private readonly meter: UsageMeter;

  constructor(meter: UsageMeter) {
    super(process.env.SEARCH_PROVIDER_API_KEY?.trim());
    this.meter = meter;
  }

  override async searchPage(query: string, options: SearchOptions = {}): Promise<SearchPage> {
    return this.meter.measure('search', 'brave-search', async report => {
      const result = await super.searchPage(query, { ...options, singleAttempt: true });
      report({ promptTokenCount: 0, candidatesTokenCount: 0, groundingQueries: 1 });
      return result;
    });
  }
}

// Account searches never fall back to a second provider or use the drafting key.
export function createSearchProvider(usage?: UsageMeter): SearchProvider {
  const model = process.env.GEMINI_SEARCH_MODEL?.trim() || 'gemini-3.5-flash';
  // The scheduler can construct a provider when no search is due. Enforce the meter at dispatch.
  const meter: UsageMeter = usage ?? { async measure() { throw new Error('Usage tracking unavailable'); } };
  if (useDeepSeek()) return new SingleProvider(new MeteredBraveSearch(meter));
  return new SingleProvider(new GeminiSearchProvider(process.env.GEMINI_SEARCH_API_KEY?.trim() ?? '', model, fetch, meter));
}

export function createCliSearchProvider(): SearchProvider {
  const key = process.env.GEMINI_SEARCH_API_KEY?.trim();
  const brave = process.env.SEARCH_PROVIDER_API_KEY?.trim();
  if (useDeepSeek() || !key) return new SingleProvider(new BraveSearchProvider(brave));
  const model = process.env.GEMINI_SEARCH_MODEL?.trim() || 'gemini-2.5-flash';
  const primary = new GeminiSearchProvider(key, model);
  return brave ? new SearchWithBackup(primary, new BraveSearchProvider(brave)) : new SingleProvider(primary);
}
