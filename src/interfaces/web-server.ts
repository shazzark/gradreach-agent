import { createServer } from 'node:http';
import { attachLiveServer } from './live-server.ts';
import { closeWebMongo } from '../infrastructure/web-mongo.ts';
import { closeLiveDatabase } from '../infrastructure/live-database.ts';

if (process.env.NODE_ENV && process.env.NODE_ENV !== 'production') throw new Error('Use npm run dev for development.');
Object.assign(process.env, { NODE_ENV: 'production' });
if (process.env.GRADREACH_DEV_BYPASS_AUTH === 'true') {
  throw new Error('GRADREACH_DEV_BYPASS_AUTH must not be enabled in production.');
}
const { default: next } = await import('next');
const port = Number(process.env.PORT || 3000);
const hostname = '0.0.0.0';
const app = next({ dev: false, hostname, port });
await app.prepare();
const server = createServer(app.getRequestHandler());
const io = attachLiveServer(server);
server.listen(port, hostname, () => console.log('GradReach listening on %s:%d', hostname, port));

async function shutdown() {
  // Next's bundled modules may keep their own connection pools alive.
  setTimeout(() => process.exit(1), 9000).unref();
  try {
    await io.close();
    await app.close();
    await Promise.all([closeWebMongo(), closeLiveDatabase()]);
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
