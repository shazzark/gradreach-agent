'use server';

import { redirect } from 'next/navigation';
import { trustedEvidenceHost } from '../application/research-discovery.ts';
import { requireOwner, withOwnerData } from './owner-data.ts';
import { webRepositories } from './web-repositories.ts';
import { confirmHandoff, handoff } from './manual-outreach.ts';

export async function downloadDraft(id: string, scheduledFor: string) {
  if (typeof id !== 'string' || !id || id.length > 200 || typeof scheduledFor !== 'string' || scheduledFor.length > 40) return null;
  try {
    return await withOwnerData(repositories => handoff(repositories, id, scheduledFor));
  } catch { return null; }
}

export async function recordManualSend(form: FormData) {
  const session = await requireOwner();
  const id = form.get('candidateId');
  const scheduledFor = form.get('scheduledFor');
  if (typeof id !== 'string' || typeof scheduledFor !== 'string' || form.get('confirmed') !== 'yes') redirect('/outreach?state=unavailable');
  let saved = false;
  try {
    const storage = await webRepositories(session.user.id);
    try {
      saved = await confirmHandoff(storage.client.db(process.env.MONGODB_DATABASE || undefined), session.user.id, id, scheduledFor);
    } finally { await storage.close(); }
  } catch { saved = false; }
  redirect(saved ? '/outreach?state=manual' : '/outreach?state=unavailable');
}

// Confirm only the fetched program and the contact already reviewed for this lead.
export async function confirmDraftSources(form: FormData) {
  const id = form.get('candidateId');
  if (typeof id !== 'string' || form.get('verified') !== 'yes') redirect('/drafts?state=unavailable');
  try {
    await withOwnerData(async repositories => {
      const candidate = await repositories.candidates.get(id);
      if (!candidate || candidate.status !== 'ready-for-review' || candidate.approvedForSending ||
          candidate.evidenceStatus === 'unverified-host' || candidate.discoveryReview?.decision === 'rejected' ||
          !candidate.emailSourceUrl || candidate.emailSourceUrl !== form.get('contact') ||
          !candidate.programUrl || candidate.programUrl !== form.get('program') ||
          !trustedEvidenceHost(candidate.programUrl) || !trustedEvidenceHost(candidate.emailSourceUrl)) throw new Error();
      const evidence = candidate.discoveryEvidence ?? [];
      const program = evidence.find(e => e.kind === 'program' && e.sourceUrl === candidate.programUrl && e.excerpt.trim());
      const contact = evidence.find(e => e.kind === 'contact' && e.sourceUrl === candidate.emailSourceUrl && e.verification === 'reviewed');
      if (!contact || !program) throw new Error();
      program.verification = 'reviewed';
      candidate.officialContactUrl = candidate.emailSourceUrl;
      await repositories.candidates.save(candidate);
    });
  } catch { redirect('/drafts?state=unavailable'); }
  redirect('/drafts?state=saved');
}
