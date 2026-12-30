import { pages, publicPaths, siteUrl } from '../../src/web/seo/site.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  const links = publicPaths.map(path => `- [${pages[path].title}](${new URL(path, siteUrl()).href}): ${pages[path].description}`);
  return new Response([
    '# GradReach', '', '> GradReach helps applicants compare international MSc programs, professors and scholarships by country and track application tasks.', '',
    '## Public pages', ...links, '',
    '## Evidence policy',
    '- Program searches use reviewed official hosts. Evidence includes a source URL and date checked.',
    '- Unverified professor sources require human review and cannot support drafting or approval.',
    '- Research fit does not establish eligibility or funding. Check deadlines and requirements with the institution.',
    '- The account workspace does not automatically send outreach emails or submit applications.', '',
  ].join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
