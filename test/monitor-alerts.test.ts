import assert from 'node:assert/strict';
import test from 'node:test';
import { reportZone, sendTelegram } from '../src/infrastructure/monitor-alerts.ts';
import { healthSignal, probe } from '../src/interfaces/monitor-probe.ts';

test('Abuja uses Lagos time and unsupported zones surface a configuration error',()=>{
  assert.equal(reportZone('africa/abuja'),'Africa/Lagos');
  assert.throws(()=>reportZone('Nonexistent/City'));
});
test('Telegram delivery is disabled by default and rejects redirects and group targets',async()=>{
  const env:NodeJS.ProcessEnv={NODE_ENV:'test',TELEGRAM_BOT_TOKEN:'123:'+ 'x'.repeat(30),TELEGRAM_OWNER_CHAT_ID:'123'};
  let calls=0;
  const transport:typeof fetch=async (_url,options)=>{
    calls++;
    assert.equal(options?.redirect,'error');
    assert.equal(JSON.parse(String(options?.body)).text,'test');
    return Response.json({ok:true});
  };
  assert.equal(await sendTelegram('test',env,transport),false);
  assert.equal(await sendTelegram('test',{...env,GRADREACH_ALERTS_ENABLED:'true',TELEGRAM_OWNER_CHAT_ID:'-1'},transport),false);
  assert.equal(await sendTelegram('test',{...env,GRADREACH_ALERTS_ENABLED:'true'},transport),true);
  assert.equal(calls,1);
});
test('external probe confirms downtime once and sends a single recovery',async()=>{
  const results=['HTTP 503','HTTP 503','HTTP 503','healthy','healthy'];
  const sent:string[]=[];
  const poll=probe('https://example.test',async()=>results.shift()!,async text=>{sent.push(text);return true;});
  while(results.length) await poll();
  assert.equal(sent.length,2);
  assert.match(sent[0]!,/Critical/);
  assert.match(sent[1]!,/Recovery/);
  await assert.rejects(healthSignal('http://example.test'));
  assert.equal(await healthSignal('https://example.test',async()=>Response.json({ok:false})), 'unexpected health response');
});
