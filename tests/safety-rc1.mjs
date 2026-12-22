// 显式运行。只读本地页面和已校验旧版的静态资源，浏览器仅用独立临时目录。
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {browserPath,withBrowser,withLocalPage,delay,until,page} from './browser-v120.mjs';
import {verifiedRelease} from './release-assets.mjs';
import {points} from './gates-r9.mjs';
import {ALL_TEMPLATES} from './fixtures.mjs';

const auto='ensp-web-lab-autosave-v2';
const history='ensp-web-lab-projects-v2';
const digest=b=>createHash('sha256').update(b).digest('hex');
const expected={
  campus:[7,6,[0,6,true]],
  datacenter:[8,9,[6,7,true],[0,7,true]],
  wlan:[9,8,[6,8,true],[7,8,true]],
  'lab-ospf':[5,4,[0,1,true]],
  'lab-acl':[5,4,[0,4,true],[1,4,false]],
  'lab-trunk-stick':[4,3,[0,1,true]],
  'lab-static':[4,3,[0,3,true]],
  empty:[0,0]
};

// 让被测标签独占临时浏览器的首个业务页面。只定向终止该页渲染进程。
// 浏览器进程、存储服务和后续验证页均走主连接，常规验收仍拒绝意外崩溃。
async function interruptRenderer(call,profile,url){
  const [port,endpoint]=readFileSync(join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/);
  assert.match(port,/^\d+$/);
  const host='127.0.0.1:'+port;
  const version=await (await fetch('http://'+host+'/json/version',{redirect:'error'})).json();
  assert.equal(new URL(version.webSocketDebuggerUrl).pathname,endpoint);
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const tab=await until('等待新建的测试标签',async()=>{
    const targets=await (await fetch('http://'+host+'/json/list',{redirect:'error'})).json();
    return targets.find(item=>item.id===targetId);
  });
  const socketUrl=new URL(tab.webSocketDebuggerUrl);
  assert.equal(socketUrl.host,host);
  assert.equal(socketUrl.pathname,'/devtools/page/'+targetId);
  const socket=new WebSocket(socketUrl);
  let n=0,crashed=false,exception;
  const pending=new Map();
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++n;
    const timer=setTimeout(()=>reject(new Error('测试页无响应 '+method)),8000);
    pending.set(id,({error,result})=>{
      clearTimeout(timer);pending.delete(id);
      if(error)reject(new Error(error.message));else resolve(result);
    });
    socket.send(JSON.stringify({id,method,params}));
  });
  socket.onmessage=({data})=>{
    const packet=JSON.parse(data);
    if(packet.method==='Inspector.targetCrashed')crashed=true;
    if(packet.method==='Runtime.exceptionThrown')exception=packet.params.exceptionDetails;
    pending.get(packet.id)?.(packet);
  };
  const read=async expression=>{
    const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true});
    assert.ok(!exceptionDetails,exceptionDetails?.exception?.description);
    return result.value;
  };
  try{
    await until('测试标签未连接',()=>socket.readyState===WebSocket.OPEN);
    for(const name of ['Runtime','Page','Inspector'])await send(name+'.enable');
    await send('Page.navigate',{url});
    await until('真实页面未完成初始化',()=>read(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'&&document.querySelector('#terminal')?.textContent.includes('Lab ready')`));
    await read('startSimulation();addAnnotationAt({x:233,y:178});void 0');
    await until('持久化前不能终止',()=>read(`JSON.parse(localStorage.getItem('${auto}'))?.annotations.some(item=>item.x===233&&item.y===178)`));
    await delay(850);
    const committed=await read(`localStorage.getItem('${auto}')`);
    assert.equal(JSON.parse(committed).version,2);
    assert.equal(await read(`addAnnotationAt({x:273,y:211});state.annotations.some(item=>item.x===273)&&!JSON.parse(localStorage.getItem('${auto}')).annotations.some(item=>item.x===273)`),true);
    assert.ok(!exception&&!crashed);
    socket.send(JSON.stringify({id:++n,method:'Page.crash'}));
    await until('未实际观察到目标标签崩溃',()=>crashed);
    return committed;
  }finally{
    socket.close();
    await call('Target.closeTarget',{targetId});
  }
}

async function savedState(client,committed){
  const {wait,read,click}=client;
  const before=JSON.parse(committed);
  assert.equal(await read(`localStorage.getItem('${auto}')`),committed);
  assert.deepEqual(await read('[state.project.id,state.nodes.length,state.links.length,state.annotations.map(a=>[a.x,a.y])]'),
    [before.project.id,7,6,before.annotations.map(a=>[a.x,a.y])]);
  await read('startSimulation();addAnnotationAt({x:384,y:215});undoTopology();void 0');
  await wait('state.redoHistory.length>0&&!uiRenderer.hasPendingFrame()');
  await click('#saveBtn');
  await wait(`JSON.parse(localStorage.getItem('${history}'))?.[0].id===state.project.id`);
  await delay(800);
  await read(`(()=>{
    const undo=state.redoHistory[0],node=state.nodes[0];
    const ops=['setItem','removeItem','clear'].map(key=>[key,Storage.prototype[key]]);
    window.__rcSafety={writes:0,stable:()=>state.nodes[0]===node&&!!undo&&undo===state.redoHistory[0]&&node.running&&state.running,
      restore:()=>{for(const [key,f] of ops)Storage.prototype[key]=f;}};
    for(const [key,f] of ops)Storage.prototype[key]=function(...args){
      if(this===localStorage)window.__rcSafety.writes++;
      return f.apply(this,args);
    };
  })()`);
  const stats=`[state.history.length,state.redoHistory.length,state.events.length,EnspLab.appStore.revisions.editRev,
    EnspLab.appStore.revisions.networkRev,EnspLab.appStore.revisions.runtimeRev,window.__rcSafety.writes,window.__rcSafety.stable()]`;
  const base=await read(stats);
  assert.ok(base[1]>0&&base.at(-1));
  const curve=[];
  try{
    for(let i=1;i<=points.at(-1);i++){
      await click('#saveBtn');
      await delay(720);
      const after=await read(stats);
      assert.deepEqual(after,base,'相同保存第 '+i+' 次意外改动');
      if(points.includes(i))curve.push({n:i,delta:after.slice(0,-1).map((n,j)=>n-base[j]),stable:after.at(-1)});
    }
    await read('redoTopology();void 0');
    await wait(`JSON.parse(localStorage.getItem('${auto}')).annotations.some(item=>item.x===384)`);
    assert.ok(await read('window.__rcSafety.writes>0'));
    await click('#saveBtn');
    await wait(`JSON.parse(localStorage.getItem('${history}'))[0].data.annotations.some(item=>item.x===384)`);
  }finally{await read('window.__rcSafety.restore()');}
  return {committedSha256:digest(committed),preDebounceLost:true,curve,editSaved:true};
}

async function download(call,client,profile,key,selector,filename){
  const dir=join(profile,'rc1-'+key);
  mkdirSync(dir);
  const path=join(dir,filename);
  await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
  await client.click(selector);
  await until('下载 '+filename,()=>existsSync(path)&&readFileSync(path).length);
  return {path,bytes:readFileSync(path)};
}

async function oldVersion(call,url){
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const send=(method,params)=>call(method,params,sessionId);
  for(const name of ['Runtime','Page','Inspector'])await send(name+'.enable');
  const read=async expression=>{
    const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true});
    assert.ok(!exceptionDetails,exceptionDetails?.exception?.description);
    return result.value;
  };
  const wait=expr=>until(expr,()=>read('Boolean('+expr+')'));
  await send('Page.navigate',{url});
  await wait(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'&&document.getElementById('importFile')&&typeof hydrate==='function'`);
  return {read,send,wait};
}

