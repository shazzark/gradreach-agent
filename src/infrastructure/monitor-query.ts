import { createHash } from 'node:crypto';
import type { Db, Document } from 'mongodb';
import { z } from 'zod';
import { reportZone } from './monitor-alerts.ts';
import { reportRange } from './monitor-reports.ts';

export const sections = {
  requests:'Request log', errors:'Failures', incidents:'Incidents', security:'Security signals',
  users:'Accounts', authentication:'Authentication', audit:'Owner access log',
  discovery:'Discovery runs', professors:'Professor leads', programs:'Extracted programs', scholarships:'Scholarships',
  'ai/requests':'AI and search requests', 'ai/costs':'AI spending', email:'Mail failures', support:'Support cases',
  payments:'Test payments', subscriptions:'Active test passes', jobs:'Extraction jobs',
  'system/database':'System health', alerts:'Telegram alerts',
};
export type Section = keyof typeof sections;
type Source = [string, Document, ...Document[]];
const ok = {$literal:'success'};
const state = (field:string) => ({$switch:{branches:[
  {case:{$in:[field,['failed','error']]},then:'failed'},
  {case:{$in:[field,['running','queued','pending']]},then:'pending'},
  {case:{$in:[field,['cancelled','stopped']]},then:'cancelled'},
],default:ok}});
const workspace = {userId:'$_id.userId',at:'$updatedAt'};
const events = {at:1, userId:1, category:1,action:1,status:1,reason:1,requestId:1,durationMs:1,httpStatus:1,model:1,input:1,output:1,cost:1};
function source(section:Section, now:Date, filter:string|undefined):Source {
  switch(section) {
    case 'audit': return ['monitor_access',{at:1,userId:1,action:1,status:ok,target:1}];
    case 'incidents': return ['monitor_incidents',{at:'$openedAt',action:1,status:1,reason:1,category:1,affected:1,occurrences:1}];
    case 'users': {
      if (filter==='active' || filter==='returning') {
        const start = new Date(now.toISOString().slice(0,7)+'-01T00:00:00Z');
        const previous = new Date(start); previous.setUTCMonth(start.getUTCMonth()-1);
        return ['auth_audit_logs',{userId:'$_id',at:1,action:{$literal:'Last sign-in'},status:ok},
          {$match:{action:'login_success',createdAt:{$gte:previous},userId:{$type:'string'}}},
          {$group:{_id:'$userId',at:{$max:'$createdAt'},first:{$min:'$createdAt'}}},
          {$match:{at:{$gte:start},...(filter==='returning'?{first:{$lt:start}}:{})}}];
      }
      return ['users',{at:'$createdAt',userId:'$_id',action:{$literal:'Registration'},
        status:{$cond:['$suspendedAt','suspended',{$cond:['$emailVerifiedAt','verified','unverified']}]}}];
    }
    case 'discovery': return ['workspace_discovery_job_runs',{...workspace,action:'$run.state',status:state('$run.state'),reason:'$run.failureCode'}];
    case 'professors': return ['workspace_discovery_leads',{...workspace,action:'$candidate.evidenceStatus',status:ok}];
    case 'programs': case 'scholarships':
      return ['extraction_pages',{at:'$updatedAt',userId:'$accountId',action:{$literal:section},status:ok,
        title:section==='programs'?'$programs.programName':'$scholarships.title'},{$unwind:'$'+section}];
    case 'jobs': return ['jobs',{at:'$updatedAt',userId:'$accountId',action:'$status',status:state('$status'),reason:'$error'}];
    case 'support': return ['support_cases',{at:'$opened',userId:'$account',action:'$topic',status:{$cond:['$closed','closed','open']}}];
    case 'payments': return ['test_subscriptions',{at:'$history.at',userId:'$_id',action:'$history.event',status:'$history.event'},{$unwind:'$history'}];
    case 'subscriptions': return ['test_subscriptions',{at:'$activeUntil',userId:'$_id',action:{$literal:'Expires'},status:{$literal:'active'}},{$match:{activeUntil:{$gt:now}}}];
    case 'email': return ['auth_audit_logs',{at:'$createdAt',userId:1,action:1,reason:1,httpStatus:1,status:{$literal:'failed'}},{$match:{action:'mail_failure'}}];
    case 'ai/requests': case 'ai/costs': return ['research_usage',{durationMs:'$event.durationMs',httpStatus:'$event.httpStatus',requestId:'$event.requestId',userId:'$event.userId',at:'$updatedAt',account:1,model:1,action:'$kind',reason:'$state',
      status:{$switch:{branches:[{case:{$eq:['$state','ok']},then:'success'},{case:{$eq:['$state','pending']},then:'pending'}],default:'failed'}},
      input:1,output:1,queries:1,cost:'$estimate'},
      {$lookup:{from:'monitor_events',localField:'_id',foreignField:'_id',as:'event'}},
      {$unwind:{path:'$event',preserveNullAndEmptyArrays:true}}];
    default: return ['monitor_events',events];
  }
}
export type Query = Record<string,string|undefined>;
export function monitorPipeline(section:Section,q:Query,now=new Date()) {
  const [collection,fields,...prefix] = source(section,now,q.filter);
  const match:Document = {};
  if (q.from || q.to) {
    const range = reportRange(q.from || q.to!,q.to || q.from!,reportZone());
    if (!range) throw new RangeError('Invalid dates');
    match.at = {$gte:range.start,$lt:range.end};
    if(section==='users' && q.filter==='active'){
      prefix[0]={$match:{action:'login_success',createdAt:match.at,userId:{$type:'string'}}};
      prefix.pop();
    }
  } else if(q.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) {
    const start = new Date(q.month+'-01T00:00:00Z'), end = new Date(start);
    end.setUTCMonth(start.getUTCMonth()+1);
    match.at={$gte:start,$lt:end};
  }
  for (const key of ['status','category','reason','action','model','requestId']) {
    if (q[key]) match[key] = q[key];
  }
  if(q.userId) {
    if(!z.uuid().safeParse(q.userId).success) throw new RangeError('Invalid account');
    if(collection==='research_usage') match.account=createHash('sha256').update(q.userId).digest('hex');
    else match.userId=q.userId;
  }
  for (const key of ['durationMs','input','output','cost','httpStatus']) {
    if (!q[key]) continue;
    const n=Number(q[key]);
    if(!Number.isSafeInteger(n)||n<0) throw new RangeError('Invalid minimum');
    match[key]=key==='httpStatus'?n:{$gte:n};
  }
  if(section==='incidents' && q.filter==='unresolved') match.status={$in:['open','acknowledged']};
  if(section==='ai/requests' && q.filter==='unpriced') match.cost=null;
  if(section==='security') match.category='security';
  if(section==='authentication') match.category='auth';
  if(section==='errors') match.status='failed';
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(q.page)||1)));
  const sum=(s:string)=>({$sum:{$cond:[{$eq:['$status',s]},1,0]}});
  const order:Document = q.order==='cost'?{cost:-1}:q.order==='duration'?{durationMs:-1}:{};
  const choices = Object.fromEntries(['status','action','category','model','reason','httpStatus']
    .filter(key => key in fields && (key !== 'reason' || ['monitor_events','research_usage'].includes(collection)))
    .map(key => [key,[{$group:{_id:'$'+key}},{$sort:{_id:1}},{$limit:100}]]));
  const pipeline:Document[]=[...prefix,{$project:fields},{$match:match},{$facet:{
    ...choices,
    totals:[{$group:{_id:null,total:{$sum:1},success:sum('success'),failed:sum('failed'),pending:sum('pending'),avg:{$avg:'$durationMs'},
      input:{$sum:'$input'},output:{$sum:'$output'},cost:{$sum:'$cost'},unpriced:{$sum:{$cond:[{$eq:[{$ifNull:['$cost',null]},null]},1,0]}}}}],
    days:[{$match:{at:{$type:'date'}}},{$group:{_id:{$dateToString:{date:'$at',format:'%Y-%m-%d',timezone:reportZone()}},total:{$sum:1},failed:sum('failed'),tokens:{$sum:{$add:['$input','$output']}},cost:{$sum:'$cost'},avg:{$avg:'$durationMs'}}},{$sort:{_id:-1}},{$limit:14}],
    reasons:[{$match:{status:'failed'}},{$group:{_id:'$reason',total:{$sum:1}}},{$sort:{total:-1}},{$limit:6}],
    rows:[{$sort:{...order,at:-1,_id:1}},{$skip:(page-1)*25},{$limit:25}],
  }}];
  return {collection,pipeline,page};
}
export type Row = {_id:string;at:Date;status:string;userId?:string;action:string;reason?:string;category?:string;requestId?:string;model?:string;input?:number;output?:number;cost?:number;queries?:number;durationMs?:number;httpStatus?:number;title?:string;target?:string;affected?:number;occurrences?:number;account?:string};
type Stats = {total:number;failed:number;pending:number;success:number;input:number;output:number;avg:number;cost:number;unpriced:number};
export async function inspect(db:Db,section:Section,q:Query) {
  const {collection,pipeline,page}=monitorPipeline(section,q);
  const result=await db.collection(collection).aggregate<Partial<Record<'status'|'action'|'category'|'model'|'reason'|'httpStatus',{_id:string|number|null}[]>> & {rows:Row[];totals:Stats[];days:(Stats & {_id:string;tokens:number})[];reasons:{_id:string;total:number}[]}>(pipeline,{maxTimeMS:8000}).next();
  if(!result) throw new Error('No summary');
  return {...result,page,collection};
}
