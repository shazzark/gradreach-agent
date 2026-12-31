import { answerQuestion } from '../src/web/assistant.ts';
import { extractionSources } from '../src/web/extraction-sources.ts';
import { runManualDiscovery } from '../src/application/automatic-discovery.ts';
import { acceptDiscoveredProfessorLead } from '../src/application/discovery-lead-review.ts';
import { OFFICIAL_HOSTS_BY_REGION } from '../src/config/official-host-allowlist.ts';
import { loadMatchFeed } from '../src/web/journey-model.ts';
import { saveApplicantProfile } from '../src/web/owner-workflows.ts';
import { readProfilePreferenceList } from '../src/application/profile-preferences.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import '../src/infrastructure/local-env.ts';
import { createWorkspaceIndexes, workspaceCollection } from '../src/infrastructure/workspace-collection.ts';
import { MongoClient } from 'mongodb';
import type { Db, Document } from 'mongodb';
import { runOpportunityDiscovery } from '../src/application/opportunity-discovery.ts';
import { reviewProgramOpportunity } from '../src/web/owner-workflows.ts';
import { parseApplicantProfile } from '../src/domain/applicant-profile.ts';
import { createPhase2Indexes, createPhase4Indexes, createUserRepositories, createRepositories } from '../src/infrastructure/mongo-storage.ts';
import { migrateDiscoveryCollections } from '../src/infrastructure/discovery-collection-migration.ts';
import { assertOpportunityCollectionMigrated, migrateOpportunityCollection, opportunityIdentityHash, opportunitySourceHash } from '../src/infrastructure/opportunity-collection-migration.ts';
import { safeFailureRecord } from '../src/infrastructure/sanitized-failure.ts';
import type { OutreachAttempt, ProfessorCandidate } from '../src/domain/outreach-queue.ts';
import type { ProgramAssessment, ProgramRecord } from '../src/domain/program-assessment.ts';
import type { OpportunityDiscoveryRun } from '../src/domain/opportunity-discovery.ts';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';

// Two gates protect live deployments: a stray MONGODB_TEST_URI in .env must not make a
// plain `npm test` write to that database. RUN_MONGODB_INTEGRATION=true is the explicit
// opt-in (`npm run test:mongodb` sets it) and MONGODB_TEST_URI names the isolated target.
// Once both are set this proof must run, or fail loudly if that deployment is unreachable.
const mongoUri = getEnabledMongoTestUri({
  enabled: process.env.RUN_MONGODB_INTEGRATION,
  uri: process.env.MONGODB_TEST_URI,
});
const examplePath = new URL('../private.profile.example.json', import.meta.url);
const testCollections = [
  'workspace_applicant_profiles', 'workspace_discovery_leads', 'workspace_opportunities', 'workspace_journey', 'workspace_discovery_schedule',
  'workspace_discovery_job_runs', 'workspace_discovery_evidence_checks', 'workspace_confirmed_professors', 'workspace_outreach_control', 'workspace_scheduler_heartbeat', 'workspace_outreach_attempts',
  'workspace_lead_triage_recommendations', 'workspace_program_assessments', 'workspace_saved_lead_reprocess_runs',
  'applicant_profiles', 'professor_candidates', 'candidate_evidence_triage', 'discovery_leads', 'lead_triage_recommendations', 'programs', 'opportunities', 'program_assessments', 'outreach_control', 'outreach_attempts',
  'discovery_job_runs', 'discovery_schedule',
  'saved_lead_reprocess_runs', 'confirmed_professors', 'scheduler_heartbeat',
];

/** Names the configured deployment without echoing credentials from the URI. */
function describeMongoEndpoint(client: MongoClient): string {
  const { hosts, srvHost } = client.options;
  if (srvHost) return `${srvHost} (SRV)`;
  const addresses = hosts.map((host) => host.toString());
  return addresses.length > 0 ? addresses.join(', ') : 'the configured MongoDB deployment';
}

function sampleCandidate(id: string, email: string): ProfessorCandidate {
  return {
    id,
    name: `Synthetic Professor ${id}`,
    institution: 'Example University',
    country: 'Example country',
    officialEmail: email,
    status: 'researching',
    approvedForSending: false,
    priority: 1,
  };
}

const sampleProgram: ProgramRecord = {
  id: 'synthetic-msc', type: 'msc_program', institution: 'Example University', name: 'MSc Example', country: 'Example country', intake: '2027',
  sourceEvidence: { sourceUrl: 'https://example.edu/msc-example', checkedAt: '2026-10-22T08:00:00Z', excerpt: 'MSc Example studies distributed systems.', uncertainty: '', verification: 'reviewed' },
  lastCheckedAt: '2026-10-22T08:00:00Z',
  fitExplanation: { outcome: 'potential_fit', reasons: ['Official-source evidence matches one saved research interest.'] },
  eligibilityStatus: 'unclear', reviewStatus: 'pending',
};

function sampleAssessment(assessedAt: string): ProgramAssessment {
  const finding = { outcome: 'unclear' as const, reasons: ['Synthetic fixture.'], evidence: [] };
  return { programId: sampleProgram.id, assessedAt, admissions: finding, english: finding, tuition: finding, funding: finding, intake: finding, deadline: finding, overall: 'unclear' };
}

