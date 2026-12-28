import { isDevAuthBypassEnabled } from './owner-access.ts';

// Next can reload its configuration and the compiled server loads a separate
// copy of this module. Keep warning state on the process across both paths.
const warned = Symbol.for('gradreach.devAuthBypassWarning');

export const productionBypassError = 'GRADREACH_DEV_BYPASS_AUTH must be disabled before starting the production server.';

export function checkAuthStartup(dev: boolean): void {
  if ((!dev || process.env.NODE_ENV === 'production') && process.env.GRADREACH_DEV_BYPASS_AUTH === 'true') {
    throw new Error(productionBypassError);
  }
  if (isDevAuthBypassEnabled() && !Object.hasOwn(process, warned)) {
    Object.defineProperty(process, warned, { value: true });
    process.stderr.write('WARNING: GRADREACH_DEV_BYPASS_AUTH is enabled. Sign-in is bypassed.\n');
  }
}
