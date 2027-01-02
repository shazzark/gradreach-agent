export const googleLinkCookie = 'gradreach-google-link';

export function googleConfigured() {
  return [process.env.AUTH_GOOGLE_ID, process.env.AUTH_GOOGLE_SECRET]
    .every(value => Boolean(value && !/\s/.test(value)));
}

// Auth.js maps several unrelated failures to the same public Configuration page.
export function authFailureCategory(error: unknown): string {
  const read = (value: unknown, field: string): unknown =>
    value && typeof value === 'object' ? Reflect.get(value, field) : undefined;
  const cause = read(read(error, 'cause'), 'err');
  for (const source of [cause, read(cause, 'cause'), read(error, 'cause')]) {
    const code = read(source, 'error');
    if (typeof code === 'string' && ['invalid_client', 'invalid_grant', 'redirect_uri_mismatch',
      'access_denied', 'unauthorized_client', 'invalid_request'].includes(code)) return code;
  }
  const type = read(error, 'type');
  return typeof type === 'string' && ['InvalidCheck', 'UntrustedHost', 'MissingSecret', 'CallbackRouteError',
    'OAuthCallbackError', 'OAuthSignInError', 'AccessDenied', 'JWTSessionError', 'InvalidProvider'].includes(type)
    ? type : 'unknown';
}
