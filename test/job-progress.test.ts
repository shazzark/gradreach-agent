import test from 'node:test';
import assert from 'node:assert/strict';
import { createJobProgressHandler, parseJobProgressEvent } from '../src/domain/job-progress.ts';
import { publishJobProgress, subscribeToJobProgress } from '../src/infrastructure/job-progress-bus.ts';

const event = {
  jobId: 'job_123', kind: 'discovery', state: 'running', stage: 'searching', completed: 1, total: 3,
  updatedAt: '2026-11-07T12:00:00.000Z',
} as const;

test('progress events accept only bounded status fields, never record or content payloads', () => {
  assert.deepEqual(parseJobProgressEvent(event), event);
  assert.equal(parseJobProgressEvent({ jobId: 'ws_123', kind: 'workspace', state: 'completed', stage: 'completed', updatedAt: event.updatedAt }).kind, 'workspace');
  assert.throws(() => parseJobProgressEvent({ ...event, professorName: 'private data' }), /Unsupported job progress field/);
  assert.throws(() => parseJobProgressEvent({ ...event, result: { email: 'private data' } }), /Unsupported job progress field/);
  assert.throws(() => parseJobProgressEvent({ ...event, completed: 4 }), /exceeds its total/);
  assert.throws(() => parseJobProgressEvent({ ...event, jobId: 'bad id' }), /Invalid job progress ID/);
});

test('valid newest events refresh server-fetched data once; duplicate, stale, and private events are ignored', () => {
  let durableValue = 'before';
  let renderedValue = durableValue;
  let refreshes = 0;
  const handle = createJobProgressHandler(() => {
    refreshes++;
    renderedValue = durableValue;
  });
  durableValue = 'saved MongoDB record';
  handle(event);
  handle(event);
  handle({ ...event, stage: 'starting', updatedAt: '2026-11-07T11:59:59.000Z' });
  handle({ ...event, searchQuery: 'private query', updatedAt: '2026-11-07T12:00:01.000Z' });
  assert.equal(renderedValue, 'saved MongoDB record');
  assert.equal(refreshes, 1);
});

test('the progress bus publishes validated transient events and supports unsubscribe', () => {
  const received: unknown[] = [];
  const unsubscribe = subscribeToJobProgress((value) => { received.push(value); });
  publishJobProgress(event);
  unsubscribe();
  publishJobProgress({ ...event, stage: 'completed', state: 'completed' });
  assert.deepEqual(received, [event]);
});
