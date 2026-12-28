import type { DiscoveryRun } from '../application/automatic-discovery.ts';
import type { ProfessorCandidate } from '../domain/outreach-queue.ts';

export function runRecordIds(run: DiscoveryRun, kind: 'qualified_lead' | 'confirmed_professor'): string[] {
  const saved = kind === 'qualified_lead' ? run.savedLeadIds : run.savedProfessorIds;
  if (saved) return [...new Set(saved)];
  return [...new Set((run.resultDiagnostics ?? []).flatMap((item) =>
    (item.savedRecords ?? []).filter((record) => record.kind === kind).map((record) => record.id),
  ))];
}

export function candidatesFromRun(run: DiscoveryRun, candidates: ProfessorCandidate[]): ProfessorCandidate[] {
  const ids = new Set(runRecordIds(run, 'qualified_lead'));
  return candidates.filter((candidate) => ids.has(candidate.id));
}

export function runLeadStatus(candidate: ProfessorCandidate): string {
  if (candidate.evidenceStatus === 'unverified-host') return 'Unverified host · human review only';
  if (candidate.discoveryReview?.decision === 'rejected') return 'Rejected';
  if (candidate.discoveryReview?.decision === 'accepted') return 'Accepted for review';
  return 'Needs human review';
}

export function discoveryTimestamp(value: string | undefined): string | undefined {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}
