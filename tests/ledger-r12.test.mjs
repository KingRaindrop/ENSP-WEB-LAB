import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { registry } from './ledger-r12.mjs';

test('永久编号 | 45 轮历史条目均有来源，跨轮同根用同号，新发现和开发期反例分开', () => {
  const items=registry();
  const history=[...items.values()].filter(r=>r.round<=45);
  assert.equal(history.length,115);
  assert.equal(new Set(history.map(r=>r.id)).size,112);
  assert.equal(history.filter(r=>r.first==='未知').length,35);
  for (const [key,record] of items) {
    if(record.round>45) continue;
    const [,name,index]=record.evidence.match(/\(\.\/(AUDIT-v[^#]+\.md)#L(\d+)\)/) || [];
    assert.ok(name,key);
    const source=readFileSync(new URL('../docs/'+name,import.meta.url),'utf8').split(/\r?\n/)[Number(index)-1];
    assert.ok(source?.startsWith('| '),`${key}: 证据行 ${name}:${index}`);
  }
  for(const [newer,older] of [['QA46-1','QA31-3'],['QA47-1','QA02-5'],['QA48-3','QA45-1'],['QA55-1','QA36-2']]) {
    assert.equal(items.get(newer).id,items.get(older).id);
  }
  assert.ok(![...items.values()].some(item=>['BUG-OSPF-102','BUG-UI-101'].includes(item.id)));
  assert.equal(items.size,132);
  assert.equal(new Set([...items.values()].map(r=>r.id)).size,125);
});

test('永久编号 | 近三批首败和直接对照与机读结果一致，一份报告不是一个新根因', () => {
  const items=registry();
  for(const tag of ['r9','r10','r11']) {
    const old=JSON.parse(readFileSync(new URL(`../docs/AUDIT-v1.2.0-${tag}.samples.json`,import.meta.url)));
    for(const [key,first] of Object.entries(old.earliest)) {
      const item=items.get('QA'+key);
      assert.equal(item.first,first,key);
      assert.equal(item.fixed,tag,key);
      assert.equal(old.results[item.baseline][key],'FAIL',key);
      assert.equal(old.results.root[key],'PASS',key);
      assert.equal(old.results.cf[key],'PASS',key);
    }
  }
});
