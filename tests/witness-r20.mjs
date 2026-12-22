// node tests/witness-r20.mjs
// 只核对 r19 尚未在常规业务中成功的格子。用例独立执行，不由目标清单生成操作。
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {observeSuccessfulCommands} from './command-coverage.mjs';

const baseline=new URL('../docs/COMMAND-COVERAGE-r19.samples.json',import.meta.url);
const {matrixOnlyByView}=JSON.parse(readFileSync(baseline,'utf8'));
const rows=Object.entries(matrixOnlyByView).flatMap(([view,ids])=>ids.map(id=>({id,view,bottom:0,popup:0})));
const byPair=new Map(rows.map(row=>[row.view+'/'+row.id,row]));
assert.equal(rows.length,176);
assert.equal(byPair.size,rows.length);
observeSuccessfulCommands((id,view,source)=>{
  if(source!=='bottom'&&source!=='popup')return;
  const row=byPair.get(view+'/'+id);
  if(row)row[source]++;
});

for(const suite of ['ospf','edge','branch','handoff'])await import('./'+suite+'-r20.test.mjs');

process.once('exit',code=>{
  if(code!==0)return;
  const dir=new URL('../tmp/qa20/',import.meta.url);
  mkdirSync(dir,{recursive:true});
  writeFileSync(new URL('witness.json',dir),JSON.stringify(rows,null,2)+'\n');
  for(const source of ['bottom','popup']){
    const missing=rows.filter(row=>!row[source]);
    console.log(source+' '+(rows.length-missing.length)+'/'+rows.length);
    if(missing.length){
      process.exitCode=1;
      console.error(source+' 缺失 '+missing.map(row=>row.view+'/'+row.id).join(', '));
    }
  }
});
