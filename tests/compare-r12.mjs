// node tests/compare-r12.mjs <b2332a0:cf_ver/public> [--json] [--check-zip] [--candidate=临时配置模块] [--candidate-ui=临时入口]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createLab } from './lab.mjs';
import { verifiedRelease, readFrozenAssets } from './release-assets.mjs';
import { copy, points } from './gates-r9.mjs';
import { measureRouteSearch } from './cascade-probes.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r12.mjs';
import { probes as network } from './network-r12.mjs';
import { probes as config } from './config-r12.mjs';
import { probes as transfer } from './transfer-r12.mjs';

const ledger = registry();
const primary = [...ledger].filter(([,row])=>row.round>=46).map(([key])=>key.slice(2));
const probes = Object.fromEntries(Object.entries({...state,...network,...config,...transfer}).sort(([a],[b])=>a<b?-1:a>b?1:0));
assert.deepEqual(Object.keys(probes).filter(k=>!k.includes(':')),primary);
const historical = ['v1.1.2', ...Array.from({length:11},(_,i)=>`r${i+1}`)];
const versions = [...historical, 'root','cf'];
const samples={}, results={}, prerequisites={}, earliest={}, regressions={}, ids={};
const measure = async (key,lab) => {
  const {rows,verdict,reason}=await probes[key](lab);
  assert.ok(['PASS','FAIL','PRE','N/A'].includes(verdict),key);
  if (verdict==='PRE' || verdict==='N/A') {
    assert.equal(rows,null,key);
    assert.ok(reason,key);
  } else assert.equal(rows.length,points.length,key);
  return {rows:copy(rows),verdict,reason};
};

for (const tag of versions) {
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):historical.includes(tag)?await readFrozenAssets(tag):undefined;
  samples[tag]={}; results[tag]={}; prerequisites[tag]={};
  for(const key of Object.keys(probes)) {
    const {rows,verdict,reason}=await measure(key,createLab({readAsset,cloud:tag==='cf'}));
    samples[tag][key]=rows;
    results[tag][key]=verdict;
    if (reason) prerequisites[tag][key]=reason;
    if (!historical.includes(tag)) assert.equal(verdict,'PASS',`${tag}/${key}: ${reason || JSON.stringify(rows?.at(-1))}`);
  }
}
assert.deepEqual(samples.root,samples.cf,'双入口六点不一致');

for(const key of Object.keys(probes)) {
  const id=key.split(':')[0], item=ledger.get('QA'+id);
  assert.ok(item,key);
  ids[key]=item.id;
  earliest[key]=historical.find(v=>results[v][key]==='FAIL') ?? null;
  let previous;
  for(const tag of historical) {
    const verdict=results[tag][key];
    if (verdict!=='PASS' && verdict!=='FAIL') continue;
    if (verdict==='FAIL' && previous && results[previous][key]==='PASS') (regressions[key]??=[]).push([previous,tag]);
    previous=tag;
  }
  if (id===key) {
    assert.equal(item.first,earliest[key],`台账首败 ${key}`);
    assert.equal(item.baseline,'r11');
    assert.equal(item.fixed,'r12');
    assert.equal(results.r11[key],'FAIL',`不能把未复现的 ${key} 算成修复`);
  }
}
assert.deepEqual(regressions,{'46-2':[['r2','r3']]});
assert.equal(earliest['47-1:import'],'r1');
assert.equal(results.r3['47-1:default'],'PASS');
assert.equal(results.r8['47-1'],'PRE');
assert.equal(earliest['46-2:address'],'r1');
assert.equal(results.r2['46-2:immediate'],'FAIL');
assert.ok(historical.slice(3).every(tag=>results[tag]['46-2:immediate']==='PASS'));
assert.ok(historical.every(tag=>results[tag]['52-1:implicit']==='PASS'));
assert.equal(historical.find(tag=>samples[tag]['51-1'][0].wrongTtl!=null),'r6');

