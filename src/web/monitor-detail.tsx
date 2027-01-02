import { notFound, redirect } from 'next/navigation';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { requireAdmin } from './admin-access.ts';
import { ui } from './ui-classes.ts';
import { incidents, notifyIncident, preferences, reportZone, settings, telegramReady, deliveries } from '../infrastructure/monitor-alerts.ts';
import type { MonitorEvent } from '../infrastructure/monitor-events.ts';
import type { Row } from '../infrastructure/monitor-query.ts';

export const stamp = (d:Date) => d instanceof Date ? d.toISOString().slice(0,19).replace('T',' ')+' UTC' : '—';
export const money = (value?:number) => value == null ? 'Unpriced' : '$'+(value/1e6).toFixed(6);
const advice:Record<string,string> = {
  google_link_required:'A password account already uses this email. Sign in by password and link Google from Profile.',
  google_identity_unverified:'Google identity verification failed. Check the verified email claim and provider subject.',
  account_suspended:'Access blocked by suspension. Review the account audit trail.',
  google_link_expired:'The linking window expired. Start again in Profile.',
  google_identity_conflict:'A Google identity conflicts with an existing account. Review ownership before linking.',
  invalid_client:'Google rejected the OAuth client. Check the deployed client ID and matching secret.',
  database_failure:'The database operation failed. Check health, connectivity and the database access list.',
  limited:'The provider throttled this request. Check request rates and daily quota.',
  quota:'The provider reported exhausted quota. Check model allowances in AI Studio.',
  billing:'Provider billing needs attention. Check the project attached to the key.',
  key:'Check the API key and its service restrictions.',
  model:'Check model availability for this project.',
  delivery_forbidden:'Check Resend domain verification, sender and sandbox recipient restrictions.',
  stalled:'No progress for 30 minutes. Check the worker lease and recent job errors.',
};
export function guidance(reason?:string){
  return (reason && Object.hasOwn(advice,reason) && advice[reason]) || 'The underlying cause is unconfirmed. Compare related events, service health and provider status.';
}
async function update(data:FormData) {
  'use server';
  const {db,user} = await requireAdmin();
  const action=z.enum(['acknowledged','resolved','note','preferences']).parse(data.get('action'));
  const at=new Date();
  const id=action==='preferences'?null:z.uuid().parse(data.get('id'));
  await db.collection('monitor_access').insertOne({userId:user.id,at,action,target:id});
  if (!id) {
    const threshold=z.coerce.number().int().min(1).max(100).parse(data.get('threshold'));
    const minutes=z.coerce.number().int().min(1).max(1440).parse(data.get('minutes'));
    await preferences(db).updateOne({_id:'notifications'},{$set:{threshold,minutes,daily:data.has('daily'),
      muteUntil:new Date(+at+(data.has('mute')?3600000:0))}},{upsert:true});
    redirect('/admin/alerts');
  }
  if(action==='note'){
    const text=z.string().trim().min(1).max(400).parse(data.get('note'));
    await incidents(db).updateOne({_id:id},{$push:{notes:{$each:[{at,text}],$slice:-50}}});
  } else if(action==='resolved'||action==='acknowledged'){
    const changed=await incidents(db).findOneAndUpdate({_id:id,status:{$ne:'resolved'}},
      action==='resolved'?{$set:{status:action,resolvedAt:at},$unset:{active:1}}:{$set:{status:action}},{returnDocument:'after'});
    if(changed && action==='resolved') await notifyIncident(db,changed);
  }
  redirect('/admin/incidents/'+id);
}
export async function Alerts({db}:{db:Db}) {
  const s=await settings(db);
  const recent=await deliveries(db).find({},{projection:{sent:1,due:1,attempts:1}}).sort({due:-1}).limit(10).toArray();
  return <section className={ui.panel}>
    <h2 className={ui.sectionTitle}>{telegramReady()?'Telegram configured':'Telegram disabled or incomplete'}</h2>
    <p>Daily report at {process.env.GRADREACH_DAILY_REPORT_TIME || '21:00'} · {reportZone()}. Critical incidents bypass the warning mute.</p>
    <form action={update} className="my-5 grid max-w-md gap-4">
      <label>Distinct affected accounts<input className={ui.input} type="number" name="threshold" min="1" max="100" defaultValue={s.threshold} required/></label>
      <label>Window in minutes<input className={ui.input} type="number" name="minutes" min="1" max="1440" defaultValue={s.minutes} required/></label>
      <label><input name="daily" type="checkbox" defaultChecked={s.daily}/> Send daily report</label>
      <label><input name="mute" type="checkbox" defaultChecked={s.muted}/> Mute new warnings for one hour from save</label>
      <button className={ui.primaryButton} name="action" value="preferences">Save preferences</button>
    </form>
    <h3>Delivery attempts · last 24 hours</h3>
    {recent.length===0 && <p>No queued deliveries.</p>}
    {recent.map(r=><p key={r._id}>{r.sent?'Sent':r.attempts>=4?'Failed':'Queued'} · {stamp(r.sent??r.due)} · {r.attempts} attempts</p>)}
  </section>;
}

