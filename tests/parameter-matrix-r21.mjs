// 显式运行，避免把按注册表检查的样本算进自然业务覆盖。
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {monitor,points,quiet} from './gates-r9.mjs';
import {readFrozenAssets} from './release-assets.mjs';
import {parameterCases} from './parameter-cases-r21.mjs';

const frozen=await readFrozenAssets('r20');
const registry=createLab({readAsset:frozen}).EnspLab.CLI.Registry;
const args=registry.COMMANDS.filter(c=>c.args.length||c.allowExtraArgs);
assert.equal(args.length,78);
assert.equal(parameterCases.length,args.length);
assert.deepEqual(parameterCases.map(c=>c.id).sort(),Array.from(args,c=>c.id).sort());
const fixed=registry.COMMANDS.filter(c=>!c.args.length&&!c.allowExtraArgs);
const prepareFixed={
  'interface.undo-ip-address':'ip address 192.0.2.1 24',
  'interface.undo-shutdown':'shutdown',
  'interface.undo-port-link-type':'port link-type trunk',
  'interface.undo-port-default-vlan':'port default vlan 100',
  'interface.undo-mac-vlan-enable':'mac-vlan enable',
  'interface.undo-dot1q-termination-vid':'dot1q termination vid 20',
  'interface.undo-arp-broadcast-enable':'arp broadcast enable',
  'interface.undo-ospf-enable':'ospf enable 10 area 0',
  'interface.undo-ospf-cost':'ospf cost 12',
  'interface.undo-dhcp-select-global':'dhcp select global',
  'interface.undo-traffic-filter-inbound':'traffic-filter inbound acl 3000',
  'interface.undo-traffic-filter-outbound':'traffic-filter outbound acl 3000',
  'rip.undo-version':'version 2','rip.undo-summary':'summary'
};
const fixedCases=Array.from(fixed,({id})=>{
  const setup=[];
  if(id.startsWith('interface.'))setup.push('acl 3000','int g0/0/2');
  if(id.startsWith('rip.'))setup.push('rip 1');
  if(prepareFixed[id])setup.push(prepareFixed[id]);
  return {id,ok:[''],bad:['extra'],setup};
});
assert.equal(fixedCases.length,45);
const smoke=process.argv.includes('--smoke');
const counts={};
function runCase(spec,tag,popup) {
  const {id,setup,ok,bad}=spec;
  const lab=createLab({cloud:tag==='cf',readAsset:tag==='r20'?frozen:undefined});
  const [,router]=lab.startLab('lab-static');
  const cli=terminal(lab,router.id,popup);
  for (const cmd of ['sys',...setup,'return'])cli.run(cmd);
  const dest=checkpoint(lab,router.id,popup);
  const entry=registry.COMMANDS.find(c=>c.id===id);
  const api=lab.EnspLab.CLI.Registry;
  let view;
  const execute=tail=>{
    const cmd=(entry.command+' '+tail).trim();
    const match=api.matchCommand(api.expandCliCommand(cmd),view);
    assert.ok(match.entry?.id===id&&!match.illegalView,[tag,id,cmd,view,match.entry?.id].join(' '));
    return dest.send(cmd);
  };
  // 视图定位与种子配置分开，避免第二次设置无编号规则或删除目标。
  const modes={interface:'int g0/0/2',vlan:'vlan 10',rip:'rip 1',acl:'acl 3000',pool:'ip pool HQ',
    ospf:id==='ospf.network'?'area 0':'ospf 1',aaa:'aaa',ui:'user-interface vty 0 4'};
  const scope=id.split('.')[0];
  const focus=()=>{
    view=dest.run('sys').nextView.mode;
    if(scope==='ospf'&&id==='ospf.network')dest.run('ospf 1');
    if(modes[scope])view=dest.run(id==='interface.dot1q-termination-vid'?'int g0/0/2.10':modes[scope]).nextView.mode;
  };
  focus();
  const okAt=Array(ok.length).fill(0),badAt=Array(bad.length).fill(0);
  const prepare=()=>({history:lab.state.history.length,redo:lab.state.redoHistory.length});
  const before=prepare();
  const failures=new Set();
  const measure=()=>{
    for(const [i,tail] of bad.entries()) {
      const r=execute(tail);
      if(!r.ok&&!r.stale&&!r.mutated&&!r.runtimeChanged&&!r.viewChanged&&!r.action&&(r.error||r.warning))badAt[i]++;
      else {
        failures.add('bad:'+i);
        if(r.viewChanged)focus();
      }
    }
  };
  const curve=monitor(lab,measure,()=>({rejected:badAt.reduce((a,b)=>a+b,0)}));
  const silent=curve.every(r=>Object.entries(quiet).every(([k,v])=>r[k]===v));
  if(silent){dest.stable();assert.deepEqual(prepare(),before);}
  if(!silent)failures.add('rejection-effects');
  // 早期版本若误接受非法输入，换一份干净工程复测正例，不让先前的写入掩盖正常调用。
  if(!silent) {
    const [,fresh]=lab.startLab('lab-static');
    const clean=terminal(lab,fresh.id,popup);
    for (const cmd of ['sys',...setup,'return'])clean.run(cmd);
    Object.assign(dest,clean);
  }
  for(const [i,tail] of ok.entries()){
    focus();
    const r=execute(tail);
    if(r.ok&&!r.stale&&!r.error)okAt[i]++;
    else failures.add('ok:'+i);
  }
  if(failures.size)console.error(tag,popup?'popup':'bottom',id,[...failures].join(' '));
  return {id,view,parameterized:args.includes(entry),positive:okAt,negative:badAt,failures:[...failures],curve};
}

for(const tag of smoke?['root']:['r20','root','cf']) {
  counts[tag]={};
  for(const source of smoke?['bottom']:['bottom','popup']){
    const rows=counts[tag][source]=[];
    for(const spec of [...parameterCases,...fixedCases]) {
      try{rows.push(runCase(spec,tag,source==='popup'));}
      catch(error){console.error(tag,source,spec.id,error.message.slice(0,115));process.exitCode=1;}
    }
    const sum=(k)=>rows.reduce((a,r)=>a+r[k].length,0);
    console.error(tag,source,'entries',rows.length,'positive',sum('positive'),'negative',sum('negative'),'fully passed',rows.filter(r=>!r.failures.length).length);
    if(tag!=='r20'&&rows.some(r=>r.failures.length))process.exitCode=1;
  }
}
if(!smoke&&!process.exitCode) {
  assert.deepEqual(counts.root,counts.cf);
  console.log(JSON.stringify({points,counts}));
}
