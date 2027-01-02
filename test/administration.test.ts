import test from 'node:test';
import assert from 'node:assert/strict';
import { reportingMonths, spendingSignal } from '../src/infrastructure/administration.ts';

test('UTC reconciliation crosses the year boundary without carrying over month-end days', () => {
  assert.deepEqual(reportingMonths(new Date('2027-01-31T23:59:59Z')), ['2027-01', '2026-12', '2026-11']);
});

test('project alerts use the configured percentage and never hide blocked dispatch', () => {
  assert.equal(spendingSignal(600, 1000, 100, 61), 'available');
  assert.equal(spendingSignal(600, 1000, 100, 60), 'warning');
  assert.equal(spendingSignal(950, 1000, 100, 99), 'blocked');
  assert.equal(spendingSignal(0, 0, 1, 80), 'blocked');
});
