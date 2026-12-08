const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const html = fs.readFileSync(__dirname + '/../docs/index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace("if (confirmationToken) loadConfirmation(); else { restoreHistoryCache(); loadHistory(); connectRealtime(); }", '');
const fixture = (id) => ({ id, source:'test', device:'test-device', title:id, body:'test', status:'informational', createdAt:'2026-12-08T00:00:00Z', level:3, deliveries:[{ status:'sent' }] });

function harness() {
  const storage = new Map([['notificationHubSession', 'fake-session']]);
  const nodes = new Map(), requests = [], timers = new Map(), browserHandlers = new Map();
  let clock = 0;
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { textContent:'', classList:{ toggle(){}, add(){}, remove(){}, contains(){return false;} }, addEventListener(){}, setAttribute(){} });
    return nodes.get(id);
  };
  const context = vm.createContext({
    location:{ hostname:'localhost', search:'' }, URLSearchParams, AbortController, TextDecoder, console,
    document:{ getElementById:node, addEventListener(){}, visibilityState:'visible' },
    window:{addEventListener:(name,fn)=>browserHandlers.set(name,fn)}, localStorage:{ getItem:(k)=>storage.get(k) ?? null, setItem:(k,v)=>storage.set(k,v), removeItem:(k)=>storage.delete(k) },
    setTimeout:(f, delay)=>{ const id=++clock; timers.set(id, {f,delay}); return id; }, clearTimeout:(id)=>timers.delete(id),
    setInterval(){}, clearInterval(){},
    fetch:(url, options={}) => new Promise((resolve,reject) => {
      const request = { url, options, resolve:(events)=>resolve({ ok:true, json:async()=>({events}) }), reject };
      requests.push(request);
      options.signal?.addEventListener('abort', ()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})),{once:true});
    }),
  });
  vm.runInContext(script, context);
  vm.runInContext("let renders = 0, visible = ''; renderHistory = () => { renders++; }; show = (id) => { visible=id; };",context);
  return { storage, requests, timers, node, online:()=>browserHandlers.get('online')(), eval:(s)=>vm.runInContext(s, context) };
}

test('saved eight render synchronously without waiting for fetch', () => {
  const h = harness(); h.storage.set('notificationHubHistoryV1',JSON.stringify({events:Array.from({length:10},(_,i)=>fixture('e'+i)),savedAt:'2026-12-08T00:00:00Z'}));
  h.eval('restoreHistoryCache()'); assert.equal(h.eval('allEvents.length'),8); assert.equal(h.eval('renders'),1);
  assert.equal(h.eval('visible'),'history'); assert.equal(h.requests.length,0); assert.match(h.node('syncError').textContent,/缓存/);
});
test('refresh burst has one active request and at most one followup', async () => {
  const h = harness(), first=h.eval('loadHistory(false,true)');
  for(let i=0;i<30;i++) await h.eval('loadHistory(false,true)');
  assert.equal(h.requests.length,1); h.requests[0].resolve([fixture('e')]); await first;
  assert.equal([...h.timers.values()].filter(t=>t.delay===0).length,1);
  assert.equal(h.eval('allEvents[0].deliveries'),undefined);
});
test('timeout preserves session and cache, not a false bad-password screen', async () => {
  const h=harness(), pending=h.eval('loadHistory()');
  [...h.timers.values()].find(t=>t.delay===6000).f(); await pending;
  assert.equal(h.storage.get('notificationHubSession'),'fake-session'); assert.equal(h.eval('visible'),'history');
  assert.match(h.node('syncError').textContent,/保留/);
});
test('new view cancels stale request and only current response renders', async () => {
  const h=harness(), first=h.eval('loadHistory()'), second=h.eval("viewingTrash=true; loadHistory()");
  assert.equal(h.requests[0].options.signal.aborted,true); h.requests[1].resolve([fixture('trash')]);
  await Promise.all([first,second]); assert.equal(h.eval('allEvents[0].id'),'trash'); assert.equal(h.eval('renders'),1);
});
test('unchanged realtime list does not rebuild DOM', async () => {
  const h=harness(); let pending=h.eval('loadHistory()'); h.requests[0].resolve([fixture('e')]); await pending;
  pending=h.eval('loadHistory(false,true)'); h.requests[1].resolve([fixture('e')]); await pending;
  assert.equal(h.eval('renders'),1);
  assert.equal(JSON.parse(h.storage.get('notificationHubHistoryV1')).events.length,1);
});
test('unauthorized response clears cached content; transient failures do not', async () => {
  const h=harness(); h.storage.set('notificationHubHistoryV1','stale'); const pending=h.eval('loadHistory()');
  h.requests[0].reject(Object.assign(new Error('UNAUTHORIZED'),{status:401})); await pending;
  assert.equal(h.storage.has('notificationHubHistoryV1'),false); assert.equal(h.storage.has('notificationHubSession'),false);
  assert.equal(h.eval('visible'),'login');
});
test('stalled stream handshake aborts and schedules reconnect', async () => {
  const h=harness(), stream=h.eval('connectRealtime()');
  [...h.timers.values()].find(t=>t.delay===7000).f(); await stream;
  assert.equal(h.requests[0].options.signal.aborted,true);
  assert.equal([...h.timers.values()].filter(t=>t.delay===1000).length,1);
});
test('intentional stream stop does not reconnect', async () => {
  const h=harness(), stream=h.eval('connectRealtime()'); h.eval('stopRealtime()'); await stream;
  assert.equal([...h.timers.values()].filter(t=>t.delay===1000).length,0);
});
test('network restoration skips the pending thirty-second retry and starts sync now', async () => {
  const h=harness(); h.eval('realtimeBackoff=30000; scheduleRealtimeRetry()');
  assert.equal([...h.timers.values()].filter(t=>t.delay===30000).length,1);
  h.online();
  assert.equal([...h.timers.values()].filter(t=>t.delay===30000).length,0);
  assert.equal(h.requests.length,2);
  assert.match(h.requests[0].url,/\/v1\/events\?/);
  assert.match(h.requests[1].url,/\/v1\/stream$/);
  h.requests[0].resolve([fixture('restored')]); h.eval('stopRealtime()');
  await new Promise(resolve=>setImmediate(resolve));
});
test('network restoration does not disturb a hidden page or the recycle bin', () => {
  const h=harness(); h.eval('viewingTrash=true'); h.online(); assert.equal(h.requests.length,0);
  h.eval("viewingTrash=false;document.visibilityState='hidden'"); h.online(); assert.equal(h.requests.length,0);
});
test('a manual refresh discards a superseded pending realtime followup', async () => {
  const h=harness(), old=h.eval('loadHistory()'); await h.eval('loadHistory(false,true)');
  const manual=h.eval('loadHistory()'); h.requests[1].resolve([fixture('manual')]);
  await Promise.all([old,manual]);
  assert.equal([...h.timers.values()].filter(t=>t.delay===0).length,0);
});
