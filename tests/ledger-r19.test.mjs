import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as ports } from './switch-r19.mjs';
import { probes as routes } from './routes-r19.mjs';
import { probes as policy } from './policy-r19.mjs';
import { probes as operations, extensions } from './operations-r19.mjs';

const probes=Object.fromEntries(Object.entries({...ports,...routes,...policy,...operations})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r19.samples.json',import.meta.url)));
const ledger=registry(125);
const keys=Object.keys(probes);
test('QA116–125 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,283);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,246);
  for(const [key,old] of [['116-1','87-1'],['118-2','39-2'],['124-3','96-1'],['125-1','89-4']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r18');
    assert.equal(item.fixed,'r19');
    assert.equal(data.results.r18[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r19.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,116,125));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,18);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,17);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[14,17,0,4,1,0]);
});

test('QA116–125 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,61);
  assert.equal(data.trajectories,1281);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:18},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,21);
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

  const changed = data.primary.filter(key=>regressions[key]);
  assert.deepEqual(changed,['125-1']);
  assert.deepEqual(Object.keys(regressions).sort(),['125-1','125-1:short']);
  for(const transitions of Object.values(regressions)) assert.deepEqual(transitions,[['v1.1.2','r1']]);
});

test('QA116–125 | 查询扩展、转发控制和 ACL 入表分项单列',()=>{
  const controls=keys.filter(key=>data.ids[key]===null&&!extensions.includes(key));
  assert.equal(controls.length,11);
  assert.deepEqual(data.extensions,extensions);
  assert.equal(extensions.length,5);
  for(const tag of data.versions) {
    for(const key of controls) assert.equal(data.results[tag][key],'PASS',tag+'/'+key);
    const current=['root','cf'].includes(tag);
    for(const key of extensions) {
      assert.equal(data.results[tag][key],current?'PASS':'FAIL',tag+'/'+key);
      assert.equal(data.ids[key],null);
    }
    const accepted=current||['v1.1.2','r1','r2'].includes(tag);
    for(const [i,row] of data.samples[tag]['123-1'].entries()){
      assert.equal(row.rules,accepted?2:1);
      assert.equal(row.good,current?points[i]:0);
      assert.equal(row.control,points[i]);
    }
    assert.deepEqual(data.prerequisites[tag],{});
  }
  assert.equal(data.development.length,0);
});
