import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveRunResultsUrl } from '../src/web/live-run-results-url.ts';

test('live progress links open the account-scoped results page', () => {
  assert.equal(liveRunResultsUrl({ kind: 'professor', id: 'run 1' }), '/discovery/runs/run%201');
  assert.equal(liveRunResultsUrl({ kind: 'opportunity', id: 'run 2' }), '/programs?state=discovered&run=run%202');
});
