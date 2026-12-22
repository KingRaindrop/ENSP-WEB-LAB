import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {registry,summarize} from './ledger-r12.mjs';
import {probes as policy} from './policy-r22.mjs';
import {probes as handover} from './handover-r22.mjs';
import {points,quiet} from './gates-r9.mjs';

const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r22.samples.json',import.meta.url)));
const ledger=registry(155);
const keys=Object.keys({...policy,...handover});
test('QA146–155 | 三项首记的首败、基线与六类分轮统计',()=>{
  assert.equal(ledger.size,312);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,270);
  assert.deepEqual(keys.filter(key=>!key.includes(':')),data.primary);
  assert.deepEqual(data.primary,['152-1','153-1','154-1']);
  for(const key of data.primary){
    const entry=ledger.get('QA'+key);
    assert.equal(entry.first,data.earliest[key]);
    assert.equal(entry.baseline,'r21');assert.equal(entry.fixed,'r22');
    assert.equal(data.results.r21[key],'FAIL');
    assert.ok(entry.evidence.includes('AUDIT-v1.2.0-r22.md#'+entry.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,146,155));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.deepEqual(Object.values(data.rounds).reduce((s,row)=>s.map((n,i)=>n+Object.values(row)[i]),[0,0,0,0,0,0]),[3,3,0,0,0,0]);
  assert.equal(data.transfers,32);
});

test('QA146–155 | 先核对前提，再区分历史失败和回归',()=>{
  assert.deepEqual(data.points,points);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:21},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.deepEqual(data.samples.root,data.samples.cf);
  assert.deepEqual(data.regressions,{});
  assert.equal(keys.length,9);
  let valid=0;
  for(const key of keys) {
    assert.equal(data.ids[key],ledger.get('QA'+key.split(':')[0])?.id??null);
    let first=null,passed=false;
    for(const tag of data.versions) {
      const verdict=data.results[tag][key],rows=data.samples[tag][key];
      if(tag==='root'||tag==='cf')assert.equal(verdict,'PASS');
      if(verdict==='PRE'){
        assert.equal(rows,null);assert.ok(data.prerequisites[tag][key]);continue;
      }
      assert.ok(['FAIL','PASS'].includes(verdict));
      if(verdict==='FAIL'){first??=tag;assert.ok(!passed,key+' '+tag);}
      else passed=true;
      assert.equal(rows.length,6);valid++;
    }
    assert.equal(first,data.earliest[key]);
  }
  assert.equal(valid,210);assert.equal(data.trajectories,valid);
  assert.equal(data.earliest['153-1:broken'],'r3');
});

test('QA152–154 | 错误覆盖、旧状态和非法租约六点均有实际反例',()=>{
  assert.deepEqual(data.samples.r21['152-1'].map(r=>r.writes),points.map(()=>1));
  assert.deepEqual(data.samples.r21['154-1'].map(r=>r.assigned),points.map(()=>true));
  for(const key of keys)for(const [i,row] of data.samples.root[key].entries()){
    assert.equal(row.correct,points[i]);
    for(const [field,expected] of Object.entries(quiet)) {
      assert.equal(row[field],expected,key+' '+field);
    }
    if(key.startsWith('154-1'))assert.deepEqual([row.assigned,row.pools],[false,1]);
  }
});
