// 真实 Chromium 排版、六点重排及操作验证；旧页只能读取固定签名的资源。
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {withBrowser,withLocalPage,browserPath,delay,until,page,managementTerminal} from './browser-v120.mjs';
import {points} from './gates-r9.mjs';
import {readFrozenAssets,verifiedRelease} from './release-assets.mjs';

const directory=new URL('../tmp/rc1/',import.meta.url);
mkdirSync(directory,{recursive:true});
const save=(name,value)=>writeFileSync(new URL(name+'.json',directory),JSON.stringify(value,null,2)+'\n');
const browser=process.argv.includes('--edge')?'edge':'chrome';
const history=process.argv.indexOf('--history');
const sizes=[[1366,768],[1280,720],[1024,768],[1440,900],[1536,864],[1920,1080],
  [1281,800],[1280,800],[1180,720],[960,640],[854,480],[800,600],[1093,614,1.25],[910,512,1.5],[941,620],[940,620],[1601,910],[1600,910],[1181,720]];
async function resize({send,read},[width,height,deviceScaleFactor=1]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false});
  await until('viewport',()=>read('innerWidth==='+width+'&&innerHeight==='+height));
}
const inspect=`(()=>{
  const pick=s=>document.querySelector(s);
  const tools=[...document.querySelectorAll('.toolbar button')];
  const bar=pick('.topbar'),inspector=pick('.right-panel'),clock=pick('#stateBadge');
  if(!bar||!inspector||!clock||!pick('#exportEnsPBtn')||!tools.length) return null;
  const right=e=>Math.round(e.getBoundingClientRect().right);
  const overflow=tools.filter(b=>b.scrollHeight>b.clientHeight+1||b.scrollWidth>b.clientWidth+1||
    b.getBoundingClientRect().bottom>bar.getBoundingClientRect().bottom+1||right(b)>innerWidth);
  const beyond=Math.max(right(inspector),right(clock),document.documentElement.scrollWidth)-innerWidth;
  return {width:innerWidth,height:innerHeight,beyond,inspector:right(inspector),clock:right(clock),
   clipped:overflow.map(b=>b.id),toolbar:tools.length,barHeight:Math.round(bar.getBoundingClientRect().height)};
})()`;
async function geometry(client){
  const rows=[];
  for(const pair of sizes){
    await resize(client,pair);
    rows.push(await client.read(inspect));
  }
  return rows;
}
async function traceVersions(call,dir){
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const send=(method,params)=>call(method,params,sessionId);
  const read=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  const results={};
  for(const version of ['v1.1.2',...Array.from({length:22},(_,i)=>'r'+(i+1)),'root','cf']){
    const current=version==='root'||version==='cf';
    const entry=current?new URL(version==='root'?'../index.html':'../cf_ver/public/index.html',import.meta.url):null;
    const source=current?undefined:version==='v1.1.2'?verifiedRelease(dir):await readFrozenAssets(version);
    await withLocalPage(entry,true,async href=>{
      await send('Page.navigate',{url:href});
      await until(version+' loading',()=>read('location.href==='+JSON.stringify(href)+'&&document.readyState==="complete"&&!!document.querySelector(".device")'));
      const client={send,read};
      const rows=await geometry(client);
      const repeats=[];
      for(let i=1;i<=32;i++){
        await resize(client,[1920,1080]);const wide=await read(inspect);
        await resize(client,[1366,768]);const narrow=await read(inspect);
        if(points.includes(i))repeats.push({i,wide,narrow});
      }
      results[version]={rows,repeats};
      console.log(version,JSON.stringify(rows[0]));
      save('desktop-history-'+browser,results);
    },source);
  }
  for(const [tag,{rows,repeats}] of Object.entries(results)){
    const current=tag==='root'||tag==='cf';
    const ok=r=>!!r&&r.beyond===0&&!r.clipped.length;
    assert.ok(rows.every(Boolean),tag+' 缺少前置控件');
    if(current)assert.ok(rows.every(ok),tag+' '+JSON.stringify(rows.filter(r=>!ok(r))));
    for(const {i:n,wide,narrow} of repeats) {
      assert.ok(ok(wide),tag+' 宽屏对照 '+n);
      assert.equal(ok(narrow),current,tag+' 窄屏判断 '+n);
    }
  }
  console.log('PASS',browser,'历史桌面宽度对照',Object.keys(results).length);
}
if(history>=0){
  await withBrowser(browserPath(browser),call=>traceVersions(call,process.argv[history+1]));
}

