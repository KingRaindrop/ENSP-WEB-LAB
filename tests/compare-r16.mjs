// node tests/compare-r16.mjs <b2332a0:cf_ver/public> [--candidate=目录] [--json] [--check-zip]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createLab } from './lab.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points } from './gates-r9.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as undo } from './undo-r16.mjs';
import { probes as display } from './display-r16.mjs';
import { probes as endpoint } from './endpoint-r16.mjs';
import { probes as depth } from './depth-r16.mjs';

const probes={...undo,...display,...endpoint,...depth};
const ledger=registry(95);
const primary=[...ledger].filter(([,item])=>item.round>=86).map(([key])=>key.slice(2));
const keys=Object.keys(probes);
assert.deepEqual(keys.filter(key=>!key.includes(':')),primary);
const history=['v1.1.2',...Array.from({length:15},(_,i)=>'r'+(i+1))];
const versions=[...history,'root','cf'];
const results={}, samples={}, prerequisites={}, earliest={}, regressions={}, ids={};
const readCurrent=name=>readFileSync(new URL('../'+name,import.meta.url));
const baseline=await readFrozenAssets('r15');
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
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):tag==='r15'?baseline:history.includes(tag)?await readFrozenAssets(tag):undefined;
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
    assert.equal(item.baseline,'r15');
    assert.equal(item.fixed,'r16');
    assert.equal(results.r15[key],'FAIL',key+' 冻结包须复现');
  }
}

const development=[
  {round:89,id:'BUG-DISPLAY-104',keys:['89-4:legacy'],candidate:'A'},
  {round:89,id:'BUG-DISPLAY-102',keys:['89-1:handler','93-1:handler'],candidate:'B'}
];
const modules=[
  ['src/cli/executor.js','candidate-executor-a.js','5B37FFEAEBC767D7513AE4AC92240756FB2252D7A974CBC1525DC4CEFFD621D5'],
  ['src/cli/executor.js','candidate-executor-b.js','ABADB63E79BF46F7A7BB509E643110452015F4C40C5E566E151FED2533C5FDEF']
];
const candidate=process.argv.find(arg=>arg.startsWith('--candidate='))?.slice(12);
if (candidate) {
  for(const observation of development) {
    const [name,file,hash]=modules.find(([,f])=>f.endsWith('-'+observation.candidate.toLowerCase()+'.js'));
    const bytes=readFileSync(join(candidate,file));
    assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(),hash,name);
    const readAsset=path=>(path===name?bytes:readCurrent(path)).toString('utf8');
    observation.samples={};
    for(const key of observation.keys) {
      const {verdict,rows}=await measure(key,createLab({readAsset}));
      assert.equal(verdict,'FAIL',key);
      assert.equal(results.r15[key],'PASS',key);
      assert.equal(ids[key],observation.id,key);
      observation.samples[key]=rows;
    }
  }
}
const rounds=summarize(ledger,regressions,development,86,95);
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
const data={points,versions,primary,ids,earliest,regressions,rounds,development,modules,results,prerequisites,transfers,trajectories,samples};

if (process.argv.includes('--check-zip')) {
  const dir='eNSP-Web-Lab-v1.2.0-r16/';
  const bytes=readCurrent('dist/eNSP-Web-Lab-v1.2.0-offline-r16.zip');
  const entries=await createLab().readZipEntries(new File([bytes],'r16.zip'));
  const assets=new Map(entries.map(entry=>[entry.name,Buffer.from(entry.data)]));
  const names=['index.html',...Array.from(readCurrent('index.html').toString().matchAll(/<script src="\.\/(.*?)"/g),match=>match[1]),
    'styles.css','styles-improvements.css','sample-topology.txt','LICENSE','NOTICE','docs/USAGE.md','docs/RELEASE-v1.2.0.md',
    'docs/BUG-REGISTRY.md','docs/COMMAND-COVERAGE-r15.md','docs/COMMAND-COVERAGE-r16.md','docs/AUDIT-v1.2.0.md',...Array.from({length:13},(_,i)=>'docs/AUDIT-v1.2.0-r'+(i+4)+'.md'),
    ...[9,10,11,12,13,14,15,16].map(i=>'docs/AUDIT-v1.2.0-r'+i+'.samples.json')];
  assert.equal(entries.length,names.length+1);
  for (const name of names) assert.ok(assets.get(dir+name)?.equals(readCurrent(name)),name);
  const readAsset=name=>assets.get(dir+name).toString('utf8');
  assert.match(readAsset('开始使用.txt'),/r16/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r16.samples.json'));
  if (!candidate) for(const observation of recorded.development) delete observation.samples;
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