async function importFile({send,wait,read},path,id){
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#importFile'});
  assert.ok(nodeId);
  await send('DOM.setFileInputFiles',{nodeId,files:[path]});
  try {
    await wait(`state.project.id===${JSON.stringify(id)}`);
  } catch (error) {
    console.error('v1.1.2 导入诊断',await read(`({id:state.project.id,ready:document.readyState,
      files:document.getElementById("importFile").files.length,toast:document.querySelector(".toast")?.textContent,
      dialog:document.querySelector("dialog[open]")?.textContent?.slice(0,140)})`));
    throw error;
  }
}

async function verifyService({read},template,doc){
  const [nodes,links,...pings]=expected[template];
  assert.equal(doc.version,2);
  assert.ok(doc.project.id);
  const actual=await read(`(()=>{
    startSimulation();
    return {id:state.project.id,name:state.project.name,nodes:state.nodes.map(n=>[n.id,n.name]),
      wires:state.links.map(l=>[l.id,l.a,l.aPort,l.b,l.bPort]),pings:${JSON.stringify(pings)}.map(([i,j])=>runPing(state.nodes[i].id,state.nodes[j].id).result)};
  })()`);
  assert.equal(actual.id,doc.project.id);assert.equal(actual.name,doc.project.name);
  assert.equal(actual.nodes.length,nodes);assert.equal(actual.wires.length,links);
  assert.deepEqual(actual.nodes,doc.nodes.map(n=>[n.id,n.name]));
  assert.deepEqual(actual.wires,doc.links.map(l=>[l.id,l.a,l.aPort,l.b,l.bPort]));
  assert.deepEqual(actual.pings,pings.map(([,,pass])=>pass?'Success':'Failed'),template);
  return {template,nodes,links,pings:actual.pings};
}

