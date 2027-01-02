export const googleLinkCookie = 'gradreach-google-link';

export function googleConfigured() {
  return [process.env.AUTH_GOOGLE_ID, process.env.AUTH_GOOGLE_SECRET]
    .every(value => Boolean(value && !/\s/.test(value)));
}
