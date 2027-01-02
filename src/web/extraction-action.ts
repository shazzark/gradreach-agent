'use server';

import { UsageLimitError } from '../infrastructure/usage.ts';
import { redirect } from 'next/navigation';
import { withOwnerData } from './owner-data.ts';
import { extractionSources } from './extraction-sources.ts';
import { crawlForExtraction, createExtractionGenerator } from '../application/structured-extraction.ts';
import { extractionConfigured } from '../infrastructure/deepseek.ts';

export async function extractDiscovered(form: FormData) {
  let state = 'extraction';
  try {
    await withOwnerData(async repositories => {
      const store = repositories.extraction;
      if (!store || !repositories.usage || !extractionConfigured()) throw new Error('Extraction unavailable');
      const generate = createExtractionGenerator(repositories.usage);
      const processPage = (url: string) => crawlForExtraction(url, generate);
      if (form.get('operation') === 'resume') return store.resume(processPage);
      const urls = await extractionSources(repositories);
      if ((await store.latest())?.status === 'failed' || form.get('batch') !== JSON.stringify(urls)) {
        throw new Error('Refresh sources');
      }
      await store.run(urls, processPage);
    });
  } catch (error) {
    state = error instanceof UsageLimitError ? 'extraction-limit' : 'extraction-error';
  }
  redirect('/programs?state=' + state + '#extraction');
}
