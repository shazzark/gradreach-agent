import { baseline, evaluate, localGuidance } from '../application/application-evaluation.ts';
import { runPilot } from '../infrastructure/application-pilot.ts';

console.log('Baseline', evaluate(baseline()).scores);
console.log('Local guidance', evaluate(localGuidance()).scores);
if (process.argv.includes('--gemini')) {
  const result = await runPilot(process.env, 'private-data/application-pilot');
  console.log('Gemini', result);
  if (typeof result === 'string' || result.scores.unsupported) process.exitCode = 1;
}
