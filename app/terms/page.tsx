import Link from 'next/link';
import { publicMetadata } from '../../src/web/seo/metadata.ts';
import { contactUrl, Policy } from '../../src/web/seo/public-shell.tsx';
import { StructuredData } from '../../src/web/seo/structured-data.tsx';

export async function generateMetadata() {
  return publicMetadata('/terms');
}

export default function TermsPage() {
  return <Policy title="Terms of use">
    <StructuredData path="/terms"/>
    <p>Use GradReach to research MSc opportunities and organize your own applications. You are responsible for checking the information you rely on and for submitting your applications.</p>
    <h2>Check the original sources</h2>
    <p>Program requirements, deadlines and funding terms can change. A match or assessment does not guarantee admission, supervision or funding. Confirm current details directly with the university or provider, including its fees and application rules.</p>
    <h2>Use your account responsibly</h2>
    <p>Keep your password and verification codes private. Only provide information you are entitled to share. Do not access other accounts, bypass search limits or use the service to send unsolicited bulk messages.</p>
    <h2>Applications and outreach</h2>
    <p>Completing a checklist does not submit an application. Review draft messages and verify the recipient before contacting a professor. GradReach does not deliver outreach from web accounts.</p>
    <h2>Privacy and contact</h2>
    <p>Read the <Link href="/privacy">privacy notice</Link> for details on data use. For general questions, visit the <a href={contactUrl}>GradReach project on GitHub</a>. Do not share private details publicly.</p>
  </Policy>;
}
