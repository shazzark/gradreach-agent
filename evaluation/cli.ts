import { readFile, stat } from 'node:fs/promises';
import { inputs, version } from './cases.ts';
import { runLocal } from './run.ts';
import { score } from './score.ts';

async function main(args: string[]) {
  if (args.length === 1 && args[0] === '--inputs') {
    console.log(JSON.stringify({ version, inputs }, null, 2));
    return;
  }
  if (args.length && (args[0] !== '--compare' || args.length < 2)) throw new Error();
  const local = score(await runLocal());
  const candidates = [];
  for (const path of args.slice(1)) {
    const file = await stat(path);
    if (!file.isFile() || file.size > 256000) throw new Error();
    const candidate = score(JSON.parse(await readFile(path, 'utf8')));
    candidates.push({ ...candidate, correctDelta: candidate.correct - local.correct });
  }
  console.log(JSON.stringify({ local, candidates, training: 'deferred' }, null, 2));
}
main(process.argv.slice(2)).catch(() => {
  console.error('Evaluation failed. Check the arguments and candidate format in docs/phase-17-evaluation.md.');
  process.exitCode = 1;
});
