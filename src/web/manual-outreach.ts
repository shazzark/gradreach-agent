import { z } from 'zod';
import type { Db } from 'mongodb';
import { trustedEvidenceHost } from '../application/research-discovery.ts';
import { draftFingerprint } from '../application/outreach-review.ts';
import { validateOutreachDraft, type OutreachDraft } from '../application/outreach-draft.ts';
import { candidateReadinessIssue, getLocalDateKey, type ProfessorCandidate, type OutreachAttempt } from '../domain/outreach-queue.ts';
import { outreachAttemptId, type GradReachRepositories } from '../infrastructure/mongo-storage.ts';
import { workspaceCollection } from '../infrastructure/workspace-collection.ts';

export const pendingManual = 'manual-export-pending';
const encode = (s: string) => Buffer.from(s, 'utf8').toString('base64');

function message(draft: OutreachDraft) {
  if (!z.email().safeParse(draft.recipientEmail).success || draft.recipientEmail.length > 254 ||
    /[\x00-\x1f\x7f]/.test(draft.subject)) throw new Error('Invalid headers');
  const words = draft.subject.match(/.{1,10}/gsu)!.map(word => '=?UTF-8?B?' + encode(word) + '?=');
  return [
    'X-Unsent: 1', 'To: ' + draft.recipientEmail, 'Subject: ' + words.join('\r\n '),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    encode(draft.body.replace(/\r\n?|\n/g, '\r\n')).match(/.{1,76}/g)!.join('\r\n'), '',
  ].join('\r\n');
}

export function checkedMessage(candidate: ProfessorCandidate, attempt: OutreachAttempt, prior: OutreachAttempt[]) {
  if (candidateReadinessIssue(candidate) || candidate.discoveryReview?.decision === 'rejected' ||
      !candidate.approvedAt || !Number.isFinite(Date.parse(candidate.approvedAt)) ||
      !candidate.approvedDraftHash || candidate.id !== attempt.candidateId || !candidate.personalizedDraft) {
    throw new Error('Approval missing');
  }
  const draft: OutreachDraft = JSON.parse(candidate.personalizedDraft);
  if (validateOutreachDraft(draft, prior).length || draftFingerprint(draft) !== candidate.approvedDraftHash ||
    candidate.id !== draft.candidateId || draft.recipientEmail.toLowerCase() !== attempt.recipientEmail.trim().toLowerCase() ||
    candidate.officialEmail?.trim().toLowerCase() !== draft.recipientEmail.toLowerCase() ||
    draft.personalizationSourceUrl !== candidate.officialProfileUrl || candidate.emailSourceUrl !== candidate.officialContactUrl ||
    !candidate.fitSummary?.includes(draft.personalizationExcerpt) || !candidate.fitSummary.includes(draft.personalizationSourceUrl)) {
    throw new Error('Approval changed');
  }
  for (const [kind, source] of [['professor-profile', candidate.officialProfileUrl],
    ['program', candidate.programUrl], ['contact', candidate.emailSourceUrl]] as const) {
    if (!source || !trustedEvidenceHost(source) || !candidate.discoveryEvidence?.some(e =>
      e.kind === kind && e.sourceUrl === source && e.verification === 'reviewed' &&
      (kind !== 'professor-profile' || e.excerpt.includes(draft.personalizationExcerpt)))) throw new Error('Verify evidence');
  }
  return message(draft);
}

export async function handoff(repositories: GradReachRepositories, candidateId: string, scheduledFor: string, now = new Date()) {
  const { attempts, candidates, schedulerControl } = repositories;
  const [candidate, history, control] = await Promise.all([candidates.get(candidateId), attempts.listAll(), schedulerControl.get()]);
  const attempt = history.find(a => a.candidateId === candidateId && a.scheduledFor === scheduledFor);
  if (!control || control.paused || !candidate || attempt?.state !== 'queued' ||
    !(Date.parse(scheduledFor) <= now.getTime())) throw new Error('Queue unavailable');
  const eml = checkedMessage(candidate, attempt, history.filter(a => a !== attempt));
  const instant = now.toISOString();
  const claimed = await attempts.claimForDelivery(attempt, instant, 1);
  if (!claimed) throw new Error('Already claimed');
  if (!await schedulerControl.reserveDailySend(instant)) {
    await attempts.releaseClaim(claimed);
    throw new Error('Daily limit or pause');
  }
  // Return the file only after the row has left the delivery queue. Never assume it was sent.
  if (!await attempts.updateDelivery({ ...claimed, state: 'uncertain', failureCode: pendingManual })) {
    throw new Error('Could not save export');
  }
  return eml;
}

// Only this account's exported attempt can become manually sent. An interrupted provider send cannot.
export async function confirmHandoff(db: Db, userId: string, candidateId: string, scheduledFor: string, now = new Date()) {
  const attempts = workspaceCollection<{ _id: string; attempt: OutreachAttempt }>(db, 'outreach_attempts', userId);
  const key = outreachAttemptId(candidateId, scheduledFor);
  const filter = { _id: key, 'attempt.state': 'uncertain', 'attempt.failureCode': pendingManual };
  const row = await attempts.findOne(filter);
  const control = await workspaceCollection<{ _id: string; control: { timeZone: string } }>(db, 'outreach_control', userId).findOne({ _id: 'daily-scheduler' });
  if (!row || !control || !row.attempt.lastAttemptAt ||
    getLocalDateKey(row.attempt.lastAttemptAt, control.control.timeZone) !== getLocalDateKey(now.toISOString(), control.control.timeZone)) {
    return false;
  }
  const result = await attempts.updateOne(filter, {
    $set: { 'attempt.state': 'sent', 'attempt.sentAt': now.toISOString(), 'attempt.manualConfirmation': true, updatedAt: now },
    $unset: { 'attempt.failureCode': '' },
  });
  return result.modifiedCount === 1;
}