async function rollback(call,profile,source,legacyUrl){
  const target=await oldVersion(call,legacyUrl);
  const rows=[];
  for(const template of ALL_TEMPLATES){
    await source.read(`loadTemplate(${JSON.stringify(template)});startSimulation();void 0`);
    await source.wait('!uiRenderer.hasPendingFrame()');
    await source.click('#saveBtn');
    await source.wait(`JSON.parse(localStorage.getItem('${auto}'))?.project.id===state.project.id`);
    const {path,bytes}=await download(call,source,profile,template,'#exportBtn','ensp-web-lab.json');
    const doc=JSON.parse(bytes.toString('utf8'));
    assert.equal(doc.project.id,await source.read('state.project.id'));
    await verifyService(source,template,doc);
    await importFile(target,path,doc.project.id);
    const row=await verifyService(target,template,doc);
    await target.read('saveProject();void 0');
    const legacyText=await target.read(`localStorage.getItem('${auto}')`);
    assert.equal(JSON.parse(legacyText).project.id,doc.project.id);
    rows.push({...row,sha256:digest(bytes)});
  }
  return rows;
}

async function recover(call,profile,url){
  const damaged='{"sample":"合成损坏自动存档 🧪",\r\n"nodes":[';
  const broken='[{"name":"合成历史","data":\r\n';
  const client=await page(call,url,`localStorage.setItem('${auto}',${JSON.stringify(damaged)});localStorage.setItem('${history}',${JSON.stringify(broken)});`);
  await client.wait('document.querySelector("#corruptBackupBanner")&&document.querySelector("#downloadHistoryRaw")');
  const backups={};
  for(const [key,raw,selector,filename] of [
    [auto,damaged,'[data-download-corrupt]','ensp-corrupted-backup.json'],
    [history,broken,'#downloadHistoryRaw','ensp-history-backup.json']]){
    const {bytes}=await download(call,client,profile,key,selector,filename);
    assert.deepEqual(bytes,Buffer.from(raw,'utf8'));
    backups[key]={bytes:bytes.length,sha256:digest(bytes)};
  }
  await client.click('[data-confirm-replace-corrupt]');
  await client.wait('document.querySelector(".confirm-dialog-overlay .cancel-btn")');
  await client.click('.confirm-dialog-overlay .cancel-btn');
  await client.wait('!document.querySelector(".confirm-dialog-overlay")');
  await delay(800);
  assert.deepEqual(await client.read(`[localStorage.getItem('${auto}'),localStorage.getItem('${history}'),EnspLab.storageManager.isCorruptBackupActive()]`),[damaged,broken,true]);
  await client.click('[data-confirm-replace-corrupt]');
  await client.click('.confirm-dialog-overlay .confirm-btn');
  await client.wait('!document.querySelector("#corruptBackupBanner")');
  assert.deepEqual(await client.read(`[JSON.parse(localStorage.getItem('${auto}')).version,localStorage.getItem('${history}'),EnspLab.storageManager.isCorruptBackupActive()]`),[2,broken,false]);
  return backups;
}

