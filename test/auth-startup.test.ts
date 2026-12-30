import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('website starts precompiled production code and keeps Next dev', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
  assert.match(manifest.scripts.dev ?? '', /next dev/);
  assert.equal(manifest.scripts.start, 'node dist/interfaces/web-server.js');
});

test('Docker builds both outputs and starts without a compiler', async () => {
  const docker = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  const [builder, runtime] = docker.split('FROM base AS runtime');
  assert.match(builder!, /npm run build && npm run build:server && test -f dist\/interfaces\/web-server.js/);
  assert.match(runtime!, /COPY .*\/app\/dist .\/dist/);
  assert.match(runtime!, /CMD \["node", "dist\/interfaces\/web-server.js"\]/);
  assert.doesNotMatch(runtime!, /tsc|npm run build/);
});
