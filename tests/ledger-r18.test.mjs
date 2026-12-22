import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { points } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as hybrid } from './hybrid-r18.mjs';
import { probes as routes } from './routes-r18.mjs';
import { probes as trace } from './trace-r18.mjs';
import { probes as campus } from './campus-r18.mjs';

const probes=Object.fromEntries(Object.entries({...hybrid,...routes,...trace,...campus})
  .sort(([a],[b])=>parseInt(a,10)-parseInt(b,10)));
const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r18.samples.json',import.meta.url)));
const ledger=registry(115);
const keys=Object.keys(probes);
test('QA106–115 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,265);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,232);
  for(const [key,old] of [['106-1','81-5'],['115-1','89-4']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r17');
    assert.equal(item.fixed,'r18');
    assert.equal(data.results.r17[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r18.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,106,115));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,14);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,12);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[12,12,0,2,2,0]);
});

test('QA106–115 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,47);
  assert.equal(data.trajectories,940);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:17},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,20);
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
  assert.deepEqual(changed,['109-1','115-1']);
  assert.deepEqual(Object.keys(regressions).sort(),['109-1','109-1:text','109-1:undo','115-1','115-1:short']);
  for(const transitions of Object.values(regressions)) assert.deepEqual(transitions,[['v1.1.2','r1']]);
});

test('QA106–115 | 四类基础实验和多跳对照单列，已通过的控制场景不占 BUG 编号',()=>{
  const controls=keys.filter(key=>data.ids[key]===null);
  assert.equal(controls.length,12);
  for(const key of ['106:control','107:control','108:control','109:control','110:control','111:control','112:control','112:popup','112:pc','112:client','113:control','115:control']) {
    assert.ok(controls.includes(key),key);
    for(const tag of data.versions) assert.equal(data.results[tag][key],'PASS',tag+'/'+key);
  }
  assert.equal(data.development.length,0);
});
