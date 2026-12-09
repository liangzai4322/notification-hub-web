const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const docs=path.resolve(__dirname,'../docs'), html=fs.readFileSync(path.join(docs,'index.html'),'utf8');
const fn=html.slice(html.indexOf('    async function downloadAndroidApk()'),html.indexOf("    $('downloadAndroid').addEventListener"));
function simulate(manifest,ok=true){
  const clicks=[],requests=[],button={disabled:false,setAttribute(){}};
  const ctx={$,document:{body:{append(){}},createElement:()=>({click(){clicks.push([this.href,this.download]);},remove(){}})},fetch:async(p,opts)=>{requests.push([p,opts.cache]);return {ok,text:async()=>manifest};},AbortSignal};
  function $(id){assert.equal(id,'downloadAndroid');return button;}
  const click=vm.runInNewContext(fn+';downloadAndroidApk',ctx);return {click,clicks,requests,button};
}
test('one header click downloads the package selected by the release, without navigating or hardcoding a version',async()=>{
  assert.match(html,/<button[^>]*id="downloadAndroid"[^>]*>安卓下载<\/button>/);
  const actual=fs.readFileSync(path.join(docs,'android/SHA256SUMS'),'utf8');
  for(const [manifest,name] of [[actual,actual.trim().split(/\s+/)[1]],['a'.repeat(64)+'  notification-hub-7.12.0.apk','notification-hub-7.12.0.apk']]){
    const x=simulate(manifest);await Promise.all([x.click(),x.click()]);assert.deepEqual(x.requests,[['./android/SHA256SUMS','no-store']]);assert.deepEqual(x.clicks,[['./android/'+name,name]]);
  }
});
test('invalid or unavailable release metadata stays on dashboard and allows retry',async()=>{
  for(const x of [simulate('bad'),simulate('f'.repeat(64)+'  ../old.apk'),simulate('',false)]){
    await x.click();assert.equal(x.clicks.length,0);assert.equal(x.button.textContent,'重试下载');assert.equal(x.button.disabled,false);
  }
});
