import { pathToFileURL } from 'node:url';

export async function checkModels(env: NodeJS.ProcessEnv, request = fetch, log = console.log) {
  const searchKey = env.GEMINI_SEARCH_API_KEY?.trim();
  const searchModel = env.GEMINI_SEARCH_MODEL?.trim() || 'gemini-3.5-flash';
  const cache = new Map<string, Set<string>>();
  let valid = true;
  for (const [label, key, model] of [
    ['Discovery and web chat', searchKey, searchModel],
    ['Chat', env.LLM_PROVIDER_API_KEY?.trim() || searchKey, env.LLM_PROVIDER_MODEL?.trim() || searchModel],
  ] as const) {
    if (!key || !/^gemini-[a-z0-9.-]{1,93}$/.test(model)) {
      log(label + (key ? ' · Invalid model ID. Use the bare ID without models/.' : ' · Missing key.'));
      valid = false;
      continue;
    }
    if (!cache.has(key)) {
      const names = new Set<string>();
      let token = '';
      do {
        const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
        url.searchParams.set('pageSize', '1000');
        if (token) url.searchParams.set('pageToken', token);
        const response = await request(url, { headers: { 'x-goog-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(15000) });
        if (!response.ok) {
          log(label + ' · Model list failed with HTTP ' + response.status);
          valid = false;
          break;
        }
        const data = await response.json();
        for (const item of data.models ?? []) {
          if (/^models\/gemini-[a-z0-9.-]+$/.test(item.name) && item.supportedGenerationMethods?.includes('generateContent')) {
            names.add(item.name.slice(7));
          }
        }
        token = data.nextPageToken;
      } while (token);
      cache.set(key, names);
      if (names.size) log('generateContent IDs · ' + [...names].sort().join(', '));
    }
    const found = cache.get(key)?.has(model);
    log(label + ' · ' + model + (found ? ' listed' : ' unconfirmed'));
    if (!found) valid = false;
  }
  log('Listing does not verify generation, billing or Google Search grounding quota.');
  return valid;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkModels(process.env).then(ok => { if (!ok) process.exitCode = 1; }).catch(() => {
    console.error('Unable to read the model list. Check network access and retry.');
    process.exitCode = 1;
  });
}
