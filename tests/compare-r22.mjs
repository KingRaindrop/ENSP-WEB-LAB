// node tests/compare-r22.mjs <b2332a0:cf_ver/public> [--json] [--check-zip | --check-rc1]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLab } from './lab.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points, assertQuiet, monitor } from './gates-r9.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { exerciseAbr } from './ospf-r21.mjs';
import { probes as policy } from './policy-r22.mjs';
import { probes as handover } from './handover-r22.mjs';
import { parameterCases } from './parameter-cases-r21.mjs';

const extensions=[];
const probes=Object.fromEntries(Object.entries({...policy,...handover})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const ledger=registry(155);
const primary=[...ledger].filter(([,item])=>item.round>=146).map(([key])=>key.slice(2));
const keys=Object.keys(probes);
assert.deepEqual(keys.filter(key=>!key.includes(':')),primary);
const history=['v1.1.2',...Array.from({length:21},(_,i)=>'r'+(i+1))];
const versions=[...history,'root','cf'];
const results={}, samples={}, prerequisites={}, earliest={}, regressions={}, ids={};
const readCurrent=name=>readFileSync(new URL('../'+name,import.meta.url));
const baseline=await readFrozenAssets('r21');
const measure=async(key,lab)=>{
  // v1.1.2 的历史和自动保存判等包含宿主时间，使用与虚拟防抖时钟一致的毫秒。
  if (!lab.EnspLab?.appStore) {
    lab.Date=class extends Date {
      static now() { return 1600000000000 + lab.clock.now(); }
      constructor(...args) { super(...(args.length ? args : [1600000000000 + lab.clock.now()])); }
    };
  }
  const {verdict,rows,reason}=await probes[key](lab);
  assert.ok(['FAIL','PASS','PRE','N/A'].includes(verdict),key);
  if (verdict==='PRE' || verdict==='N/A') {
    assert.ok(reason,key);
    assert.equal(rows,null,key);
  } else assert.equal(rows.length,points.length,key);
  return {verdict,rows:copy(rows),reason};
};

for(const tag of versions) {
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):tag==='r21'?baseline:history.includes(tag)?await readFrozenAssets(tag):undefined;
  results[tag]={}; samples[tag]={}; prerequisites[tag]={};
  for (const key of keys) {
    const {verdict,rows,reason}=await measure(key,createLab({readAsset,cloud:tag==='cf'}));
    results[tag][key]=verdict;
    samples[tag][key]=rows;
    if (reason) prerequisites[tag][key]=reason;
    if (!history.includes(tag)) assert.equal(verdict,'PASS',tag+'/'+key+' '+(reason||JSON.stringify(rows.at(-1))));
  }
}
assert.deepEqual(samples.root,samples.cf,'根版与 CF 轨迹不同');

for (const key of keys) {
  const item=ledger.get('QA'+key.split(':')[0]);
  if (!item && !extensions.includes(key)) {
    assert.match(key,/^1\d\d:[a-z]+$/);
    const checks=versions.map(tag=>results[tag][key]);
    assert.ok(checks.every(verdict=>verdict==='PASS'||verdict==='PRE')&&results.r21[key]==='PASS',key+' 正常对照');
  }
  ids[key]=item?.id??null;
  earliest[key]=history.find(tag=>results[tag][key]==='FAIL')??null;
  let previous;
  for (const tag of history) {
    const verdict=results[tag][key];
    if (verdict==='PRE' || verdict==='N/A') continue;
    if (verdict==='FAIL' && previous && results[previous][key]==='PASS') (regressions[key]??=[]).push([previous,tag]);
    previous=tag;
  }
  if (primary.includes(key)) {
    assert.equal(item.first,earliest[key],key+' 首败');
    assert.equal(item.baseline,'r21');
    assert.equal(item.fixed,'r22');
    assert.equal(results.r21[key],'FAIL',key+' 冻结包须复现');
  }
}

const development=[];
const rounds=summarize(ledger,regressions,development,146,155);
let transfers=0;
for (const cloud of [false,true]) {
  const reference=createLab({readAsset:baseline}), current=createLab({cloud});
  for (const template of ALL_TEMPLATES) for (const [from,to] of [[current,reference],[reference,current]]) {
    from.startLab(template);
    const before=copy(from.serialize());
    const imported=to.parseImportedTopology(JSON.stringify(before),'transfer.json');
    assert.equal(imported.mode,'native');
    assert.ok(to.hydrate(imported.data));
    assert.equal(to.state.running,false);
    to.startSimulation();
    const after=copy(to.serialize());
    for (const key of ['project','stage','nodes','links','annotations']) assert.deepEqual(after[key],before[key],template+'/'+key);
    transfers++;
  }
}
assert.equal(transfers,32);
const trajectories=Object.values(samples).flatMap(Object.values).filter(Boolean).length;
const data={points,versions,primary,extensions,ids,earliest,regressions,rounds,development,results,prerequisites,transfers,trajectories,samples};

