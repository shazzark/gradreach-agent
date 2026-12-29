import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('public landing directs visitors to registration and login without private data', async () => {
  const source = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.match(source, /Tell us your goal[\s\S]*Get matched[\s\S]*Track deadlines/);
  assert.match(source, /href="\/signup"/);
  assert.match(source, /href="\/login"/);
  assert.doesNotMatch(source, /from ['"][^'"]*(?:owner-data|mongo-storage|application\/|domain\/)/);
  assert.doesNotMatch(source, /getOwnerWorkspace|connectMongoStorage|MONGODB_URI/);
});
