import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { approveCandidateForQueue } from '../src/application/outreach-review.ts';
import type { OutreachAttempt, ProfessorCandidate } from '../src/domain/outreach-queue.ts';
import { createUserRepositories } from '../src/infrastructure/mongo-storage.ts';
import { checkedMessage, handoff, confirmHandoff } from '../src/web/manual-outreach.ts';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';

const now = new Date('2028-05-01T08:00:00Z');
const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });
function example(id: string) {
  const url = 'https://example.edu/profile';
  const excerpt = 'Hydrology and environmental systems.';
  const email = id + '@example.edu';
  const draft = { candidateId: id, recipientEmail: email, subject: 'MSc study and water quality',
    body: excerpt + ' I am interested in your research and the requirements of your graduate studies program. ' + url,
    personalizationSourceUrl: url, personalizationExcerpt: excerpt, generatedAt: now.toISOString() };
  const candidate: ProfessorCandidate = {
    id, name: 'Example', country: 'Canada', institution: 'Example', officialProfileUrl: url,
    officialEmail: email, emailSourceUrl: url, officialContactUrl: url, programUrl: url, sourceCheckedAt: now.toISOString(),
    status: 'ready-for-review', approvedForSending: false, priority: 1, fitSummary: excerpt + ' ' + url,
    personalizedDraft: JSON.stringify(draft), discoveryEvidence: (['professor-profile','program','contact'] as const).map(kind =>
      ({ kind, sourceUrl: url, verification: 'reviewed', excerpt, retrievedAt: now.toISOString(), region: '', query: '' })),
  };
  const attempt: OutreachAttempt = { candidateId: id, recipientEmail: email, scheduledFor: now.toISOString(), state: 'queued' };
  return { candidate: approveCandidateForQueue(candidate, [], now.toISOString()), attempt, draft };
}

test('manual export allows only unchanged individually approved drafts with reviewed evidence', () => {
  const { candidate, attempt, draft } = example('test');
  const eml = checkedMessage(candidate, attempt, []);
  assert.match(eml, /^X-Unsent: 1\r\nTo: test@example.edu\r\n/);
  assert.equal(Buffer.from(eml.split('\r\n\r\n')[1]!, 'base64').toString(), draft.body);
  for (const change of [{ evidenceStatus: 'unverified-host' as const }, { approvedForSending: false },
    { personalizedDraft: JSON.stringify({ ...draft, subject: 'Modified email' }) }, { discoveryEvidence: [] }]) {
    assert.throws(() => checkedMessage({ ...candidate, ...change }, attempt, []));
  }
  assert.throws(() => checkedMessage(candidate, attempt, [attempt]));
});

test('account handoffs enforce atomic local daily limit and separate manual confirmation from a download', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const user = randomUUID();
  const r = createUserRepositories(db, user);
  t.after(async () => {
    try {
      for (const name of ['workspace_outreach_attempts','workspace_outreach_control','workspace_discovery_leads']) {
        await db.collection(name).deleteMany({ '_id.userId': user });
      }
    } finally { await client.close(); }
  });
  await r.schedulerControl.save({ paused: false, dailyLimit: 5, timeZone: 'UTC' });
  const ids = Array.from({ length: 8 }, (_, i) => 'record' + i);
  for (const id of ids) {
    const { candidate, attempt } = example(id);
    await r.candidates.save(candidate);
    await r.attempts.record(attempt);
  }
  const results = await Promise.allSettled(ids.map(id => handoff(r, id, now.toISOString(), now)));
  assert.equal(results.filter(x => x.status === 'fulfilled').length, 5);
  const exported = (await r.attempts.listAll()).filter(a => a.state === 'uncertain');
  assert.equal(exported.length, 5);
  const { candidateId, scheduledFor } = exported[0]!;
  await assert.rejects(handoff(r, candidateId, scheduledFor, now));
  assert.equal(await confirmHandoff(db, randomUUID(), candidateId, scheduledFor, now), false);
  assert.equal(await confirmHandoff(db, user, candidateId, scheduledFor, now), true);
  assert.equal(await confirmHandoff(db, user, candidateId, scheduledFor, now), false);
  assert.equal(await r.attempts.recordManualOutcome({ candidateId, replyStatus: 'replied', followUpStatus: 'closed', recordedAt: now.toISOString() }), true);
});
