import { faq, steps } from './content.ts';
import { pages, siteUrl, type PublicPath } from './site.ts';

export function structuredData(path: PublicPath) {
  const origin = siteUrl();
  const url = new URL(path, origin).href;
  const publisher = { '@id': origin + '/#organization' };
  const name = 'GradReach';
  return {
    '@context': 'https://schema.org',
    '@graph': path === '/' ? [
      { '@type': 'Organization', ...publisher, name, url, logo: origin + '/icon.svg' },
      { '@type': 'WebSite', name, url, publisher },
      { '@type': 'SoftwareApplication', name, url, publisher, description: pages['/'].description,
        applicationCategory: 'EducationalApplication', operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' } },
      { '@type': 'FAQPage', mainEntity: faq.map(([question, text]) => ({
        '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text },
      })) },
      { '@type': 'HowTo', name: 'How to research MSc programs with GradReach',
        step: steps.map(([title, text], index) => ({ '@type': 'HowToStep', position: index + 1, name: title, text })) },
    ] : [
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name, item: origin + '/' },
        { '@type': 'ListItem', position: 2, name: pages[path].title, item: url },
      ] },
    ],
  };
}
