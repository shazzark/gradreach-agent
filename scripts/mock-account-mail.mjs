import { generateKeyPairSync, sign } from 'node:crypto';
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
      token_endpoint: 'https://consent.example.test/token',
      userinfo_endpoint: 'https://consent.example.test/userinfo',
      authorization_endpoint: 'https://consent.example.test/authorize',
      code_challenge_methods_supported: ['S256'] });
  }
  if (String(input) === 'https://consent.example.test/token') {
    const nonce = new URLSearchParams(init.body).get('code');
    const now = Math.floor(Date.now() / 1000);
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
      sub: '123456789012345', name: 'Example', email: 'google@example.test', email_verified: true,
      iss: 'https://accounts.google.com', aud: 'fixture-client', nonce, iat: now, exp: now + 600,
    });
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    return Response.json({ token_type: 'Bearer', access_token: 'synthetic', expires_in: 3600,
      id_token: token + '.' + sign('RSA-SHA256', Buffer.from(token), privateKey).toString('base64url') });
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
