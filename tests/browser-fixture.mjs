// Same payload and 200ms API delay for the old and new browser clients; never uses production.
import http from 'node:http';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const baseline = execFileSync('git', ['show', 'c9a96b3733aaaf78516eb1065fbd70c66d4a1a67:docs/index.html'], {cwd:root}).toString();
const streams = new Set();
let sequence = 0, listGets = 0;
const event = id => ({id,source:'网页性能验收',device:'隔离浏览器',eventKey:id,level:3,title:id,body:'相同的八条测试通知',status:'informational',createdAt:new Date().toISOString(),dailyOnly:true,deliveries:[],bugFix:null});
let rows = Array.from({length:8},(_,i)=>event('fixture-'+i));
const json = (res,data) => {res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data));};
const server = http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/baseline'||url.pathname==='/candidate') {
    const html=url.pathname==='/baseline'?baseline:fs.readFileSync(new URL('docs/index.html',root),'utf8');
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
    return res.end(html.replace('http://127.0.0.1:3219','http://127.0.0.1:'+server.address().port));
  }
  if(url.pathname==='/v1/events') {listGets++;await new Promise(r=>setTimeout(r,200));return json(res,{events:rows});}
  if(url.pathname==='/v1/session') return json(res,{token:'fixture-session'});
  if(url.pathname==='/v1/stream') {
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','connection':'keep-alive'});
    res.write('event: ready\ndata: {}\n\n'); streams.add(res);
    const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);
    req.on('close',()=>{streams.delete(res);clearInterval(heartbeat);});return;
  }
  if(req.method==='POST'&&url.pathname==='/__control/publish') {
    const id='fixture-new-'+(++sequence);rows=[event(id),...rows].slice(0,8);
    for(const stream of streams) stream.write('event: refresh\ndata: '+JSON.stringify({eventId:id})+'\n\n');
    return json(res,{id});
  }
  if(url.pathname==='/__control/stats') return json(res,{listGets,streams:streams.size});
  res.writeHead(404);res.end();
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({origin:'http://127.0.0.1:'+server.address().port,apiDelayMs:200,rows:8})));
