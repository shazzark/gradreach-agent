import { recordEvent } from './monitor-events.ts';
import { planInput, type ApplicationPlan } from '../domain/application-plan.ts';
import { UsageStore } from './usage.ts';
import { ExtractionStore } from './extraction-store.ts';
import { manualSearchLeaseMs } from '../domain/live-run.ts';
import { canRefresh } from '../domain/evidence-freshness.ts';
import { MongoClient } from 'mongodb';
import { createHash } from 'node:crypto';
import { workspaceCollection, createWorkspaceIndexes, type RepositoryCollection as Collection } from './workspace-collection.ts';
import type { Db, Document } from 'mongodb';
import { parseApplicantProfile, type ApplicantProfile } from '../domain/applicant-profile.ts';
import type { CandidateEvidenceTriage, OutreachAttempt, ProfessorCandidate, SchedulerControl } from '../domain/outreach-queue.ts';
import { canonicalizeOpportunityIdentity, parseProgramRecord, type AssessmentOutcome, type ProgramAssessment, type ProgramRecord } from '../domain/program-assessment.ts';
import type { DiscoveryEvidenceCheck, DiscoveryRun, DiscoverySchedule } from '../application/automatic-discovery.ts';
import type { OpportunityDiscoveryRun } from '../domain/opportunity-discovery.ts';
import { sanitizeOpportunityDiscoveryRun } from '../domain/opportunity-discovery.ts';
import { MAX_SAVED_LEADS_PER_REPROCESS_RUN, type SavedLeadReprocessResult, type SavedLeadReprocessRun } from '../domain/saved-lead-reprocessing.ts';
import { DAILY_LIMIT_MESSAGE, getLocalDateKey, isValidDailyLimit } from '../domain/outreach-queue.ts';
import { assertDiscoveryCollectionsMigrated } from './discovery-collection-migration.ts';
import { assertOpportunityCollectionMigrated, opportunityIdentityHash, opportunitySourceHash } from './opportunity-collection-migration.ts';
import type { ConfirmedProfessor } from '../application/confirmed-professors.ts';
import { isSchedulerWorker, type SchedulerHeartbeat, type SchedulerWorker } from '../domain/scheduler-heartbeat.ts';

interface StoredProfile extends Document {
  _id: string;
  profile: ApplicantProfile;
  updatedAt: Date;
}

interface StoredCandidate extends Document {
  _id: string;
  candidate: ProfessorCandidate;
  normalizedEmail?: string;
  lastReprocessedRunId?: string;
  updatedAt: Date;
}

interface StoredCandidateTriage extends Document {
  _id: string;
  triage: CandidateEvidenceTriage;
  updatedAt: Date;
}

interface StoredAttempt extends Document {
  _id: string;
  attempt: OutreachAttempt;
  updatedAt: Date;
}

interface StoredOpportunity extends Document {
  _id: string;
  opportunity: ProgramRecord;
  canonicalIdentityHash: string;
  canonicalIdentityClaimHash?: string;
  canonicalSourceHash?: string;
  canonicalSourceClaimHash?: string;
  updatedAt: Date;
}

interface StoredProgramAssessment extends Document {
  _id: string;
  assessment: ProgramAssessment;
  updatedAt: Date;
}

interface StoredSchedulerControl extends Document {
  _id: 'daily-scheduler';
  control: SchedulerControl;
  updatedAt: Date;
}

/** One heartbeat document per supervised worker, so a dead outreach worker cannot be masked by a live discovery worker. */
interface StoredSchedulerHeartbeat extends Document {
  _id: string;
  lastHeartbeatAt: string;
  updatedAt: Date;
}

interface StoredDiscoverySchedule extends Document { _id: 'automatic-discovery'; schedule: DiscoverySchedule; updatedAt: Date; }
interface StoredDiscoveryRun extends Document { _id: string; run: DiscoveryRun | OpportunityDiscoveryRun; updatedAt: Date; }
interface StoredDiscoveryCheck extends Document { _id: string; check: DiscoveryEvidenceCheck; updatedAt: Date; }
interface StoredSavedLeadReprocessRun extends Document { _id: string; run: SavedLeadReprocessRun; updatedAt: Date; }
interface StoredConfirmedProfessor extends Document {
  _id: string;
  stableId: string;
  canonicalProfileUrl: string;
  normalizedIdentity: string;
  professor: Omit<ConfirmedProfessor, 'localOwnerDecision' | 'approved' | 'queued' | 'sent'>;
  researchOutcome?: 'matched' | 'evidence_found_no_match' | 'no_research_evidence' | 'fetch_failed' | 'not_evaluated';
  ownerDecision: 'pending' | 'accepted' | 'rejected';
  approved: boolean;
  queued: boolean;
  sent: boolean;
  updatedAt: Date;
}

