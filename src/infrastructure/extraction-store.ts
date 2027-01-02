import { recordEvent } from './monitor-events.ts';
import { randomUUID, createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { PageRecords } from '../schemas/extraction.ts';
import { isSafeOpenWebUrl } from '../application/open-web-safety.ts';

type ProcessPage = (url: string) => Promise<PageRecords | null>;
type Job = {
  accountId: string; id: string; urls: string[]; progress: number; skipped: number;
  status: 'running' | 'failed' | 'completed'; step: 'extracting' | 'interrupted' | 'done';
  lease: string; updatedAt: Date; createdAt: Date; error: string | null;
};
type StoredPage = PageRecords & { accountId: string; sourceUrl: string; updatedAt: Date };

export class ExtractionStore {
  private readonly db: Db;
  private readonly jobs;
  private readonly pages;
  private readonly accountId: string;
  constructor(db: Db, accountId: string) {
    if (!accountId.trim()) throw new Error('Missing workspace');
    this.db = db;
    this.accountId = accountId;
    this.jobs = db.collection<Job>('jobs');
    this.pages = db.collection<StoredPage>('extraction_pages');
  }

  async ensureIndexes() {
    await this.jobs.createIndex({ accountId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'running' } });
    await this.jobs.createIndex({ accountId: 1, id: 1 }, { unique: true });
    await this.pages.createIndex({ accountId: 1, sourceUrl: 1 }, { unique: true });
    for (const field of ['programs.university', 'programs.scholarshipIds', 'professors.programIds', 'scholarships.programIds']) {
      await this.pages.createIndex({ accountId: 1, [field]: 1 });
    }
  }

  async latest() {
    const accountId = this.accountId;
    const expired = await this.jobs.updateOne({ accountId, status: 'running', updatedAt: { $lt: new Date(Date.now() - 300000) } },
      { $set: { status: 'failed', step: 'interrupted', error: 'worker_interrupted' } });
    if (expired.modifiedCount) await recordEvent(this.db, { userId: accountId, category: 'jobs',
      action: 'extraction', status: 'failed', reason: 'worker_interrupted' });
    return this.jobs.findOne({ accountId }, { sort: { createdAt: -1 } });
  }

  async remaining(urls: string[]) {
    const used = new Set(await this.jobs.distinct("urls", { accountId: this.accountId }));
    return [...new Set(urls)].filter(url => !used.has(url)).slice(0, 10);
  }

  async records(): Promise<PageRecords[]> {
    const pages = await this.pages.find({ accountId: this.accountId }).sort({ updatedAt: -1 }).limit(30).toArray();
    return pages.map(({ programs, professors, scholarships }) => PageRecords.parse({ programs, professors, scholarships }));
  }

  async run(urls: string[], processPage: ProcessPage) {
    if (!urls.length || urls.length > 10 || urls.some(url => !isSafeOpenWebUrl(url))) throw new Error('Invalid batch');
    await this.ensureIndexes();
    await this.latest();
    const accountId = this.accountId;
    const id = createHash('sha256').update(JSON.stringify([...new Set(urls)].sort())).digest('hex');
    const job: Job = { accountId, id, urls: [...new Set(urls)], progress: 0, skipped: 0, lease: randomUUID(),
      createdAt: new Date(), updatedAt: new Date(), status: 'running', step: 'extracting', error: null };
    await this.jobs.insertOne(job);
    await this.process(job, processPage);
  }

  async resume(processPage: ProcessPage) {
    const last = await this.latest();
    if (last?.status !== 'failed') throw new Error('No interrupted job');
    const job = await this.jobs.findOneAndUpdate({ accountId: this.accountId, id: last.id, status: 'failed' },
      { $set: { status: 'running', step: 'extracting', lease: randomUUID(), updatedAt: new Date(), error: null } },
      { returnDocument: 'after' });
    if (!job) throw new Error('Already resumed');
    await this.process(job, processPage);
  }

  private async process(job: Job, processPage: ProcessPage) {
    const { accountId, id, lease } = job;
    const started = performance.now();
    await recordEvent(this.db, { userId: accountId, category: 'jobs', action: 'extraction_started', status: 'success' });
    const lock = { accountId, id, lease, status: 'running' as const };
    try {
      for (const url of job.urls.slice(job.progress)) {
        const result = await processPage(url);
        const records = result && PageRecords.parse(result);
        const entities = records && [...records.programs, ...records.professors, ...records.scholarships];
        if (records && entities?.length) {
          const sourceUrl = entities[0]!.sourceUrl;
          if (entities.some(x => x.sourceUrl !== sourceUrl)) throw new Error('Mixed sources');
          if (!await this.jobs.findOne(lock)) throw new Error('Lost lease');
          // One atomic page replacement keeps both ends of each relationship together.
          await this.pages.replaceOne({ accountId, sourceUrl }, { accountId, sourceUrl, ...records, updatedAt: new Date() }, { upsert: true });
        }
        const saved = await this.jobs.updateOne(lock, { $inc: { progress: 1, skipped: entities?.length ? 0 : 1 }, $set: { updatedAt: new Date() } });
        if (!saved.matchedCount) throw new Error('Lost lease');
      }
      const completed = await this.jobs.updateOne(lock, { $set: { status: 'completed', step: 'done', updatedAt: new Date() } });
      if (completed.modifiedCount) await recordEvent(this.db, { userId: accountId, category: 'jobs',
        action: 'extraction', status: 'success', durationMs: Math.round(performance.now() - started) });
    } catch (error) {
      await recordEvent(this.db, { userId: accountId, category: 'jobs', action: 'extraction', status: 'failed',
        reason: 'extraction_failed', durationMs: Math.round(performance.now() - started) });
      await this.jobs.updateOne(lock, { $set: { status: 'failed', step: 'interrupted', error: 'extraction_failed', updatedAt: new Date() } });
      throw error;
    }
  }
}
