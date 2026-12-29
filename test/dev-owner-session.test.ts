import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('owner-data gateway does not synthesize a session from development environment variables', async () => {
  const [gateway, access] = await Promise.all([
    readFile(new URL('../src/web/owner-data.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/web/owner-access.ts', import.meta.url), 'utf8'),
  ]);
  assert.doesNotMatch(gateway + access, /GRADREACH_DEV_BYPASS_AUTH|dev-bypass@local\.invalid/);
  assert.match(gateway, /auth\(/);
});
