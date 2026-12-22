import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as params } from './params-r17.mjs';
import { probes as policy } from './policy-r17.mjs';
import { probes as workflow } from './workflow-r17.mjs';
import { probes as network } from './network-r17.mjs';

const probes=Object.fromEntries(Object.entries({...params,...policy,...workflow,...network})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r17.samples.json',import.meta.url)));
const ledger=registry(105);
const keys=Object.keys(probes);
test('QA96–105 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,251);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,220);
  for(const [key,old] of [['98-2','72-4'],['99-1','21-1'],['99-3','04-4'],['101-2','72-4'],['101-3','73-1'],['102-2','72-4'],['103-1','43-1']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r16');
    assert.equal(item.fixed,'r17');
    assert.equal(data.results.r16[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r17.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,96,105));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,21);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,20);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[14,20,0,7,1,1]);
});

test('QA96–105 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,60);
  assert.equal(data.trajectories,1139);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:16},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,19);
  let trajectories=0;
  const regressions={};
  for(const key of keys) {
    assert.equal(data.ids[key],ledger.get('QA'+key.split(':')[0]).id);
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

  const changed = data.primary.filter(key=>regressions[key]);
  assert.deepEqual(changed,['99-4']);
  assert.deepEqual(regressions,{'99-4':[['r2','r3']]});
  assert.equal(data.results['v1.1.2']['98-2:area'],'PRE');
  assert.equal(data.earliest['98-2:area'],'r1');
});

test('QA99 | 旧 v2 规则的两条触发路径共用永久号，开发期反例单列',()=>{
  assert.deepEqual(data.development.map(item=>item.keys),[['99-4:legacy']]);
  const [candidate]=data.development;
  const [key]=candidate.keys;
  assert.equal(data.ids[key],candidate.id);
  assert.equal(candidate.id,data.ids['99-4']);
  assert.equal(candidate.samples[key].length,points.length);
  assert.notDeepEqual(candidate.samples[key],data.samples.root[key]);
  for (const tag of data.versions) assert.equal(data.results[tag][key],'PASS');
});
