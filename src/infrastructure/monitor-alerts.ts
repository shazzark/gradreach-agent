import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import type { MonitorEvent } from './monitor-events.ts';

export function reportZone(raw = process.env.GRADREACH_REPORT_TIMEZONE) {
  const zone = raw?.trim() || 'Africa/Lagos';
  if (/^africa\/abuja$/i.test(zone)) return 'Africa/Lagos';
  return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
}

export function telegramReady(env = process.env) {
  return env.GRADREACH_ALERTS_ENABLED === 'true' &&
    /^\d+:[\w-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN ?? '') &&
    /^[1-9]\d{0,15}$/.test(env.TELEGRAM_OWNER_CHAT_ID ?? '');
}

export async function sendTelegram(text: string, env = process.env, transport = fetch) {
  if (!telegramReady(env)) return false;
  try {
    const response = await transport('https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_OWNER_CHAT_ID, text: text.slice(0,4000),
        link_preview_options: { is_disabled: true } }),
    });
    return response.ok && (await response.json()).ok === true;
  } catch { return false; } // Transport errors can contain the token-bearing URL.
}

export type Incident = {
  _id: string; active?: string; category: string; reason: string; action: string;
  openedAt: Date; lastAt: Date; occurrences: number; affected: number; eventId?: string;
  status: 'open'|'acknowledged'|'resolved'; critical: boolean; resolvedAt?: Date;
  notes?: { at: Date; text: string }[];
};
type Preferences = { _id: string; threshold?: number; minutes?: number; muteUntil?: Date; daily?: boolean };
export const incidents = (db:Db) => db.collection<Incident>('monitor_incidents');
export const preferences = (db:Db) => db.collection<Preferences>('monitor_settings');
function integer(value: string|undefined, fallback:number, max:number) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= max ? n : fallback;
}
export async function settings(db:Db) {
  const stored = await preferences(db).findOne({_id:'notifications'});
  return {
    threshold: stored?.threshold ?? integer(process.env.GRADREACH_ALERT_THRESHOLD,3,100),
    minutes: stored?.minutes ?? integer(process.env.GRADREACH_ALERT_WINDOW_MINUTES,10,1440),
    muted: Boolean(stored?.muteUntil && stored.muteUntil > new Date()),
    daily: stored?.daily ?? true,
  };
}

type Delivery = { _id:string; text:string; due:Date; attempts:number; expires:Date; sent?:Date };
export const deliveries = (db:Db) => db.collection<Delivery>('monitor_deliveries');
export async function enqueue(db:Db, key:string, text:string) {
  if (!telegramReady()) return;
  await deliveries(db).updateOne({_id:key}, {$setOnInsert:{text, due:new Date(), attempts:0,
    expires:new Date(Date.now()+86400000)}}, {upsert:true});
}

export async function notifyIncident(db:Db, incident:Incident) {
  const {status,category,critical,_id,affected,occurrences} = incident;
  if (!critical && (await settings(db)).muted) return;
  const level = status === 'resolved' ? 'Resolved' : critical ? 'Critical' : 'Warning';
  const url = process.env.AUTH_URL;
  const link = url && /^https:\/\/[a-z0-9.-]+\/?$/i.test(url) ? url.replace(/\/$/,'')+'/admin/incidents/'+_id : '';
  await enqueue(db,_id+(status==='resolved'?'resolved':critical?'critical':'open'),[
    'GradReach · '+level, category+' · '+incident.action+' · '+incident.reason,
    occurrences+' events · '+affected+' identified accounts in the detection window',link,
  ].join('\n'));
}

export async function openIncident(db:Db, data:Pick<Incident,'category'|'reason'|'action'|'critical'|'occurrences'|'affected'|'lastAt'|'eventId'>) {
  const active = [data.category,data.action,data.reason].join(':');
  const table = incidents(db);
  await table.createIndex({active:1},{unique:true,sparse:true});
  if(data.critical){
    const upgraded=await table.findOneAndUpdate({active,critical:false},
      {$set:{critical:true},$max:{lastAt:data.lastAt,affected:data.affected},$inc:{occurrences:1}},
      {returnDocument:'after'});
    if(upgraded) return notifyIncident(db,upgraded);
  }
  const changed = await table.updateOne({active},{$max:{lastAt:data.lastAt,affected:data.affected},$inc:{occurrences:1}});
  if (changed.matchedCount) return;
  const row:Incident = {...data,_id:randomUUID(),active,status:'open',openedAt:data.lastAt};
  try { await table.insertOne(row); }
  catch (e) { if ((e as {code?:number}).code === 11000) return; throw e; }
  await notifyIncident(db,row);
}

export async function observeFailure(db:Db, event:MonitorEvent) {
  const {threshold,minutes} = await settings(db);
  const {category,action,reason,at} = event;
  const critical = event.httpStatus === 503 || reason === 'database_failure';
  const query = {category,action,status:'failed',reason:reason ?? {$exists:false},
    at:{$gte:new Date(at.getTime()-minutes*60000),$lte:at}};
  // Start a fresh detection window after manual resolution.
  const prior = await incidents(db).find({category,action,reason:reason??'unspecified',status:'resolved',resolvedAt:{$gte:query.at.$gte}})
    .sort({resolvedAt:-1}).limit(1).next();
  if(prior?.resolvedAt) query.at.$gte=new Date(+prior.resolvedAt+1);
  const result = await db.collection('monitor_events').aggregate<{total:number; affected:number}>([
    {$match:query},{$group:{_id:'$userId',count:{$sum:1}}},
    {$group:{_id:null,total:{$sum:'$count'},affected:{$sum:{$cond:[{$ne:['$_id',null]},1,0]}}}},
  ], {maxTimeMS:1500}).next();
  if (!result) return;
  const escalated = critical || result.affected >= threshold*3 || (category==='security' && result.total>=30);
  if (!escalated && result.affected < threshold && result.total < (category==='security'?10:20)) {
    await incidents(db).updateOne({active:[category,action,reason??'unspecified'].join(':')},
      {$inc:{occurrences:1},$max:{lastAt:at,affected:result.affected}});
    return;
  }
  await openIncident(db,{category,action,reason:reason ?? 'unspecified',critical:escalated,occurrences:result.total,
    affected:result.affected,lastAt:at,eventId:event._id});
}
