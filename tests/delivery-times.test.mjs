import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clientLab} from './client-lab.mjs';
const html=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');
const lab=clientLab(html);
const time='2026-12-09T04:00:00Z', accepted='2026-12-09T04:02:03Z';
const render=e=>lab.eval('deliveryTimeline('+JSON.stringify(e)+')').join('\n');
test('pending, accepted and stopped attempts have distinct schedules and receipts',()=>{
  const s=render({trace:{receivedAt:time,confirmedAt:accepted,channels:['pending','sent','cancelled'].map((status,i)=>({channel:'email',status,scheduledAt:time,acceptedAt:i===1?accepted:null}))}});
  assert.equal(s.match(/计划发送/g).length,3);assert.equal(s.match(/渠道受理/g).length,1);
  for(const word of ['待发送','已停止','手机到达：未知','用户确认：','02:03'])assert(s.includes(word));
});
test('old and informational rows never invent receipt or require acknowledgment',()=>{
  const s=render({status:'informational',deliveries:[{channel:'wecom',status:'failed',scheduledAt:'invalid'}]});
  assert.match(s,/计划发送 未知 · 发送失败/);assert.match(s,/用户确认：无需确认/);assert.doesNotMatch(s,/渠道受理/);
});
