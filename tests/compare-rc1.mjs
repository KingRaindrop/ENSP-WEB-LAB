// node tests/compare-rc1.mjs [--evidence]    另用 compare-r22.mjs --check-rc1 从包内重跑原业务。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLab} from './lab.mjs';
import {readFrozenAssets} from './release-assets.mjs';
import {ALL_TEMPLATES} from './fixtures.mjs';
import {copy,points} from './gates-r9.mjs';
import {registry,summarize} from './ledger-r12.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const baseline=await readFrozenAssets('r22');
const scripts=Array.from(baseline('index.html').matchAll(/<script src="\.\/(.*?)"/g),m=>m[1]);
assert.equal(scripts.length,31);
for (const file of ['index.html',...scripts,'styles-improvements.css','styles.css','sample-topology.txt',
  ...['vrp-r18','failover-r19','ospf-r20','abr-r21','handover-r22'].map(x=>'examples/'+x+'.json')]) {
  const old=baseline(file);
  if (file==='styles.css') { assert.notEqual(old,read(file)); continue; }
  const expected=file==='src/core/constants.js'?old.replace('VERSION: "1.2.0"','VERSION: "1.2.0-rc.1"')
    :file==='app.js'?old.replace('EnspLab.Constants.VERSION}',String.raw`EnspLab.Constants.VERSION.replace(/-rc\.(\d+)$/, " RC$1")}`)
    :old;
  assert.equal(read(file)===expected,true,file+' 出现范围外变更');
}
for(const name of ['cf_ver/package.json','cf_ver/package-lock.json']){
  assert.equal(JSON.parse(read(name)).version,'1.2.0-rc.1');
}
let transfers=0;
for(const cloud of [false,true]){
  const reference=createLab({readAsset:baseline}), current=createLab({cloud});
  assert.equal(current.EnspLab.Constants.VERSION,'1.2.0-rc.1');
  for (const template of ALL_TEMPLATES) for (const [from,to] of [[current,reference],[reference,current]]) {
    from.startLab(template);
    const before=copy(from.serialize());
    const imported=to.parseImportedTopology(JSON.stringify(before),'transfer.json');
    assert.equal(imported.mode,'native');
    assert.ok(to.hydrate(imported.data));
    assert.equal(to.state.running,false);
    to.startSimulation();
    const after=copy(to.serialize());
    for (const key of ['project','stage','nodes','links','annotations']) assert.deepEqual(after[key],before[key],template+'/'+key);
    transfers++;
  }
}
assert.equal(transfers,32);
const table=registry(156);
assert.equal(table.size,313);
assert.equal(new Set([...table.values()].map(x=>x.id)).size,271);
assert.equal(table.get('QA156-1').id,'BUG-UI-111');
const counts=summarize(table,{},[],156,156)[156];
assert.deepEqual(counts,{newlyIdentified:1,inherited:1,repeat:0,symptom:0,regression:0,development:0});
console.log('PASS r22 范围、双入口、双向 v2 回读',transfers,'台账',table.size);
if(process.argv.includes('--evidence')){
  const doc=JSON.parse(read('docs/RELEASE-v1.2.0-RC1.samples.json'));
  assert.deepEqual(doc.counts,counts);
  assert.deepEqual(doc.points,points);
  const results=doc.samples;
  for (const engine of ['chrome','edge']) {
    const history=results['desktop-history-'+engine];
    assert.equal(Object.keys(history).length,25);
    for(const [tag,record] of Object.entries(history)){
      assert.equal(record.rows.length,19);
      assert.deepEqual(record.repeats.map(r=>r.i),points);
      for(const {wide,narrow} of record.repeats){
        assert.equal(wide.beyond,0);
        assert.equal(narrow.beyond,['root','cf'].includes(tag)?0:117);
      }
    }
    for (const target of ['root','cf']) {
      const drive=results['drive-'+engine+'-'+target+'-http'];
      const directory=results['directory-'+engine+'-'+target];
      assert.equal(directory.untrusted,'SecurityError');
      for(const rows of [drive.desktop.noops,drive.bottom.same,drive.popup.same,directory.unchanged]){
        assert.deepEqual(rows.map(r=>r.i),points);
        const flat=rows.map(({i,...values})=>values);
        for(const item of flat) assert.deepEqual(item,flat[0]);
      }
      for(const mode of ['file','http']){
        const item=results[['safety',engine,target,mode].join('-')];
        assert.ok(item.resume.editSaved&&item.resume.preDebounceLost);
        assert.deepEqual(item.resume.curve.map(r=>r.n),points);
        assert.ok(item.resume.curve.every(r=>r.stable&&r.delta.every(n=>!n)));
        assert.equal(item.recovery.length,8);
      }
    }
    const soak=results['soak-candidate-'+engine];
    assert.equal(soak.appVersion,'1.2.0-rc.1');
    assert.equal(soak.seconds,600);
    assert.equal(soak.samples.reduce((n,r)=>n+r.success,0),512);
  }
  assert.equal(Object.keys(results['firefox-history'].pages).length,23);
  const pages=Object.values(results['firefox-results'].pages);
  assert.equal(pages.length,4);
  assert.ok(pages.every(page=>page.layouts.length===14));
  for (const page of [...pages,...Object.values(results['zoom-results'])]) {
    assert.deepEqual(page.curve.map(row=>row[0]),points);
    assert.ok(page.curve.every(row=>row.slice(1).every(n=>n===0)));
  }
  assert.equal(Object.keys(results['zoom-results']).length,4);
  for (const page of Object.values(results['zoom-results'])) assert.deepEqual(page.states.map(r=>r.zoom),[1,1.25,1.5]);
  for (const engine of ['chrome','edge']){
    const replay=results['replay-'+engine];
    assert.equal(replay.sha256,doc.inconclusive[0].sha256);
    assert.deepEqual(replay.rows.map(r=>r.n),points);
    assert.ok(replay.rows.every(r=>r.pings[0]==='Success'));
    for(const mode of ['switches','burst']){
      const test=results['soak-'+mode+'-'+engine];
      const sizes=mode==='burst'?[...points,64,128]:points;
      assert.deepEqual(test.rows.map(r=>r.n),sizes);
      assert.equal(test.samples.length,sizes.at(-1));
      assert.ok(test.samples.every(r=>r.forward&&r.reverse));
    }
  }
  assert.equal(results['interop-results'].results.length,28);
  assert.deepEqual(results['interop-results'].totals,{devices:220,links:146,ports:734,pc:72,vrp:148});
  console.log('PASS RC1 六点样本、跨版本及分组核对');
}
