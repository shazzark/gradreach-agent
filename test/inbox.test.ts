import test from 'node:test';
import assert from 'node:assert/strict';
import { dueSoon } from '../src/infrastructure/inbox.ts';

test('inbox uses reviewed saved deadlines and active personal targets in the next seven days', () => {
  const item = { id: 'a', name: 'Sample', reviewed: true, rejected: false, date: '2028-04-08' };
  const state = { id: 'a', saved: true, started: false, done: [] };
  const today = '2028-04-01';
  assert.equal(dueSoon([item], [state], today).length, 1);
  assert.deepEqual(dueSoon([item], [], today), []);
  for (const change of [{ rejected: true }, { reviewed: false }, { date: '2028-04-09' }, { date: '2028-03-31' }]) {
    assert.deepEqual(dueSoon([{ ...item, ...change }], [state], today), []);
  }
  const plan = { stage: 'submitted' as const, target: today, revision: 1, nextStep: '', notes: '' };
  const alerts = dueSoon([item], [{ ...state, started: true, plan }], today);
  assert.deepEqual(alerts.map(a => a.label), ['Personal target']);
});
