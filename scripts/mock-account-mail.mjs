import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const mailbox = process.env.GRADREACH_E2E_MAIL_DIR;
if (!mailbox || process.env.MONGODB_DATABASE !== 'gradreach_browser_test') {
  throw new Error('The browser mail fixture requires its disposable database.');
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) === 'https://accounts.google.com/.well-known/openid-configuration') {
    return Response.json({ issuer: 'https://accounts.google.com',
      authorization_endpoint: 'https://consent.example.test/authorize',
      code_challenge_methods_supported: ['S256'] });
  }
  if (String(input) !== 'https://api.resend.com/emails') return realFetch(input, init);
  const body = JSON.parse(String(init?.body ?? '{}'));
  const code = String(body.text ?? '').match(/\b\d{6}\b/)?.[0];
  if (code) {
    await mkdir(mailbox, { recursive: true });
    await appendFile(join(mailbox, 'codes.jsonl'), JSON.stringify({ to: body.to?.[0], code, subject: body.subject }) + '\n');
  }
  return new Response(null, { status: 200 });
};
