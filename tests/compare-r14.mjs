// node tests/compare-r14.mjs <b2332a0:cf_ver/public> [--candidate=目录] [--json] [--check-zip]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createLab } from './lab.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points } from './gates-r9.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r14.mjs';
import { probes as network } from './network-r14.mjs';
import { probes as config } from './config-r14.mjs';
import { probes as transfer } from './transfer-r14.mjs';

const probes={...state,...network,...config,...transfer};
const ledger=registry(75);
const primary=[...ledger].filter(([,item])=>item.round>=66).map(([key])=>key.slice(2));
const keys=Object.keys(probes);
assert.deepEqual(keys.filter(key=>!key.includes(':')),primary);
const history=['v1.1.2',...Array.from({length:13},(_,i)=>'r'+(i+1))];
const versions=[...history,'root','cf'];
const results={}, samples={}, prerequisites={}, earliest={}, regressions={}, ids={};
const readCurrent=name=>readFileSync(new URL('../'+name,import.meta.url));
const baseline=await readFrozenAssets('r13');
const measure=async(key,lab)=>{
  // v1.1.2 的 CLI 事件在限长后会因真实时钟是否跨秒而改变保存次数。
  // 固定宿主时钟每 100 ms 虚拟时间前进 1 ms，保留不同的保存时间和同秒事件。
  // 与采样时一样，定时器仍由 lab.clock 跨越全部防抖间隔。
  if (key==='72-5:resend' && !lab.EnspLab?.appStore) {
    lab.Date=class extends Date {
      constructor(...args) { super(...(args.length ? args : [1600000000000 + Math.floor(lab.clock.now()/100)])); }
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
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):tag==='r13'?baseline:history.includes(tag)?await readFrozenAssets(tag):undefined;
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
  ids[key]=item.id;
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
    assert.equal(item.baseline,'r13');
    assert.equal(item.fixed,'r14');
    assert.equal(results.r13[key],'FAIL',key+' 冻结包须复现');
  }
}

// 分项退化按指标保留。既有观测和开发候选不会重复计入主场景。
const indicators=[{key:'70-1:command',field:'draft',before:'r2',after:'r3',fixed:'root',observed:'QA42-3'}];
for(const {key,field,before,after} of indicators) {
  for(const tag of [before,after,'r13','root','cf']) {
    assert.deepEqual(samples[tag][key].map(row=>row[field]),points.map(()=>tag!==after && tag!=='r13'),tag+'/'+key);
  }
}
const development=[
  {round:72,id:'BUG-CONFIG-105',key:'72-5:resend',candidate:'A'},
  {round:73,id:'BUG-CLI-103',key:'73-1:legacy',candidate:'A'},
  {round:74,id:'BUG-IMPORT-107',key:'74-4:braces',candidate:'A'}
];
const modules=[
  ['src/core/utils.js','candidate-utils-a.js','CD57707C1809B38CC9953E32C04C37585275BE81463A7A337217844A54F79178'],
  ['src/config/config.js','candidate-config-a.js','DB0C06B7CC07A609A6CE0201A767C277EFE665A7AFFC7ECEC87A73FB4907B08B'],
  ['src/cli/executor.js','candidate-executor-a.js','C2ED41EEA40F7A58E183E9971B35E9FB76F330B82F7A6C2D3ECE90E2117C9156'],
  ['src/io/topology.js','review-topology-a.js','EB86A2D45D13D2431926313408399EECED60C100FDAEB58A8229DA7C29AA6D12']
];
for(const {key} of development) assert.ok(versions.every(tag=>results[tag][key]==='PASS'),key);
const candidate=process.argv.find(arg=>arg.startsWith('--candidate='))?.slice(12);
if (candidate) {
  const assets=new Map();
  for (const [name,file,sha256] of modules) {
    const bytes=readFileSync(join(candidate,file));
    assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(),sha256,name);
    assets.set(name,bytes);
  }
  const readAsset=name=>(assets.get(name) || readCurrent(name)).toString('utf8');
  for(const observation of development) {
    const {verdict,rows}=await measure(observation.key,createLab({readAsset}));
    assert.equal(verdict,'FAIL',observation.key);
    observation.rows=rows;
  }
  assert.deepEqual(development[0].rows.map(r=>r.missing),points);
  assert.deepEqual(development[1].rows.map(r=>r.wrong),[1,1,2,4,8,16]);
  assert.ok(development[2].rows.every((r,i)=>!r.single && !r.singleSpaced && !r.graph && !r.spaced && !r.directed && !r.both && r.bracket===points[i]));
}
const rounds=summarize(ledger,regressions,development,66,75);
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
const data={points,versions,primary,ids,earliest,regressions,indicators,rounds,development,modules,results,prerequisites,transfers,trajectories,samples};

if (process.argv.includes('--check-zip')) {
  const dir='eNSP-Web-Lab-v1.2.0-r14/';
  const bytes=readCurrent('dist/eNSP-Web-Lab-v1.2.0-offline-r14.zip');
  const entries=await createLab().readZipEntries(new File([bytes],'r14.zip'));
  const assets=new Map(entries.map(entry=>[entry.name,Buffer.from(entry.data)]));
  const names=['index.html',...Array.from(readCurrent('index.html').toString().matchAll(/<script src="\.\/(.*?)"/g),match=>match[1]),
    'styles.css','styles-improvements.css','sample-topology.txt','LICENSE','NOTICE','docs/USAGE.md','docs/RELEASE-v1.2.0.md',
    'docs/BUG-REGISTRY.md','docs/AUDIT-v1.2.0.md',...Array.from({length:11},(_,i)=>'docs/AUDIT-v1.2.0-r'+(i+4)+'.md'),
    ...[9,10,11,12,13,14].map(i=>'docs/AUDIT-v1.2.0-r'+i+'.samples.json')];
  assert.equal(entries.length,names.length+1);
  for (const name of names) assert.ok(assets.get(dir+name)?.equals(readCurrent(name)),name);
  const readAsset=name=>assets.get(dir+name).toString('utf8');
  assert.match(readAsset('开始使用.txt'),/r14/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r14.samples.json'));
  if (!candidate) for(const item of recorded.development) delete item.rows;
  assert.deepEqual(recorded,data);
  for (const key of keys) assert.deepEqual((await measure(key,createLab({readAsset}))).rows,samples.root[key],key);
  const zipped=createLab({readAsset});
  for (const template of ALL_TEMPLATES) {
    zipped.startLab(template);
    assert.equal(zipped.state.nodes.length===0,template==='empty');
  }
  console.error('ZIP PASS',entries.length,'files',ALL_TEMPLATES.length,'templates',keys.length,'traces');
}
if (process.argv.includes('--json')) console.log(JSON.stringify(data));
else {
  console.table(rounds);
  console.log({trajectories,transfers,regressions,earliest});
}