const setup=`window.__storageWrites=0;
for(const name of ['setItem','removeItem','clear']){
  const old=Storage.prototype[name];
  Storage.prototype[name]=function(...args){
    if(this===localStorage)window.__storageWrites++;
    return old.apply(this,args);
  };
}`;
const stateCheck=`(()=>{const r=EnspLab.appStore.revisions;
  return {history:state.history.length,redo:state.redoHistory.length,events:state.events.length,
  writes:window.__storageWrites,edit:r.editRev,network:r.networkRev,runtime:r.runtimeRev,
  running:state.running,windows:document.querySelectorAll('[data-vrp-window]').length};
})()`;
async function quietCurve(client,action) {
  const {read}=client;
  await delay(850);
  await read('window.__redo=state.redoHistory[0]; window.__nodes=state.nodes.slice(); void 0');
  const before=await read(stateCheck);
  assert.ok(before.redo>0&&before.running,JSON.stringify(before));
  const rows=[];
  for(let i=1;i<=32;i++){
    await action(i);
    await delay(720);
    if(points.includes(i)){
      const after=await read(stateCheck);
      assert.deepEqual(after,before);
      assert.ok(await read('state.redoHistory[0]===__redo&&__nodes.every((n,j)=>state.nodes[j]===n)'));
      rows.push({i,...after});
    }
  }
  return rows;
}

async function desktop(client,tag) {
  const {read,send,wait,click,press}=client;
  assert.equal(await read('document.title'),'eNSP Web Lab v1.2.0 RC1');
  const widths=await geometry(client);
  for(const row of widths)assert.ok(!row.beyond&&!row.clipped.length,JSON.stringify(row));
  await resize(client,[1366,768]);
  await wait('!uiRenderer.hasPendingFrame()');
  if(browser==='chrome'&&tag==='root-http'){
    const shot=await send('Page.captureScreenshot',{format:'png'});
    writeFileSync(new URL('desktop-1366.png',directory),Buffer.from(shot.data,'base64'));
  }
  await click('#startBtn');await wait('state.running');
  await click('#toggleRightPanel');await wait('document.querySelector(".workspace").classList.contains("right-collapsed")');
  await click('#toggleRightPanel');
  await wait('!document.querySelector(".workspace").classList.contains("right-collapsed")');
  await click('#projectNameInput');
  await press('a');await client.type('RC1-桌面交接.lab');await press('Enter');
  await read('document.activeElement.blur()');
  await wait('state.project.name==="RC1-桌面交接.lab"');
  await click('#saveBtn');
  await wait("JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2')||'[]').some(p=>p.name==='RC1-桌面交接.lab')");
  await resize(client,[1920,1080]);
  await wait('!uiRenderer.hasPendingFrame()');
  const pc='.device[data-name="PC1"]';
  const start=await read('getNode("n1").x');
  const rows=[];
  const base=await read('state.history.length');
  for(let i=1;i<=32;i++){
    await click(pc,1,i%2?24:-24);
    await wait('!uiRenderer.hasPendingFrame()');
    const x=await read('getNode("n1").x');
    assert.equal(x,start+(i%2?24:0),'drag #'+i);
    if(points.includes(i)){
      const history=await read('state.history.length');
      assert.equal(history,base+i);
      rows.push({i,x,history});
    }
  }
  await press('z');await wait('state.redoHistory.length===1&&!uiRenderer.hasPendingFrame()');
  assert.equal(await read('getNode("n1").x'),start+24);
  await press('y');await wait('state.redoHistory.length===0&&!uiRenderer.hasPendingFrame()');
  assert.equal(await read('getNode("n1").x'),start);
  await press('z');await wait('state.redoHistory.length===1&&!uiRenderer.hasPendingFrame()');
  const noops=await quietCurve(client,async i=>{
    await resize(client,i%2?[1366,768]:[1920,1080]);
    const item=await read(inspect);
    assert.equal(item.beyond,0);
    assert.deepEqual(item.clipped,[]);
  });
  await press('y');await wait('state.redoHistory.length===0');
  return {widths,rows,noops};
}