function exerciseOffice(lab,text) {
  const project=lab.parseImportedTopology(text,'handover-r22.json');
  assert.equal(project.mode,'native');
  assert.ok(lab.hydrate(project.data));
  lab.startSimulation();
  const [west,east,,router,server]=lab.state.nodes;
  const endpoint=(node,input)=>{
    const out=lab.createMockElement();
    lab.runEndpointCommand({querySelector:()=>out},node,input);
    return out.textContent;
  };
  assert.match(endpoint(west,'ipconfig /renew'),/Assigned 192\.0\.2\.2\/24/);
  assert.match(endpoint(east,'ipconfig /renew'),/Assigned 192\.0\.2\.3\/24/);
  function service(denied) {
    for(const user of [west,east]) {
      assert.equal(lab.runPing(user.id,server.id).result,'Success');
      assert.match(endpoint(user,'http hq.test'),user===denied?/ACL 3100/:/200 OK[\s\S]*HQ online/);
    }
  }
  service(west);
  lab.handleNodeClick(router.id);
  const run=command=>{const result=lab.runCommand(command);assert.ok(result.ok,command);return result;};
  run('sys');run('int g0/0/0');
  const lease=west.dhcpLease;
  assertQuiet(monitor(lab,()=>{
    const wrong=lab.runCommand('traffic-filter inbound acl number');
    assert.ok(!wrong.ok&&wrong.error&&!wrong.stale&&!wrong.mutated&&!wrong.runtimeChanged&&!wrong.viewChanged);
    run('traffic-filter inbound acl 3100');
    assert.match(endpoint(west,'ipconfig /renew'),/Assigned 192\.0\.2\.2\/24/);
    assert.equal(west.dhcpLease,lease);
  }));
  service(west);
  run('shutdown');assert.match(endpoint(west,'ipconfig /renew'),/renew failed/i);
  assert.equal(lab.runPing(east.id,server.id).result,'Failed');
  run('undo shutdown');service(west);
  run('quit');run('acl 3100');
  run('rule 5 deny tcp source 192.0.2.3 0 destination-port eq 80');service(east);
  run('rule 5 deny tcp source 192.0.2.2 0 destination-port eq 80');service(west);
}

function exerciseRecovery(lab, text) {
  const project=lab.parseImportedTopology(text,'failover-r19.json');
  assert.equal(project.mode,'native');
  assert.ok(lab.hydrate(project.data));lab.startSimulation();
  const [left,,via,client,server]=lab.state.nodes;
  const link=(a,b)=>lab.state.links.find(l=>lab.getNode(l.a).name===a && lab.getNode(l.b).name===b);
  const primary=link('SW1','SW2'),backup=link('SW5','SW6');
  lab.handleNodeClick(left.id);
  const route=protocol=>lab.runCommand('display ip routing-table protocol '+protocol).outputs[0].text;
  function phase(path) {
    const packet=lab.runPing(client.id,server.id);
    const http=lab.simulateHttpRequest(client,'rail.test',80,'/');
    assert.equal(packet.result,path?'Success':'Failed');
    assert.equal(http.includes('branch online'),!!path);
    assert.equal(route('ospf').includes('192.168.2.0/24 OSPF'),path==='ospf');
    assert.equal(route('rip').includes('192.168.2.0/24 RIP'),!!path);
    if(path) {
      assert.equal(packet.pathIds.includes(via.id),path==='rip');
      assert.equal(lab.runTracert(client.id,server.id).hops.map(h=>h.ip).join(),path==='rip'?
        '192.168.1.1,172.16.1.2,172.16.2.1,192.168.2.10':'192.168.1.1,10.0.0.2,192.168.2.10');
    }
  }
  phase('ospf');
  primary.loss=100;phase('rip');
  backup.loss=100;phase(null);
  backup.loss=0;phase('rip');
  primary.loss=0;phase('ospf');
}

