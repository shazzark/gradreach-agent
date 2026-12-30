import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_WORKSPACE_PATH, isPublicWebsitePath, safeWorkspaceReturnPath } from '../src/web/owner-access.ts';
import { safeOfficialSourceUrl } from '../src/web/safe-source-url.ts';

test('only public account and Auth.js paths are accessible without a session', () => {
  for (const path of ['/', '/login', '/signup', '/verify-email', '/forgot-password', '/reset-password', '/icon.svg', '/apple-icon', '/manifest.webmanifest', '/api/health', '/api/account/login', '/api/auth/callback/credentials']) {
    assert.equal(isPublicWebsitePath(path), true, path);
  }
  for (const path of ['/workspace', '/leads', '/api/private-data', '/login/private', '/api/authentication', '/api/account/logout']) {
    assert.equal(isPublicWebsitePath(path), false, path);
  }
});

test('sign-in return paths stay local and reject auth endpoints and external redirects', () => {
  assert.equal(safeWorkspaceReturnPath('/programs?state=review'), '/programs?state=review');
  for (const path of ['https://attacker.example/steal', '//attacker.example/steal', 'javascript:alert(1)', '/sign-in?callbackUrl=/leads', '/api/auth/signin']) {
    assert.equal(safeWorkspaceReturnPath(path), DEFAULT_WORKSPACE_PATH, path);
  }
});

test('source links remove query credentials and reject unsafe URL schemes', () => {
  assert.equal(safeOfficialSourceUrl('https://university.example/profile?token=private#bio'), 'https://university.example/profile');
  assert.equal(safeOfficialSourceUrl('https://user:password@university.example/profile'), undefined);
  assert.equal(safeOfficialSourceUrl('javascript:alert(1)'), undefined);
});

test('login returns to same-origin private destinations and excludes unrelated or malformed targets', () => {
  const origin = 'https://gradreach.example';
  assert.equal(safeWorkspaceReturnPath(origin + '/workspace?view=saved', origin), '/workspace?view=saved');
  assert.equal(safeWorkspaceReturnPath(origin + '/discovery/runs/example', origin), '/discovery/runs/example');
  for (const value of ['https://gradreach.example.evil.example/programs', '/recovery/error', '/api/health',
    '/workspace/..//attacker.example', '//gradreach.example/programs', '/workspace\\evil', 'javascript:alert(1)']) {
    assert.equal(safeWorkspaceReturnPath(value, origin), '/workspace');
  }
});