export async function IncidentDetail({db,id}:{db:Db;id:string}){
  const row=await incidents(db).findOne({_id:id});
  if(!row) notFound();
  return <section className={ui.panel+' space-y-4'}>
    <p className={ui.eyebrow}>{row.critical?'Critical':'Warning'} · {row.status}</p>
    <h2 className={ui.sectionTitle}>{row.action} · {row.reason}</h2>
    <p>{guidance(row.reason)}</p>
    <p>Opened {stamp(row.openedAt)} · Last signal {stamp(row.lastAt)} · {row.occurrences} signals · Peak {row.affected} identified accounts in a window</p>
    <div className={ui.actions}>
      {row.eventId && <a className={ui.secondaryButton} href={'/admin/requests/'+row.eventId}>Inspect triggering event</a>}
      <a className={ui.secondaryButton} href={'/admin/errors?'+new URLSearchParams({category:row.category,action:row.action,...(row.reason==='unspecified'?{}:{reason:row.reason})})}>Related failures</a>
    </div>
    {row.status!=='resolved' && <form action={update} className={ui.actions}>
      <input type="hidden" name="id" value={id}/>
      {row.status==='open'&&<button name="action" value="acknowledged" className={ui.secondaryButton}>Acknowledge</button>}
      <button name="action" value="resolved" className={ui.primaryButton}>Mark resolved</button>
    </form>}
    <h3 className="font-semibold">Investigation notes</h3>
    {row.notes?.map(n=><p key={n.at.toISOString()} className="break-words">{stamp(n.at)} · {n.text}</p>)}
    <form action={update}><input type="hidden" name="id" value={id}/>
      <label>Internal note · omit private data and credentials<input className={ui.input} name="note" minLength={1} maxLength={400} required/></label>
      <button name="action" value="note" className={ui.secondaryButton}>Add note</button>
    </form>
  </section>;
}

export function Timeline({events}:{events:MonitorEvent[]}) {
  return <ol className="my-4 border-l-2 border-green pl-5">{events.map(e=><li className="mb-3 text-sm" key={e._id}>
    <a className="underline" href={'/admin/requests/'+e._id}>{stamp(e.at)} · {e.action}</a> · {e.status} {e.reason} {e.httpStatus}
  </li>)}</ol>;
}
export async function RequestDetail({db,id,ai}:{db:Db;id:string;ai:boolean}) {
  const table=db.collection<MonitorEvent>('monitor_events');
  const usage=ai?await db.collection<{_id:string;updatedAt:Date;state:string;kind:string;estimate:number}>('research_usage').findOne({_id:id}):null;
  const event=await table.findOne({_id:id});
  const row:Row|null=event??(usage?{...usage,at:usage.updatedAt,action:usage.kind,status:usage.state,reason:usage.state,cost:usage.estimate}:null);
  if(!row) notFound();
  const related=row.requestId?await table.find({requestId:row.requestId}).sort({at:1}).limit(100).toArray():[];
  const previous=row.userId?await table.find({userId:row.userId,at:{$lt:row.at,$gte:new Date(+row.at-1800000)}}).sort({at:-1}).limit(15).toArray():[];
  return <section className={ui.panel+' space-y-4 break-words'}>
    <p className={ui.eyebrow}>{stamp(row.at)} · {row.category}</p>
    <h2 className={ui.sectionTitle}>{row.action} · {row.status} {row.httpStatus}</h2>
    <p>Event {id} · Request {row.requestId??'unavailable'}</p>
    {row.userId && <a className="underline" href={'/admin/users/'+row.userId}>Account {row.userId}</a>}
    {row.durationMs!=null&&<p>Duration {row.durationMs} ms</p>}
    {row.model&&<p>{row.model} · {row.input??0} input · {row.output??0} output · {row.queries??0} grounding queries · {money(row.cost)}</p>}
    {row.reason&&row.reason!=='ok'&&<div className={ui.warning}>{row.reason} · {guidance(row.reason)}</div>}
    <h3 className="font-semibold">Request timeline</h3>
    {related.length?<Timeline events={related}/>:<p>No correlated events available.</p>}
    <h3 className="font-semibold">Previous activity · 30 minutes</h3>
    {previous.length?<Timeline events={previous.reverse()}/>:<p>No earlier activity recorded for this account in this window.</p>}
  </section>;
}
