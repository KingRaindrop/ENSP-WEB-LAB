// 仅观测独立的常规实验。旧样例清单不参与测试操作的生成。
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {labPage} from './lab.mjs';
import {observeParameterEvidence} from './parameter-baseline-r21.mjs';
import {parameterCases} from './parameter-cases-r21.mjs';

const baseline=JSON.parse(readFileSync(new URL('../docs/COMMAND-COVERAGE-r21.samples.json',import.meta.url),'utf8'));
assert.deepEqual(parameterCases,baseline.parameterCases);
const rows=new Map();
const sources=['root.bottom','root.popup','cf.bottom','cf.popup'];
for(const {id,positive,negative} of baseline.literalR21) {
  for(const [kind,flags] of Object.entries({positive,negative})) flags.forEach((hit,index)=>{
    rows.set([id,kind,index].join('/'),{id,kind,index,hitR21:hit,hits:Object.fromEntries(sources.map(key=>[key,0]))});
  });
}
assert.equal(rows.size,417);
assert.equal([...rows.values()].filter(row=>!row.hitR21).length,268);
observeParameterEvidence((sandbox,source,id,kind,index)=>{
  const key=labPage(sandbox)+'.'+source;
  if(sources.includes(key))rows.get([id,kind,index].join('/')).hits[key]++;
});
for(const suite of ['core','campus','policy','handover'])await import('./'+suite+'-r22.test.mjs');

process.once('exit',code=>{
  if(code!==0)return;
  const dir=new URL('../tmp/qa22/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  const witnesses=[...rows.values()];
  writeFileSync(new URL('witness.json',dir),JSON.stringify(witnesses)+'\n');
  for(const source of sources){
    const missing=witnesses.filter(row=>!row.hits[source]);
    const gap=missing.filter(row=>!row.hitR21);
    console.log(source,'总计',417-missing.length,'/417，原缺口补齐',268-gap.length,'/268');
    if(missing.length) console.error('未覆盖',missing.map(row=>[row.id,row.kind,row.index].join('/')).join(', '));
    const short=witnesses.filter(row=>row.kind==='negative'&&row.hits[source]<32);
    if(short.length)console.error(source,'反例不足 32 次',short.length);
    if(missing.length||short.length)process.exitCode=1;
  }
});
