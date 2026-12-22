// 隔离浏览器、实际计时。node tests/soak-rc1.mjs --candidate、--switch 或 --burst
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {withLocalPage,withBrowser,page,browserPath,delay} from './browser-v120.mjs';
import {points} from './gates-r9.mjs';

const outDir=new URL('../tmp/rc1/',import.meta.url);
mkdirSync(outDir,{recursive:true});
const project=JSON.parse(readFileSync(new URL('../examples/abr-r21.json',import.meta.url)));
const mode=process.argv[2];
const pad=async t=>delay(Math.max(0,t-performance.now()));
async function snapshot(client) {
  const {send,read}=client;
  const state=await read(`({
    nodes:state.nodes.length,links:state.links.length,devices:document.querySelectorAll('#deviceLayer .device').length,
    windows:document.querySelectorAll('.device-window').length,packets:state.packets.length,events:state.events.length,
    clock:state.seconds,history:state.history.length,redo:state.redoHistory.length,edits:appStore.revisions.editRev,
    network:appStore.revisions.networkRev,runtime:appStore.revisions.runtimeRev,writes:window.__rcWrites,
    running:state.running && state.nodes.every(n=>n.running),terminalRows:document.querySelector('#terminal').childElementCount
  })`);
  const before=await send('Runtime.getHeapUsage');
  await send('HeapProfiler.collectGarbage');
  const after=await send('Runtime.getHeapUsage');
  const {documents,nodes,jsEventListeners}=await send('Memory.getDOMCounters');
  return {...state,heapBefore:before.usedSize,heapAfter:after.usedSize,documents,domNodes:nodes,jsEventListeners};
}

async function steady(client,save) {
  const {read,wait}=client;
  await read(`requestProjectSwitch(guard=>hydrate(${JSON.stringify(project)},{loadGuard:guard,isTemplate:true}));void 0`);
  await wait("state.nodes[1]?.name==='AR-S' && !uiRenderer.hasPendingFrame()");
  await read("startSimulation();void 0");
  await delay(1200);
  const base=await snapshot(client);
  const rows=[];
  const start=performance.now();
  const seconds=600;
  save({base,rows,seconds});
  for(let n=1;n<=32;n++){
    await pad(start+(n-1)*seconds*1000/32);
    const sample=await read(`(() => {
      const start=performance.now();
      const [left,,,,,,right]=state.nodes;
      const packets=Array.from({length:16},(_,i)=>i%2?runPing(right.id,left.id):runPing(left.id,right.id));
      return {success:packets.filter(p=>p.result==='Success').length,
        paths:[...new Set(packets.map(p=>p.path))],ms:performance.now()-start};
    })()`);
    await pad(start+n*seconds*1000/32);
    if(points.includes(n)){
      const row={n,elapsed:Math.round(performance.now()-start),...await snapshot(client)};
      rows.push(row);
      save({base,rows,seconds});
    }
    save.samples.push(sample);
  }
  const elapsed=Math.round(performance.now()-start);
  save({base,rows,seconds,elapsed});
  assert.ok(elapsed>=seconds*1000);
  for(const sample of save.samples){
    assert.equal(sample.success,16);
    assert.equal(sample.paths.length,2);
    assert.match(sample.paths[0],/AR-S.*ABR-B.*ABR-Z.*AR-D/);
    assert.match(sample.paths[1],/AR-D.*ABR-A.*AR-S/);
  }
  for(const row of rows){
    assert.equal(row.running,true);
    assert.ok(row.clock>base.clock);
    assert.equal(row.packets,Math.min(240,base.packets+16*row.n));
    assert.equal(row.events,Math.min(240,base.events+16*row.n));
    assert.equal(row.runtime,base.runtime+16*row.n);
    for(const key of ['nodes','links','devices','windows','history','redo','edits','network','writes'])assert.equal(row[key],base[key],key);
  }
}

async function run(browser,cloud,experiment) {
  const url=new URL(cloud?'../cf_ver/public/index.html':'../index.html',import.meta.url);
  await withLocalPage(url,cloud,href=>withBrowser(browserPath(browser),async call=>{
    const client=await page(call,href,`
      window.__rcWrites=0;
      for(const name of ['setItem','removeItem','clear']){
        const original=Storage.prototype[name];
        Storage.prototype[name]=function(...args){window.__rcWrites++;return original.apply(this,args)};
      }
    `);
    const version=(await call('Browser.getVersion')).product;
    const title=await client.read('document.title');
    const appVersion=await client.read('EnspLab.Constants.VERSION');
    if(mode!=='--steady'){
      assert.equal(title,'eNSP Web Lab v1.2.0 RC1');
      assert.equal(appVersion,'1.2.0-rc.1');
    }
    const started=new Date().toISOString();
    const save=data=>{
      writeFileSync(new URL('soak-'+experiment.name+'-'+browser+'.json',outDir),
        JSON.stringify({started,version,title,appVersion,cloud,samples:save.samples,...data},null,2)+'\n');
      console.log(browser,experiment.name,data.rows.length,data.rows.at(-1)?.elapsed);
    };
    save.samples=[];
    await experiment(client,save);
    console.log('PASS',browser,experiment.name);
  }));
}

