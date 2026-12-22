import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as ospf } from './ospf-r21.mjs';
import { probes as edge, extensions as edgeExtensions } from './edge-r21.mjs';
import { probes as branch, extensions as branchExtensions } from './branch-r21.mjs';
import { probes as options } from './options-r21.mjs';

const extensions=[...edgeExtensions,...branchExtensions];
const probes=Object.fromEntries(Object.entries({...ospf,...edge,...branch,...options})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r21.samples.json',import.meta.url)));
const ledger=registry(145);
const keys=Object.keys(probes);
test('QA136–145 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,309);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,267);
  for(const [key,old] of [['139-1','81-2'],['145-1','92-2'],['145-2','92-1']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r20');
    assert.equal(item.fixed,'r21');
    assert.equal(data.results.r20[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r21.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,136,145));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,13);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,11);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[10,12,0,3,1,0]);
});

test('QA136–145 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,47);
  assert.equal(data.trajectories,925);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:20},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,23);
  let trajectories=0;
  const regressions={};
  for(const key of keys) {
    assert.equal(data.ids[key],ledger.get('QA'+key.split(':')[0])?.id??null);
    let first=null, previous;
    for(const tag of data.versions) {
      const verdict=data.results[tag][key], rows=data.samples[tag][key];
      if (tag==='root' || tag==='cf') assert.equal(verdict,'PASS',key);
      if (verdict==='PRE'||verdict==='N/A') {
        assert.equal(rows,null);
        assert.ok(data.prerequisites[tag][key]);
        continue;
      }
      assert.equal(rows.length,points.length);
      trajectories++;
      if (verdict==='FAIL') {
        first??=tag;
        if (previous && data.results[previous][key]==='PASS') (regressions[key]??=[]).push([previous,tag]);
      } else assert.equal(verdict,'PASS');
      previous=tag;
    }
    assert.equal(data.earliest[key],first,key);
  }
  assert.deepEqual(regressions,data.regressions);
  assert.equal(trajectories,data.trajectories);
  assert.deepEqual(data.samples.root,data.samples.cf);

  assert.deepEqual(regressions,{'142-2':[['r12','r13']],'142-2:missing':[['r12','r13']],'143-1:reissue':[['r17','r18']]});
  assert.deepEqual(data.extensions,extensions);
  for(const key of extensions) assert.equal(data.results.r20[key],'PRE');
  for(const tag of data.versions.slice(0,19)) assert.equal(data.results[tag]['136-1'],'PRE');
  assert.equal(data.results.r19['136-1'],'FAIL');
  assert.equal(data.results.r18['136:control'],'PASS');
});

test('QA136–145 | 保持原配置、错参拒绝、接受真实改动分别断言',()=>{
  assert.deepEqual(data.samples.r20['145-2'].map(r=>[r.history,r.writes]),points.map(n=>[n,n]));
  assert.deepEqual(data.samples.root['145:profile'].map(r=>[r.history,r.writes]),points.map(n=>[n,n]));
  for(const key of ['144-1:pool','144-1:name','145-1','145-2']) {
    assert.deepEqual(data.samples.root[key].map(r=>[r.history,r.redo,r.writes,r.events,r.runtime,r.correct]),points.map(n=>[0,0,0,0,0,n]));
  }
  assert.deepEqual(data.samples.root['142-2'].map(r=>[r.history,r.writes,r.good]),points.map(n=>[1,1,n]));
});
