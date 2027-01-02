import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('entry pages show account links and the Google icon after the email form, with contextual verification only', async () => {
  const form = await readFile(new URL('../src/web/account-form.tsx', import.meta.url), 'utf8');
  const google = await readFile(new URL('../src/web/google-signin.tsx', import.meta.url), 'utf8');
  assert.match(form, /aria-label="Account access"/);
  assert.match(form, /<AccountForm kind=\{kind\}\/>\s*\{children\}/);
  assert.doesNotMatch(form, /href="\/verify-email"/);
  assert.match(form, /verification_required/);
  assert.match(form, /state.next === 'verify'/);
  assert.match(form, /'Hide password' : 'Show password'/);
  assert.doesNotMatch(google, /Continue with Google|>or use your email</);
  assert.match(google, /aria-label=\{label\} title=\{label\}/);
  assert.match(google, /error === 'Configuration'/);
});
