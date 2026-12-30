import { connection } from 'next/server';
import { structuredData } from './schema.ts';
import type { PublicPath } from './site.ts';

export async function StructuredData({ path }: { path: PublicPath }) {
  await connection();
  const json = JSON.stringify(structuredData(path)).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }}/>;
}