// 同一个用户可下载的样例在两套当前页面和最终包中导入，按实际转发路径验证优先级。
function exerciseAreas(lab,text) {
  const project=lab.parseImportedTopology(text,'ospf-r20.json');
  assert.equal(project.mode,'native');
  assert.ok(lab.hydrate(project.data));
  lab.startSimulation();
  const {PC1,PC2,AR1,AR2,AR5}=Object.fromEntries(lab.state.nodes.map(n=>[n.name,n]));
  const toggle=(r,port,up)=>lab.cli(r,'sys','int g0/0/'+port,up?'undo shutdown':'shutdown','return');
  const phase=mode=>{
    const table=lab.displayRoutingTableText(AR1);
    assert.equal(table.includes('10.99.9.9/32 OSPF Pre 10 Cost 2'),mode==='ospf');
    assert.equal(table.includes('192.168.2.0/24 OSPF Pre 10 Cost 3 via 10.0.1.2'),mode==='ospf');
    assert.equal(table.includes('192.168.2.0/24 RIP Pre 100 Cost 3 via 172.18.1.2'),!!mode);
    assert.equal(lab.runPing(PC1.id,PC2.id).result,mode?'Success':'Failed');
    assert.equal(lab.runPing(PC2.id,PC1.id).result,mode?'Success':'Failed');
    if(mode) assert.equal(lab.runTracert(PC1.id,PC2.id).hops.map(h=>h.ip).join(),mode==='ospf'?
      '192.168.1.1,10.0.1.2,10.0.2.2,192.168.2.10':'192.168.1.1,172.18.1.2,172.18.2.2,172.18.3.2,192.168.2.10');
  };
  phase('ospf');
  lab.clock.tick(850);
  lab.storageStats.reset();
  for(let n=1;n<=points.at(-1);n++){
    toggle(AR2,2,false);phase('rip');lab.clock.tick(700);
    toggle(AR5,1,false);phase(null);lab.clock.tick(700);
    toggle(AR5,1,true);phase('rip');lab.clock.tick(700);
    toggle(AR2,2,true);phase('ospf');lab.clock.tick(700);
    if(points.includes(n)) assert.equal(lab.storageStats.sets,4*n);
  }
}

for(const cloud of [false,true]) exerciseAreas(createLab({cloud}),readCurrent('examples/ospf-r20.json').toString());

for(const cloud of [false,true]) exerciseAbr(createLab({cloud}),readCurrent('examples/abr-r21.json').toString());

for(const cloud of [false,true]) exerciseOffice(createLab({cloud}),readCurrent('examples/handover-r22.json').toString());