// 交付前即被反向用例拦住的中间版本另列，不与历史发布包混计。只执行固定指纹的自有模块。
const development=[
  {round:52,id:'BUG-OSPF-102',candidate:'A',key:'52-1:implicit',sha256:'95479b1e464d1bc88375db5dba1128ae4336679a5117ffb96be650b836123b26'},
  {round:46,id:'BUG-UI-101',candidate:'B',key:'46-2:immediate',sha256:'04c3e7371da3f077630853555f00c08cdab63748d3b9e3994e2cec3e3b4d7142'}
];
for (const record of development) {
  const flag=record.candidate==='A'?'--candidate=':'--candidate-ui=';
  const file=process.argv.find(arg=>arg.startsWith(flag))?.slice(flag.length);
  if (!file) continue;
  const bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
  const moduleName=record.candidate==='A'?'src/config/config.js':'app.js';
  const readAsset=key=> key===moduleName?bytes.toString('utf8'):readFileSync(new URL('../'+key,import.meta.url),'utf8');
  const result=await measure(record.key,createLab({readAsset}));
  assert.equal(result.verdict,'FAIL');
  if (record.candidate==='A') assert.ok(result.rows.every((row,i)=>row.zero===0 && row.up===0 && row.explicitZero===points[i] && row.explicitUp===points[i]));
  else assert.ok(result.rows.every((row,i)=>[row.http,row.dns].every(r=>r.applied===points[i] && r.restored===points[i] && r.displayed===0)));
  record.rows=result.rows;
}
const rounds=summarize(ledger,regressions,development);
const reference=createLab({readAsset:await readFrozenAssets('r11')});
const lookups={};
let transfers=0;
for(const tag of ['root','cf']) {
  const current=createLab({cloud:tag==='cf'});
  lookups[tag]=points.map(depth=>{
    const plain=measureRouteSearch(current,depth,'no-route',0,'switch');
    const managed=measureRouteSearch(current,depth,'no-route',0,'managed');
    assert.ok(plain.physical && managed.physical && !plain.path.length && !managed.path.length);
    assert.equal(plain.lookups,managed.lookups);
    return managed.lookups;
  });
  for(const template of ALL_TEMPLATES) for(const [from,to] of [[reference,current],[current,reference]]) {
    from.startLab(template);
    const before=copy(from.serialize());
    const imported=to.parseImportedTopology(JSON.stringify(before),'transfer.json');
    assert.equal(imported.mode,'native');
    assert.ok(to.hydrate(imported.data));
    assert.equal(to.state.running,false);
    to.startSimulation();
    const after=copy(to.serialize());
    for(const key of ['project','stage','nodes','links','annotations'])assert.deepEqual(after[key],before[key],`${tag}/${template}/${key}`);
    transfers++;
  }
}
assert.equal(transfers,32);
assert.deepEqual(lookups.root,lookups.cf);
const trajectories=Object.values(samples).flatMap(Object.values).filter(Boolean).length;
const data={points,versions,primary,ids,earliest,regressions,rounds,development,results,prerequisites,transfers,lookups,trajectories,samples};
if (process.argv.includes('--check-zip')) {
  const dir='eNSP-Web-Lab-v1.2.0-r12';
  const bytes=readFileSync(new URL('../dist/eNSP-Web-Lab-v1.2.0-offline-r12.zip',import.meta.url));
  const entries=await createLab().readZipEntries(new File([bytes],'r12.zip'));
  const assets=new Map(entries.map(e=>[e.name,Buffer.from(e.data)]));
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const scripts=[...html.matchAll(/<script src="\.\/(.*?)"/g)].map(m=>m[1]);
  const manifest=['index.html',...scripts,'styles.css','styles-improvements.css','sample-topology.txt','LICENSE','NOTICE',
    'docs/USAGE.md','docs/RELEASE-v1.2.0.md','docs/BUG-REGISTRY.md','docs/AUDIT-v1.2.0.md',
    ...Array.from({length:9},(_,i)=>`docs/AUDIT-v1.2.0-r${i+4}.md`),
    ...[9,10,11,12].map(i=>`docs/AUDIT-v1.2.0-r${i}.samples.json`)];
  assert.equal(entries.length,manifest.length+1);
  const readAsset=name=>assets.get(`${dir}/${name}`).toString('utf8');
  for(const name of manifest)assert.ok(assets.get(`${dir}/${name}`)?.equals(readFileSync(new URL('../'+name,import.meta.url))),name);
  assert.match(readAsset('开始使用.txt'),/r12/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r12.samples.json'));
  // 正式包不含中间脚本；无临时样本时仅校验真实已交付版本的所有轨迹和候选指纹元数据。
  for(const [i,record] of development.entries()) if(!record.rows) delete recorded.development[i].rows;
  assert.deepEqual(recorded,data);
  const zipped=createLab({readAsset});
  for(const template of ALL_TEMPLATES) {
    zipped.startLab(template);
    assert.equal(zipped.state.nodes.length===0,template==='empty');
  }
  for(const key of Object.keys(probes))assert.deepEqual((await measure(key,createLab({readAsset}))).rows,samples.root[key],key);
  console.error(`ZIP PASS: ${entries.length} files, ${scripts.length} scripts, ${ALL_TEMPLATES.length} templates, ${Object.keys(probes).length} six-point traces`);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(data));
else {
  console.table(rounds);
  console.log({trajectories,transfers,lookups,regressions});
  for(const key of primary)console.log(key,ids[key],earliest[key],results.r11[key],'->',results.root[key],results.cf[key]);
}