test('Mongo profile, candidate, program, assessment and scheduler repositories preserve storage boundaries', {
  skip: !mongoUri ? 'Set MONGODB_TEST_URI and opt in with RUN_MONGODB_INTEGRATION=true (npm run test:mongodb) to run MongoDB integration checks' : false,
}, async (t) => {
  assertMongoTestUri(mongoUri!);

  const client = new MongoClient(mongoUri!);
  let stage = 'client_connect';
  let connectionFailure: Error | undefined;
  let db!: Db;
  try {
    try {
      await client.connect();
    } catch {
      connectionFailure = new Error(
        `MONGODB_TEST_URI is set but MongoDB at ${describeMongoEndpoint(client)} is unreachable. `
          + 'Start MongoDB at that address, or unset MONGODB_TEST_URI to skip MongoDB integration checks.',
      );
      throw connectionFailure;
    }
    db = client.db('gradreach_test');
    stage = 'discovery_migration';
    await migrateDiscoveryCollections(db);
    stage = 'opportunity_collection_migration';
    const legacyApproved = {
      id: 'legacy-award-approved', kind: 'scholarship' as const, institution: 'Synthetic Foundation', name: 'Systems Award', country: 'Example country', intake: '2027',
      sourceEvidence: { sourceUrl: 'https://foundation.example/award', checkedAt: '2026-10-20T08:00:00Z', excerpt: 'Official scholarship award page.', uncertainty: '', verification: 'reviewed' as const },
      fitExplanation: { outcome: 'potential_fit' as const, reasons: ['One saved interest matches.'] }, eligibilityStatus: 'unclear' as const,
      reviewStatus: 'approved' as const, reviewedAt: '2026-10-21T08:00:00Z', fundingDetails: { summary: 'Synthetic funded award.', evidence: { sourceUrl: 'https://foundation.example/award', checkedAt: '2026-10-20T08:00:00Z', excerpt: 'Funding is available.', uncertainty: '', verification: 'reviewed' as const } },
    };
    const legacyDocument = { _id: legacyApproved.id, program: legacyApproved, updatedAt: new Date('2026-10-21T08:00:00Z'), preservedMetadata: 'synthetic-state' };
    const migratedRecord = { ...legacyApproved, type: legacyApproved.kind } as unknown as ProgramRecord;
    delete (migratedRecord as ProgramRecord & { kind?: string }).kind;
    const identityHash = opportunityIdentityHash(migratedRecord);
    const sourceHash = opportunitySourceHash(migratedRecord);
    const alreadyCopied = { ...legacyDocument, opportunity: migratedRecord, canonicalIdentityHash: identityHash, canonicalIdentityClaimHash: identityHash, canonicalSourceHash: sourceHash, canonicalSourceClaimHash: sourceHash } as Document & { _id: string };
    delete alreadyCopied.program;
    const legacyPending = { ...legacyApproved, id: 'legacy-award-pending', name: 'Systems Award Variant', kind: 'company_graduate_program' as const,
      sourceEvidence: { ...legacyApproved.sourceEvidence, sourceUrl: 'https://company.example/graduate' }, reviewStatus: 'pending' as const };
    delete (legacyPending as Partial<typeof legacyPending>).reviewedAt;
    await db.collection<Document & { _id: string }>('programs').insertMany([
      legacyDocument,
      { _id: 'legacy-award-pending', program: legacyPending, updatedAt: new Date('2026-10-22T08:00:00Z'), preservedMetadata: 'pending-state' },
    ]);
    await db.collection<Document & { _id: string }>('opportunities').insertOne(alreadyCopied);
    await assert.rejects(assertOpportunityCollectionMigrated(db), /legacy programs collection exists/);
    const migrated = await migrateOpportunityCollection(db);
    assert.deepEqual(migrated, { migrated: 1, alreadyPresent: 1 });
    assert.deepEqual(await migrateOpportunityCollection(db), { migrated: 0, alreadyPresent: 0 });
    await assert.doesNotReject(assertOpportunityCollectionMigrated(db));
    assert.equal((await db.listCollections({}, { nameOnly: true }).toArray()).some((collection) => collection.name === 'programs'), false);
    const migratedOpportunity = await db.collection<Document & { _id: string }>('opportunities').findOne({ _id: legacyApproved.id });
    assert.equal((migratedOpportunity?.opportunity as ProgramRecord).type, 'scholarship');
    assert.equal((migratedOpportunity?.opportunity as ProgramRecord).kind, undefined);
    assert.equal((migratedOpportunity?.opportunity as ProgramRecord).reviewStatus, 'approved');
    assert.equal((migratedOpportunity?.opportunity as ProgramRecord).reviewedAt, legacyApproved.reviewedAt);
    assert.deepEqual((migratedOpportunity?.opportunity as ProgramRecord).fitExplanation, legacyApproved.fitExplanation);
    assert.equal((migratedOpportunity?.opportunity as ProgramRecord).sourceEvidence?.sourceUrl, legacyApproved.sourceEvidence.sourceUrl);
    assert.equal(migratedOpportunity?.preservedMetadata, 'synthetic-state');
    stage = 'index_creation';
    await createPhase2Indexes(db);
    await createPhase4Indexes(db);
    const repositories = createRepositories(db);
    const profile = parseApplicantProfile(JSON.parse(await readFile(examplePath, 'utf8')) as unknown);

    stage = 'web_account_isolation';
    await createWorkspaceIndexes(db);
    assert.throws(() => createUserRepositories(db, ''));
    const aliceCollection = workspaceCollection(db, 'discovery_leads', 'alice');
    await assert.rejects(aliceCollection.findOne({ _id: { $in: ['same'] } } as never), /Unsupported workspace record filter/);
    await assert.rejects(aliceCollection.findOne({ _id: { $ne: 'same', $gt: '' } } as never), /Unsupported workspace record filter/);
    await assert.rejects(aliceCollection.findOne({ $or: 'not-an-array' } as never), /Invalid workspace filter/);
    const alice = createUserRepositories(db, 'alice');
    const bob = createUserRepositories(db, 'bob');
    const preferences = new FormData();
    preferences.append('targetCountry', 'japan');
    preferences.append('targetCountry', 'Holy See');
    preferences.append('researchInterest', 'Distributed systems');
    const edited = structuredClone(profile);
    edited.applicant.academicBackground = {
      residenceCountry: 'Japan', researchExperience: 'Synthetic research note',
      publications: 'Synthetic conference', studyFormat: 'mixed',
    };
    edited.applicant.target.countries = readProfilePreferenceList(preferences, 'targetCountry', 'countries');
    edited.applicant.target.researchInterests = readProfilePreferenceList(preferences, 'researchInterest', 'researchInterests');
    await saveApplicantProfile({ repositories: alice, edited });
    const restored = await createUserRepositories(db, 'alice').profiles.get('primary');
    assert.deepEqual(restored?.applicant.academicBackground, edited.applicant.academicBackground);
    assert.equal(await bob.profiles.get('primary'), undefined);
    assert.deepEqual(restored?.applicant.target.countries, ['Japan', 'Holy See']);
    assert.deepEqual(restored?.applicant.target.researchInterests, ['Distributed systems']);
    await alice.profiles.save('primary', profile);
    assert.equal(await bob.profiles.get('primary'), undefined);
    assert.equal(await repositories.profiles.get('primary'), undefined);
    await alice.candidates.save(sampleCandidate('same', 'test@example.edu'));
    assert.equal(await bob.candidates.delete('same'), false);
    assert.deepEqual(await bob.candidates.list(), []);
    await assert.rejects(bob.candidates.get({ userId: 'alice', key: 'same' } as unknown as string));
    await bob.candidates.save({ ...sampleCandidate('same', 'test@example.edu'), name: 'Bob fixture' });
    await assert.rejects(bob.candidates.save(sampleCandidate('other', 'test@example.edu')), { code: 11000 });
    assert.equal((await alice.candidates.get('same'))?.name, 'Synthetic Professor same');
    assert.equal(await bob.candidates.delete('same'), true);
    assert.equal((await alice.candidates.list()).length, 1);
    const questionTime = new Date('2026-10-23T12:00:00Z');
    await alice.opportunities.save({ ...sampleProgram, reviewStatus: 'approved',
      sourceEvidence: { ...sampleProgram.sourceEvidence!, excerpt: 'Minimum GPA: 3.2/4.' } });
    await bob.profiles.save('primary', profile);
    assert.equal((await answerQuestion(alice, 'GPA?', sampleProgram.id, questionTime)).answers.length, 1);
    assert.deepEqual((await answerQuestion(bob, 'GPA?', sampleProgram.id, questionTime)).answers, []);
    assert.deepEqual((await answerQuestion(bob, 'GPA?', undefined, questionTime)).answers, []);
    await bob.profiles.delete('primary');
    await alice.opportunities.save(sampleProgram);
    assert.equal(await bob.opportunities.findDuplicate(sampleProgram), undefined);
    const programId = sampleProgram.id;
    await assert.rejects(bob.journey.update(programId, 'save'), /unavailable/);
    await bob.opportunities.save(sampleProgram);
    await alice.journey.update(programId, 'save');
    assert.deepEqual(await alice.journey.list(), [{ id: programId, saved: true, started: false, done: [] }]);
    await assert.rejects(alice.journey.update(programId, 'check', 'deadline'), /Start the checklist/);
    await alice.journey.update(programId, 'start');
    await assert.rejects(alice.journey.update(programId, 'check', 'invalid'), /Invalid checklist task/);
    await Promise.all(['deadline', 'deadline', 'documents'].map(task => alice.journey.update(programId, 'check', task)));
    await alice.journey.update(programId, 'uncheck', 'documents');
    await alice.journey.update(programId, 'unsave');
    assert.deepEqual(await alice.journey.list(), [{ id: programId, saved: false, started: true, done: ['deadline'] }]);
    await alice.journey.update(programId, 'check', 'apply');
    await alice.journey.update(programId, 'pause');
    const reopened = createUserRepositories(db, 'alice');
    const feed = await loadMatchFeed(reopened);
    assert.equal(feed.items[0]?.id, programId);
    assert.deepEqual(feed.progress, [{ id: programId, saved: true, started: false, done: ['deadline', 'apply'] }]);
    await reopened.journey.update(programId, 'start');
    assert.deepEqual((await reopened.journey.list())[0]?.done, ['deadline', 'apply']);
    await bob.opportunities.setReviewStatus(programId, 'rejected', new Date().toISOString(), 'unclear');
    await assert.rejects(bob.journey.update(programId, 'start'), /unavailable/);
    assert.deepEqual(await bob.journey.list(), []);
    assert.equal((await alice.opportunities.findDuplicate(sampleProgram))?.id, sampleProgram.id);
    assert.equal(await alice.discoverySchedule.acquireManualSearch('same'), true);
    assert.equal(await bob.discoverySchedule.acquireManualSearch('same'), true);
    await bob.discoverySchedule.releaseManualSearch('same');
    assert.equal(await alice.discoverySchedule.acquireManualSearch('other'), false);

    const sampleRun = {
      id: 'same-run', scheduledFor: '2026-10-20T09:00:00Z', startedAt: '2026-10-20T09:00:00Z',
      state: 'running' as const,
      counts: { searches: 0, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 },
    };
    assert.equal(await alice.discoveryRuns.claim(sampleRun), true);
    assert.equal(await bob.discoveryRuns.claim(sampleRun), true);
    await alice.discoveryRuns.recordProgress(sampleRun.id, { ...sampleRun.counts, searches: 1 }, 'searching');
    assert.equal((await alice.discoveryRuns.get(sampleRun.id))?.counts.searches, 1);
    assert.equal((await bob.discoveryRuns.get(sampleRun.id))?.counts.searches, 0);
    assert.equal(await bob.discoveryRuns.recoverInterrupted('2026-10-21T00:00:00Z', '2026-10-21T01:00:00Z'), 1);
    assert.equal((await alice.discoveryRuns.get(sampleRun.id))?.state, 'running');
    assert.equal((await bob.discoveryRuns.get(sampleRun.id))?.state, 'failed');

    const sharedProfessor = {
      stableId: 'same-professor', name: 'Synthetic Professor', institution: 'Example University', country: 'Canada',
      officialProfileUrl: 'https://example.edu/faculty/synthetic', researchEvidence: [],
      researchStatus: 'matched' as const, researchStatusExplanation: 'Synthetic test evidence.',
      duplicate: false, sourceReports: ['synthetic'], localOwnerDecision: 'pending' as const,
      approved: false as const, queued: false as const, sent: false as const,
    };
    assert.equal(await alice.confirmedProfessors.upsert(sharedProfessor), 'inserted');
    assert.deepEqual(await bob.confirmedProfessors.list(), []);
    assert.equal(await bob.confirmedProfessors.upsert(sharedProfessor), 'inserted');
    assert.equal(await alice.confirmedProfessors.upsert(sharedProfessor), 'updated');
    assert.equal((await bob.confirmedProfessors.list()).length, 1);

    const sameAttempt: OutreachAttempt = {
      candidateId: 'same', recipientEmail: 'test@example.edu',
      scheduledFor: '2026-10-19T10:00:00Z', state: 'queued',
    };
    await alice.attempts.record(sameAttempt);
    assert.deepEqual(await bob.attempts.listAll(), []);
    await bob.attempts.record(sameAttempt);
    const claimedAlice = await alice.attempts.claimForDelivery(sameAttempt, '2026-10-19T09:00:00Z', 3);
    assert.equal(claimedAlice?.state, 'sending');
    assert.equal((await bob.attempts.listAll())[0]?.state, 'queued');

    const sharedCheck = { id: 'same-run:same', candidateId: 'same', sourceUrl: 'https://example.edu/', checkedAt: '2026-10-19T10:00:00Z', runId: 'same-run', outcome: 'checked' as const };
    await alice.discoveryChecks.save(sharedCheck);
    assert.equal(await alice.discoveryChecks.has('same', 'same-run'), true);
    assert.equal(await bob.discoveryChecks.has('same', 'same-run'), false);
    assert.deepEqual(await bob.discoveryChecks.list(), []);

    const control = { paused: false, timeZone: 'Africa/Lagos', dailyLimit: 5 };
    await alice.schedulerControl.save(control);
    await bob.schedulerControl.save(control);
    const reservations = await Promise.all(Array.from({ length: 8 }, () =>
      alice.schedulerControl.reserveDailySend('2026-10-19T10:00:00Z')));
    assert.equal(reservations.filter(Boolean).length, 5);
    assert.equal(await bob.schedulerControl.reserveDailySend('2026-10-19T10:00:00Z'), true);
    await alice.schedulerHeartbeat.updateSchedulerHeartbeat('discovery', '2026-10-19T10:00:00Z');
    assert.equal(await bob.schedulerHeartbeat.getSchedulerHeartbeat('discovery'), undefined);

    stage = 'profile_storage';
    await repositories.profiles.save('synthetic-profile', profile);
    assert.deepEqual(await repositories.profiles.get('synthetic-profile'), profile);

    stage = 'candidate_storage';
    await repositories.candidates.save(sampleCandidate('candidate-a', 'a@example.edu'));
    await repositories.candidates.save({ ...sampleCandidate('candidate-b', 'b@example.edu'), evidenceStatus: 'unverified-host' });
    assert.equal((await repositories.candidates.get('candidate-b'))?.evidenceStatus, 'unverified-host');
    assert.deepEqual((await repositories.candidates.list()).map((candidate) => candidate.id), ['candidate-a', 'candidate-b']);
    assert.deepEqual(await repositories.candidates.get('candidate-a'), sampleCandidate('candidate-a', 'a@example.edu'));
    await assert.rejects(
      repositories.candidates.save(sampleCandidate('candidate-c', ' A@EXAMPLE.edu ')),
      (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && error.code === 11000,
    );
    assert.equal(await repositories.candidates.delete('candidate-a'), true);

    stage = 'program_and_assessment_storage';
    await repositories.opportunities.save(sampleProgram);
    assert.deepEqual(await repositories.opportunities.get(sampleProgram.id), sampleProgram);
    assert.equal((await repositories.opportunities.list()).length, 3);
    assert.deepEqual(await repositories.opportunities.saveDiscovered({ ...sampleProgram, id: 'duplicate-source', name: 'Other title, same official source' }), { id: sampleProgram.id, duplicate: true, reason: 'source' });
    assert.deepEqual(await repositories.opportunities.saveDiscovered({ ...sampleProgram, id: 'duplicate-identity', sourceEvidence: { ...sampleProgram.sourceEvidence!, sourceUrl: 'https://example.edu/another-source' } }), { id: sampleProgram.id, duplicate: true, reason: 'identity' });
    const updatedOpportunity = { ...sampleProgram, fitExplanation: { outcome: 'unclear' as const, reasons: ['Saved explanation was updated.'] } };
    await repositories.opportunities.save(updatedOpportunity);
    assert.deepEqual(await repositories.opportunities.get(sampleProgram.id), updatedOpportunity);
    assert.equal(await repositories.opportunities.setReviewStatus(sampleProgram.id, 'approved', '2026-10-22T09:00:00Z', 'unclear'), true);
    assert.equal((await repositories.opportunities.get(sampleProgram.id))?.reviewStatus, 'approved');
    assert.equal((await repositories.opportunities.get(sampleProgram.id))?.eligibilityStatus, 'unclear');
    await repositories.assessments.save(sampleAssessment('2026-10-19T10:00:00+01:00'));
    await repositories.assessments.save(sampleAssessment('2026-10-20T10:00:00Z'));
    assert.deepEqual(await repositories.assessments.latest(sampleProgram.id), sampleAssessment('2026-10-20T10:00:00.000Z'));

    stage = 'scheduler_storage';
    const schedulerControl = { paused: true, timeZone: 'Africa/Lagos', dailyLimit: 5 };
    await repositories.schedulerControl.save(schedulerControl);
    assert.deepEqual(await repositories.schedulerControl.get(), schedulerControl);
    await assert.rejects(repositories.schedulerControl.save({ ...schedulerControl, dailyLimit: 6 }), /dailyLimit must be an integer from 1 to 5/);
    assert.equal(await repositories.schedulerControl.reserveDailySend('2026-10-19T10:00:00Z'), false);
    await repositories.schedulerControl.save({ ...schedulerControl, paused: false });
    for (let index = 0; index < 5; index += 1) assert.equal(await repositories.schedulerControl.reserveDailySend(`2026-10-19T10:0${index}:00Z`), true);
    assert.equal(await repositories.schedulerControl.reserveDailySend('2026-10-19T10:05:00Z'), false);
    assert.equal(await repositories.schedulerControl.reserveDailySend('2026-10-20T00:00:00Z'), true);

    // Worker supervision: each worker owns a single heartbeat document, and an unknown worker cannot create one.
    assert.equal(await repositories.schedulerHeartbeat.getSchedulerHeartbeat('outreach'), undefined);
    await repositories.schedulerHeartbeat.updateSchedulerHeartbeat('outreach', '2026-10-19T10:06:00Z');
    await repositories.schedulerHeartbeat.updateSchedulerHeartbeat('discovery', '2026-10-19T10:06:30Z');
    assert.deepEqual(await repositories.schedulerHeartbeat.getSchedulerHeartbeat('outreach'), { lastHeartbeatAt: '2026-10-19T10:06:00.000Z' });
    await repositories.schedulerHeartbeat.updateSchedulerHeartbeat('outreach', '2026-10-19T10:07:00Z');
    assert.deepEqual(await repositories.schedulerHeartbeat.getSchedulerHeartbeat('outreach'), { lastHeartbeatAt: '2026-10-19T10:07:00.000Z' });
    assert.deepEqual(await repositories.schedulerHeartbeat.getSchedulerHeartbeat('discovery'), { lastHeartbeatAt: '2026-10-19T10:06:30.000Z' });
    await assert.rejects(repositories.schedulerHeartbeat.updateSchedulerHeartbeat('mailer' as never), /known scheduler worker/);
    await assert.rejects(repositories.schedulerHeartbeat.updateSchedulerHeartbeat('outreach', 'not-a-date'), /lastHeartbeatAt must be a valid date/);

    stage = 'manual_search_lock';
    const lockClaims = await Promise.all(Array.from({ length: 12 }, (_, index) =>
      repositories.discoverySchedule.acquireManualSearch(`search-${index}`)));
    assert.equal(lockClaims.filter(Boolean).length, 1);
    const winner = lockClaims.indexOf(true);
    await repositories.discoverySchedule.releaseManualSearch('other-search');
    assert.equal(await repositories.discoverySchedule.acquireManualSearch('blocked-search'), false);
    await repositories.discoverySchedule.releaseManualSearch(`search-${winner}`);
    assert.equal(await repositories.discoverySchedule.acquireManualSearch('next-search'), true);
    await repositories.discoverySchedule.releaseManualSearch('next-search');

    stage = 'discovery_run_diagnostic_storage';
    const discoveryRun = {
      id: 'synthetic-diagnostic-run', hostless: true, mode: 'hybrid' as const, scheduledFor: '2026-10-20T09:00:00.000Z', startedAt: '2026-10-20T09:00:00.000Z',
      country: 'Synthetic country', state: 'completed' as const,
      counts: { searches: 1, results: 1, saved: 0, duplicates: 0, rejections: 1, fetchFailures: 0, inspected: 0, inspectionFailures: 0 },
      resultDiagnostics: [{ resultNumber: 1, stage: 'professor_evidence' as const, reason: 'no_named_professor_identity' }],
    };
    assert.equal(await repositories.discoveryRuns.claim({ ...discoveryRun, state: 'running' }), true);
    await repositories.discoveryRuns.finish(discoveryRun);
    assert.deepEqual((await repositories.discoveryRuns.list(10)).find((item) => item.id === discoveryRun.id), discoveryRun);
    const storedRun = await db.collection<Document & { _id: string }>('discovery_job_runs').findOne({ _id: discoveryRun.id });
    const serializedRun = JSON.stringify(storedRun?.run);
    assert.equal(serializedRun.includes('query-canary'), false);
    assert.equal(serializedRun.includes('profile-canary'), false);

    stage = 'opportunity_run_history_claim';
    const opportunityRun: OpportunityDiscoveryRun = {
      system: 'opportunity', id: 'opportunity_synthetic-run', trigger: 'manual', startedAt: '2026-10-22T08:00:00Z',
      countries: ['Belgium'], state: 'running', counts: { searches: 1, results: 2, pagesFetched: 1, interestMatches: 1, saved: 0, duplicates: 0, rejected: 1, failures: 0 },
      sources: [], stopReasons: [],
    };
    assert.equal(await repositories.opportunityDiscoveryRuns.claim(opportunityRun), true);
    stage = 'opportunity_run_history_duplicate_claim';
    assert.equal(await repositories.opportunityDiscoveryRuns.claim(opportunityRun), false);
    stage = 'opportunity_run_history_source_progress';
    await repositories.opportunityDiscoveryRuns.recordSource(opportunityRun.id, {
      country: 'Belgium', source: 'university', hosts: ['eng.kuleuven.be'], state: 'completed',
      counts: { searches: 1, results: 2, pagesFetched: 1, interestMatches: 1, saved: 0, duplicates: 0, rejected: 1, failures: 0 }, stopReasons: ['no_interest_match'],
    });
    stage = 'opportunity_run_history_finish';
    await repositories.opportunityDiscoveryRuns.finish({
      ...opportunityRun,
      state: 'completed',
      completedAt: '2026-10-22T08:01:00Z',
      // finish replaces the stored run document, so carry forward progress recorded separately.
      sources: [{
        country: 'Belgium', source: 'university', hosts: ['eng.kuleuven.be'], state: 'completed',
        counts: { searches: 1, results: 2, pagesFetched: 1, interestMatches: 1, saved: 0, duplicates: 0, rejected: 1, failures: 0 },
        stopReasons: ['no_interest_match'],
      }],
    });
    stage = 'opportunity_run_history_readback';
    const savedOpportunityRun = (await repositories.opportunityDiscoveryRuns.list()).find((item) => item.id === opportunityRun.id);
    assert.equal(savedOpportunityRun?.sources[0]?.country, 'Belgium');
    assert.equal((await repositories.discoveryRuns.list(50)).some((item) => item.id === opportunityRun.id), false);
    const opportunityRunJson = JSON.stringify(savedOpportunityRun);
    assert.equal(opportunityRunJson.includes('private query'), false);
    assert.equal(opportunityRunJson.includes('secret token'), false);

    stage = 'account_professor_search_and_review';
    const professorAccount = createUserRepositories(db, 'professor-workflow');
    await professorAccount.profiles.save('primary', edited);
    const preferencesFromDb = await professorAccount.profiles.get('primary');
    assert.ok(preferencesFromDb);
    const professorUrl = 'https://www.kurims.kyoto-u.ac.jp/people/ada';
    const searchProfessor = () => runManualDiscovery({
      repositories: {
        candidates: professorAccount.candidates, profile: professorAccount.profiles,
        schedule: professorAccount.discoverySchedule, runs: professorAccount.discoveryRuns,
        checks: professorAccount.discoveryChecks, confirmedProfessors: professorAccount.confirmedProfessors,
      },
      configuredCountries: preferencesFromDb.applicant.target.countries,
      verifiedCountries: Object.keys(OFFICIAL_HOSTS_BY_REGION),
      officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: {},
      provider: { async search() {
        return [professorUrl, 'https://unreviewed.invalid/profile'].map(url => ({ title: 'Professor profile', url, excerpt: 'Research profile.' }));
      } },
      async fetchPage(url) {
        assert.equal(url, professorUrl);
        return { url, html: '<h1>Dr Ada Lovelace</h1><p>Professor of Computing.</p><p>Dr Ada Lovelace researches distributed systems and network security for resilient systems.</p>' };
      },
    }, 'Japan');
    const professorStart = performance.now();
    const first = await searchProfessor();
    const professorMs = Math.round(performance.now() - professorStart);
    assert.ok('id' in first && first.id);
    assert.equal(first.counts.professorsSaved, 1);
    assert.equal(first.counts.rejections, 1);
    assert.equal(first.counts.pageFetches, 1);
    const [lead] = await professorAccount.candidates.list();
    assert.ok(lead);
    const reviewedLead = acceptDiscoveredProfessorLead(lead);
    await professorAccount.candidates.save(reviewedLead);
    const again = await searchProfessor();
    assert.equal(again.counts.duplicates, 1);
    assert.equal(again.counts.saved, 0);
    const freshClient = new MongoClient(mongoUri!);
    try {
      const workspace = createUserRepositories(freshClient.db(), 'professor-workflow');
      const other = createUserRepositories(freshClient.db(), 'other-applicant');
      const history = await workspace.discoveryRuns.get(first.id);
      assert.equal(history?.state, 'completed');
      assert.equal((await workspace.confirmedProfessors.list()).length, 1);
      assert.ok((await extractionSources(workspace)).includes((await workspace.confirmedProfessors.list())[0]!.officialProfileUrl));
      assert.deepEqual(await extractionSources(other), []);
      const leads = await workspace.candidates.list();
      assert.equal(leads.length, 1);
      assert.deepEqual(leads[0]?.discoveryReview, reviewedLead.discoveryReview);
      assert.equal(leads[0]?.approvedForSending, false);
      assert.equal(await other.discoveryRuns.get(first.id), undefined);
      assert.equal(await other.candidates.get(lead.id), undefined);
      assert.deepEqual(await other.confirmedProfessors.list(), []);
      t.diagnostic(JSON.stringify({ fixture: 'professor', elapsedMs: professorMs, counts: history?.counts,
        reasons: history?.resultDiagnostics?.map(item => item.reason), repeatDuplicates: again.counts.duplicates }));
    } finally {
      await freshClient.close();
    }

    stage = 'account_program_discovery_and_review';
    const account = createUserRepositories(db, 'program-workflow');
    const programPreferences = structuredClone(profile);
    programPreferences.applicant.target.countries = ['Belgium'];
    programPreferences.applicant.target.researchInterests = ['distributed systems'];
    await account.profiles.save('primary', programPreferences);
    const mscUrl = 'https://www.ugent.be/msc';
    const grantUrl = 'https://erasmus-plus.ec.europa.eu/grant';
    const search = async (requestId: string) => runOpportunityDiscovery({
      repositories: account, profile: await account.profiles.get('primary'), requestId,
      now: () => new Date('2027-01-10T09:00:00Z'),
      provider: { async search(query) {
        const urls = query.includes('site:www.ugent.be') ? [mscUrl, 'https://unreviewed.invalid/msc']
          : query.includes('site:erasmus-plus.ec.europa.eu') ? [grantUrl] : [];
        return urls.map(url => ({ title: 'Search title', excerpt: '', url }));
      } },
      fetchPage: async url => ({ url, html: url === mscUrl
        ? '<h1>MSc Computing</h1><p>Study distributed systems in Belgium. Apply online using the graduate portal.</p>'
        : '<h1>Computing scholarship</h1><p>Funding for distributed systems in Belgium. Apply online using the scholarship portal.</p>' }),
    });
    const start = performance.now();
    const discovered = await search('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const elapsedMs = Math.round(performance.now() - start);
    assert.deepEqual(discovered.counts, {
      searches: 4, results: 3, pagesFetched: 2, interestMatches: 2, saved: 2, duplicates: 0, rejected: 1, failures: 0,
    });
    assert.ok(discovered.sources.some(source => source.stopReasons.includes('unverified_result_host')));
    assert.equal((await account.opportunityDiscoveryRuns.list())[0]?.sources.length, 4);
    assert.equal(await account.discoverySchedule.reserveSearch('2027-01-10', 0, 4), false);
    const matches = await account.opportunities.list();
    assert.deepEqual(matches.map(item => item.type).sort(), ['msc_program', 'scholarship']);
    for (const opportunity of matches) {
      assert.equal(opportunity.applicationInstructions?.evidence.verification, 'unreviewed');
      assert.equal(await bob.opportunities.get(opportunity.id), undefined);
      await assert.rejects(bob.journey.update(opportunity.id, 'save'), /unavailable/);
      await reviewProgramOpportunity({ repositories: account, programId: opportunity.id, decision: 'approved' });
      assert.equal((await account.opportunities.get(opportunity.id))?.applicationInstructions?.evidence.verification, 'reviewed');
      assert.equal((await account.assessments.latest(opportunity.id))?.overall, opportunity.type === 'msc_program' ? 'unclear' : undefined);
      await account.journey.update(opportunity.id, 'save');
      await account.journey.update(opportunity.id, 'start');
      await account.journey.update(opportunity.id, 'check', 'documents');
    }

    stage = 'account_opportunity_repeat_and_reload';
    const repeat = await search('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    assert.equal(repeat.counts.saved, 0);
    assert.equal(repeat.counts.duplicates, 2);
    assert.deepEqual(await bob.opportunityDiscoveryRuns.list(), []);
    assert.deepEqual(await bob.journey.list(), []);
    const reader = new MongoClient(mongoUri!);
    try {
      await reader.connect();
      const restoredAccount = createUserRepositories(reader.db(db.databaseName), 'program-workflow');
      const history = await restoredAccount.opportunityDiscoveryRuns.list();
      assert.deepEqual(history.find(run => run.id === discovered.id)?.counts, discovered.counts);
      assert.deepEqual(history.find(run => run.id === repeat.id)?.counts, repeat.counts);
      assert.deepEqual((await extractionSources(restoredAccount)).sort(), [grantUrl, mscUrl].sort());
      const restoredFeed = await loadMatchFeed(restoredAccount);
      assert.deepEqual(restoredFeed.items.map(item => item.source).sort(), [grantUrl, mscUrl]);
      assert.equal(restoredFeed.progress.length, 2);
      for (const item of restoredFeed.items) {
        assert.equal(item.instructions?.reviewed, true);
        assert.deepEqual(item.interests, ['distributed systems']);
        assert.equal(item.funding, item.kind === 'scholarship');
        assert.deepEqual(restoredFeed.progress.find(record => record.id === item.id),
          { id: item.id, saved: true, started: true, done: ['documents'] });
      }
    } finally {
      await reader.close();
    }
    t.diagnostic(JSON.stringify({ fixture: 'program-and-funding', elapsedMs, counts: discovered.counts,
      reasons: discovered.sources.map(source => source.stopReasons), repeatDuplicates: repeat.counts.duplicates }));

    stage = 'recheck_saved_evidence';
    const recheckAccount = createUserRepositories(db, 'refresh-fixture');
    const original = (await account.opportunities.list()).find(item => item.type === 'msc_program')!;
    await recheckAccount.opportunities.save(original);
    await recheckAccount.journey.update(original.id, 'start');
    const recheck = (date: string, text: string, id: string) => runOpportunityDiscovery({
      repositories: recheckAccount, profile: programPreferences, web: true, requestId: id.repeat(36),
      now: () => new Date(date), provider: { async search() { return []; } },
      fetchPage: async url => ({ url, html: '<h1>MSc Computing</h1><p>Study distributed systems in Belgium. ' + text + '</p>' }),
    });
    const refreshed = await recheck('2027-02-11', 'Apply online using the graduate portal.', 'a');
    assert.equal(refreshed.counts.pagesFetched, 1);
    assert.ok(refreshed.stopReasons.includes('source_refreshed'));
    assert.equal((await recheckAccount.opportunities.get(original.id))?.reviewStatus, 'approved');
    const recent = await recheck('2027-02-12', 'Unused', 'b');
    assert.equal(recent.counts.pagesFetched, 0);
    const failedCheck = await runOpportunityDiscovery({
      repositories: recheckAccount, profile: programPreferences, web: true, requestId: 'd'.repeat(36),
      now: () => new Date('2027-03-20'), provider: { async search() { return []; } },
      fetchPage: async () => { throw new Error('private upstream diagnostics'); },
    });
    assert.ok(failedCheck.stopReasons.includes('recheck_failed'));
    assert.equal(failedCheck.counts.searches, 3);
    assert.doesNotMatch(JSON.stringify(failedCheck), /private upstream/);
    assert.equal((await recheckAccount.opportunities.get(original.id))?.sourceEvidence?.checkedAt, '2027-02-11T00:00:00.000Z');
    const cooldown = await recheck('2027-03-20T12:00:00Z', 'Unused', 'e');
    assert.equal(cooldown.counts.pagesFetched, 0);
    const changed = await recheck('2027-04-01', 'Apply via the new portal.', 'c');
    assert.ok(changed.stopReasons.includes('source_changed'));
    const updated = await recheckAccount.opportunities.get(original.id);
    assert.equal(updated?.reviewStatus, 'pending');
    assert.equal(updated?.sourceEvidence?.verification, 'unreviewed');
    assert.equal(updated?.applicationInstructions?.summary, 'Apply via the new portal.');
    assert.equal((await recheckAccount.journey.list())[0]?.started, true);
    assert.equal((await account.opportunities.get(original.id))?.reviewStatus, 'approved');

    stage = 'discovery_incremental_restart_storage';
    const interruptedRun = {
      ...discoveryRun, id: 'synthetic-interrupted-run', scheduledFor: '2026-10-21T09:00:00.000Z', slotId: 'synthetic-slot',
      trigger: 'scheduled' as const, runKind: 'country' as const, workerId: 'synthetic-worker', taskName: 'Synthetic Task',
      country: 'Synthetic country', state: 'running' as const, resultDiagnostics: [],
    };
    assert.equal(await repositories.discoveryRuns.claim(interruptedRun), true);
    const durableDiagnostic = { resultNumber: 1, stage: 'professor_evidence' as const, reason: 'no_official_research_evidence', identityConfirmed: true, researchEvidenceFound: false, interestMatched: null, sameHostProfileLinksFetched: 2, savedRecords: [{ kind: 'confirmed_professor' as const, id: 'synthetic-professor' }] };
    await repositories.discoveryRuns.recordDiagnostic(interruptedRun.id, durableDiagnostic);
    await repositories.discoveryRuns.recordDiagnostic(interruptedRun.id, durableDiagnostic);
    await repositories.discoveryRuns.recordDiagnostic(interruptedRun.id, { ...durableDiagnostic, reason: 'token-canary' } as never);
    await repositories.discoveryRuns.recordProgress(interruptedRun.id, { ...interruptedRun.counts, searches: 1, results: 2, pageFetches: 3 }, 'fetching_pages');
    assert.equal((await repositories.discoveryRuns.get(interruptedRun.id))?.progressStage, 'fetching_pages');
    const countryOutcome = { mode: 'hybrid' as const, hostless: true, country: 'Synthetic country', runId: interruptedRun.id, state: 'completed' as const, counts: interruptedRun.counts };
    const { country: _country, ...batchBase } = interruptedRun;
    const syntheticBatch = { ...batchBase, id: 'synthetic-incremental-batch', scheduledFor: '2026-10-23T09:00:00.000Z', countries: ['Synthetic country'], runKind: 'batch' as const, countryOutcomes: [], state: 'running' as const };
    assert.equal(await repositories.discoveryRuns.claim(syntheticBatch), true);
    await repositories.discoveryRuns.recordCountryOutcome(syntheticBatch.id, { ...countryOutcome, state: 'failed' });
    await repositories.discoveryRuns.recordCountryOutcome(syntheticBatch.id, { ...countryOutcome, state: 'failed' });
    const durableBatch = await repositories.discoveryRuns.list(10);
    const batchRecord = durableBatch.find((item) => item.id === syntheticBatch.id);
    assert.deepEqual(batchRecord?.countryOutcomes, [{ ...countryOutcome, state: 'failed' }]);
    assert.deepEqual(await repositories.discoveryRuns.recoverInterrupted('2026-10-22T00:00:00.000Z', '2026-10-22T00:00:01.000Z'), 1);
    const recovered = (await repositories.discoveryRuns.list(10)).find((item) => item.id === interruptedRun.id)!;
    assert.equal(recovered.state, 'failed');
    assert.equal(recovered.failureCode, 'worker_interrupted');
    assert.deepEqual(recovered.resultDiagnostics, [durableDiagnostic]);
    assert.equal(recovered.counts.searches, 1);
    assert.equal(recovered.counts.results, 2);
    assert.equal(JSON.stringify(recovered).includes('query-canary'), false);
    assert.equal(JSON.stringify(recovered).includes('token-canary'), false);

    stage = 'saved_lead_reprocessing_run_storage';
    const reprocessRun = {
      id: 'synthetic-reprocess-run', state: 'running' as const, startedAt: '2026-10-20T10:00:00.000Z',
      counts: { inspected: 0, enriched: 0, unchanged: 0, failed: 0, pageFetches: 0 }, reasonCounts: {},
      omittedByLeadLimit: 0, duplicateIdentifiersSkipped: 0,
      results: [],
    };
    await repositories.savedLeadReprocessRuns.start(reprocessRun);
    const reprocessResult = {
      candidateId: 'candidate-b', outcome: 'enriched' as const, reasonCode: 'evidence_added' as const,
      diagnostics: {
        stageOutcome: 'enriched' as const,
        traversal: {
          directoryFetched: true, profileLinksConsidered: 3, profileLinksSelected: 1, profileLinksFetched: 1,
          identityEstablished: true, researchLinksConsidered: 4, researchLinksEligible: 2,
          researchLinksSelected: 2, researchLinksFetched: 1, relevantResearchEstablished: true,
        },
      },
    };
    assert.equal(await repositories.savedLeadReprocessRuns.recordResult(reprocessRun.id, reprocessResult), true);
    assert.equal(await repositories.savedLeadReprocessRuns.recordResult(reprocessRun.id, reprocessResult), true);
    const completedReprocessRun = {
      ...reprocessRun, state: 'completed' as const, finishedAt: '2026-10-20T10:01:00.000Z',
      counts: { inspected: 1, enriched: 1, unchanged: 0, failed: 0, pageFetches: 2 },
      reasonCounts: { evidence_added: 1 }, results: [reprocessResult],
    };
    await repositories.savedLeadReprocessRuns.finish(completedReprocessRun);
    assert.deepEqual(await repositories.savedLeadReprocessRuns.get(reprocessRun.id), completedReprocessRun);
    assert.deepEqual((await repositories.savedLeadReprocessRuns.list()).map((item) => item.id), [reprocessRun.id]);
    const storedReprocessRun = await db.collection<Document & { _id: string }>('saved_lead_reprocess_runs').findOne({ _id: reprocessRun.id });
    const serializedReprocessRun = JSON.stringify(storedReprocessRun?.run);
    assert.equal(serializedReprocessRun.includes('private query'), false);
    assert.equal(serializedReprocessRun.includes('https://'), false);
    assert.deepEqual((await repositories.savedLeadReprocessRuns.get(reprocessRun.id))?.results[0]?.diagnostics, reprocessResult.diagnostics);

    stage = 'confirmed_professor_storage';
    const confirmed = {
      stableId: 'discovery-synthetic-confirmed', name: 'Synthetic Professor', institution: 'Example University', country: 'Canada',
      officialProfileUrl: 'https://uwaterloo.ca/electrical-computer-engineering/profile/synthetic', researchEvidence: [],
      researchStatus: 'matched' as const, researchStatusExplanation: 'Synthetic test evidence.', duplicate: false, sourceReports: ['synthetic-preview.json'],
      localOwnerDecision: 'accepted_local_only' as const, approved: false as const, queued: false as const, sent: false as const,
      researchOutcome: 'matched' as const,
    };
    assert.equal(await repositories.confirmedProfessors.upsert(confirmed), 'inserted');
    assert.equal(await repositories.confirmedProfessors.upsert(confirmed), 'updated');
    await db.collection<Document & { _id: string }>('confirmed_professors').updateOne({ _id: confirmed.stableId }, { $set: { ownerDecision: 'rejected', approved: true, queued: true, sent: true } });
    assert.equal(await repositories.confirmedProfessors.upsert(confirmed), 'updated');
    const confirmedDocument = await db.collection<Document & { _id: string }>('confirmed_professors').findOne({ _id: confirmed.stableId });
    assert.equal(confirmedDocument?.ownerDecision, 'rejected');
    assert.equal(confirmedDocument?.approved, true);
    assert.equal(confirmedDocument?.queued, true);
    assert.equal(confirmedDocument?.sent, true);
    assert.equal(confirmedDocument?.researchOutcome, 'matched');

    assert.equal(await repositories.candidates.appendValidatedResearchEvidence({
      candidateId: 'candidate-b', officialProfileUrl: 'https://example.edu/faculty/synthetic',
      professorName: 'Synthetic Professor', leadName: 'Synthetic Professor', runId: reprocessRun.id,
      evidence: [{ kind: 'research', sourceUrl: 'https://example.edu/research/synthetic', excerpt: 'Synthetic evidence.', quote: 'Synthetic research quote.', retrievedAt: '2026-10-20T10:00:00.000Z', verification: 'unverified', region: 'Example', query: 'synthetic query' }],
    }), true);
    const markedCandidate = await db.collection<Document & { _id: string }>('discovery_leads').findOne({ _id: 'candidate-b' }, { projection: { lastReprocessedRunId: 1, 'candidate.status': 1, 'candidate.approvedForSending': 1, 'candidate.id': 1 } });
    assert.equal(markedCandidate?.lastReprocessedRunId, reprocessRun.id);
    assert.equal((markedCandidate?.candidate as Record<string, unknown> | undefined)?.status, 'researching');
    assert.equal((markedCandidate?.candidate as Record<string, unknown> | undefined)?.approvedForSending, false);
    assert.equal((markedCandidate?.candidate as Record<string, unknown> | undefined)?.id, 'candidate-b');

    stage = 'attempt_storage';
    const attempt: OutreachAttempt = {
      candidateId: 'candidate-b',
      recipientEmail: 'b@example.edu',
      scheduledFor: '2026-10-19T10:00:00+01:00',
      state: 'queued',
    };
    await repositories.attempts.record(attempt);
    const canonicalAttempt = { ...attempt, scheduledFor: '2026-10-19T09:00:00.000Z' };
    assert.deepEqual(await repositories.attempts.listAll(), [canonicalAttempt]);
    const claimed = await repositories.attempts.claimForDelivery(canonicalAttempt, '2026-10-19T08:00:00Z', 3);
    assert.equal(claimed?.state, 'sending');
    assert.equal(claimed?.deliveryAttempts, 1);
    const sent = { ...claimed!, state: 'sent' as const, sentAt: '2026-10-19T08:00:01.000Z', providerMessageId: 'mock-message-id' };
    assert.equal(await repositories.attempts.updateDelivery(sent), true);
    assert.deepEqual(await repositories.attempts.listAll(), [sent]);
    assert.deepEqual(await repositories.attempts.listForCandidate('candidate-b'), [sent]);
    assert.equal(await repositories.attempts.recordReply({
      candidateId: 'candidate-b', providerMessageId: 'mock-message-id', replyMessageId: 'synthetic-reply-id', repliedAt: '2026-10-19T08:05:00.000Z',
    }), true);
    const repliedAttempt = (await repositories.attempts.listForCandidate('candidate-b'))[0]!;
    assert.equal(repliedAttempt.replyStatus, 'replied');
    assert.equal(repliedAttempt.replyRecordedAt, '2026-10-19T08:05:00.000Z');
    assert.equal(repliedAttempt.replyMessageId, 'synthetic-reply-id');
    // A repeated sync, or a provider id that does not belong to this candidate, cannot change a recorded reply.
    assert.equal(await repositories.attempts.recordReply({
      candidateId: 'candidate-b', providerMessageId: 'mock-message-id', replyMessageId: 'synthetic-reply-id', repliedAt: '2026-10-19T08:06:00.000Z',
    }), false);
    await assert.rejects(repositories.attempts.recordReply({
      candidateId: 'candidate-b', providerMessageId: 'mock-message-id', replyMessageId: 'synthetic-reply-id', repliedAt: 'not-a-date',
    }), /repliedAt must be a valid date/);
    await assert.rejects(
      repositories.attempts.record({ ...attempt, scheduledFor: 'not-a-date' }),
      /attempt.scheduledFor must be a valid date/,
    );

    stage = 'privacy_and_index_assertions';
    const profileDocument = await db.collection<Document & { _id: string }>('applicant_profiles').findOne({ _id: 'synthetic-profile' });
    const candidateDocument = await db.collection<Document & { _id: string }>('discovery_leads').findOne({ _id: 'candidate-b' });
    assert.ok(profileDocument?.profile);
    assert.equal(candidateDocument?.profile, undefined);
    assert.equal(candidateDocument?.candidate && 'applicant' in candidateDocument.candidate, false);
    const attemptDocument = await db.collection<Document & { _id: string }>('outreach_attempts').findOne({
      _id: 'candidate-b:2026-10-19T09:00:00.000Z',
    });
    assert.equal(attemptDocument?.profile, undefined);
    assert.equal(attemptDocument?.candidate, undefined);
    assert.equal((attemptDocument?.attempt as OutreachAttempt | undefined)?.providerMessageId, 'mock-message-id');
    const candidateIndexes = await db.collection('discovery_leads').listIndexes().toArray();
    const attemptIndexes = await db.collection('outreach_attempts').listIndexes().toArray();
    const assessmentIndexes = await db.collection('program_assessments').listIndexes().toArray();
    const programIndexes = await db.collection('opportunities').listIndexes().toArray();
    assert.ok(candidateIndexes.some((index) => index.name === 'unique_normalized_candidate_email'));
    assert.ok(attemptIndexes.some((index) => index.name === 'attempts_by_scheduled_time'));
    assert.ok(attemptIndexes.some((index) => index.name === 'attempts_by_candidate'));
    assert.ok(assessmentIndexes.some((index) => index.name === 'assessments_by_program_and_date'));
    assert.ok(programIndexes.some((index) => index.name === 'opportunities_by_type_country_identity'));
    assert.ok(programIndexes.some((index) => index.name === 'opportunities_unique_identity_claim'));
    assert.ok(programIndexes.some((index) => index.name === 'opportunities_unique_source_claim'));

    assert.equal(await repositories.profiles.delete('synthetic-profile'), true);
    assert.equal(await repositories.profiles.get('synthetic-profile'), undefined);
    assert.equal(await repositories.opportunities.delete(sampleProgram.id), true);
  } catch (error) {
    if (error === connectionFailure) throw error;
    const failure = safeFailureRecord(error);
    throw new Error(JSON.stringify({
      stage,
      kind: failure.kind,
      ...(failure.errorName ? { errorName: failure.errorName } : {}),
      ...(failure.codeName ? { codeName: failure.codeName } : {}),
      ...(failure.errorCode ? { code: failure.errorCode } : {}),
      ...(failure.causeName ? { causeName: failure.causeName } : {}),
      ...(failure.causeCode ? { causeCode: failure.causeCode } : {}),
      ...(failure.syscall ? { syscall: failure.syscall } : {}),
      ...(failure.serverStates ? { serverStates: failure.serverStates } : {}),
    }));
  } finally {
    if (db) {
      for (const collectionName of testCollections) {
        try {
          await db.collection(collectionName).drop();
        } catch (error) {
          if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 26) throw error;
        }
      }
      const remainingTestCollections = await db.listCollections({}, { nameOnly: true }).toArray();
      assert.deepEqual(
        remainingTestCollections.map((collection) => collection.name).filter((name) => testCollections.includes(name)),
        [],
        'MongoDB integration cleanup must remove all named test collections',
      );
    }
    await client.close();
  }
});
