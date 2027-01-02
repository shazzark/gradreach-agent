import { setTimeout as wait } from 'node:timers/promises';
import { probe } from '../src/interfaces/monitor-probe.ts';
import { telegramReady } from '../src/infrastructure/monitor-alerts.ts';

if (!telegramReady() || !process.env.AUTH_URL) throw new Error('Configure AUTH_URL and enable Telegram alerts first.');
const poll = probe(process.env.AUTH_URL);
for (;;) {
  console.log(new Date().toISOString(), await poll());
  await wait(60000);
}
