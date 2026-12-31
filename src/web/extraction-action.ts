'use server';

import { redirect } from 'next/navigation';
import { withOwnerData } from './owner-data.ts';
import { extractionSources } from './extraction-sources.ts';
import { crawlForExtraction } from '../application/structured-extraction.ts';
import { searchConfigured } from '../infrastructure/search-provider.ts';

export async function extractDiscovered(form: FormData) {
  let state = 'extraction';
  try {
    await withOwnerData(async repositories => {
      const store = repositories.extraction;
      if (!store || !searchConfigured()) throw new Error('Extraction unavailable');
      if (form.get('operation') === 'resume') return store.resume(crawlForExtraction);
      const urls = await extractionSources(repositories);
      if ((await store.latest())?.status === 'failed' || form.get('batch') !== JSON.stringify(urls)) {
        throw new Error('Refresh sources');
      }
      await store.run(urls, crawlForExtraction);
    });
  } catch {
    state = 'extraction-error';
  }
  redirect('/programs?state=' + state + '#extraction');
}