async function compose(client,popup){
  const {click,press,send,read,wait,type}=client;
  await read(`(()=>{windowManager.closeAllWindows();loadTemplate('lab-static');startSimulation();setTab('cli')})()`);
  await wait('state.nodes.length===4&&!uiRenderer.hasPendingFrame()');
  const {select,enter}=managementTerminal(client,popup);
  await select(1);await enter('sys');await enter('int g0/0/2');
  await enter('description 西区工位');
  await enter('description 备用');
  await read('undoTopology();void 0');
  await wait('state.redoHistory.length===1&&!uiRenderer.hasPendingFrame()');
  await select(1);
  await enter('sys');await enter('int g0/0/2');
  const selector=popup?'[data-vrp-form] input':'#cliInput';
  await click(selector);
  await read(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});
    window.__ime={began:0,changed:0,ended:0,submits:0};
    for(const [type,key] of [['compositionstart','began'],['compositionupdate','changed'],['compositionend','ended']])
      input.addEventListener(type,()=>__ime[key]++);
    input.form.addEventListener('submit',()=>__ime.submits++);
  })()`);
  const value='document.querySelector('+JSON.stringify(selector)+').value';
  const ime=async word=>{
    await type('description ');
    await send('Input.imeSetComposition',{text:'xiqu',selectionStart:4,selectionEnd:4});
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Process',code:'Enter',windowsVirtualKeyCode:229,nativeVirtualKeyCode:229});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Process',code:'Enter',windowsVirtualKeyCode:229,nativeVirtualKeyCode:229});
    assert.equal(await read(value),'description xiqu');
    await send('Input.imeSetComposition',{text:word,selectionStart:word.length,selectionEnd:word.length});
    await type(word);
    assert.equal(await read(value),'description '+word);
  };
  const same=await quietCurve(client,async i=>{
    await ime('西区工位');
    assert.equal(await read('__ime.submits'),i-1);
    await press('Enter');
    assert.equal(await read(value),'');
    assert.equal(await read('state.nodes[1].interfaces[2].desc'),'西区工位');
  });
  const events=await read('__ime');
  assert.deepEqual([events.began,events.ended,events.submits],[32,32,32]);
  assert.ok(events.changed>=64);
  await ime('北区工位');await press('Enter');
  await wait('state.nodes[1].interfaces[2].desc==="北区工位"&&state.redoHistory.length===0');
  await delay(820);
  assert.equal(await read('JSON.parse(localStorage.getItem("ensp-web-lab-autosave-v2")).nodes[1].interfaces[2].desc'),'北区工位');
  if(popup)await click('[data-vrp-window] [data-close-window]');
  return {same,events,changed:true};
}

if(process.argv.includes('--drive')) {
  for(const cloud of [false,true]){
    const entry=new URL(cloud?'../cf_ver/public/index.html':'../index.html',import.meta.url);
    await withLocalPage(entry,true,async href=>withBrowser(browserPath(browser),async call=>{
      const client=await page(call,href,setup);
      const tag=(cloud?'cf':'root')+'-http';
      const name='drive-'+browser+'-'+tag;
      const record={desktop:await desktop(client,tag)};
      save(name,record);console.log('PASS',name,'桌面与快捷键');
      record.bottom=await compose(client,false);save(name,record);console.log('PASS',name,'底栏合成');
      record.popup=await compose(client,true);save(name,record);console.log('PASS',name,'浮窗合成');
    }));
  }
}

// 使用隔离站点原生 FileSystemDirectoryHandle。只替换“选择目录”及取消/拒绝分支，不伪造文件 API。
async function exportPermissions(client){
  const {send,click,read,wait}=client;
  const run=async expression=>{
    const answer=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(answer.exceptionDetails)throw new Error(answer.exceptionDetails.exception?.description||answer.exceptionDetails.text);
    return answer.result.value;
  };
  assert.equal(await read('typeof window.showDirectoryPicker'),'function');
  const untrusted=await run(`(async()=>{
    try{await showDirectoryPicker({mode:'readwrite'});return 'unexpected';}
    catch(error){return error.name;}
  })()`);
  assert.ok(['SecurityError','NotAllowedError','AbortError'].includes(untrusted),untrusted);
  await read('startSimulation();addAnnotationAt({x:384,y:215});undoTopology();void 0');
  await wait('state.redoHistory.length===1&&!uiRenderer.hasPendingFrame()');
  const ready=await run(`(async()=>{
    const root=await navigator.storage.getDirectory();
    const source=await root.getDirectoryHandle('isolated',{create:true});
    const backup=await root.getDirectoryHandle('backup',{create:true});
    const stamp=EnspLab.IO.Ensp.buildEnspExportPlan(serialize());
    const sub=await source.getDirectoryHandle(stamp.baseName,{create:true});
    window.__target=source;window.__backup=backup;window.__sub=sub;
    window.__name=stamp.baseName;window.__reject='';window.__writes=0;
    const create=FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable=function(...args){
      __writes++;
      return create.apply(this,args);
    };
    window.showDirectoryPicker=async options=>{
      if(options.mode!=='readwrite')throw new Error('mode');
      if(__reject)throw new DOMException('RC-denied',__reject);
      return __target;
    };
    window.__fileList=async dir=>{
      const files=[];
      async function visit(at,prefix){
        for await(const [name,h] of at.entries()){
          if(h.kind==='directory')await visit(h,prefix+name+'/');
          else{
            const file=await h.getFile();
            const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
            files.push({name:prefix+name,size:file.size,modified:file.lastModified,
              hash:Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')});
          }
        }
      }
      await visit(dir,'');
      return files.sort((a,b)=>a.name.localeCompare(b.name));
    };
    return [await source.queryPermission({mode:'readwrite'}),sub instanceof FileSystemDirectoryHandle,
     (await __fileList(source)).length,stamp.deviceFiles.length+1];
  })()`);
  assert.deepEqual(ready.slice(0,3),['granted',true,0]);
  await click('#exportEnsPBtn');
  await wait('document.querySelector(".toast")?.textContent.includes("已导出工程文件夹")');
  const first=await run('__fileList(__target)');
  assert.ok(first.length===ready[3]&&first.every(f=>f.size>0));
  assert.ok(first.some(f=>f.name.endsWith('.topo'))&&first.some(f=>f.name.endsWith('/vrpcfg.zip'))&&first.some(f=>f.name.endsWith('/PC.xml')));
  assert.equal(await read('__writes'),first.length);
  const unchanged=await quietCurve(client,async i=>{
    const button=i%2?'#exportEnsPBtn':'#exportEnsPNamedProject';
    await read('document.querySelector(".toast")?.remove();__reject="";__target=__sub;void 0');
    await click(button);
    await wait('document.querySelector(".toast")?.textContent.includes("非空")');
    await read('document.querySelector(".toast")?.remove();__reject="NotAllowedError";void 0');
    await click(button);
    await wait('document.querySelector(".toast")?.textContent.includes("RC-denied")');
    await read('document.querySelector(".toast")?.remove();__reject="AbortError";void 0');
    await click(button);
    assert.equal(await read('document.querySelector(".toast")?.textContent||""'),'');
    assert.equal(await read('__writes'),first.length);
    if(points.includes(i))assert.deepEqual(await run('__fileList(__sub)'),first.map(f=>({...f,name:f.name.slice(f.name.indexOf('/')+1)})).sort((a,b)=>a.name.localeCompare(b.name)));
  });
  await read('__reject="";__target=__backup;redoTopology();void 0');
  await wait('state.annotations.some(a=>a.x===384)&&state.redoHistory.length===0&&!uiRenderer.hasPendingFrame()');
  await click('#exportEnsPNamedProject');
  await wait('document.querySelector(".toast")?.textContent.includes("已导出工程文件夹")');
  const after=await run('__fileList(__backup)');
  assert.equal(after.length,first.length);
  assert.equal(await read('__writes'),first.length*2);
  return {untrusted,ready,first,unchanged,after};
}
if(process.argv.includes('--directory')){
  for(const cloud of [false,true]){
    const entry=new URL(cloud?'../cf_ver/public/index.html':'../index.html',import.meta.url);
    await withLocalPage(entry,true,async href=>withBrowser(browserPath(browser),async call=>{
      const client=await page(call,href,setup);
      const name='directory-'+browser+'-'+(cloud?'cf':'root');
      const record=await exportPermissions(client);
      save(name,record);console.log('PASS',name,'真实目录句柄、拒绝覆盖及恢复');
    }));
  }
}
