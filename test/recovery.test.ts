import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isPublicWebsitePath } from '../src/web/owner-access.ts';
import { loginFailure } from '../src/web/recovery.ts';

// Node strips TS but needs JSX transformed to exercise the actual boundaries.
register('data:text/javascript,' + encodeURIComponent(`
  import { readFile } from 'node:fs/promises';
  import ts from '${import.meta.resolve('typescript')}';
  export function resolve(specifier, context, next) {
    if (specifier === 'next/navigation') specifier += '.js';
    return next(specifier, context);
  }
  export async function load(url, context, next) {
    if (!url.endsWith('.tsx')) return next(url, context);
    const source = await readFile(new URL(url), 'utf8');
    const compilerOptions = { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, { compilerOptions }).outputText };
  }
`));
const { RecoveryPanel } = await import('../src/web/recovery-panel.tsx');

test('404 offers Home, Sign in and Back', async () => {
  const { default: Missing } = await import('../app/not-found.tsx');
  const html = renderToStaticMarkup(createElement(Missing));
  assert.match(html, /404.*href="\/".*Home.*href="\/login".*Sign in.*Back/);
});

test('restricted pages and expired sessions offer sign-in, workspace and back', () => {
  for (const state of ['unauthorized', 'forbidden', 'session-expired'] as const) {
    assert.ok(isPublicWebsitePath('/recovery/' + state));
    assert.match(renderToStaticMarkup(createElement(RecoveryPanel, { state })), /Sign in.*Workspace.*Back/);
  }
  assert.equal(isPublicWebsitePath('/recovery/constructor'), false);
  assert.equal(isPublicWebsitePath('/recovery/forbidden/private'), false);
});

test('error boundary offers retry and only shows a decimal support reference', async () => {
  const { default: Boundary } = await import('../app/error.tsx');
  const render = (digest: string) => renderToStaticMarkup(createElement(Boundary, {
    error: Object.assign(new Error('private message'), { digest }), retry() {},
  }));
  assert.match(render('12345'), /500.*support.*12345.*Try again/);
  assert.doesNotMatch(render('private digest'), /private|Support reference/);
});

test('rate limits, service interruptions and connectivity failures give safe guidance', () => {
  assert.equal(loginFailure(401), undefined);
  assert.equal(loginFailure(403), 'forbidden');
  for (const [status, state, message] of [
    [429, 'rate-limited', /Wait a few minutes/],
    [503, 'unavailable', /contact support/],
    [0, 'offline', /Reconnect/],
  ] as const) {
    assert.equal(loginFailure(status), state);
    const html = renderToStaticMarkup(createElement(RecoveryPanel, { state }));
    assert.match(html, message);
    assert.match(html, /Try again/);
  }
});

test('standalone recovery retries the workspace by default or login for failed sign-in', async () => {
  const { default: Recovery } = await import('../app/recovery/[state]/page.tsx');
  for (const [from, target] of [['login', '/login'], ['https://external.example', '/workspace']] as const) {
    const element = await Recovery({ params: Promise.resolve({ state: 'offline' }), searchParams: Promise.resolve({ from }) });
    assert.ok(renderToStaticMarkup(element).includes('href="' + target + '">Try again</a>'));
  }
});

test('profile controls submit pending values and guide hostless countries to open-web search', async () => {
  const { ResearchPreferencesEditor } = await import('../src/web/research-preferences-editor.tsx');
  const html = renderToStaticMarkup(createElement(ResearchPreferencesEditor, { countries: ['Holy See'], interests: [] }));
  assert.match(html, /GradReach searches the web/);
  assert.doesNotMatch(html, /allowlist|hybrid/i);
  assert.equal(html.match(/name="targetCountry"/g)?.length, 2);
  assert.match(html, /name="researchInterest"/);
});
