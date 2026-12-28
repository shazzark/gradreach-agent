import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

function startup(args: string[], nodeEnv?: string, bypass = 'true') {
  const env: NodeJS.ProcessEnv = { ...process.env, GRADREACH_DEV_BYPASS_AUTH: bypass };
  Reflect.deleteProperty(env, 'NODE_ENV');
  if (nodeEnv) Object.assign(env, { NODE_ENV: nodeEnv });
  return spawnSync(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', ...args], {
    env, encoding: 'utf8', timeout: 15000,
  });
}

test('custom and Next development checks together warn exactly once, and only for literal true', () => {
  const args = ['--input-type=module', '--eval', `
    import config from './next.config.ts';
    import { checkAuthStartup } from './src/web/auth-startup.ts';
    checkAuthStartup(true);
    config('phase-development-server');
    config('phase-development-server');
  `];
  const enabled = startup(args, 'development');
  assert.equal(enabled.status, 0, enabled.stderr);
  assert.equal(enabled.stderr, 'WARNING: GRADREACH_DEV_BYPASS_AUTH is enabled. Sign-in is bypassed.\n');
  const disabled = startup(args, 'development', 'TRUE');
  assert.equal(disabled.status, 0, disabled.stderr);
  assert.equal(disabled.stderr, '');
});

test('production launch refuses the bypass even before NODE_ENV is initialized', () => {
  const server = startup(['src/interfaces/web-server.ts']);
  assert.equal(server.status, 1);
  assert.match(server.stderr, /GRADREACH_DEV_BYPASS_AUTH must be disabled/);
  assert.doesNotMatch(server.stdout, /listening/);
  const next = startup(['--input-type=module', '--eval', `
    import config from './next.config.ts';
    config('phase-production-server');
  `], 'production');
  assert.equal(next.status, 1);
  assert.match(next.stderr, /GRADREACH_DEV_BYPASS_AUTH must be disabled/);
});
