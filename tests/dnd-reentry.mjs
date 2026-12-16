// Isolated browser acceptance. PW_PATH optionally points to the installed playwright package.
// HTML_PATH allows replay against the released baseline. No production requests.
import fs from "node:fs";import {createRequire} from "node:module";import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)(process.env.PW_PATH||"playwright");
const html=fs.readFileSync(process.env.HTML_PATH||new URL("../docs/index.html",import.meta.url),"utf8");
const host="https://liangzai4322.github.io",browser=await chromium.launch({channel:"chrome"});
try {
 let state={enabled:false,revision:6},reads=0,writes=0,replica={enabled:true,revision:5};
 const ctx=await browser.newContext();await ctx.addInitScript(()=>localStorage.setItem("notificationHubSession","fixture"));
 await ctx.route("**/*",async route=>{const req=route.request(),url=new URL(req.url());
 const headers={"access-control-allow-origin":host,"access-control-allow-headers":"authorization,content-type","access-control-allow-methods":"GET,POST,OPTIONS","access-control-expose-headers":"x-site-node"};
 if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
 if(url.origin===host)return route.fulfill({contentType:"text/html",body:html});
 if(url.pathname.endsWith("/stream"))return route.abort();
 if(url.pathname.endsWith("/settings/dnd")){
 if(req.method()==="POST"){const b=req.postDataJSON();assert.equal(b.revision,state.revision);state={enabled:b.enabled,revision:state.revision+1};writes++;}else reads++;
 return route.fulfill({json:state,headers});}
 if(url.pathname.endsWith("/events"))return route.fulfill({json:{events:[],dnd:replica},headers:{...headers,"x-site-node":"xiaoxin"}});
 return route.abort();});
 let p=await ctx.newPage();const expect=async enabled=>{await p.getByRole("button",{name:"全局免打扰："+(enabled?"开":"关")}).waitFor({timeout:2800});};
 await p.goto(host+"/notification-hub-web/");await expect(false);
 for(const val of [true,false]){
 await p.locator("#dndToggle").click();await expect(val);assert.equal(state.enabled,val);
 replica={enabled:!val,revision:state.revision-1};
 await p.reload();await expect(val);await p.close();p=await ctx.newPage();await p.goto(host+"/notification-hub-web/");await expect(val);
 }
 assert.equal(writes,2);console.log({reads,writes,enabled:state.enabled});
}finally{await browser.close();}
