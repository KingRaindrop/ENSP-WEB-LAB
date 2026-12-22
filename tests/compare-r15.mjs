// node tests/compare-r15.mjs <b2332a0:cf_ver/public> [--candidate=目录] [--json] [--check-zip]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createLab } from './lab.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points } from './gates-r9.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r15.mjs';
import { probes as network } from './network-r15.mjs';
import { probes as config } from './config-r15.mjs';
import { probes as transfer } from './transfer-r15.mjs';
import { portRoundTrip } from './legacy-r15.mjs';

const probes={...state,...network,...config,...transfer,'85-2:legacy':portRoundTrip};
const ledger=registry(85);
const primary=[...ledger].filter(([,item])=>item.round>=76).map(([key])=>key.slice(2));
const keys=Object.keys(probes);
assert.deepEqual(keys.filter(key=>!key.includes(':')),primary);
const history=['v1.1.2',...Array.from({length:14},(_,i)=>'r'+(i+1))];
const versions=[...history,'root','cf'];
const results={}, samples={}, prerequisites={}, earliest={}, regressions={}, ids={};
const readCurrent=name=>readFileSync(new URL('../'+name,import.meta.url));
const baseline=await readFrozenAssets('r14');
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
  const readAsset=tag==='v1.1.2'?verifiedRelease(process.argv[2]):tag==='r14'?baseline:history.includes(tag)?await readFrozenAssets(tag):undefined;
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
    assert.equal(item.baseline,'r14');
    assert.equal(item.fixed,'r15');
    assert.equal(results.r14[key],'FAIL',key+' 冻结包须复现');
  }
}

const development=[
  {round:81,id:'BUG-VLAN-104',keys:['81-3:legacy','81-3:legacyTag','81-3:legacyUntag'],candidate:'A'},
  {round:84,id:'BUG-IMPORT-108',keys:['84-1:metadata'],candidate:'A'},
  {round:85,id:'BUG-SERVICE-001',keys:['85-2:legacy'],candidate:'A'}
];
const modules=[
  ['src/config/config.js','candidate-config-a.js','7B4B59304CB1D7E3A93931B86FA3C0B1D38547B64DC2AB5ACDC647DCE8514B83'],
  ['src/engine/l2.js','candidate-l2-a.js','B5AA017E1FCB71001D8DE346DA1D1374C9E378E39B90340F2A79508B9E5AAF16'],
  ['src/engine/policy.js','candidate-policy-a.js','5EB000DFEFDB02013891964CA41833556C8DE81D1FE351B82F4923D9333F507E'],
  ['src/io/topology.js','candidate-topology-a.js','7CB6148A430274CBCB4F9EF359B6CF4E2DC198C6A213FB6B76E640C3D79835DA'],
  ['src/io/ensp.js','candidate-ensp-a.js','54EAC589A60D759CE127538622B65A7EBEC6B61CFDFB645B9A6E6B737A0822E2'],
  ['src/project/snapshot.js','candidate-snapshot-a.js','E6BC9D18954BD541D98A6128EE21DD444262AF91D5CA30375781E69CBC204713'],
  ['src/services/services.js','candidate-services-a.js','08EBA5225C930E8D85CC63D2021BEB43CBDDEC82D2DE36026812CFD247BEBC51']
];
const candidate=process.argv.find(arg=>arg.startsWith('--candidate='))?.slice(12);
if (candidate) {
  const assets=new Map();
  for(const [name,file,hash] of modules) {
    const bytes=readFileSync(join(candidate,file));
    assert.equal(createHash('sha256').update(bytes).digest('hex').toUpperCase(),hash,name);
    assets.set(name,bytes);
  }
  const readAsset=name=>(assets.get(name) || readCurrent(name)).toString('utf8');
  for(const observation of development) {
    observation.samples={};
    for(const key of observation.keys) {
      const {verdict,rows}=await measure(key,createLab({readAsset}));
      assert.equal(verdict,'FAIL',key);
      assert.equal(results.r14[key],'PASS',key);
      assert.equal(ids[key],observation.id,key);
      observation.samples[key]=rows;
    }
  }
}
const rounds=summarize(ledger,regressions,development,76,85);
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
  const dir='eNSP-Web-Lab-v1.2.0-r15/';
  const bytes=readCurrent('dist/eNSP-Web-Lab-v1.2.0-offline-r15.zip');
  const entries=await createLab().readZipEntries(new File([bytes],'r15.zip'));
  const assets=new Map(entries.map(entry=>[entry.name,Buffer.from(entry.data)]));
  const names=['index.html',...Array.from(readCurrent('index.html').toString().matchAll(/<script src="\.\/(.*?)"/g),match=>match[1]),
    'styles.css','styles-improvements.css','sample-topology.txt','LICENSE','NOTICE','docs/USAGE.md','docs/RELEASE-v1.2.0.md',
    'docs/BUG-REGISTRY.md','docs/COMMAND-COVERAGE-r15.md','docs/AUDIT-v1.2.0.md',...Array.from({length:12},(_,i)=>'docs/AUDIT-v1.2.0-r'+(i+4)+'.md'),
    ...[9,10,11,12,13,14,15].map(i=>'docs/AUDIT-v1.2.0-r'+i+'.samples.json')];
  assert.equal(entries.length,names.length+1);
  for (const name of names) assert.ok(assets.get(dir+name)?.equals(readCurrent(name)),name);
  const readAsset=name=>assets.get(dir+name).toString('utf8');
  assert.match(readAsset('开始使用.txt'),/r15/);
  const recorded=JSON.parse(readAsset('docs/AUDIT-v1.2.0-r15.samples.json'));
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