const candidate=process.argv.includes('--check-rc1');
if (process.argv.includes('--check-zip') || candidate) {
  const suffix=candidate?'rc.1':'r22';
  const dir='eNSP-Web-Lab-v1.2.0-'+suffix+'/';
  const bytes=readCurrent('dist/eNSP-Web-Lab-v1.2.0-offline-'+suffix+'.zip');
  const entries=await createLab().readZipEntries(new File([bytes],'r22.zip'));
  const assets=new Map(entries.map(entry=>[entry.name,Buffer.from(entry.data)]));
  const names=['index.html',...Array.from(readCurrent('index.html').toString().matchAll(/<script src="\.\/(.*?)"/g),match=>match[1]),
    'styles.css','styles-improvements.css','sample-topology.txt','examples/vrp-r18.json','examples/failover-r19.json','examples/ospf-r20.json','examples/abr-r21.json','examples/handover-r22.json','LICENSE','NOTICE','docs/USAGE.md','docs/RELEASE-v1.2.0.md',
    'docs/BUG-REGISTRY.md','docs/COMMAND-COVERAGE-r15.md','docs/COMMAND-COVERAGE-r16.md','docs/COMMAND-COVERAGE-r17.md','docs/COMMAND-COVERAGE-r18.md','docs/COMMAND-COVERAGE-r19.md','docs/COMMAND-COVERAGE-r19.samples.json','docs/COMMAND-COVERAGE-r20.md','docs/COMMAND-COVERAGE-r20.samples.json','docs/COMMAND-COVERAGE-r21.md','docs/COMMAND-COVERAGE-r21.samples.json','docs/COMMAND-COVERAGE-r22.md','docs/COMMAND-COVERAGE-r22.samples.json','docs/AUDIT-v1.2.0.md',...Array.from({length:19},(_,i)=>'docs/AUDIT-v1.2.0-r'+(i+4)+'.md'),
    ...[9,10,11,12,13,14,15,16,17,18,19,20,21,22].map(i=>'docs/AUDIT-v1.2.0-r'+i+'.samples.json')];
  if (candidate) names.push('docs/RELEASE-v1.2.0-RC1.md','docs/RELEASE-v1.2.0-RC1.samples.json');
  assert.equal(entries.length,names.length+1);
  for (const name of names) assert.ok(assets.get(dir+name)?.equals(readCurrent(name)),name);
  const readAsset=name=>assets.get(dir+name).toString('utf8');
  assert.match(readAsset('开始使用.txt'),candidate?/v1\.2\.0 RC1/:/r22/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r22.samples.json'));
  assert.deepEqual(recorded,data);
  const report=JSON.parse(readAsset('docs/COMMAND-COVERAGE-r22.samples.json'));
  const previous=JSON.parse(readAsset('docs/COMMAND-COVERAGE-r21.samples.json'));
  assert.deepEqual(report.literalR21,previous.literalR21);
  assert.deepEqual(report.regularR21,previous.regularR21);
  assert.deepEqual(report.parameterCases,previous.parameterCases);
  assert.deepEqual(report.parameterCases.map(({id,ok,bad})=>({id,positive:ok.map(()=>true),negative:bad.map(()=>true)})),report.literalR22);
  const expected=previous.literalR21.flatMap(({id,positive,negative})=>[
    ...positive.map((hitR21,index)=>({id,kind:'positive',index,hitR21})),
    ...negative.map((hitR21,index)=>({id,kind:'negative',index,hitR21}))]);
  assert.deepEqual(report.witnesses.map(({hits,...row})=>row),expected);
  assert.equal(expected.filter(row=>!row.hitR21).length,268);
  for(const {kind,hits} of report.witnesses) {
    for(const key of ['root.bottom','root.popup','cf.bottom','cf.popup']) assert.ok(hits[key]>=(kind==='negative'?32:1));
  }
  assert.deepEqual(report.rounds['155'].cumulative,[167,250]);
  assert.deepEqual(Object.values(report.rounds).reduce(
    (counts,row)=>counts.map((n,i)=>n+row.firstAdditional[i]),[0,0]),[88,180]);
  assert.deepEqual(report.parameterCases,parameterCases);
  assert.deepEqual(report.parameterMatrix.points,points);
  assert.deepEqual(report.parameterMatrix.counts.cf,report.parameterMatrix.counts.root);
  const total=(rows,key)=>rows.reduce((n,row)=>n+row[key].length,0);
  assert.deepEqual([total(parameterCases,'ok'),total(parameterCases,'bad')],[167,250]);
  for(const observed of [report.literalR21,report.literalR22]) {
    assert.equal(observed.length,parameterCases.length);
    for(const [i,row] of observed.entries()) {
      assert.equal(row.id,parameterCases[i].id);
      assert.equal(row.positive.length,parameterCases[i].ok.length);
      assert.equal(row.negative.length,parameterCases[i].bad.length);
      assert.ok([...row.positive,...row.negative].every(value=>typeof value==='boolean'));
    }
  }
  for(const rows of Object.values(report.parameterMatrix.counts.r20)) {
    assert.equal(rows.length,123);
    assert.equal(rows.filter(r=>r.failures.length).length,7);
    assert.equal(rows.flatMap(r=>r.negative).filter(n=>n!==32).length,10);
    assert.ok(rows.every(r=>r.positive.every(n=>n===1)));
  }
  assert.deepEqual(report.products.points,points);
  assert.equal(report.products.samples.length,12);
  assert.equal(total(report.products.samples,'rows'),305);
  assert.equal(report.products.samples.reduce((count,p)=>count+p.positive,0),125);
  for(const p of report.products.samples) {
    assert.equal(p.runs,4);
    assert.equal(p.rows.length,p.positive+p.negative);
    assert.equal(p.rows.filter(row=>row.expected).length,p.positive);
    assert.ok(p.rows.every(row=>row.correct===32));
    const values=new Set(p.rows.map(row=>JSON.stringify([row.a,row.b])));
    assert.equal(values.size,p.x.length*p.y.length);
    for(const x of p.x) for(const y of p.y) assert.ok(values.has(JSON.stringify([x,y])));
  }
  for(const rows of Object.values(report.parameterMatrix.counts.root)) {
    assert.equal(rows.length,123);
    assert.equal(rows.filter(row=>row.parameterized).length,78);
    assert.equal(total(rows,'positive'),212);
    assert.equal(total(rows,'negative'),295);
    for(const row of rows) {
      assert.deepEqual(row.failures,[]);
      assert.ok(row.positive.every(n=>n===1)&&row.negative.every(n=>n===32));
      assert.deepEqual(row.curve.map(r=>r.rejected),points.map(n=>n*row.negative.length));
    }
  }
  const coverage=JSON.parse(readAsset('docs/COMMAND-COVERAGE-r20.samples.json'));
  const prior=JSON.parse(readAsset('docs/COMMAND-COVERAGE-r19.samples.json'));
  const pairs=group=>new Set(group.commands.flatMap(c=>c.views.map(view=>view+'/'+c.id)));
  const old=pairs(prior.regularR19),current=pairs(coverage.regularR20);
  assert.deepEqual(coverage.regularR19,prior.regularR19);
  assert.equal(coverage.regularR20.bothOutcomes,123);
  assert.deepEqual(current,pairs(coverage.fullR20));
  assert.deepEqual(current,pairs(prior.fullR19));
  assert.equal(current.size,635);
  assert.deepEqual(report.regularR20,coverage.regularR20);
  for (const group of [report.regularR22,report.fullR22]) {
    assert.equal(group.bothOutcomes,123);
    assert.equal(group.bothSources,123);
    assert.deepEqual(pairs(group),current);
    assert.equal(Object.values(group.endpointCalls).filter(value=>value>0).length,13);
  }
  assert.equal(old.size,459);
  const additions=new Set([...current].filter(pair=>!old.has(pair)));
  assert.equal(additions.size,176);
  assert.equal(coverage.witnesses.length,176);
  assert.deepEqual(new Set(coverage.witnesses.map(row=>row.view+'/'+row.id)),additions);
  assert.ok(coverage.witnesses.every(row=>row.bottom>=2&&row.popup>=2));
  for (const key of keys) assert.deepEqual((await measure(key,createLab({readAsset}))).rows,samples.root[key],key);
  exerciseOffice(createLab({readAsset}),readAsset('examples/handover-r22.json'));
  exerciseAbr(createLab({readAsset}),readAsset('examples/abr-r21.json'));
  exerciseAreas(createLab({readAsset}),readAsset('examples/ospf-r20.json'));
  exerciseRecovery(createLab({readAsset}),readAsset('examples/failover-r19.json'));
  const zipped=createLab({readAsset});
  const imp=zipped.parseImportedTopology(readAsset('examples/vrp-r18.json'),'vrp-r18.json');
  assert.ok(zipped.hydrate(imp.data));
  zipped.startSimulation();
  const [client,sw,r1,,server,guest]=zipped.state.nodes;
  assert.equal(zipped.runPing(client.id,server.id).result,'Success');
  assert.equal(zipped.runPing(client.id,guest.id).result,'Failed');
  const terminal=command=>{
    const output=zipped.createMockElement();
    zipped.runEndpointCommand({querySelector:()=>output},client,command);
    return output.textContent;
  };
  assert.match(terminal('http lab.test'),/200 OK[\s\S]*RIP v2 OK/);
  assert.match(terminal('tracert 192.168.2.10'),/192\.168\.1\.1[\s\S]*10\.0\.0\.2[\s\S]*192\.168\.2\.10[\s\S]*Trace complete/);
  zipped.handleNodeClick(r1.id);
  assert.match(zipped.runCommand('display rip 1 route').outputs[0].text,/192\.168\.2\.0\/24.*10\.0\.0\.2/);
  assert.equal(zipped.runTracert(client.id,server.id).hops.map(x=>x.ip).join(),'192.168.1.1,10.0.0.2,192.168.2.10');
  zipped.cli(sw,'sys','int g0/0/1','undo mac-vlan enable','return');
  assert.equal(zipped.runPing(client.id,guest.id).result,'Success');
  assert.equal(zipped.runPing(client.id,server.id).result,'Failed');
  zipped.cli(sw,'sys','int g0/0/1','mac-vlan enable','return');
  assert.equal(zipped.runPing(client.id,server.id).result,'Success');
  zipped.cli(r1,'sys','int g0/0/1','shutdown','return');
  assert.equal(zipped.runPing(client.id,server.id).result,'Failed');
  zipped.cli(r1,'sys','int g0/0/1','undo shutdown','return');
  assert.equal(zipped.runPing(client.id,server.id).result,'Success');
  for (const template of ALL_TEMPLATES) {
    zipped.startLab(template);
    assert.equal(zipped.state.nodes.length===0,template==='empty');
  }
  console.error('ZIP PASS',entries.length,'files',ALL_TEMPLATES.length,'templates',keys.length,'traces','+ vrp-r18.json + failover-r19.json + ospf-r20.json + abr-r21.json + handover-r22.json');
}
if (process.argv.includes('--json')) console.log(JSON.stringify(data));
else {
  console.table(rounds);
  console.log({trajectories,transfers,regressions,earliest});
}
