import type { Db } from 'mongodb';
import { webMongoClient } from './web-mongo.ts';
import { deliveries, enqueue, reportZone, sendTelegram, settings, telegramReady, openIncident } from './monitor-alerts.ts';
import { dailyReport, localDay } from './monitor-reports.ts';
import { usagePolicy } from './usage.ts';

export async function tick(db:Db, now = new Date(), send = sendTelegram) {
  let policy;
  try { policy=usagePolicy(process.env.GRADREACH_USAGE_POLICY); }
  catch { await enqueue(db,'pricing-invalid','GradReach · Check the project usage policy. Pricing configuration is invalid.'); }
  if (policy) {
    const month = now.toISOString().slice(0,7);
    const budget = await db.collection<{_id:string;total:number}>('research_budgets').findOne({_id:month});
    const alert = await db.collection<{_id:string;value:number}>('admin_settings').findOne({_id:'threshold'});
    if (budget && budget.total >= policy.projectMonthly * 1e6 * (alert?.value ?? 80)/100)
      await enqueue(db,'budget-'+month,'GradReach · Project spending threshold reached. Check Gemini spending in Administration.');
  }
  const stale = await db.collection('workspace_discovery_job_runs').findOne({'run.state':'running',updatedAt:{$lt:new Date(+now-1800000)}},{projection:{_id:1}});
  if (stale) await openIncident(db,{category:'discovery',action:'worker',reason:'stalled',lastAt:now,critical:false,affected:0,occurrences:1});
  if (!telegramReady()) return;
  try {
    const zone = reportZone();
    const day = localDay(now,zone);
    const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:zone}).format(now);
    const time = process.env.GRADREACH_DAILY_REPORT_TIME || '21:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Invalid report time');
    if (clock >= time && (await settings(db)).daily && !await deliveries(db).findOne({_id:'daily-'+day}))
      await enqueue(db,'daily-'+day,await dailyReport(db,now,zone));
  } catch { console.warn('[monitor] daily_report_failed'); }
  for (let i=0;i<5;i++) {
    const next = await deliveries(db).findOneAndUpdate({due:{$lte:new Date()},expires:{$gt:new Date()},attempts:{$lt:4},sent:{$exists:false}},
      {$inc:{attempts:1},$set:{due:new Date(Date.now()+300000)}},{sort:{due:1}});
    if (!next) break;
    if (await send(next.text)) await deliveries(db).updateOne({_id:next._id},{$set:{sent:new Date()},$unset:{text:1}});
    else console.warn('[monitor] delivery_failed');
  }
}

export function startMonitor() {
  let running = false;
  let indexed = false;
  const run = async () => {
    if (running || !process.env.MONGODB_URI) return;
    running = true;
    try {
      const db = (await webMongoClient(process.env.MONGODB_URI)).db(process.env.MONGODB_DATABASE || undefined);
      if (!indexed) {
        await deliveries(db).createIndex({expires:1},{expireAfterSeconds:0});
        await db.collection('monitor_access').createIndex({at:1},{expireAfterSeconds:90*86400});
        await db.collection('monitor_incidents').createIndex({resolvedAt:1},{expireAfterSeconds:90*86400});
        indexed=true;
      }
      await tick(db);
    } catch { console.warn('[monitor] tick_failed'); }
    finally { running=false; }
  };
  setInterval(run,60000).unref();
  void run();
}
