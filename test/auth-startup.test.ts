import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('website scripts use standard Next entry points', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
  assert.match(manifest.scripts.dev ?? '', /next dev/);
  assert.match(manifest.scripts.start ?? '', /next start/);
});