const {values,positionals}=parseArgs({allowPositionals:true,options:{replay:{type:'string'},browser:{type:'string',default:'chrome'},cf:{type:'boolean'},file:{type:'boolean'}}});
assert.ok(['chrome','edge'].includes(values.browser));
const entry=values.cf?'cf_ver/public/index.html':'index.html';
const old=verifiedRelease(positionals[0]);
const label=[values.browser,values.cf?'cf':'root',values.file?'file':'http'].join('-');
const report={entry,transport:values.file?'file':'http',baseline:'b2332a0'};
const dir=new URL('../tmp/rc1/',import.meta.url);
mkdirSync(dir,{recursive:true});
// 已下载的合成 campus 样本在全新旧版配置反复回读。先切换模板，确保每次确实发生导入。
if (values.replay) {
  const bytes=readFileSync(values.replay), doc=JSON.parse(bytes.toString('utf8'));
  const rows=[];
  await withLocalPage(null,true,legacyUrl=>withBrowser(browserPath(values.browser),async call=>{
    const target=await oldVersion(call,legacyUrl);
    for(let n=1;n<=32;n++){
      await target.read("loadTemplate('lab-static');void 0");
      assert.notEqual(await target.read('state.project.id'),doc.project.id);
      const start=Date.now();
      await importFile(target,values.replay,doc.project.id);
      const row=await verifyService(target,'campus',doc);
      await target.read('saveProject();void 0');
      assert.equal(await target.read(`JSON.parse(localStorage.getItem('${auto}')).project.id`),doc.project.id);
      if(points.includes(n))rows.push({n,...row,elapsed:Date.now()-start});
    }
  }),old);
  writeFileSync(new URL('replay-'+values.browser+'.json',dir),JSON.stringify({sha256:digest(bytes),rows},null,2)+'\n');
  console.log('PASS',values.browser,'旧版回读原下载样本、保存及 Ping 32 次');
} else {
  await withLocalPage(null,true,async legacyUrl=>{
    await withLocalPage(new URL('../'+entry,import.meta.url),!values.file,async href=>{
      await withBrowser(browserPath(values.browser),async(call,profile)=>{
        report.browser=(await call('Browser.getVersion')).product;
        const committed=await interruptRenderer(call,profile,href);
        const client=await page(call,href);
        report.resume=await savedState(client,committed);
        console.log('PASS',label,'渲染进程中断恢复、六点同值保存与真实重做');
        report.recovery=await rollback(call,profile,client,legacyUrl);
        console.log('PASS',label,'8 份 JSON 下载与旧版文件输入框回读');
        report.backups=await recover(call,profile,href);
        console.log('PASS',label,'损坏档与历史原文逐字节一致，取消保留、确认后替换');
      });
    });
  },old);
  writeFileSync(new URL('safety-'+label+'.json',dir),JSON.stringify(report,null,2)+'\n');
}
