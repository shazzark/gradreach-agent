export function register(): void {
  if (process.env.NODE_ENV === 'production' && process.env.GRADREACH_DEV_BYPASS_AUTH === 'true') {
    throw new Error('GRADREACH_DEV_BYPASS_AUTH must not be enabled in production.');
  }
}