export class ConfirmedProfessorRepository {
  private readonly collection: Collection<StoredConfirmedProfessor>;
  constructor(collection: Collection<StoredConfirmedProfessor>) { this.collection = collection; }
  async list(): Promise<Array<Omit<ConfirmedProfessor, 'localOwnerDecision' | 'approved' | 'queued' | 'sent'> & { ownerDecision: 'pending' | 'accepted' | 'rejected' }>> {
    const documents = await this.collection.find().sort({ 'professor.country': 1, 'professor.institution': 1, 'professor.name': 1 }).toArray();
    return documents.map(({ professor, ownerDecision }) => ({
      ...professor,
      ownerDecision,
    }));
  }
  async upsert(professor: ConfirmedProfessor & { researchOutcome?: StoredConfirmedProfessor['researchOutcome'] }): Promise<'inserted' | 'updated'> {
    const profile = new URL(professor.officialProfileUrl);
    profile.search = ''; profile.hash = '';
    const canonicalProfileUrl = profile.toString();
    const normalizedIdentity = `${professor.name.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${professor.institution.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;
    const existing = await this.collection.findOne({ $or: [{ _id: professor.stableId }, { canonicalProfileUrl }, { normalizedIdentity }] }, { projection: { _id: 1, ownerDecision: 1 } });
    const id = existing?._id ?? professor.stableId;
    const persisted = { ...professor, stableId: existing?.stableId ?? professor.stableId };
    delete (persisted as Partial<ConfirmedProfessor>).localOwnerDecision;
    delete (persisted as Partial<ConfirmedProfessor>).approved;
    delete (persisted as Partial<ConfirmedProfessor>).queued;
    delete (persisted as Partial<ConfirmedProfessor>).sent;
    const setValues: Record<string, unknown> = { stableId: existing?.stableId ?? professor.stableId, canonicalProfileUrl, normalizedIdentity, professor: persisted, updatedAt: new Date() };
    if (existing?.ownerDecision === 'pending' && professor.localOwnerDecision === 'accepted_local_only') setValues.ownerDecision = 'accepted';
    const setOnInsert: Record<string, unknown> = { _id: id, approved: false, queued: false, sent: false };
    if (!existing) setOnInsert.ownerDecision = professor.localOwnerDecision === 'accepted_local_only' ? 'accepted' : 'pending';
    const update = {
      $set: { ...setValues, ...(professor.researchOutcome ? { researchOutcome: professor.researchOutcome } : {}) },
      $setOnInsert: setOnInsert,
    };
    const result = await this.collection.updateOne({ _id: id }, update as never, { upsert: !existing });
    return result.upsertedCount ? 'inserted' : 'updated';
  }
}

export class SavedLeadReprocessRunRepository {
  private readonly collection: Collection<StoredSavedLeadReprocessRun>;
  constructor(collection: Collection<StoredSavedLeadReprocessRun>) { this.collection = collection; }
  async start(run: SavedLeadReprocessRun): Promise<void> {
    await this.collection.insertOne({ _id: run.id, run, updatedAt: new Date() });
  }
  async recordResult(runId: string, result: SavedLeadReprocessResult): Promise<boolean> {
    const updated = await this.collection.updateOne(
      {
        _id: runId, 'run.state': 'running', 'run.results.candidateId': { $ne: result.candidateId },
        $expr: { $lt: [{ $size: '$run.results' }, MAX_SAVED_LEADS_PER_REPROCESS_RUN] },
      },
      { $push: { 'run.results': result }, $set: { updatedAt: new Date() } } as never,
    );
    if (updated.modifiedCount === 1) return true;
    const existing = await this.collection.findOne({ _id: runId, 'run.results.candidateId': result.candidateId }, { projection: { _id: 1 } });
    return Boolean(existing);
  }
  async finish(run: SavedLeadReprocessRun): Promise<void> {
    await this.collection.updateOne({ _id: run.id }, { $set: { run, updatedAt: new Date() } });
  }
  async get(runId: string): Promise<SavedLeadReprocessRun | undefined> {
    return (await this.collection.findOne({ _id: runId }, { projection: { run: 1 } }))?.run;
  }
  async list(limit = 20): Promise<SavedLeadReprocessRun[]> {
    return (await this.collection.find().sort({ 'run.startedAt': -1 }).limit(Math.max(1, Math.min(100, limit))).toArray()).map((record) => record.run);
  }
}

export class AutomaticDiscoveryScheduleRepository {
  private readonly collection: Collection<StoredDiscoverySchedule>;
  constructor(collection: Collection<StoredDiscoverySchedule>) { this.collection = collection; }
  async get(): Promise<DiscoverySchedule | undefined> { return (await this.collection.findOne({ _id: 'automatic-discovery' }))?.schedule; }
  async acquireManualSearch(token: string): Promise<boolean> {
    try {
      await this.collection.updateOne({ _id: 'automatic-discovery' }, { $setOnInsert: { updatedAt: new Date() } }, { upsert: true });
    } catch (error) {
      if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 11000)) throw error;
    }
    const result = await this.collection.updateOne(
      { _id: 'automatic-discovery', $or: [{ manualSearch: { $exists: false } }, { 'manualSearch.expiresAt': { $lt: new Date() } }] },
      { $set: { manualSearch: { token, expiresAt: new Date(Date.now() + manualSearchLeaseMs) } } },
    );
    return result.modifiedCount === 1;
  }
  async releaseManualSearch(token: string): Promise<void> {
    await this.collection.updateOne({ _id: 'automatic-discovery', 'manualSearch.token': token }, { $unset: { manualSearch: '' } });
  }
  // One shared counter per schedule-local day. Seed from existing run history
  // on upgrade, then atomically claim a slot before each provider request.
  async reserveSearch(day: string, used: number, limit: number): Promise<boolean> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid discovery day');
    const field = `dailySearches.${day}`;
    await this.collection.updateOne({ _id: 'automatic-discovery' },
      { $max: { [field]: used }, $setOnInsert: { updatedAt: new Date() } }, { upsert: true });
    const claim = await this.collection.updateOne({ _id: 'automatic-discovery', [field]: { $lt: limit } },
      { $inc: { [field]: 1 } });
    return claim.modifiedCount === 1;
  }
  async save(schedule: DiscoverySchedule): Promise<void> {
    await this.collection.updateOne({ _id: 'automatic-discovery' }, { $set: { schedule, updatedAt: new Date() }, $setOnInsert: { _id: 'automatic-discovery' } }, { upsert: true });
  }
}

type MonitorRun = (run: DiscoveryRun | OpportunityDiscoveryRun) => Promise<void>;
function runMonitor(db: Db, userId: string): MonitorRun {
  return async run => {
    const opportunity = 'system' in run && run.system === 'opportunity';
    const reason = opportunity ? run.stopReasons.find(r => r !== 'saved') :
      'failureCode' in run ? run.failureCode : undefined;
    const status = run.state === 'failed' ? 'failed' : run.state === 'running' ? 'pending'
      : run.state === 'paused' || run.state === 'not_due' ? 'cancelled' : 'success';
    await recordEvent(db, { userId, category: 'discovery', action: opportunity ? 'program_search' : 'professor_search',
      status, ...(status === 'failed' ? { reason: reason ?? 'discovery_failed' } :
        run.state === 'partial' ? { reason: 'partial' } : run.state === 'completed' && !run.counts.results ? { reason: 'no_results' } : {}),
      ...(run.completedAt ? { durationMs: Date.parse(run.completedAt) - Date.parse(run.startedAt) } : {}) });
  };
}

export class AutomaticDiscoveryRunRepository {
  private readonly collection: Collection<StoredDiscoveryRun>;
  private readonly monitor: MonitorRun | undefined;
  constructor(collection: Collection<StoredDiscoveryRun>, monitor?: MonitorRun) {
    this.collection = collection;
    this.monitor = monitor;
  }
  async list(limit: number): Promise<DiscoveryRun[]> {
    return (await this.collection.find({ 'run.system': { $ne: 'opportunity' } }).sort({ 'run.startedAt': -1 }).limit(Math.max(1, Math.min(100, limit))).toArray()).map((item) => item.run as DiscoveryRun);
  }
  async get(id: string): Promise<DiscoveryRun | undefined> {
    const record = await this.collection.findOne({ _id: id, 'run.system': { $ne: 'opportunity' } });
    return record?.run as DiscoveryRun | undefined;
  }
  async claim(run: DiscoveryRun): Promise<boolean> {
    try { await this.collection.insertOne({ _id: run.id, run, updatedAt: new Date() }); return true; }
    catch (error) { if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) return false; throw error; }
  }
  async finish(run: DiscoveryRun): Promise<void> {
    const result = await this.collection.updateOne({ _id: run.id, 'run.state': 'running' }, { $set: { run, updatedAt: new Date() } });
    if (result.modifiedCount === 1) await this.monitor?.(run);
  }
  async recordDiagnostic(runId: string, diagnostic: NonNullable<DiscoveryRun['resultDiagnostics']>[number]): Promise<void> {
    const safe = sanitizeStoredDiscoveryDiagnostic(diagnostic);
    if (!safe) return;
    const resultNumber = diagnostic.resultNumber;
    await this.collection.updateOne(
      { _id: runId, 'run.state': 'running', 'run.resultDiagnostics.resultNumber': resultNumber },
      { $set: { 'run.resultDiagnostics.$': safe, updatedAt: new Date() } },
    ).then(async (result) => {
      if (result.matchedCount) return;
      await this.collection.updateOne(
        { _id: runId, 'run.state': 'running', 'run.resultDiagnostics.resultNumber': { $ne: resultNumber } },
        { $push: { 'run.resultDiagnostics': safe } as never, $set: { updatedAt: new Date() } },
      );
    });
  }
  async recordCountryOutcome(runId: string, outcome: NonNullable<DiscoveryRun['countryOutcomes']>[number]): Promise<void> {
    if (runId.length > 512 || !outcome.country.trim() || outcome.country.length > 80 || outcome.runId.length > 512) return;
    const current = await this.collection.findOne({ _id: runId, 'run.state': 'running' }, { projection: { 'run.countryOutcomes': 1 } });
    if (!current) return;
    const professorRun = current.run as DiscoveryRun;
    const outcomes = professorRun.countryOutcomes ?? [];
    const updated = [...outcomes.filter((item) => item.country !== outcome.country), outcome];
    await this.collection.updateOne({ _id: runId, 'run.state': 'running' }, { $set: { 'run.countryOutcomes': updated, updatedAt: new Date() } });
  }
  async recordProgress(runId: string, counts: DiscoveryRun['counts'], stage?: DiscoveryRun['progressStage']): Promise<void> {
    const bounded = Object.fromEntries(Object.entries(counts).filter(([key, value]) =>
      ['searches', 'results', 'saved', 'duplicates', 'rejections', 'fetchFailures', 'inspected', 'inspectionFailures', 'pageFetches', 'professorsSaved', 'leadsSaved'].includes(key) && Number.isInteger(value) && value >= 0,
    ));
    await this.collection.updateOne({ _id: runId, 'run.state': 'running' }, { $set: { 'run.counts': bounded, ...(stage ? { 'run.progressStage': stage } : {}), updatedAt: new Date() } });
  }
  async recoverInterrupted(before: string, finishedAt: string): Promise<number> {
    const result = await this.collection.updateMany(
      { 'run.state': 'running', 'run.scheduledFor': { $lt: before } },
      { $set: { 'run.state': 'failed', 'run.failureCode': 'worker_interrupted', 'run.completedAt': finishedAt, updatedAt: new Date() } },
    );
    return result.modifiedCount;
  }
}

/** Persists opportunity runs in the existing discovery_job_runs collection with a system discriminator. */
export class OpportunityDiscoveryRunRepository {
  private readonly collection: Collection<StoredDiscoveryRun>;
  private readonly monitor: MonitorRun | undefined;
  constructor(collection: Collection<StoredDiscoveryRun>, monitor?: MonitorRun) {
    this.collection = collection;
    this.monitor = monitor;
  }
  async list(limit = 20): Promise<OpportunityDiscoveryRun[]> {
    return (await this.collection.find({ 'run.system': 'opportunity' }).sort({ 'run.startedAt': -1 }).limit(Math.max(1, Math.min(100, limit))).toArray()).map((item) => sanitizeOpportunityDiscoveryRun(item.run as OpportunityDiscoveryRun));
  }
  async claim(run: OpportunityDiscoveryRun): Promise<boolean> {
    const safe = sanitizeOpportunityDiscoveryRun(run);
    try { await this.collection.insertOne({ _id: safe.id, run: safe, updatedAt: new Date() }); return true; }
    catch (error) { if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) return false; throw error; }
  }
  async recordProgress(run: OpportunityDiscoveryRun): Promise<void> {
    const safe = sanitizeOpportunityDiscoveryRun(run);
    await this.collection.updateOne({ _id: safe.id, 'run.system': 'opportunity', 'run.state': 'running' }, { $set: { 'run.counts': safe.counts, 'run.savedOpportunityIds': safe.savedOpportunityIds ?? [], updatedAt: new Date() } });
  }
  async recordSource(runId: string, source: OpportunityDiscoveryRun['sources'][number]): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(runId)) return;
    const current = await this.collection.findOne({ _id: runId, 'run.system': 'opportunity', 'run.state': 'running' }, { projection: { run: 1 } });
    if (!current) return;
    const run = sanitizeOpportunityDiscoveryRun(current.run as OpportunityDiscoveryRun);
    const updated = sanitizeOpportunityDiscoveryRun({ ...run, sources: [...run.sources.filter((item) => item.country !== source.country || item.source !== source.source || item.hosts.join(',') !== source.hosts.join(',')), source] });
    await this.collection.updateOne({ _id: runId, 'run.system': 'opportunity', 'run.state': 'running' }, { $set: { 'run.sources': updated.sources, updatedAt: new Date() } });
  }
  async finish(run: OpportunityDiscoveryRun): Promise<boolean> {
    const safe = sanitizeOpportunityDiscoveryRun(run);
    const result = await this.collection.updateOne({ _id: safe.id, 'run.system': 'opportunity', 'run.state': 'running' }, { $set: { run: safe, updatedAt: new Date() } });
    if (result.modifiedCount === 1) await this.monitor?.(safe);
    return result.modifiedCount === 1;
  }
}

const STORED_DISCOVERY_REASONS = new Set(['exact_host', 'title', 'excerpt', 'duplicate', 'passed_evidence_gates', 'timeout', 'dns_tls', 'rate_limited', 'http_status', 'rejected_redirect', 'disallowed_host', 'invalid_content', 'network_error', 'mongodb_server_error', 'invalid_request', 'missing_configuration', 'not_professor_profile', 'no_named_professor_identity', 'no_official_research_evidence', 'research_interest_mismatch', 'invalid_search_result', 'duplicate_saved_lead', 'duplicate_official_profile', 'official_page_fetch_failed', 'page_fetch_limit', 'identity_not_established', 'research_evidence_missing', 'passed_all_gates']);
function sanitizeStoredDiscoveryDiagnostic(value: NonNullable<DiscoveryRun['resultDiagnostics']>[number]): NonNullable<DiscoveryRun['resultDiagnostics']>[number] | undefined {
  if (!Number.isInteger(value.resultNumber) || value.resultNumber < 1 || value.resultNumber > 3 || !STORED_DISCOVERY_REASONS.has(value.reason)) return undefined;
  const savedRecords = (Array.isArray(value.savedRecords) ? value.savedRecords : []).slice(0, 2).flatMap((item) =>
    (item.kind === 'confirmed_professor' || item.kind === 'qualified_lead') && /^[A-Za-z0-9:_-]{1,160}$/.test(item.id)
      ? [{ kind: item.kind, id: item.id }] : []);
  const safeCount = (count: number | undefined, max: number) => Number.isInteger(count) && count! >= 0 && count! <= max ? count : undefined;
  const selected = <TReason extends string>(items: Array<{ rank: number; reasons: TReason[] }>, maxRank: number, allowed: readonly TReason[]) => items.slice(0, maxRank).flatMap((item) => {
    const reasons = item.reasons.filter((reason) => allowed.includes(reason)).slice(0, 6);
    return Number.isInteger(item.rank) && item.rank >= 1 && item.rank <= maxRank && reasons.length ? [{ rank: item.rank, reasons }] : [];
  });
  const rejections = (items: Array<{ reason: string; count: number }> | undefined, allowed: string[]) => (items ?? []).slice(0, 2).flatMap((item) =>
    allowed.includes(item.reason) && Number.isInteger(item.count) && item.count >= 1 && item.count <= 100 ? [item] : []);
  return {
    resultNumber: value.resultNumber,
    stage: ['result_validation', 'professor_evidence', 'official_page_fetch', 'duplicate_check', 'interest_match'].includes(value.stage) ? value.stage : 'result_validation',
    reason: value.reason,
    ...(value.observedHostname && /^[a-z0-9.-]{1,253}$/.test(value.observedHostname) ? { observedHostname: value.observedHostname } : {}),
    ...(typeof value.directoryPageFetched === 'boolean' ? { directoryPageFetched: value.directoryPageFetched } : {}),
    ...(safeCount(value.sameHostProfileLinksFound, 100) !== undefined ? { sameHostProfileLinksFound: value.sameHostProfileLinksFound } : {}),
    ...(safeCount(value.sameHostProfileLinksConsidered, 100) !== undefined ? { sameHostProfileLinksConsidered: value.sameHostProfileLinksConsidered } : {}),
    ...(safeCount(value.sameHostProfileLinksFetched, 10) !== undefined ? { sameHostProfileLinksFetched: value.sameHostProfileLinksFetched } : {}),
    ...(value.selectedProfileLinks?.length ? { selectedProfileLinks: selected(value.selectedProfileLinks, 10, ['named_link_text', 'named_faculty_context', 'profile_url_pattern', 'faculty_card_context', 'profile_label', 'academic_role']) } : {}),
    ...(typeof value.professorIdentityEstablished === 'boolean' ? { professorIdentityEstablished: value.professorIdentityEstablished } : {}),
    ...(safeCount(value.linkedResearchPagesConsidered, 100) !== undefined ? { linkedResearchPagesConsidered: value.linkedResearchPagesConsidered } : {}),
    ...(safeCount(value.linkedResearchPagesFound, 100) !== undefined ? { linkedResearchPagesFound: value.linkedResearchPagesFound } : {}),
    ...(safeCount(value.linkedResearchPagesFetched, 5) !== undefined ? { linkedResearchPagesFetched: value.linkedResearchPagesFetched } : {}),
    ...(value.linkedResearchPagesSelected?.length ? { linkedResearchPagesSelected: selected(value.linkedResearchPagesSelected, 5, ['research_anchor_text', 'research_url_pattern', 'research_section_context']) } : {}),
    ...(rejections(value.profileLinkRejections, ['excluded_navigation_or_nonacademic', 'insufficient_profile_signals']).length ? { profileLinkRejections: rejections(value.profileLinkRejections, ['excluded_navigation_or_nonacademic', 'insufficient_profile_signals']) as NonNullable<NonNullable<DiscoveryRun['resultDiagnostics']>[number]['profileLinkRejections']> } : {}),
    ...(rejections(value.researchPageLinkRejections, ['non_research_destination', 'no_research_signal']).length ? { researchPageLinkRejections: rejections(value.researchPageLinkRejections, ['non_research_destination', 'no_research_signal']) as NonNullable<NonNullable<DiscoveryRun['resultDiagnostics']>[number]['researchPageLinkRejections']> } : {}),
    ...(typeof value.relevantOfficialResearchEvidenceEstablished === 'boolean' ? { relevantOfficialResearchEvidenceEstablished: value.relevantOfficialResearchEvidenceEstablished } : {}),
    ...(typeof value.identityConfirmed === 'boolean' ? { identityConfirmed: value.identityConfirmed } : {}),
    ...(typeof value.researchEvidenceFound === 'boolean' ? { researchEvidenceFound: value.researchEvidenceFound } : {}),
    ...(typeof value.interestMatched === 'boolean' || value.interestMatched === null ? { interestMatched: value.interestMatched } : {}),
    ...(savedRecords.length ? { savedRecords } : {}),
    ...(Number.isInteger(value.statusCode) && value.statusCode! >= 100 && value.statusCode! <= 599 ? { statusCode: value.statusCode } : {}),
    ...(value.networkCode && /^[A-Z0-9_]{1,40}$/.test(value.networkCode) ? { networkCode: value.networkCode } : {}),
  };
}

export class AutomaticDiscoveryEvidenceCheckRepository {
  private readonly collection: Collection<StoredDiscoveryCheck>;
  constructor(collection: Collection<StoredDiscoveryCheck>) { this.collection = collection; }
  async has(candidateId: string, runId: string): Promise<boolean> { return Boolean(await this.collection.findOne({ _id: `${runId}:${candidateId}` }, { projection: { _id: 1 } })); }
  async save(check: DiscoveryEvidenceCheck): Promise<void> {
    await this.collection.updateOne({ _id: check.id }, { $setOnInsert: { _id: check.id, check, updatedAt: new Date() } }, { upsert: true });
  }
  async list(limit = 100): Promise<DiscoveryEvidenceCheck[]> {
    return (await this.collection.find().sort({ 'check.checkedAt': -1 }).limit(Math.max(1, Math.min(100, limit))).toArray()).map((item) => item.check);
  }
}

export class ApplicantProfileRepository {
  private readonly collection: Collection<StoredProfile>;

  constructor(collection: Collection<StoredProfile>) {
    this.collection = collection;
  }

  async get(profileId: string): Promise<ApplicantProfile | undefined> {
    const stored = await this.collection.findOne({ _id: profileId });
    return stored ? parseApplicantProfile(stored.profile) : undefined;
  }

  async save(profileId: string, profile: ApplicantProfile): Promise<void> {
    const validatedProfile = parseApplicantProfile(profile);
    await this.collection.replaceOne(
      { _id: profileId },
      { _id: profileId, profile: validatedProfile, updatedAt: new Date() },
      { upsert: true },
    );
  }

  async delete(profileId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: profileId });
    return result.deletedCount === 1;
  }
}

export class ProfessorCandidateRepository {
  private readonly collection: Collection<StoredCandidate>;

  constructor(collection: Collection<StoredCandidate>) {
    this.collection = collection;
  }

  async get(candidateId: string): Promise<ProfessorCandidate | undefined> {
    const stored = await this.collection.findOne({ _id: candidateId });
    return stored?.candidate;
  }

  async list(): Promise<ProfessorCandidate[]> {
    const documents = await this.collection.find().sort({ 'candidate.priority': -1, 'candidate.name': 1 }).toArray();
    return documents.map((document) => document.candidate);
  }

  /** Returns only stable IDs marked by a run, for reconciling a write before its outcome record. */
  async listReprocessedLeadIds(runId: string): Promise<string[]> {
    return (await this.collection.find({ lastReprocessedRunId: runId }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => String(_id));
  }

  async save(candidate: ProfessorCandidate): Promise<void> {
    const email = candidate.officialEmail?.trim().toLowerCase();
    const document: StoredCandidate = {
      _id: candidate.id,
      candidate,
      updatedAt: new Date(),
      ...(email ? { normalizedEmail: email } : {}),
    };
    await this.collection.replaceOne({ _id: candidate.id }, document, { upsert: true });
  }

  /** Adds newly validated discovery evidence without replacing review, approval, or outreach fields. */
  async appendValidatedResearchEvidence(input: {
    candidateId: string;
    expectedOfficialProfileUrl?: string;
    expectedProfessorName?: string;
    officialProfileUrl: string;
    professorName: string;
    leadName: string;
    runId: string;
    evidence: NonNullable<ProfessorCandidate['discoveryEvidence']>;
  }): Promise<boolean> {
    const filter: Record<string, unknown> = {
      _id: input.candidateId,
      'candidate.status': { $in: ['researching', 'needs-evidence', 'ready-for-review'] },
      'candidate.approvedForSending': { $ne: true },
      'candidate.discoveryReview': { $exists: false },
      ...(input.expectedOfficialProfileUrl === undefined
        ? { 'candidate.officialProfileUrl': { $exists: false } }
        : { 'candidate.officialProfileUrl': input.expectedOfficialProfileUrl }),
      ...(input.expectedProfessorName === undefined
        ? { 'candidate.professorName': { $exists: false } }
        : { 'candidate.professorName': input.expectedProfessorName }),
    };
    const result = await this.collection.updateOne(filter, {
      $set: {
        'candidate.name': input.leadName,
        'candidate.professorName': input.professorName,
        'candidate.leadType': 'professor_profile',
        'candidate.officialProfileUrl': input.officialProfileUrl,
        lastReprocessedRunId: input.runId,
        updatedAt: new Date(),
      },
      $addToSet: { 'candidate.discoveryEvidence': { $each: input.evidence } },
    });
    return result.modifiedCount === 1;
  }

  async delete(candidateId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: candidateId });
    return result.deletedCount === 1;
  }

  async markSent(candidateId: string): Promise<boolean> {
    const result = await this.collection.updateOne(
      { _id: candidateId, 'candidate.status': 'approved', 'candidate.approvedForSending': true },
      { $set: { 'candidate.status': 'sent', 'candidate.approvedForSending': false, updatedAt: new Date() } },
    );
    return result.modifiedCount === 1;
  }
}

export class CandidateEvidenceTriageRepository {
  private readonly collection: Collection<StoredCandidateTriage>;

  constructor(collection: Collection<StoredCandidateTriage>) {
    this.collection = collection;
  }

  async get(candidateId: string): Promise<CandidateEvidenceTriage | undefined> {
    return (await this.collection.findOne({ _id: candidateId }))?.triage;
  }

  async list(): Promise<CandidateEvidenceTriage[]> {
    const records = await this.collection.find().sort({ 'triage.triagedAt': -1 }).toArray();
    return records.map((record) => record.triage);
  }

  async save(triage: CandidateEvidenceTriage): Promise<void> {
    await this.collection.replaceOne(
      { _id: triage.candidateId },
      { _id: triage.candidateId, triage, updatedAt: new Date() },
      { upsert: true },
    );
  }
}

export function outreachAttemptId(candidateId: string, scheduledFor: string): string {
  const scheduledAt = new Date(scheduledFor);
  if (Number.isNaN(scheduledAt.getTime())) throw new Error('attempt.scheduledFor must be a valid date');
  return `${candidateId}:${scheduledAt.toISOString()}`;
}

export class OutreachAttemptRepository {
  private readonly collection: Collection<StoredAttempt>;

  constructor(collection: Collection<StoredAttempt>) {
    this.collection = collection;
  }

  async listAll(): Promise<OutreachAttempt[]> {
    const documents = await this.collection.find().sort({ 'attempt.scheduledFor': 1 }).toArray();
    return documents.map((document) => document.attempt);
  }

  async listForCandidate(candidateId: string): Promise<OutreachAttempt[]> {
    const documents = await this.collection
      .find({ 'attempt.candidateId': candidateId })
      .sort({ 'attempt.scheduledFor': 1 })
      .toArray();
    return documents.map((document) => document.attempt);
  }

  /** Upserts by candidate and scheduled instant, so a retry cannot create a second audit row. */
  async record(attempt: OutreachAttempt): Promise<void> {
    const scheduledAt = new Date(attempt.scheduledFor);
    const attemptId = outreachAttemptId(attempt.candidateId, attempt.scheduledFor);
    const scheduledFor = scheduledAt.toISOString();
    const normalizedAttempt = { ...attempt, scheduledFor };
    await this.collection.updateOne(
      { _id: attemptId },
      { $setOnInsert: { _id: attemptId, attempt: normalizedAttempt, updatedAt: new Date() } },
      { upsert: true },
    );
  }

  /** Claims one attempt exactly once; stale or active sends cannot be picked by another worker. */
  async claimForDelivery(attempt: OutreachAttempt, now: string, maxAttempts: number): Promise<OutreachAttempt | undefined> {
    const id = outreachAttemptId(attempt.candidateId, attempt.scheduledFor);
    const claimedAt = new Date(now);
    if (Number.isNaN(claimedAt.getTime())) throw new Error('now must be a valid date');
    const update = await this.collection.updateOne({
      _id: id,
      $or: [
        { 'attempt.state': 'queued' },
        { 'attempt.state': 'failed', 'attempt.nextAttemptAt': { $lte: claimedAt.toISOString() }, 'attempt.deliveryAttempts': { $lt: maxAttempts } },
        { 'attempt.state': 'failed', 'attempt.nextAttemptAt': { $lte: claimedAt.toISOString() }, 'attempt.deliveryAttempts': { $exists: false } },
      ],
    }, {
      $set: { 'attempt.state': 'sending', 'attempt.lastAttemptAt': claimedAt.toISOString(), updatedAt: claimedAt },
      $inc: { 'attempt.deliveryAttempts': 1 },
      $unset: { 'attempt.nextAttemptAt': '' },
    });
    if (update.modifiedCount !== 1) return undefined;
    return (await this.collection.findOne({ _id: id }))?.attempt;
  }

  async updateDelivery(attempt: OutreachAttempt): Promise<boolean> {
    const id = outreachAttemptId(attempt.candidateId, attempt.scheduledFor);
    const result = await this.collection.updateOne(
      { _id: id, 'attempt.state': 'sending' },
      { $set: { attempt, updatedAt: new Date() } },
    );
    return result.modifiedCount === 1;
  }

  async rejectQueued(attempt: OutreachAttempt, failureCode: string): Promise<void> {
    await this.collection.updateOne(
      { _id: outreachAttemptId(attempt.candidateId, attempt.scheduledFor), 'attempt.state': { $in: ['queued', 'failed'] } },
      { $set: { 'attempt.state': 'failed', 'attempt.failureCode': failureCode, updatedAt: new Date() }, $unset: { 'attempt.nextAttemptAt': '' } },
    );
  }

  async releaseClaim(attempt: OutreachAttempt): Promise<void> {
    await this.collection.updateOne(
      { _id: outreachAttemptId(attempt.candidateId, attempt.scheduledFor), 'attempt.state': 'sending' },
      { $set: { 'attempt.state': 'queued', updatedAt: new Date() } },
    );
  }

  async recoverStaleSending(before: string): Promise<number> {
    const result = await this.collection.updateMany(
      { 'attempt.state': 'sending', 'attempt.lastAttemptAt': { $lte: before } },
      { $set: { 'attempt.state': 'uncertain', 'attempt.failureCode': 'delivery-interrupted-unknown-outcome', updatedAt: new Date() }, $unset: { 'attempt.nextAttemptAt': '' } },
    );
    return result.modifiedCount;
  }

  async recordManualOutcome(input: {
    candidateId: string;
    replyStatus: NonNullable<OutreachAttempt['replyStatus']>;
    followUpStatus: NonNullable<OutreachAttempt['followUpStatus']>;
    recordedAt: string;
    followUpScheduledFor?: string;
  }): Promise<boolean> {
    const recordedAt = new Date(input.recordedAt);
    if (Number.isNaN(recordedAt.getTime())) throw new Error('recordedAt must be a valid date');
    if (input.followUpScheduledFor && Number.isNaN(new Date(input.followUpScheduledFor).getTime())) throw new Error('followUpScheduledFor must be a valid date');
    if (input.followUpStatus === 'scheduled' && !input.followUpScheduledFor) throw new Error('A scheduled follow-up requires followUpScheduledFor');
    const lastSent = await this.collection.findOne(
      { 'attempt.candidateId': input.candidateId, 'attempt.state': 'sent' },
      { sort: { 'attempt.sentAt': -1 } },
    );
    if (!lastSent) return false;
    const result = await this.collection.updateOne({ _id: lastSent._id, 'attempt.state': 'sent' }, {
      $set: {
        'attempt.replyStatus': input.replyStatus,
        'attempt.replyRecordedAt': recordedAt.toISOString(),
        'attempt.followUpStatus': input.followUpStatus,
        ...(input.followUpScheduledFor ? { 'attempt.followUpScheduledFor': new Date(input.followUpScheduledFor).toISOString() } : {}),
        updatedAt: recordedAt,
      },
      ...(input.followUpScheduledFor ? {} : { $unset: { 'attempt.followUpScheduledFor': '' } }),
    });
    return result.modifiedCount === 1;
  }

  /**
   * Records a header-only reply confirmation for the sent attempt carrying this provider message id.
   * The guard leaves a manual `declined` decision untouched and makes a repeated sync a no-op.
   */
  async recordReply(input: {
    candidateId: string;
    providerMessageId: string;
    replyMessageId: string;
    repliedAt: string;
  }): Promise<boolean> {
    const repliedAt = new Date(input.repliedAt);
    if (Number.isNaN(repliedAt.getTime())) throw new Error('repliedAt must be a valid date');
    if (!input.providerMessageId.trim() || !input.replyMessageId.trim()) {
      throw new Error('providerMessageId and replyMessageId are required');
    }
    const result = await this.collection.updateOne({
      'attempt.candidateId': input.candidateId,
      'attempt.providerMessageId': input.providerMessageId,
      'attempt.state': 'sent',
      $or: [{ 'attempt.replyStatus': 'no-response' }, { 'attempt.replyStatus': { $exists: false } }],
    }, {
      $set: {
        'attempt.replyStatus': 'replied',
        'attempt.replyRecordedAt': repliedAt.toISOString(),
        'attempt.replyMessageId': input.replyMessageId,
        updatedAt: repliedAt,
      },
    });
    return result.modifiedCount === 1;
  }
}

export class OpportunityRepository {
  private readonly collection: Collection<StoredOpportunity>;

  constructor(collection: Collection<StoredOpportunity>) { this.collection = collection; }

  async get(opportunityId: string): Promise<ProgramRecord | undefined> {
    const stored = await this.collection.findOne({ _id: opportunityId });
    return stored?.opportunity ? normalizeStoredOpportunity(stored.opportunity) : undefined;
  }

  async list(): Promise<ProgramRecord[]> {
    const documents = await this.collection.find().sort({ 'opportunity.country': 1, 'opportunity.institution': 1, 'opportunity.name': 1 }).toArray();
    return documents.map((document) => normalizeStoredOpportunity(document.opportunity));
  }

  async findDuplicate(opportunity: ProgramRecord, excludeId?: string): Promise<{ id: string; reason: 'source' | 'identity' } | undefined> {
    const canonicalIdentityHash = opportunityIdentityHash(opportunity);
    const canonicalSourceHash = opportunitySourceHash(opportunity);
    const clauses: Document[] = [{ canonicalIdentityHash }, { canonicalIdentityClaimHash: canonicalIdentityHash }];
    if (canonicalSourceHash) clauses.push({ canonicalSourceHash }, { canonicalSourceClaimHash: canonicalSourceHash });
    const documents = await this.collection.find({ ...(excludeId ? { _id: { $ne: excludeId } } : {}), $or: clauses })
      .project({ _id: 1, opportunity: 1 }).limit(10).toArray();
    for (const document of documents) {
      if (!document.opportunity) continue;
      const candidate = normalizeStoredOpportunity(document.opportunity);
      if (canonicalSourceHash && opportunitySourceHash(candidate) === canonicalSourceHash) return { id: document._id, reason: 'source' };
      if (canonicalizeOpportunityIdentity(candidate) === canonicalizeOpportunityIdentity(opportunity)) return { id: document._id, reason: 'identity' };
    }
    return undefined;
  }

  async save(opportunity: ProgramRecord): Promise<{ id: string; duplicate: boolean }> {
    const normalized = normalizeStoredOpportunity(opportunity);
    const duplicate = await this.findDuplicate(normalized, normalized.id);
    if (duplicate) return { id: duplicate.id, duplicate: true };
    try {
      await this.collection.replaceOne({ _id: normalized.id }, opportunityDocument(normalized), { upsert: true });
      return { id: normalized.id, duplicate: false };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const concurrentDuplicate = await this.findDuplicate(normalized, normalized.id);
      if (concurrentDuplicate) return { ...concurrentDuplicate, duplicate: true };
      throw error;
    }
  }

  async reserveRecheck(previous: ProgramRecord, now: Date): Promise<boolean> {
    // A broken URL should not consume the next run's slot ahead of other pages.
    const result = await this.collection.updateOne({
      _id: previous.id, opportunity: previous,
      $or: [{ nextRecheckAt: { $exists: false } }, { nextRecheckAt: { $lte: now } }],
    }, { $set: { nextRecheckAt: new Date(now.getTime() + 86_400_000) } });
    return result.modifiedCount === 1;
  }

  async refreshEvidence(previous: ProgramRecord, fresh: ProgramRecord): Promise<'source_changed' | 'source_refreshed' | 'recheck_failed'> {
    const source = fresh.sourceEvidence;
    if (!source || source.uncertainty || !canRefresh(previous, new Date(source.checkedAt)) ||
        previous.id !== fresh.id || previous.sourceEvidence?.sourceUrl !== source.sourceUrl ||
        previous.type !== fresh.type || previous.country !== fresh.country) return 'recheck_failed';
    const unchanged = previous.sourceEvidence.excerpt === source.excerpt && previous.name === fresh.name &&
      previous.institution === fresh.institution;
    const next = structuredClone(unchanged ? previous : fresh);
    if (unchanged) {
      next.lastCheckedAt = source.checkedAt;
      next.sourceEvidence!.checkedAt = source.checkedAt;
      for (const detail of [next.deadline, next.applicationInstructions, next.fundingDetails, next.eligibility, next.compensation]) {
        if (detail) detail.evidence.checkedAt = source.checkedAt;
      }
    } else {
      next.reviewStatus = 'pending';
      next.eligibilityStatus = 'unclear';
      delete next.reviewedAt;
    }
    const result = await this.collection.replaceOne({ _id: previous.id, opportunity: previous }, opportunityDocument(next));
    if (!result.modifiedCount) return 'recheck_failed';
    return unchanged ? 'source_refreshed' : 'source_changed';
  }

  async saveDiscovered(opportunity: ProgramRecord): Promise<{ id: string; duplicate: boolean; reason?: 'source' | 'identity' }> {
    const normalized = normalizeStoredOpportunity(opportunity);
    const existing = await this.collection.findOne({ _id: normalized.id }, { projection: { _id: 1, opportunity: 1 } });
    if (existing) {
      const oldSourceHash = existing.opportunity ? opportunitySourceHash(normalizeStoredOpportunity(existing.opportunity)) : undefined;
      return { id: existing._id, duplicate: true, reason: oldSourceHash && oldSourceHash === opportunitySourceHash(normalized) ? 'source' : 'identity' };
    }
    const duplicate = await this.findDuplicate(normalized);
    if (duplicate) return { ...duplicate, duplicate: true };
    try {
      await this.collection.insertOne(opportunityDocument(normalized));
      return { id: normalized.id, duplicate: false };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const concurrentDuplicate = await this.findDuplicate(normalized);
      if (concurrentDuplicate) return { ...concurrentDuplicate, duplicate: true };
      const sameId = await this.collection.findOne({ _id: normalized.id }, { projection: { _id: 1, opportunity: 1 } });
      if (sameId) return { id: sameId._id, duplicate: true, reason: 'identity' };
      throw error;
    }
  }

  async setReviewStatus(opportunityId: string, status: 'approved' | 'rejected', reviewedAt: string, eligibilityStatus: AssessmentOutcome = 'unclear'): Promise<boolean> {
    const reviewed = new Date(reviewedAt);
    if (Number.isNaN(reviewed.getTime()) || !['eligible', 'unclear', 'ineligible'].includes(eligibilityStatus)) throw new Error('Invalid opportunity review state');
    const result = await this.collection.updateOne({ _id: opportunityId }, {
      $set: { 'opportunity.reviewStatus': status, 'opportunity.reviewedAt': reviewed.toISOString(), 'opportunity.eligibilityStatus': status === 'approved' ? eligibilityStatus : 'unclear', updatedAt: reviewed },
    });
    return result.modifiedCount === 1;
  }

  async delete(opportunityId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: opportunityId });
    return result.deletedCount === 1;
  }
}

function normalizeStoredOpportunity(value: ProgramRecord): ProgramRecord {
  const normalized = parseProgramRecord({ ...value, type: value.type ?? value.kind ?? 'msc_program' }, { allowUnreviewedEvidence: true, preserveReviewState: true });
  const result = { ...value, ...normalized, type: normalized.type! };
  delete result.kind;
  return result;
}

function opportunityDocument(opportunity: ProgramRecord): StoredOpportunity {
  const canonicalIdentityHash = opportunityIdentityHash(opportunity);
  const canonicalSourceHash = opportunitySourceHash(opportunity);
  return {
    _id: opportunity.id, opportunity, canonicalIdentityHash, canonicalIdentityClaimHash: canonicalIdentityHash,
    ...(canonicalSourceHash ? { canonicalSourceHash, canonicalSourceClaimHash: canonicalSourceHash } : {}), updatedAt: new Date(),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export class ProgramAssessmentRepository {
  private readonly collection: Collection<StoredProgramAssessment>;

  constructor(collection: Collection<StoredProgramAssessment>) { this.collection = collection; }

  async latest(programId: string): Promise<ProgramAssessment | undefined> {
    const stored = await this.collection.find({ 'assessment.programId': programId })
      .sort({ 'assessment.assessedAt': -1 }).limit(1).next();
    return stored?.assessment;
  }

  /** Assessment timestamps form the idempotency key, retaining each dated reassessment. */
  async save(assessment: ProgramAssessment): Promise<void> {
    const assessedAt = new Date(assessment.assessedAt);
    if (Number.isNaN(assessedAt.getTime())) throw new Error('assessment.assessedAt must be a valid date');
    const timestamp = assessedAt.toISOString();
    const id = `${assessment.programId}:${timestamp}`;
    const normalizedAssessment = { ...assessment, assessedAt: timestamp };
    await this.collection.replaceOne({ _id: id }, { _id: id, assessment: normalizedAssessment, updatedAt: new Date() }, { upsert: true });
  }
}

export class SchedulerControlRepository {
  private readonly collection: Collection<StoredSchedulerControl>;

  constructor(collection: Collection<StoredSchedulerControl>) { this.collection = collection; }

  async get(): Promise<SchedulerControl | undefined> {
    return (await this.collection.findOne({ _id: 'daily-scheduler' }))?.control;
  }

  async save(control: SchedulerControl): Promise<void> {
    if (!isValidDailyLimit(control.dailyLimit)) {
      throw new Error(DAILY_LIMIT_MESSAGE);
    }
    if (typeof control.paused !== 'boolean') throw new Error('paused must be a boolean');
    try { new Intl.DateTimeFormat('en', { timeZone: control.timeZone }); }
    catch { throw new Error('timeZone must be a valid IANA timezone'); }
    await this.collection.updateOne(
      { _id: 'daily-scheduler' },
      { $set: { control, updatedAt: new Date() }, $setOnInsert: { _id: 'daily-scheduler' } },
      { upsert: true },
    );
  }

  /** Atomically reserves one message slot in the configured local calendar day. */
  async reserveDailySend(now: string): Promise<boolean> {
    const instant = new Date(now);
    if (Number.isNaN(instant.getTime())) throw new Error('now must be a valid date');
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const stored = await this.collection.findOne({ _id: 'daily-scheduler' });
      if (!stored || stored.control.paused) return false;
      const control = stored.control;
      if (!isValidDailyLimit(control.dailyLimit)) return false;
      const localDate = getLocalDateKey(instant.toISOString(), control.timeZone);
      if (stored.deliveryDate === localDate) {
        if (!Number.isInteger(stored.deliveryCount) || stored.deliveryCount >= control.dailyLimit) return false;
        const increment = await this.collection.updateOne(
          { _id: 'daily-scheduler', 'control.paused': false, 'control.dailyLimit': control.dailyLimit, deliveryDate: localDate, deliveryCount: { $lt: control.dailyLimit } },
          { $inc: { deliveryCount: 1 }, $set: { updatedAt: instant } },
        );
        if (increment.modifiedCount === 1) return true;
      } else {
        const reset = await this.collection.updateOne(
          { _id: 'daily-scheduler', 'control.paused': false, 'control.dailyLimit': control.dailyLimit, $or: [{ deliveryDate: { $ne: localDate } }, { deliveryDate: { $exists: false } }] },
          { $set: { deliveryDate: localDate, deliveryCount: 1, updatedAt: instant } },
        );
        if (reset.modifiedCount === 1) return true;
      }
    }
    return false;
  }
}

/**
 * Persists the supervised-worker heartbeat. The document id is derived from the worker name so each worker proves its
 * own liveness; an unknown worker name is rejected before it can create a stray document.
 */
export class SchedulerHeartbeatRepository {
  private readonly collection: Collection<StoredSchedulerHeartbeat>;

  constructor(collection: Collection<StoredSchedulerHeartbeat>) { this.collection = collection; }

  async updateSchedulerHeartbeat(worker: SchedulerWorker, lastHeartbeatAt = new Date().toISOString()): Promise<void> {
    if (!isSchedulerWorker(worker)) throw new Error('worker must be a known scheduler worker');
    const instant = new Date(lastHeartbeatAt);
    if (Number.isNaN(instant.getTime())) throw new Error('lastHeartbeatAt must be a valid date');
    await this.collection.updateOne(
      { _id: `scheduler-heartbeat:${worker}` },
      { $set: { lastHeartbeatAt: instant.toISOString(), updatedAt: new Date() } },
      { upsert: true },
    );
  }

  async getSchedulerHeartbeat(worker: SchedulerWorker): Promise<SchedulerHeartbeat | undefined> {
    const stored = await this.collection.findOne({ _id: `scheduler-heartbeat:${worker}` });
    return stored ? { lastHeartbeatAt: stored.lastHeartbeatAt } : undefined;
  }
}

export interface JourneyItem {
  plan?: ApplicationPlan;
  id: string;
  saved: boolean;
  started: boolean;
  done: string[];
}

export type JourneyOperation = 'save' | 'unsave' | 'pause' | 'start' | 'check' | 'uncheck';
type StoredJourney = Omit<JourneyItem, 'id'> & { _id: string };

// Keep applicant choices separate from official records, which can be replaced on review.
export class JourneyRepository {
  private readonly collection: Collection<StoredJourney>;
  private readonly programs: OpportunityRepository;

  constructor(collection: Collection<StoredJourney>, programs: OpportunityRepository) {
    this.collection = collection;
    this.programs = programs;
  }

  async list(): Promise<JourneyItem[]> {
    const records = await this.collection.find({ $or: [{ saved: true }, { started: true }] }).toArray();
    return records.map(({ _id: id, saved, started, done, plan }) => ({
      id, saved, started, done, ...(plan ? { plan: planInput(plan) } : {}),
    }));
  }

  async savePlan(id: string, input: unknown): Promise<boolean> {
    if (typeof id !== 'string' || !id.trim() || id.length > 512) throw new Error('Opportunity unavailable');
    const plan = planInput(input);
    const program = await this.programs.get(id);
    if (!program || program.reviewStatus === 'rejected') throw new Error('Opportunity unavailable');
    const revision = plan.revision === 0 ? { $exists: false } : plan.revision;
    const result = await this.collection.updateOne({ _id: id, started: true, 'plan.revision': revision },
      { $set: { plan: { ...plan, revision: plan.revision + 1 } } });
    return result.matchedCount === 1;
  }

  async update(id: string, operation: JourneyOperation, task?: string): Promise<void> {
    if (typeof id !== 'string' || !id.trim() || id.length > 512) {
      throw new Error('Opportunity unavailable');
    }
    const record = await this.programs.get(id);
    if (!record || (record.reviewStatus === 'rejected' && operation !== 'unsave' && operation !== 'pause')) {
      throw new Error('Opportunity unavailable');
    }
    if (operation === 'pause') {
      await this.collection.updateOne({ _id: id, started: true }, { $set: { started: false, saved: true } });
      return;
    }
    if (operation === 'check' || operation === 'uncheck') {
      if (typeof task !== 'string' || !['deadline', 'requirements', 'documents', 'apply'].includes(task)) {
        throw new Error('Invalid checklist task');
      }
      const result = await this.collection.updateOne({ _id: id, started: true },
        operation === 'check' ? { $addToSet: { done: task } } : { $pull: { done: task } });
      if (!result.matchedCount) throw new Error('Start the checklist first');
      return;
    }
    if (operation === 'unsave') {
      await this.collection.updateOne({ _id: id }, { $set: { saved: false } });
      return;
    }
    if (operation !== 'save' && operation !== 'start') throw new Error('Invalid journey operation');
    await this.collection.updateOne({ _id: id }, {
      $set: operation === 'start' ? { saved: true, started: true } : { saved: true },
      $setOnInsert: operation === 'start' ? { done: [] } : { done: [], started: false },
    }, { upsert: true });
  }
}

export interface GradReachRepositories {
  extraction?: ExtractionStore;
  usage?: UsageStore;
  journey: JourneyRepository;
  profiles: ApplicantProfileRepository;
  candidates: ProfessorCandidateRepository;
  evidenceTriage: CandidateEvidenceTriageRepository;
  attempts: OutreachAttemptRepository;
  opportunities: OpportunityRepository;
  assessments: ProgramAssessmentRepository;
  schedulerControl: SchedulerControlRepository;
  schedulerHeartbeat: SchedulerHeartbeatRepository;
  discoverySchedule: AutomaticDiscoveryScheduleRepository;
  discoveryRuns: AutomaticDiscoveryRunRepository;
  opportunityDiscoveryRuns: OpportunityDiscoveryRunRepository;
  discoveryChecks: AutomaticDiscoveryEvidenceCheckRepository;
  savedLeadReprocessRuns: SavedLeadReprocessRunRepository;
  confirmedProfessors: ConfirmedProfessorRepository;
}

/** Creates repositories without creating indexes as a side effect of application startup. */
export function createRepositories(db: Db): GradReachRepositories {
  return buildRepositories((name) => db.collection(name));
}

export function createUserRepositories(db: Db, userId: string): GradReachRepositories {
  return { ...buildRepositories((name) => workspaceCollection(db, name, userId), runMonitor(db, userId)), extraction: new ExtractionStore(db, userId), usage: new UsageStore(db, userId) };
}

function buildRepositories(collection: <T extends Document>(name: string) => Collection<T>, monitor?: MonitorRun): GradReachRepositories {
  const opportunities = new OpportunityRepository(collection<StoredOpportunity>('opportunities'));
  return {
    profiles: new ApplicantProfileRepository(collection<StoredProfile>('applicant_profiles')),
    candidates: new ProfessorCandidateRepository(collection<StoredCandidate>('discovery_leads')),
    evidenceTriage: new CandidateEvidenceTriageRepository(collection<StoredCandidateTriage>('lead_triage_recommendations')),
    attempts: new OutreachAttemptRepository(collection<StoredAttempt>('outreach_attempts')),
    opportunities,
    journey: new JourneyRepository(collection<StoredJourney>('journey'), opportunities),
    assessments: new ProgramAssessmentRepository(collection<StoredProgramAssessment>('program_assessments')),
    schedulerControl: new SchedulerControlRepository(collection<StoredSchedulerControl>('outreach_control')),
    schedulerHeartbeat: new SchedulerHeartbeatRepository(collection<StoredSchedulerHeartbeat>('scheduler_heartbeat')),
    discoverySchedule: new AutomaticDiscoveryScheduleRepository(collection<StoredDiscoverySchedule>('discovery_schedule')),
    discoveryRuns: new AutomaticDiscoveryRunRepository(collection<StoredDiscoveryRun>('discovery_job_runs'), monitor),
    opportunityDiscoveryRuns: new OpportunityDiscoveryRunRepository(collection<StoredDiscoveryRun>('discovery_job_runs'), monitor),
    discoveryChecks: new AutomaticDiscoveryEvidenceCheckRepository(collection<StoredDiscoveryCheck>('discovery_evidence_checks')),
    savedLeadReprocessRuns: new SavedLeadReprocessRunRepository(collection<StoredSavedLeadReprocessRun>('saved_lead_reprocess_runs')),
    confirmedProfessors: new ConfirmedProfessorRepository(collection<StoredConfirmedProfessor>('confirmed_professors')),
  };
}

/** Creates the opportunity browse/deduplication indexes and dated assessment history index. */
export async function createPhase4Indexes(db: Db): Promise<void> {
  await assertOpportunityCollectionMigrated(db);
  const opportunities = db.collection<StoredOpportunity>('opportunities');
  await opportunities.createIndex({ 'opportunity.type': 1, 'opportunity.country': 1, 'opportunity.institution': 1, 'opportunity.name': 1 }, { name: 'opportunities_by_type_country_identity' });
  await opportunities.createIndex({ canonicalIdentityHash: 1 }, { name: 'opportunities_by_canonical_identity' });
  await opportunities.createIndex({ canonicalSourceHash: 1 }, { name: 'opportunities_by_canonical_source', sparse: true });
  await opportunities.createIndex({ canonicalIdentityClaimHash: 1 }, { name: 'opportunities_unique_identity_claim', unique: true, sparse: true });
  await opportunities.createIndex({ canonicalSourceClaimHash: 1 }, { name: 'opportunities_unique_source_claim', unique: true, sparse: true });
  await db.collection<StoredProgramAssessment>('program_assessments').createIndex(
    { 'assessment.programId': 1, 'assessment.assessedAt': -1 }, { name: 'assessments_by_program_and_date' },
  );
}

/** Run as an explicit deployment step after reviewing the target database. */
export async function createPhase2Indexes(db: Db): Promise<void> {
  await assertDiscoveryCollectionsMigrated(db);
  await db.collection<StoredCandidate>('discovery_leads').createIndex(
    { normalizedEmail: 1 },
    { name: 'unique_normalized_candidate_email', unique: true, sparse: true },
  );
  await db.collection<StoredAttempt>('outreach_attempts').createIndex(
    { 'attempt.scheduledFor': 1 },
    { name: 'attempts_by_scheduled_time' },
  );
  await db.collection<StoredAttempt>('outreach_attempts').createIndex(
    { 'attempt.candidateId': 1 },
    { name: 'attempts_by_candidate' },
  );
}

export interface ConnectedMongoStorage {
  client: MongoClient;
  repositories: GradReachRepositories;
  close(): Promise<void>;
}

export async function connectMongoStorage(
  uri = process.env.MONGODB_URI,
  databaseName?: string,
): Promise<ConnectedMongoStorage> {
  if (!uri?.trim()) throw new Error('MONGODB_URI must be configured before using MongoDB storage');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const selectedDatabase = databaseName ?? process.env.MONGODB_DATABASE;
    const db = selectedDatabase ? client.db(selectedDatabase) : client.db();
    await assertDiscoveryCollectionsMigrated(db);
    await assertOpportunityCollectionMigrated(db);
    return {
      client,
      repositories: createRepositories(db),
      close: () => client.close(),
    };
  } catch (error) {
    try {
      await client.close();
    } catch {
      // Cleanup failures must not replace the connection error and its safe diagnostics.
    }
    throw error;
  }
}

// Web accounts never use the legacy CLI collections or shared Gmail worker.
let workspaceIndexes: Promise<void> | undefined;
export async function connectUserMongoStorage(userId: string): Promise<ConnectedMongoStorage> {
  if (!userId?.trim()) throw new Error('Missing authenticated account');
  const uri = process.env.MONGODB_URI;
  if (!uri?.trim()) throw new Error('MONGODB_URI must be configured before using MongoDB storage');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DATABASE || undefined);
    workspaceIndexes ??= createWorkspaceIndexes(db).catch((error) => {
      workspaceIndexes = undefined;
      throw error;
    });
    await workspaceIndexes;
    return { client, repositories: createUserRepositories(db, userId), close: () => client.close() };
  } catch (error) {
    await client.close();
    throw error;
  }
}
