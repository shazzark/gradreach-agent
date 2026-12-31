import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';
import { createUserRepositories } from '../src/infrastructure/mongo-storage.ts';
import { GeminiSearchProvider } from '../src/infrastructure/gemini-search-provider.ts';
import { crawlForExtraction } from '../src/application/structured-extraction.ts';
import { draft, source } from './extraction-fixture.ts';
import { PageRecords } from '../src/schemas/extraction.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });

test('ten Gemini fixture pages, account isolation, failure after three writes and durable resume', {
  skip: !uri && 'Requires opt-in disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const alice = randomUUID();
  const bob = randomUUID();
  t.after(async () => {
    try {
      for (const name of ['jobs', 'extraction_pages']) await db.collection(name).deleteMany({ accountId: { $in: [alice, bob] } });
    } finally { await client.close(); }
  });
  const open = (user: string) => createUserRepositories(db, user).extraction!;
  const chunks = Array.from({ length: 10 }, (_, i) => ({ web: { uri: source.sourceUrl + '/' + i, title: 'MSc Hydrology' } }));
  const provider = new GeminiSearchProvider('fixture', 'gemini-test', async () =>
    Response.json({ candidates: [{ groundingMetadata: { groundingChunks: chunks } }] }));
  const urls = (await provider.search('Hydrology')).map(result => result.url);
  assert.equal(urls.length, 10);
  const processPage = (url: string) => crawlForExtraction(url, async () => JSON.stringify(draft),
    async url => ({ url, html: '<p>' + source.text + '</p>' }));
  const a = open(alice);
  await a.run(urls, processPage);
  assert.equal((await a.latest())?.status, 'completed');
  assert.deepEqual(await a.remaining(urls), []);
  const pages = await a.records();
  assert.equal(pages.length, 10);
  for (const page of pages) {
    PageRecords.parse(page);
    assert.deepEqual(page.scholarships[0]?.programIds, [page.programs[0]?.id]);
    assert.deepEqual(page.professors[0]?.programIds, [page.programs[0]?.id]);
  }
  await assert.rejects(a.run(urls, processPage));
  const b = open(bob);
  assert.equal(await b.latest(), null);
  assert.deepEqual(await b.records(), []);
  await assert.rejects(b.run(urls, async url => {
    if (url === urls[3]) {
      assert.equal((await open(bob).latest())?.progress, 3);
      await assert.rejects(open(bob).run([urls[5]!], processPage));
      throw new Error('simulated stop');
    }
    return processPage(url);
  }), /simulated stop/);
  const reconnect = open(bob);
  const failure = await reconnect.latest();
  assert.equal(failure?.status, 'failed');
  assert.equal(failure?.progress, 3);
  assert.equal(failure?.error, 'extraction_failed');
  assert.equal((await reconnect.records()).length, 3);
  const retried: string[] = [];
  await reconnect.resume(url => { retried.push(url); return processPage(url); });
  assert.deepEqual(retried, urls.slice(3));
  assert.equal((await reconnect.records()).length, 10);
  await assert.rejects(reconnect.resume(processPage));
  await b.run(['https://example.edu/bad', 'https://example.edu/good'], async url =>
    url.endsWith('bad') ? null : processPage(url));
  assert.equal((await b.latest())?.skipped, 1);
  assert.equal((await b.latest())?.status, 'completed');

  const extra = 'https://example.edu/invalid';
  await assert.rejects(b.run([extra], async () => ({ programs: [], professors: [], scholarships: [], unexpected: true })));
  assert.equal((await b.records()).length, 11);
  const failed = await b.latest();
  assert.equal(failed?.status, 'failed');
  await db.collection('jobs').updateOne({ accountId: bob, id: failed!.id },
    { $set: { status: 'running', updatedAt: new Date(0) } });
  assert.equal((await open(bob).latest())?.error, 'worker_interrupted');
  await open(bob).resume(processPage);
  assert.equal((await b.latest())?.status, 'completed');
});
