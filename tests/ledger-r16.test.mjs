import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as undo } from './undo-r16.mjs';
import { probes as display } from './display-r16.mjs';
import { probes as endpoint } from './endpoint-r16.mjs';
import { probes as depth } from './depth-r16.mjs';

const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r16.samples.json',import.meta.url)));
const ledger=registry(95);
const keys=Object.keys({...undo,...display,...endpoint,...depth});
test('QA86–95 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,230);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,206);
  for(const [key,old] of [['86-1','72-4'],['87-2','72-4'],['88-2','88-1'],['89-3','82-3'],['93-1','89-1'],['93-2','89-2']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r15');
    assert.equal(item.fixed,'r16');
    assert.equal(data.results.r15[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r16.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,86,95));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,24);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,21);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[18,23,0,6,1,2]);
});

test('QA86–95 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,67);
  assert.equal(data.trajectories,1199);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:15},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,18);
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
  assert.deepEqual(changed,['89-4']);
  for(const key of changed) assert.deepEqual(regressions[key],[['v1.1.2','r1']]);

  assert.equal(data.results['v1.1.2']['86-1:ospf'],'PRE');
  assert.equal(data.results['v1.1.2']['94-2'],'N/A');
});

test('QA89、93 | 两个候选问题，公开处理器两种症状使用同一个永久号',()=>{
  assert.deepEqual(data.development.map(item=>item.keys),[['89-4:legacy'],['89-1:handler','93-1:handler']]);
  for(const observation of data.development) {
    for(const key of observation.keys) {
      assert.equal(data.ids[key],observation.id);
      assert.equal(observation.samples[key].length,points.length);
      assert.notDeepEqual(observation.samples[key],data.samples.root[key]);
      for(const tag of data.versions) {
        if(tag==='v1.1.2'&&key.endsWith(':handler')) assert.equal(data.results[tag][key],'N/A');
        else assert.equal(data.results[tag][key],'PASS');
      }
    }
  }
});
