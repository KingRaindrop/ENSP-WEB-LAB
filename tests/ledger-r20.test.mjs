import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as ospf } from './ospf-r20.mjs';
import { probes as edge } from './edge-r20.mjs';
import { probes as branch, extensions as branchExtensions } from './branch-r20.mjs';
import { probes as handoff, extensions as handoffExtensions } from './handoff-r20.mjs';

const extensions=[...branchExtensions,...handoffExtensions];
const probes=Object.fromEntries(Object.entries({...ospf,...edge,...branch,...handoff})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r20.samples.json',import.meta.url)));
const ledger=registry(135);
const keys=Object.keys(probes);
test('QA126–135 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,296);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,257);
  for(const [key,old] of [['134-1','73-2'],['135-2','52-1']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r19');
    assert.equal(item.fixed,'r20');
    assert.equal(data.results.r19[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r20.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,126,135));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,13);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,13);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[11,13,0,2,0,3]);
});

test('QA126–135 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,46);
  assert.equal(data.trajectories,952);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:19},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,22);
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

  assert.deepEqual(regressions,{});
  assert.deepEqual(data.extensions,extensions);
  for(const key of extensions) for(const tag of data.versions.slice(0,-2)) assert.equal(data.results[tag][key],'PRE');
});

test('QA126–135 | 开发期反例、真实操作和旧对象同值重发独立核对',()=>{
  assert.deepEqual(data.development.map(item=>[item.round,item.id]),[[128,'BUG-OSPF-109'],[134,'BUG-CLI-111'],[135,'BUG-DISPLAY-106']]);
  assert.deepEqual(data.samples.r19['134-1'].map(r=>[r.history,r.writes]),points.map(()=>[1,1]));
  assert.deepEqual(data.samples.r19['134-2'].map(r=>[r.history,r.writes]),points.map(()=>[2,1]));
  assert.deepEqual(data.samples.root['134:service'].map(r=>[r.history,r.writes]),points.map(n=>[n,n]));
  for(const key of ['134-1','134-2','135-1','135-2','135-2:process']) {
    assert.deepEqual(data.samples.root[key].map(r=>[r.history,r.redo,r.writes,r.events,r.runtime,r.correct]),points.map(n=>[0,0,0,0,0,n]));
  }
  for(const tag of data.versions.slice(0,-2)) {
    assert.deepEqual(Object.values(data.results[tag]).filter(x=>x==='FAIL').length,31);
    for(const key of data.primary) assert.equal(data.results[tag][key],'FAIL',key);
  }
});
