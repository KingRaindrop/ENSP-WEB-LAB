import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r14.mjs';
import { probes as config } from './config-r14.mjs';
import { probes as network } from './network-r14.mjs';
import { probes as transfer } from './transfer-r14.mjs';

const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r14.samples.json',import.meta.url)));
const ledger=registry(75);
const keys=Object.keys({...state,...network,...config,...transfer});

test('QA66–75 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,178);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,165);
  for(const [key,old] of [['69-1','35-2'],['72-7','44-1'],['72-8','29-2'],['73-3','72-4']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r13');
    assert.equal(item.fixed,'r14');
    assert.equal(data.results.r13[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r14.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,66,75));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,25);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,22);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[21,25,0,4,0,3]);
});

test('QA72–74 | 三条候选反例与历史版本分开，数值 0 沿用原号',()=>{
  assert.equal(data.development.length,3);
  const [zero,range,graph]=data.development;
  assert.equal(zero.id,ledger.get('QA72-5').id);
  assert.deepEqual(zero.rows.map(row=>row.missing),points);
  assert.deepEqual(range.rows.map(row=>row.wrong),[1,1,2,4,8,16]);
  assert.ok(graph.rows.every((r,i)=>!r.single && !r.singleSpaced && !r.graph && !r.spaced && !r.directed && !r.both && r.bracket===points[i]));
  for(const item of [range,graph]) assert.ok(![...ledger.values()].some(row=>row.id===item.id));
  for(const {key} of data.development) assert.ok(data.versions.every(tag=>data.results[tag][key]==='PASS'));
  for(const [,,hash] of data.modules) assert.match(hash,/^[A-F0-9]{64}$/);
  assert.equal(data.modules.length,4);
});

test('QA66–75 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,55);
  assert.equal(data.trajectories,872);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:13},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,16);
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
