import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { budgetStatus, estimateMicros, tokenUsage, usageOwner, usagePolicy, UsageLimitError } from '../src/infrastructure/usage.ts';

const raw = { model: 'gemini-test', reservePerCall: 0.2, inputPerMillion: 1, outputPerMillion: 2,
  perGroundingQuery: 0.01, accountMonthly: 2, projectMonthly: 5 };

test('owner access requires the exact configured account UUID', () => {
  const id = randomUUID();
  assert.ok(usageOwner(id, id));
  assert.ok(!usageOwner(id, randomUUID()));
  assert.ok(!usageOwner('', ''));
  assert.ok(!usageOwner('admin', 'admin'));
});

test('only reported usage counts, with thinking and grounding priced separately', () => {
  const policy = usagePolicy(JSON.stringify(raw));
  const counts = tokenUsage({ promptTokenCount: 10, candidatesTokenCount: 20, thoughtsTokenCount: 5,
    groundingQueries: 2, extra: 'private' }, 'search');
  assert.deepEqual(counts, { input: 10, output: 20, thinking: 5, queries: 2 });
  assert.equal(estimateMicros(counts, policy), 20060);
  assert.equal(estimateMicros(counts), null);
  assert.equal(estimateMicros({ ...counts, queries: null }, policy), null);
  assert.equal(estimateMicros(tokenUsage({ totalTokenCount: 123 }, 'search'), policy), null);
  assert.equal(tokenUsage({ candidatesTokenCount: -4 }, 'extraction').output, null);
});

test('invalid policy fails closed and budget warns at 80% before blocking a reservation', () => {
  assert.equal(usagePolicy(undefined), undefined);
  for (const value of ['', 'invalid', '{}', JSON.stringify({ ...raw, inputPerMillion: -2 })]) {
    assert.throws(() => usagePolicy(value), UsageLimitError);
  }
  assert.equal(budgetStatus(79, 100, 10).status, 'available');
  assert.equal(budgetStatus(80, 100, 10).status, 'warning');
  assert.equal(budgetStatus(91, 100, 10).status, 'blocked');
});
