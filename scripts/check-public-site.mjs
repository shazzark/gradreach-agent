// Run against the compiled local server. No credentials or outbound calls.
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:' + (process.env.PORT || '3000');
const canonical = new URL(process.env.NEXT_PUBLIC_SITE_URL || process.env.AUTH_URL || 'http://localhost:3000').origin;
const request = path => fetch(origin + path, { redirect: 'manual', headers: { 'user-agent': 'Googlebot' } });
for (const path of ['/', '/privacy', '/terms', '/llms.txt', '/sitemap.xml', '/robots.txt', '/gradreach.png']) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.has('x-robots-tag'), false, path);
  assert.equal(response.headers.has('set-cookie'), false, path);
  if (path.endsWith('.png')) {
    const image = Buffer.from(await response.arrayBuffer());
    assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
    continue;
  }
  const html = await response.text();
  assert.ok(html.includes(canonical), path);
  if (path.includes('.')) continue;
  assert.equal(html.match(/<h1\b/g)?.length, 1, path);
  assert.match(html, /name="robots" content="index, follow"/);
  assert.ok(html.includes('rel="canonical" href="' + canonical + (path === '/' ? '' : path) + '"'));
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.ok(html.includes('property="og:image" content="' + canonical + '/gradreach.png"'));
  const json = html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s);
  assert.ok(json, path);
  const graph = JSON.parse(json[1])['@graph'];
  if (path === '/') {
    const body = html.replace(/<script\b[^>]*>.*?<\/script>/gs, '');
    for (const q of graph.find(item => item['@type'] === 'FAQPage').mainEntity) {
      assert.ok(body.includes('>' + q.name + '</h3>') && body.includes('>' + q.acceptedAnswer.text + '</p>'), q.name);
    }
    for (const step of graph.find(item => item['@type'] === 'HowTo').step) {
      assert.ok(body.includes('>' + step.name + '</h3>') && body.includes('>' + step.text + '</p>'), step.name);
    }
  } else assert.equal(graph[0]['@type'], 'BreadcrumbList');
}
for (const path of ['/workspace', '/profile', '/discovery', '/discovery/runs/example', '/programs', '/confirmed-professors',
  '/leads', '/drafts', '/outreach', '/sign-in', '/login', '/signup', '/verify-email', '/forgot-password', '/reset-password',
  '/recovery/session-expired', '/404', '/api/auth/session', '/api/account/login', '/api/health', '/api/private']) {
  const response = await request(path);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow', path);
  if (path === '/api/health') {
    assert.ok([200, 503].includes(response.status));
    assert.deepEqual(await response.json(), { ok: response.status === 200 });
  } else if (path === '/api/private') assert.equal(response.status, 401);
  else if (path === '/workspace') assert.equal(response.status, 307);
  else if (response.status === 200 && !path.startsWith('/api/')) {
    assert.match(await response.text(), /name="robots" content="noindex, nofollow"/);
  }
}
console.log('Public metadata, visible structured data, private routes and health checks passed.');
