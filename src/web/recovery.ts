export const recovery = {
  missing: ['404 · Page not found', 'We couldn’t find this page', 'Check the link or return home to continue your search.'],
  unauthorized: ['401 · Sign in required', 'Sign in to continue', 'Your workspace is private. Sign in to see your saved opportunities and applications.'],
  forbidden: ['403 · Access denied', 'You can’t open this page', 'Return to your workspace or sign in with an account that has access.'],
  'session-expired': ['Session ended', 'Please sign in again', 'We couldn’t confirm your session. Sign in again to continue.'],
  'rate-limited': ['429 · Please pause', 'Give it a moment', 'Wait a few minutes before trying again. Repeated attempts may keep you waiting longer.'],
  error: ['500 · Something went wrong', 'This page couldn’t load', 'Try again. If this continues, contact support with the time of the incident and any reference shown below.'],
  unavailable: ['503 · Service unavailable', 'GradReach is temporarily unavailable', 'Try again in a few minutes. If the service stays unavailable, contact support with the time of the incident.'],
  offline: ['Connection interrupted', 'Check your connection', 'Reconnect and try again. Check your latest activity before repeating a request.'],
} as const;
export type RecoveryState = keyof typeof recovery;

export function isRecoveryState(value: string): value is RecoveryState {
  return Object.hasOwn(recovery, value);
}

// Next generates decimal server error digests. Never render arbitrary thrown values.
export function errorReference(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('digest' in error)) return;
  const digest = error.digest;
  if (typeof digest === 'string' && /^\d{1,10}$/.test(digest)) return digest;
}

export function loginFailure(status: number): RecoveryState | undefined {
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate-limited';
  if (status >= 500) return 'unavailable';
  if (status === 0) return 'offline';
}
