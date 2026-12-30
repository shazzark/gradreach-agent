// Run the standard Next production CLI in this process so Fly signals reach it directly.
import { argv } from 'node:process';
if (process.env.NODE_ENV && process.env.NODE_ENV !== 'production') throw new Error('Use npm run dev for development.');
if (process.env.GRADREACH_DEV_BYPASS_AUTH === 'true') {
  throw new Error('GRADREACH_DEV_BYPASS_AUTH must not be enabled in production.');
}
argv.splice(2, argv.length, 'start', '--hostname', '0.0.0.0');
await import('next/dist/bin/next');
