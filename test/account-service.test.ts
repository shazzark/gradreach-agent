import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { MongoParseError, MongoServerError } from 'mongodb';

register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
    return next(specifier, context);
  }
`));

test('account configuration errors identify missing settings without exposing values', async (t) => {
  const { withAccountAuth, reportAccountFailure } = await import('../src/web/account-service.ts');
  const previous = process.env;
  const originalError = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => { logs.push(args); };
  t.after(() => { process.env = previous; console.error = originalError; });
  process.env = { ...previous, MONGODB_URI: '', AUTH_SECRET: 'short' };
  const context = { ip: 'unknown', userAgent: 'test' };
  await assert.rejects(withAccountAuth(context, async () => undefined), (error: unknown) => {
    reportAccountFailure('signup', error);
    return true;
  });
  process.env.MONGODB_URI = 'mongodb://user:secret@invalid.example/test';
  await assert.rejects(withAccountAuth(context, async () => undefined), (error: unknown) => {
    reportAccountFailure('signup', error);
    return true;
  });
  reportAccountFailure('signup', new MongoParseError('sensitive connection string'));
  reportAccountFailure('signup', new MongoServerError({ message: 'sensitive database details', code: 18 }));
  const output = JSON.stringify(logs);
  for (const category of ['missing_mongodb_uri', 'invalid_auth_secret', 'invalid_mongodb_uri', 'mongodb_authentication_failed']) {
    assert.match(output, new RegExp(category));
  }
  assert.doesNotMatch(output, /secret@|sensitive|mongodb:\/\//);
});