if(mode==='--steady')await Promise.all([run('chrome',false,steady),run('edge',true,steady)]);
async function candidate(client,save){return steady(client,save);}
if(mode==='--candidate')await Promise.all([run('chrome',false,candidate),run('edge',true,candidate)]);

// 32 次在两个园区与内置静态路由模板间切换，在真实页面验证事件、浮窗、历史与节点。
async function makeCampus(){
  const {createLab}=await import('./lab.mjs');
  const lab=createLab();
  assert.ok(lab.hydrate(structuredClone(project)));
  const {Topology,appStore}=lab.EnspLab;
  const topology=appStore.domains.project;
  const [left,s,,,,d,right]=topology.nodes;
  const link=(a,b)=>Topology.addLink(topology,a.id,b.id);
  function attach(node,type,x,y){
    const next=Topology.addDevice(topology,type,{x,y},{running:true});
    link(node,next);
    return next;
  }
  // 原样例保留 3 个区域和两台 PC，各增 25 台交换机、100 台终端。
  topology.links.splice(6,2);
  topology.stage={width:3600,height:2100};
  for(const [i,router] of [s,d].entries()){
    const access=attach(router,'switch',500+i*1800,640);
    link(access,i?right:left);
    const address='192.168.'+(i+1)+'.';
    for(let j=0;j<4;j++){
      const x=20+1800*i+j*430;
      const block=attach(access,'switch',x+190,840);
      for(let k=0;k<5;k++){
        const floor=attach(block,'switch',x+k*82,1010);
        for(let m=0;m<5;m++){
          const pc=attach(floor,'client',x+k*82,1190+m*155);
          Object.assign(pc.interfaces[0],{ip:address+(10+j*25+k*5+m),mask:'24'});
          pc.gateway=address+'1';
        }
      }
    }
  }
  assert.equal(topology.nodes.length,257);
  assert.equal(topology.links.length,258);
  const archive=lab.serialize();
  archive.project.id='rc1-soak-campus';
  archive.project.name='RC1 双园区';
  archive.packets=[];archive.events=[];
  return archive;
}

