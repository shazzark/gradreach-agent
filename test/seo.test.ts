import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import robots from '../app/robots.ts';
import sitemap from '../app/sitemap.ts';
import { GET } from '../app/llms.txt/route.ts';
import config from '../next.config.ts';
import { isPublicWebsitePath } from '../src/web/owner-access.ts';
import { faq, steps } from '../src/web/seo/content.ts';
import { structuredData } from '../src/web/seo/schema.ts';
import { pages, publicPaths, siteUrl } from '../src/web/seo/site.ts';

test('canonical URLs use the public origin with an auth fallback and ignore paths and queries', () => {
  assert.equal(siteUrl({ ...process.env, NEXT_PUBLIC_SITE_URL: 'https://site.example/path?secret=x', AUTH_URL: 'https://auth.example' }), 'https://site.example');
  assert.equal(siteUrl({ ...process.env, NEXT_PUBLIC_SITE_URL: ' ', AUTH_URL: 'https://auth.example' }), 'https://auth.example');
  assert.throws(() => siteUrl({ ...process.env, NEXT_PUBLIC_SITE_URL: 'https://user:pass@host.example' }));
  assert.ok(pages['/'].description.length >= 155 && pages['/'].description.length <= 160);
});

test('each private page and API in the App Router inventory is disallowed and receives the noindex header', async () => {
  const files = await readdir(new URL('../app/', import.meta.url), { recursive: true });
  const { rules } = robots();
  assert.ok(!Array.isArray(rules) && rules.allow === '/' && Array.isArray(rules.disallow));
  const routes = await config.headers!();
  const rule = routes.find(route => route.headers.some(h => h.key === 'X-Robots-Tag' && h.value === 'noindex, nofollow'));
  assert.ok(rule);
  const roots = rule.source.match(/section\(([^)]+)\)/)?.[1]?.split('|') ?? [];
  for (const file of files) {
    if (!/(^|[\\/])(page\.tsx|route\.ts)$/.test(file)) continue;
    const path = '/' + file.split(/[\\/]/).slice(0, -1).filter(s => !s.startsWith('(')).join('/');
    const blocked: boolean = rules.disallow.some(prefix => path.startsWith(prefix));
    const isPrivate = !['/', '/terms', '/privacy', '/llms.txt'].includes(path);
    assert.equal(blocked, isPrivate, path);
    assert.equal(roots.includes(path.split('/')[1]!), isPrivate, path);
  }
  const layout = await readFile(new URL('../app/layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /robots: \{ index: false, follow: false \}/);
});

test('public sitemap and AI summary contain only the three public pages', async () => {
  assert.deepEqual(publicPaths, ['/', '/privacy', '/terms']);
  const urls = publicPaths.map(path => new URL(path, siteUrl()).href);
  assert.deepEqual(sitemap().map(item => item.url), urls);
  assert.equal(robots().sitemap, siteUrl() + '/sitemap.xml');
  const summary = await GET().text();
  for (const path of [...publicPaths, '/robots.txt', '/sitemap.xml', '/llms.txt', '/gradreach.png']) assert.ok(isPublicWebsitePath(path));
  for (const url of urls) assert.ok(summary.includes('(' + url + ')'));
  assert.doesNotMatch(JSON.stringify([summary, sitemap(), structuredData('/')]), /\/workspace|\/login|\/api\/|\/profile|@example/);
});

test('schema identifies the publisher, software, visible FAQ and four workflow steps', () => {
  const data = structuredData('/');
  assert.equal(data['@context'], 'https://schema.org');
  const find = (type: string) => {
    const entry = data['@graph'].find(item => item['@type'] === type);
    assert.ok(entry);
    return entry;
  };
  const org = find('Organization');
  const website = find('WebSite');
  const app = find('SoftwareApplication');
  const questions = find('FAQPage');
  const howTo = find('HowTo');
  assert.ok('logo' in org && 'publisher' in website && 'offers' in app);
  assert.ok('mainEntity' in questions && 'step' in howTo);
  assert.equal(website.publisher?.['@id'], org['@id']);
  assert.equal(org.logo, siteUrl() + '/icon.svg');
  assert.equal(app.applicationCategory, 'EducationalApplication');
  assert.equal(app.operatingSystem, 'Web');
  assert.equal(app.offers?.price, 0);
  assert.equal(steps.length, 4);
  assert.ok(faq.length >= 6 && faq.length <= 10);
  assert.deepEqual(questions.mainEntity, faq.map(([name, text]) => ({
    '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text },
  })));
  assert.deepEqual(howTo.step, steps.map(([name, text], i) => ({ '@type': 'HowToStep', name, text, position: i + 1 })));
  assert.equal(structuredData('/terms')['@graph'][0]?.['@type'], 'BreadcrumbList');
});
