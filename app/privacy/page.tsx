import Link from 'next/link';
import { publicMetadata } from '../../src/web/seo/metadata.ts';
import { contactUrl, Policy } from '../../src/web/seo/public-shell.tsx';
import { StructuredData } from '../../src/web/seo/structured-data.tsx';

export async function generateMetadata() {
  return publicMetadata('/privacy');
}

export default function PrivacyPage() {
  return <Policy title="Privacy">
    <StructuredData path="/privacy"/>
    <p>GradReach uses the information you provide to run your account, find relevant opportunities and keep track of your application plans.</p>
    <h2>Account and workspace data</h2>
    <p>We store your account details, applicant profile, preferences, research records, drafts and checklist progress in MongoDB. Access to workspace records is scoped to your account. We store password and one-time code hashes, use a session cookie for sign-in and record authentication events to help limit abuse.</p>
    <h2>Search and email providers</h2>
    <p>Resend processes your email address and account messages for verification, welcome and recovery.</p>
    <p>When you search online, GradReach can send your selected country and research interests to Brave Search or Google Gemini with Google Search, depending on the configured provider. GradReach also fetches pages from external sites to check the results. Optional AI review can send selected material to Google Gemini.</p>
    <p>Google may use free-tier Gemini requests and responses to improve its products. Keep personal details and sensitive information out of your research interests, search terms and review material.</p>
    <h2>Managing your information</h2>
    <p>You can edit your profile and remove saved items. Removing a match from Saved does not delete an active application checklist. To request account deletion, contact the operator of the site you registered on privately. There is no self-service account deletion yet.</p>
    <h2>Questions</h2>
    <p>For general questions, visit the <a href={contactUrl}>GradReach project on GitHub</a>. Never post account details, personal documents or security codes in public issues. See also our <Link href="/terms">terms of use</Link>.</p>
  </Policy>;
}
