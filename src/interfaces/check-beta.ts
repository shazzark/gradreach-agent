import { useDeepSeek, completeDeepSeek, deepSeekModel } from '../infrastructure/deepseek.ts';
import { BraveSearchProvider } from '../infrastructure/brave-search-provider.ts';
import { safeFailureRecord } from '../infrastructure/sanitized-failure.ts';
import { usagePolicy } from '../infrastructure/usage.ts';

async function check(label:string, run:()=>Promise<boolean>) {
  try {
    if (await run()) return console.log(label, 'passed');
    console.error(label,'unexpected or empty result');
  } catch (error) {
    const failure = safeFailureRecord(error);
    console.error(label, failure.kind, failure.statusCode ?? '');
  }
  process.exitCode = 1;
}

async function main() {
  if (!useDeepSeek()) throw new Error();
  const model = deepSeekModel();
  const policy = usagePolicy(process.env.GRADREACH_USAGE_POLICY);
  const ai = !!process.env.DEEPSEEK_API_KEY?.trim() && /^deepseek-[a-z0-9.-]{1,90}$/.test(model);
  const web = !!process.env.SEARCH_PROVIDER_API_KEY?.trim();
  console.log('DeepSeek configured:', ai, 'Brave configured:', web);
  if (!ai || !web) process.exitCode = 1;
  if (policy && policy.model !== model) throw new Error();
  if (!process.argv.includes('--live')) return;
  if (policy) {
    console.error('Usage policy active. Test through the metered workspace.');
    process.exitCode = 1;
    return;
  }
  if (ai) await check('DeepSeek', async () => {
    const result = await completeDeepSeek('Return JSON with a single field ok set to true.', {json:true,maxTokens:128});
    return JSON.parse(result.text)?.ok === true;
  });
  if (web) await check('Brave', async () => {
    const results = await new BraveSearchProvider().search('University of Helsinki site:helsinki.fi', {count:3,singleAttempt:true});
    return results.some(row=>/^https:\/\/(?:[\w-]+\.)*helsinki\.fi\//i.test(row.url));
  });
}

main().catch(()=>{
  console.error('Check provider selection and usage policy model.');
  process.exitCode = 1;
});
