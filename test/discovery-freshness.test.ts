import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiscoveryRun } from '../src/application/automatic-discovery.ts';
import { discoveryFreshness, formatDiscoveryTimestamp, matchesDiscoveryFreshness, savedIdsForRun } from '../src/web/discovery-freshness.ts';

function run(id: string, startedAt: string, savedLeadIds: string[], savedProfessorIds: string[] = []): DiscoveryRun {
  return {
    id, startedAt, scheduledFor: startedAt, state: 'completed', runKind: 'country', savedLeadIds, savedProfessorIds,
    counts: { searches: 1, results: 1, saved: 1, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 },
  };
}

test('new search records use persisted run timestamps and filter by last run or seven days', () => {
  const runs = [run('old', '2026-01-01T08:12:00Z', ['older']), run('recent', '2026-01-09T09:15:00Z', ['recent'], ['professor']), run('last', '2026-01-10T10:30:00Z', ['last'])];
  const freshness = discoveryFreshness(runs, 'lead', Date.parse('2026-01-11T00:00:00Z'));
  assert.equal(formatDiscoveryTimestamp(freshness.timestamps.get('last')!), '2026-01-10 10:30 UTC');
  assert.equal(freshness.timestamps.has('older'), false);
  assert.equal(matchesDiscoveryFreshness('last', 'last', freshness), true);
  assert.equal(matchesDiscoveryFreshness('recent', 'last', freshness), false);
  assert.equal(matchesDiscoveryFreshness('recent', 'week', freshness), true);
  assert.equal(matchesDiscoveryFreshness('older', 'week', freshness), false);
  assert.equal(matchesDiscoveryFreshness('older', 'all', freshness), true);
  assert.equal(discoveryFreshness(runs, 'professor', Date.parse('2026-01-11T00:00:00Z')).timestamps.get('professor'), '2026-01-09T09:15:00Z');
  assert.equal(formatDiscoveryTimestamp('invalid'), undefined);
});

test('legacy lead diagnostics can identify saved records without labelling updated professors new', () => {
  const legacy = run('legacy', '2026-01-09T09:15:00Z', []);
  delete legacy.savedLeadIds;
  delete legacy.savedProfessorIds;
  legacy.resultDiagnostics = [{ resultNumber: 1, stage: 'result_validation', reason: 'passed_all_gates', savedRecords: [
    { kind: 'qualified_lead', id: 'lead' }, { kind: 'confirmed_professor', id: 'possibly-updated' },
  ] }];
  assert.deepEqual(savedIdsForRun(legacy, 'lead'), ['lead']);
  assert.deepEqual(savedIdsForRun(legacy, 'professor'), []);
});

test('last sweep includes newly saved records from all of its country runs', () => {
  const batch = { ...run('batch', '2026-01-10T10:30:00Z', []), runKind: 'batch' as const };
  const first = { ...run('first', '2026-01-10T10:30:01Z', ['one']), slotId: 'batch' };
  const second = { ...run('second', '2026-01-10T10:31:00Z', ['two']), slotId: 'batch' };
  const state = discoveryFreshness([batch, first, second], 'lead', Date.parse('2026-01-11T00:00:00Z'));
  assert.deepEqual([...state.lastIds].sort(), ['one', 'two']);
});
