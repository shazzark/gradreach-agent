import assert from 'node:assert/strict';
import test from 'node:test';
import { candidatesFromRun, discoveryTimestamp, runLeadStatus, runRecordIds } from '../src/web/discovery-run-detail.ts';
import type { DiscoveryRun } from '../src/application/automatic-discovery.ts';
import type { ProfessorCandidate } from '../src/domain/outreach-queue.ts';

const run: DiscoveryRun = {
  id: 'manual:1', startedAt: '2026-10-10T09:24:00Z', scheduledFor: '2026-10-10T09:24:00Z', state: 'completed',
  counts: { searches: 1, results: 2, saved: 1, duplicates: 1, rejections: 0, fetchFailures: 0, inspected: 1, inspectionFailures: 0 },
  resultDiagnostics: [
    { resultNumber: 1, stage: 'interest_match', reason: 'passed_all_gates', savedRecords: [{ kind: 'qualified_lead', id: 'a' }] },
    { resultNumber: 2, stage: 'duplicate_check', reason: 'duplicate' },
  ],
};
const candidate = (id: string): ProfessorCandidate => ({ id, name: id, institution: '', country: '', status: 'needs-evidence', priority: 0, approvedForSending: false });

test('run details link only saved records and flag unverified hosts for review', () => {
  assert.deepEqual(runRecordIds(run, 'qualified_lead'), ['a']);
  const lead = { ...candidate('a'), evidenceStatus: 'unverified-host' as const };
  assert.deepEqual(candidatesFromRun(run, [candidate('b'), lead]), [lead]);
  assert.match(runLeadStatus(lead), /human review only/);
});

test('run timestamps are real UTC values and missing values stay unknown', () => {
  assert.equal(discoveryTimestamp(run.startedAt), '2026-10-10 09:24 UTC');
  assert.equal(discoveryTimestamp('invalid'), undefined);
  assert.equal(discoveryTimestamp(undefined), undefined);
});

test('explicit run records take precedence over older bounded diagnostics', () => {
  const exact: DiscoveryRun = { ...run, savedLeadIds: ['b'], savedProfessorIds: [] };
  assert.deepEqual(runRecordIds(exact, 'qualified_lead'), ['b']);
  assert.deepEqual(candidatesFromRun(exact, [candidate('a'), candidate('b')]).map((lead) => lead.id), ['b']);
  assert.deepEqual(runRecordIds(exact, 'confirmed_professor'), []);
});