async function switches(client,save,rapid=false){
  const {send,read,wait}=client;
  const large=await makeCampus();
  await read(`window.__rcLarge=${JSON.stringify(large)};void 0`);
  const change=async big=>{
    const expression=big
      ? 'requestProjectSwitch(guard=>hydrate(structuredClone(window.__rcLarge),{isTemplate:true,loadGuard:guard}))'
      : "requestProjectSwitch(()=>loadTemplate('lab-static'))";
    const reply=await send('Runtime.evaluate',{expression:`(async()=>{
      const start=performance.now();
      if(!await ${expression})throw Error('切换失败');
      startSimulation();
      await new Promise(next=>requestAnimationFrame(()=>requestAnimationFrame(next)));
      return {ms:performance.now()-start,nodes:state.nodes.length,links:state.links.length,
        rendered:document.querySelectorAll('#deviceLayer .device').length,windows:document.querySelectorAll('.device-window').length,
        active:windowManager.activeWindowCount()};
    })()`,awaitPromise:true,returnByValue:true});
    if(reply.exceptionDetails)throw Error(reply.exceptionDetails.exception?.description||'无法切换');
    const stats=reply.result.value;
    assert.equal(stats.active,0);
    assert.deepEqual([stats.nodes,stats.links,stats.rendered,stats.windows],big?[257,258,257,0]:[4,3,4,0]);
    return stats.ms;
  };
  const rows=[],start=performance.now();
  const counts=rapid?[...points,64,128]:points;
  for(let n=1;n<=counts.at(-1);n++){
    const openMs=await change(true);
    const active=await read(`(()=>{
      const src=state.nodes.find(n=>n.interfaces[0].ip==='192.168.1.109');
      const dst=state.nodes.find(n=>n.interfaces[0].ip==='192.168.2.109');
      const before=performance.now();
      const out=runPing(src.id,dst.id),back=runPing(dst.id,src.id);
      const pingMs=performance.now()-before;
      openEndpointWindow(src.id);
      openNetworkDeviceWindow(state.nodes[1].id);
      return {pingMs,forward:out.result==='Success'&&out.path.includes('ABR-B -> ABR-Z'),
        reverse:back.result==='Success'&&back.path.includes('AR-D -> ABR-A -> AR-S'),
        opened:document.querySelectorAll('.device-window').length,active:windowManager.activeWindowCount()};
    })()`);
    assert.ok(active.forward&&active.reverse&&active.opened===2&&active.active===2,JSON.stringify(active));
    if(!rapid)await delay(850);
    const big=counts.includes(n)?await snapshot(client):null;
    const returnMs=await change(false);
    assert.equal(await read('runPing(state.nodes[0].id,state.nodes[3].id).result'),'Success');
    if(!rapid||big)await delay(850);
    save.samples.push({openMs,returnMs,...active});
    if(big){
      const small=await snapshot(client);
      assert.ok(await read(`(() => {
        const stored=JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2'));
        return stored.project.id===state.project.id&&stored.nodes.length===4&&stored.links.length===3;
      })()`));
      rows.push({n,elapsed:Math.round(performance.now()-start),big,small});
      save({rows});
      assert.equal(big.windows,2);
      assert.equal(small.windows,0);
      for(const sample of [big,small]){
        assert.equal(sample.history,1);
        assert.equal(sample.redo,0);
        assert.equal(sample.running,true);
      }
      assert.equal(big.packets,2);
      assert.equal(small.packets,1);
      assert.equal(big.events,rows[0].big.events);
      assert.equal(small.events,rows[0].small.events);
    }
  }
  if(rapid){
    save({rows,elapsed:Math.round(performance.now()-start)});
    return;
  }
  // 进入最后一份大型实验，创建非空重做，存储仍由浏览器原生实现。
  await change(true);
  await read(`addAnnotationAt({x:500,y:500});undoTopology();handleNodeClick(state.nodes[1].id);
    runCommand('sys');runCommand('int g0/0/0');
    window.__rcObjects=[state.redoHistory[0],state.nodes[1],state.nodes[1].interfaces[0],ticker];void 0`);
  await wait('!uiRenderer.hasPendingFrame()');
  await delay(2600);
  const base=await snapshot(client),same=[];
  assert.equal(base.redo,1);
  const unchanged=['nodes','links','history','redo','writes','edits','network','runtime','running','windows','devices','events','packets'];
  for(let n=1;n<=32;n++){
    const valid=await read(`(()=>{
      startSimulation();
      const good=runCommand('ip address 10.1.1.1 255.255.255.0');
      const bad=runCommand('ip address 10.1.1.1 33');
      return good.ok&&!good.mutated&&!bad.ok&&!bad.mutated&&!bad.stale&&!!bad.error&&
        [state.redoHistory[0],state.nodes[1],state.nodes[1].interfaces[0],ticker].every((x,i)=>x===window.__rcObjects[i]);
    })()`);
    assert.equal(valid,true);
    await delay(850);
    if(points.includes(n)){
      const sample=await snapshot(client);
      same.push({n,...sample});
      save({rows,base,same});
      for(const field of unchanged){
        assert.equal(sample[field],base[field],field);
      }
    }
  }
  // Clear terminal output and verify the undo stack and network again.
  assert.ok(same.at(-1).terminalRows>base.terminalRows);
  assert.equal(await read("runCommand('clear').action"),'clear');
  await delay(850);
  const cleared=await snapshot(client);
  assert.equal(cleared.terminalRows,0);
  assert.ok(cleared.domNodes<=base.domNodes);
  for(const field of unchanged)assert.equal(cleared[field],base[field],field);
  const answer=await read(`(()=>{
    redoTopology();
    const restored=state.annotations.at(-1)?.x===500&&state.annotations.length===window.__rcLarge.annotations.length+1&&state.redoHistory.length===0;
    undoTopology();
    const undone=JSON.stringify(state.annotations)===JSON.stringify(window.__rcLarge.annotations)&&state.redoHistory.length===1;
    const before=runPing(state.nodes[0].id,state.nodes[6].id).result;
    setNodePower(state.nodes[1],false);
    const failed=runPing(state.nodes[0].id,state.nodes[6].id).result;
    setNodePower(state.nodes[1],true);
    const recovered=runPing(state.nodes[0].id,state.nodes[6].id).result;
    return {restored,undone,before,failed,recovered};
  })()`);
  await delay(850);
  const end=await snapshot(client);
  save({rows,base,same,cleared,answer,end,elapsed:Math.round(performance.now()-start)});
  assert.deepEqual(answer,{restored:true,undone:true,before:'Success',failed:'Failed',recovered:'Success'});
}
if(mode==='--switch')await Promise.all([run('chrome',false,switches),run('edge',true,switches)]);
async function burst(client,save){return switches(client,save,true);}
if(mode==='--burst')await Promise.all([run('chrome',true,burst),run('edge',false,burst)]);
