import { sendTelegram } from '../infrastructure/monitor-alerts.ts';

export async function healthSignal(origin:string, transport=fetch) {
  const url=new URL(origin);
  if(url.protocol!=='https:' || url.origin!==origin) throw new Error('AUTH_URL must be an HTTPS origin');
  try {
    const response=await transport(origin+'/api/health',{redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok) return 'HTTP '+response.status;
    return (await response.json()).ok===true?'healthy':'unexpected health response';
  } catch {return 'network, timeout or TLS failure';}
}

// Independent process on a second host. Never relies on the monitored MongoDB.
export function probe(origin:string, check=healthSignal, send=sendTelegram) {
  let failures=0, alerted=false;
  return async () => {
    const result=await check(origin);
    failures=result==='healthy'?0:failures+1;
    if(failures>=2 && !alerted) alerted=await send('GradReach · Critical · Two consecutive health probes failed. Latest result: '+result);
    if(!failures && alerted && await send('GradReach · Recovery · Health probe passed.')) alerted=false;
    return result;
  };
}
