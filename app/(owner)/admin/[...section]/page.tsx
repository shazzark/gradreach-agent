import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '../../../../src/web/admin-access.ts';
import { inspect, sections, type Query, type Section, type Row } from '../../../../src/infrastructure/monitor-query.ts';
import { reportZone } from '../../../../src/infrastructure/monitor-alerts.ts';
import { localDay,shiftDay } from '../../../../src/infrastructure/monitor-reports.ts';
import { Alerts,IncidentDetail,RequestDetail,money,stamp,guidance } from '../../../../src/web/monitor-detail.tsx';
import { ui } from '../../../../src/web/ui-classes.ts';

type Props = {params:Promise<{section:string[]}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
const link='font-semibold text-green underline underline-offset-4';
const accountViews=['requests','authentication','security','errors','discovery','professors','programs','scholarships','ai/requests','support','payments','email','audit'] as const;
function Item({row,collection}:{row:Row;collection:string}){
  const ai=collection==='research_usage';
  const href=collection==='monitor_events'?'/admin/requests/'+row._id:collection==='monitor_incidents'?'/admin/incidents/'+row._id:
    ai?'/admin/ai/requests/'+row._id:row.userId?'/admin/users/'+encodeURIComponent(row.userId):null;
  return <article className="grid min-w-0 gap-2 border-t border-line py-4 text-sm [overflow-wrap:anywhere] lg:grid-cols-[1fr_1fr_1fr_auto]">
    <div><strong>{row.title||row.action||row.category||'Activity'}</strong><p className="text-xs text-muted">{stamp(row.at)}</p>
      {row.userId?<a className={link} href={'/admin/users/'+encodeURIComponent(row.userId)}>Account {row.userId.slice(0,8)}</a>:row.account?'Account '+row.account.slice(0,12):null}</div>
    <div><strong className={row.status==='failed'?'text-red':'text-green'}>{row.status} {row.httpStatus}</strong>
      <p>{row.model || row.category} {row.durationMs!=null?row.durationMs+' ms':''}</p>
      {row.affected!=null&&<p>{row.affected} accounts · {row.occurrences} signals</p>}
      {row.model&&<p>{row.input} in · {row.output} out · {money(row.cost)}</p>}</div>
    <div>{row.reason && row.reason!=='ok' && <details><summary className="cursor-pointer">{row.reason}</summary>{guidance(row.reason)}</details>}
      <span className="text-xs text-muted">{row.requestId??row.target}</span></div>
    {href&&<a className={link} href={href}>{ai||collection.startsWith('monitor_')?'Inspect':'Account'} →</a>}
  </article>;
}
export default async function Investigation({params,searchParams}:Props){
  const {db,user}=await requireAdmin();
  const parts=(await params).section;
  const id=z.uuid().safeParse(parts.at(-1));
  const key=(id.success?parts.slice(0,-1):parts).join('/');
  if(!Object.hasOwn(sections,key)) notFound();
  const section=key as Section;
  const q:Query=Object.create(null);
  for(const [name,value] of Object.entries(await searchParams)) {
    if(typeof value==='string'&&value.length<=100&&/^[a-zA-Z]+$/.test(name)) q[name]=value;
  }
  if(Object.values(q).includes('')) {
    const clean=new URLSearchParams();
    for(const [name,value] of Object.entries(q)) if(value) clean.set(name,value);
    redirect('/admin/'+key+(id.success?'/'+id.data:'')+(clean.size?'?'+clean:''));
  }
  if(id.success && section==='users') q.userId=id.data;
  await db.collection('monitor_access').insertOne({at:new Date(),action:key,userId:user.id,
    target:id.success?id.data:z.uuid().safeParse(q.userId).data??null});
  const head=<><a className={link} href="/admin">← Administration</a>
    <h1 className={ui.pageTitle}>{id.success&&section==='users'?'Account activity':sections[section]}</h1></>;
  if(id.success && section!=='users'){
    if(section==='incidents') return <main>{head}<IncidentDetail id={id.data} db={db}/></main>;
    if(section==='requests'||section==='ai/requests') return <main>{head}<RequestDetail db={db} id={id.data} ai={section==='ai/requests'}/></main>;
    notFound();
  }
  if(section==='alerts') return <main>{head}<Alerts db={db}/></main>;
  if(section==='system/database'){
    const start=performance.now();
    await db.command({ping:1},{timeoutMS:3000});
    return <main>{head}<section className={ui.panel}>
      <h2 className={ui.sectionTitle}>MongoDB connected · {Math.round(performance.now()-start)} ms</h2>
      <p>Checked {stamp(new Date())} · Server process uptime {Math.floor(process.uptime()/60)} min · Memory {Math.round(process.memoryUsage().rss/1048576)} MiB</p>
      <p>This snapshot measures the current server. Use an independent probe to detect complete outages.</p>
      <a className={link} href="/admin/errors">Review failures</a>
    </section></main>;
  }
  const account=id.success?await db.collection<{_id:string;createdAt:Date;emailVerifiedAt:Date;suspendedAt?:Date}>('users')
    .findOne({_id:id.data},{projection:{createdAt:1,emailVerifiedAt:1,suspendedAt:1}}):null;
  if(id.success&&!account) notFound();
  const view=account?'requests':section;
  const data=await inspect(db,view,q).catch(error=>{if(error instanceof RangeError)return null;throw error;});
  const base='/admin/'+key;
  if(!data)return <main>{head}<p className={ui.warning}>Check the account UUID, numeric values and date range (up to 366 days).</p><a href={base} className={link}>Clear filters</a></main>;
  const {collection,rows,page,days,reasons}=data;
  const totals=data.totals[0];
  const ai=collection==='research_usage';
  const events=collection==='monitor_events';
  const fields:Record<string,string>={from:'From',to:'Through',status:'Status',action:'Action'};
  if(!account) fields.userId='Account ID';
  if(events||ai) Object.assign(fields,{reason:'Reason',requestId:'Request ID',httpStatus:'HTTP code',model:'Model',durationMs:'Min ms',input:'Min input',output:'Min output',cost:'Min cost (µUSD)'});
  if(events) fields.category='Category';
  const url=(changes:Query)=>{
    const params=new URLSearchParams();
    for(const [name,value] of Object.entries({...q,page:undefined,...changes}))if(value)params.set(name,value);
    return base+'?'+params;
  };
  const today=localDay(new Date(),reportZone());
  const max=Math.max(1,...days.map(d=>d.total));
  return <main className="space-y-5">{head}
    {account&&<section className={ui.panel+' break-words'}>
      <p>{account._id} · {account.suspendedAt?'Suspended':account.emailVerifiedAt?'Verified':'Unverified'} · Joined {stamp(account.createdAt)}</p>
      <nav className={ui.actions}>{accountViews.map(k=><a className={link} key={k} href={'/admin/'+k+'?userId='+account._id}>{sections[k]}</a>)}</nav>
    </section>}
    {section==='support'&&<a className={link} href="/inbox">Respond in Inbox →</a>}
    {section==='email'&&<a className={link} href="/admin/requests?category=mail">Inspect mail events →</a>}
    {section==='incidents'&&<a className={link} href="/admin/incidents?filter=unresolved">All unresolved incidents</a>}
    <section className="rounded-3xl bg-[#103e33] p-6 text-white">
      <p className="text-sm text-[#bfead9]">{q.month?'UTC month '+q.month:q.filter||'Matching records'} · {reportZone()}</p>
      <p className="my-2 text-4xl font-bold">{totals?.total??0}</p>
      {totals&&(events||ai||section==='discovery'||section==='jobs')&&<div className="flex flex-wrap gap-4">
        {(['success','failed','pending'] as const).map(s=><a key={s} className="underline" href={url({status:s})}>{totals[s]} {s}</a>)}
        <span>{(100*totals.success/totals.total).toFixed(1)}% success</span>
        {totals.avg!=null&&<span>{Math.round(totals.avg)} ms average</span>}
      </div>}
      {ai&&totals&&<p>{totals.input} input · {totals.output} output · {totals.unpriced===totals.total?'Unpriced':money(totals.cost)+' estimated'} · {totals.unpriced} unpriced</p>}
    </section>
    <details className={ui.panel}>
      <summary className="cursor-pointer font-semibold">Filters{Object.keys(q).some(k=>k!=='page'&&!(account&&k==='userId'))?' · Applied':''}</summary>
      <div className="mt-4 flex flex-wrap gap-3 text-sm">{[1,2,7,30].map(n=><a className={link} key={n}
        href={url({month:undefined,from:shiftDay(today,1-n),to:n===2?shiftDay(today,-1):today})}>{n===1?'Today':n===2?'Yesterday':'Last '+n+' days'}</a>)}</div>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {q.filter&&<input type="hidden" name="filter" value={q.filter}/>}
        {q.month&&<input type="hidden" name="month" value={q.month}/>}
        {Object.entries(fields).map(([name,label])=>{
          const values=data[name as 'action'|'status'|'model'|'reason'|'category'|'httpStatus'];
          const numeric=['durationMs','input','output','cost'].includes(name);
          return <label className={ui.formLabel+' min-w-0'} key={name}>{label}
            {Array.isArray(values) ? <select className={ui.input} name={name} defaultValue={q[name]||''}>
              <option value="">All</option>
              {[...new Set([q[name],...values.map(v=>v._id==null?'':String(v._id))])].filter(Boolean).map(value=>
                <option key={value} value={value}>{value}</option>)}
            </select> : <input name={name} className={ui.input} type={name==='from'||name==='to'?'date':numeric?'number':'text'} min={numeric?0:undefined} defaultValue={q[name]} maxLength={100}/>}
          </label>;
        })}
        {(events||ai)&&<label className={ui.formLabel}>Order by
          <select name="order" className={ui.input} defaultValue={q.order}>
            <option value="">Newest</option><option value="duration">Slowest</option><option value="cost">Highest cost</option>
          </select>
        </label>}
        <button className={ui.primaryButton}>Apply filters</button><a className={ui.secondaryButton} href={account?base+'/'+account._id:base}>Clear</a>
      </form>
    </details>
    {ai && !!totals?.failed && <details className={ui.panel}>
      <summary className="cursor-pointer font-semibold">Troubleshoot failed requests</summary>
      <p className="mt-3">404 · Check the exact model ID and endpoint support for the configured API key.</p>
      <p>429 · Check the project’s minute and daily limits. For web requests, check Brave or Google Search limits separately. A zero allowance blocks searches even with text quota remaining.</p>
      <p>Unpriced means the cost is unknown. It does not indicate a billing error.</p>
      <a className={link} href="https://aistudio.google.com/rate-limit">Google limits ↗</a> · <a className={link} href="https://platform.deepseek.com/">DeepSeek ↗</a> · <a className={link} href="https://api-dashboard.search.brave.com/">Brave ↗</a>
    </details>}
    {days.length>0&&<details className={ui.panel}><summary className="cursor-pointer font-semibold">Trend · latest 14 active dates</summary>
      {days.map(d=><div key={d._id} className="my-3 text-sm">{d._id} · {d.total} total · {d.failed} failed {ai?' · '+d.tokens+' tokens · '+money(d.cost)+' priced portion':''} {d.avg!=null?Math.round(d.avg)+' ms':''}
        <div className="mt-1 h-2 rounded bg-green" style={{width:(100*d.total/max)+'%'}}/></div>)}</details>}
    {reasons.length>0&&<div className={ui.actions}>{reasons.map(r=><a key={r._id??'unknown'} className={link} href={url({reason:r._id,status:'failed'})}>{r._id??'Unclassified'} ({r.total})</a>)}</div>}
    <section className={ui.panel}>
      <h2 className={ui.sectionTitle}>Activity · {q.order==='cost'?'highest cost':q.order==='duration'?'slowest first':'newest first'}</h2>
      {events&&<p className={ui.pageDescription}>Each operation and its HTTP response are separate events. Filter category by http for request counts. Events expire after 30 days.</p>}
      {!rows.length&&<p className={ui.note}>No records match this view. Check the filters or return after new activity.</p>}
      {rows.map((row,i)=><Item key={i} row={row} collection={collection}/>)}
      <div className={ui.actions}>{page>1&&<a className={link} href={url({page:String(page-1)})}>← Previous</a>}
        {page*25<(totals?.total??0)&&<a className={link} href={url({page:String(page+1)})}>Next →</a>}</div>
    </section>
  </main>;
}
