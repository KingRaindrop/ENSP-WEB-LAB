import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { portRoundTrip } from './legacy-r15.mjs';
import { points, quiet, valuesAt } from './gates-r9.mjs';
import { registry, summarize } from './ledger-r12.mjs';
import { probes as state } from './state-r15.mjs';
import { probes as config } from './config-r15.mjs';
import { probes as network } from './network-r15.mjs';
import { probes as transfer } from './transfer-r15.mjs';

const data=JSON.parse(readFileSync(new URL('../docs/AUDIT-v1.2.0-r15.samples.json',import.meta.url)));
const ledger=registry(85);
const keys=Object.keys({...state,...network,...config,...transfer,'85-2:legacy':portRoundTrip});

test('QA76–85 | 永久号只分配一次，首败、直接对照、同根和六类统计可核回实测',()=>{
  assert.equal(ledger.size,206);
  assert.equal(new Set([...ledger.values()].map(item=>item.id)).size,188);
  for(const [key,old] of [['81-4','60-4'],['82-1','60-3'],['82-2','60-2'],['85-1','60-1'],['85-2','05-3']]) assert.equal(ledger.get('QA'+key).id,ledger.get('QA'+old).id);
  assert.deepEqual(data.primary,keys.filter(key=>!key.includes(':')));
  for (const key of data.primary) {
    const item=ledger.get('QA'+key);
    assert.equal(item.first,data.earliest[key]);
    assert.equal(item.baseline,'r14');
    assert.equal(item.fixed,'r15');
    assert.equal(data.results.r14[key],'FAIL');
    assert.ok(item.evidence.includes('AUDIT-v1.2.0-r15.md#'+item.round));
  }
  assert.deepEqual(data.rounds,summarize(ledger,data.regressions,data.development,76,85));
  assert.equal(Object.keys(data.rounds).length,10);
  assert.equal(data.primary.length,28);
  assert.equal(data.primary.filter(key=>data.earliest[key]==='v1.1.2').length,20);
  assert.equal(data.transfers,32);
  assert.deepEqual(Object.keys(data.rounds).map(n=>Object.values(data.rounds[n])).reduce(
    (a,row)=>a.map((value,i)=>value+row[i]),[0,0,0,0,0,0]),[23,25,0,5,3,3]);
});

test('QA76–85 | 逐项复核六点、缺失前提与先过后败，单项退化和整组回归分开',()=>{
  assert.deepEqual(data.points,points);
  assert.equal(keys.length,65);
  assert.equal(data.trajectories,1097);
  assert.deepEqual(data.versions,['v1.1.2',...Array.from({length:14},(_,i)=>'r'+(i+1)),'root','cf']);
  assert.equal(data.versions.length,17);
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
  assert.deepEqual(changed,['77-2','84-1','85-5']);
  for(const key of changed) assert.deepEqual(regressions[key],[['v1.1.2','r1']]);
  assert.equal(data.results['v1.1.2']['77-2:reverse'],'FAIL');
  assert.equal(data.results.r1['77-2:reverse'],'PASS');
});

test('QA81、84、85 | 开发反例沿用原号，逐项复核此前正确、候选失败、交付恢复',()=>{
  const [members,xml,port]=data.development;
  assert.deepEqual(data.development.map(item=>item.keys),[
    ['81-3:legacy','81-3:legacyTag','81-3:legacyUntag'],['84-1:metadata'],['85-2:legacy']
  ]);
  for (const item of data.development) for(const key of item.keys) {
    assert.equal(data.ids[key],item.id);
    assert.equal(data.earliest[key],null);
    for(const tag of data.versions) {
      const missing=key==='85-2:legacy' && tag==='v1.1.2';
      assert.equal(data.results[tag][key],missing?'N/A':'PASS',tag+'/'+key);
    }
  }
  for(const key of members.keys) {
    assert.ok(members.samples[key].every((r,i)=>r.admitted===0 && r.accepted===points[i]));
    assert.ok(data.samples.r14[key].every((r,i)=>!r.before && r.admitted===points[i]));
    assert.ok(data.samples.root[key].every((r,i)=>r.before && r.retained && !r.writes && r.admitted===points[i]));
  }
  assert.ok(xml.samples['84-1:metadata'].every((r,i)=>!r.interface && !r.graphics && r.flat===points[i]));
  assert.ok(port.samples['85-2:legacy'].every((r,i)=>r.incompatible===8*points[i] && r.valid===8*points[i]));
  assert.equal(data.modules.length,7);
  for(const [,,hash] of data.modules) assert.match(hash,/^[A-F0-9]{64}$/);
});

for(const cloud of [false,true]) {
  test('QA85 '+(cloud?'CF':'根版')+' | 旧存档端口在迁移前校验，缺省可保存，拒绝时原工作区完整',()=>{
    const lab=createLab({cloud});
    const {rows,verdict}=portRoundTrip(lab);
    assert.equal(verdict,'PASS');
    assert.deepEqual(rows,valuesAt(n=>({...quiet,accepted:0,incompatible:0,valid:n*8,kept:true})));
    for (const version of [undefined,0,1,'2',2]) {
      const project={version,nodes:[{id:'n1',type:'server',interfaces:[],services:{http:{port:null},ftp:{}}}]};
      const node=lab.prepareProjectCandidate(project).nodes[0];
      assert.deepEqual([node.services.http.port,node.services.ftp.port],[80,21]);
      const xml=lab.parsePcXml(lab.buildPcXml(node));
      assert.deepEqual([xml.services.http.port,xml.services.ftp.port],[80,21]);
      assert.equal(project.nodes[0].services.http.port,null);
    }
  });
}
