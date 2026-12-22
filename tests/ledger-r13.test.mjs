import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r13.mjs';
import { probes as config } from './config-r13.mjs';
import { probes as network } from './network-r13.mjs';
import { probes as transfer } from './transfer-r13.mjs';

const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r13.samples.json',import.meta.url)));
const ledger=registry(65);
const keys=Object.keys({...state,...network,...config,...transfer});

test('QA56–65 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,153);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,144);
  for(const [key,old] of [['56-1','49-1'],['59-1','36-2']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r12');
    assert.equal(item.fixed,'r13');
    assert.equal(data.results.r12[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r13.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,56,65));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.development.length,1);
  const [candidate]=data.development;
  assert.ok(![...ledger.values()].some(row=>row.id===candidate.id));
  assert.deepEqual(candidate.rows.map(row=>row.restored),points.map(()=>0));
  assert.ok(data.versions.every(tag=>data.results[tag][candidate.key]==='PASS'));
});

test('QA56–65 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(data.versions.length,15);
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
  for(const {key,field,before,after,fixed} of data.indicators) {
    const trace=tag=>data.samples[tag][key].map(row=>row[field]);
    assert.deepEqual(trace(before),trace('root'));
    assert.notDeepEqual(trace(before),trace(after));
    assert.deepEqual(trace(fixed),trace('root'));
    assert.equal(data.results[before][key],'FAIL');
    assert.equal(data.results[after][key],'FAIL');
  }
});
