// node tests/compare-r13.mjs <b2332a0:cf_ver/public> [--candidate=候选文件] [--json] [--check-zip]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createLab } from './lab.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points } from './gates-r9.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r13.mjs';
import { probes as network } from './network-r13.mjs';
import { probes as config } from './config-r13.mjs';
import { probes as transfer } from './transfer-r13.mjs';

const probes={...state,...network,...config,...transfer};
const ledger=registry(65);
const primary=[...ledger].filter(([,item])=>item.round>=56).map(([key])=>key.slice(2));
const keys=Object.keys(probes);
assert.deepEqual(keys.filter(key=>!key.includes(':')),primary);
const history=['v1.1.2',...Array.from({length:12},(_,i)=>'r'+(i+1))];
const versions=[...history,'root','cf'];
const results={}, samples={}, prerequisites={}, earliest={}, regressions={}, ids={};
const readCurrent=name=>readFileSync(new URL('../'+name,import.meta.url));
const baseline=await readFrozenAssets('r12');
const measure=async(key,lab)=>{
  const {verdict,rows,reason}=await probes[key](lab);
  assert.ok(['FAIL','PASS','PRE','N/A'].includes(verdict),key);
  if (verdict==='PRE' || verdict==='N/A') {
    assert.ok(reason,key);
    assert.equal(rows,null,key);
  } else assert.equal(rows.length,points.length,key);
  return {verdict,rows:copy(rows),reason};
};

for(const tag of versions) {
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):tag==='r12'?baseline:history.includes(tag)?await readFrozenAssets(tag):undefined;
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
    assert.equal(item.baseline,'r12');
    assert.equal(item.fixed,'r13');
    assert.equal(results.r12[key],'FAIL',key+' 冻结包须复现');
  }
}

// 整组从未通过的情形下，个别可比指标仍会退化；保留分项证据，不抬高根因计数。
const indicators=[
  {key:'58-2:bandwidth',field:'same',before:'v1.1.2',after:'r1',fixed:'root'},
  {key:'61-1:equal',field:'sourced',before:'r11',after:'r12',fixed:'root'},
  {key:'62-1',field:'retainedRedo',before:'r5',after:'r6',fixed:'root'},
  {key:'62-2',field:'errors',before:'r4',after:'r5',fixed:'r6'}
];
for (const {key,field,before,after,fixed} of indicators) {
  for (const tag of [before,after,fixed,'r12','root','cf']) {
    const valid=tag!==after && !(tag==='r12' && fixed==='root');
    const expected=field==='errors' ? valid?points.map(()=>0):[0,0,1,2,5,10]
      : points.map(n=>field==='sourced' ? valid?n:0 : valid);
    assert.deepEqual(samples[tag][key].map(row=>row[field]),expected,tag+'/'+key);
  }
}
const development=[{round:63,id:'BUG-CONFIG-101',key:'63-1:boundary',candidate:'A',
  sha256:'E1696C238B7320626D61225BCD0F1F949EC048290CFE99B8F9CEB6DCF6C6FEB8'}];
const candidate=process.argv.find(arg=>arg.startsWith('--candidate='))?.slice(12);
if (candidate) {
  const bytes=readFileSync(candidate);
  const record=development[0];
  assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(),record.sha256);
  const readAsset=name=>(name==='src/config/config.js'?bytes:readCurrent(name)).toString('utf8');
  const result=await measure(record.key,createLab({readAsset}));
  assert.equal(result.verdict,'FAIL');
  assert.ok(result.rows.every((row,i)=>row.live===points[i] && row.edited===points[i] && row.kept===points[i] && row.restored===0));
  record.rows=result.rows;
}
assert.ok(versions.every(tag=>results[tag][development[0].key]==='PASS'));
const rounds=summarize(ledger,regressions,development,56,65);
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
const data={points,versions,primary,ids,earliest,regressions,indicators,rounds,development,results,prerequisites,transfers,trajectories,samples};

if (process.argv.includes('--check-zip')) {
  const dir='eNSP-Web-Lab-v1.2.0-r13/';
  const bytes=readCurrent('dist/eNSP-Web-Lab-v1.2.0-offline-r13.zip');
  const entries=await createLab().readZipEntries(new File([bytes],'r13.zip'));
  const assets=new Map(entries.map(entry=>[entry.name,Buffer.from(entry.data)]));
  const names=['index.html',...Array.from(readCurrent('index.html').toString().matchAll(/<script src="\.\/(.*?)"/g),match=>match[1]),
    'styles.css','styles-improvements.css','sample-topology.txt','LICENSE','NOTICE','docs/USAGE.md','docs/RELEASE-v1.2.0.md',
    'docs/BUG-REGISTRY.md','docs/AUDIT-v1.2.0.md',...Array.from({length:10},(_,i)=>'docs/AUDIT-v1.2.0-r'+(i+4)+'.md'),
    ...[9,10,11,12,13].map(i=>'docs/AUDIT-v1.2.0-r'+i+'.samples.json')];
  assert.equal(entries.length,names.length+1);
  for (const name of names) assert.ok(assets.get(dir+name)?.equals(readCurrent(name)),name);
  const readAsset=name=>assets.get(dir+name).toString('utf8');
  assert.match(readAsset('开始使用.txt'),/r13/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r13.samples.json'));
  if (!candidate) delete recorded.development[0].rows;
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
