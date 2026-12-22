import { monitor, points } from './gates-r9.mjs';

const outcome=(rows,check)=>({rows,verdict:rows.every((row,i)=>check(row,points[i]))?'PASS':'FAIL'});
const blocked=reason=>({rows:null,verdict:'PRE',reason});

const info=(node,index,ip,mask='24')=>Object.assign(node.interfaces[index],{ip,mask});
export function trio(lab) {
  lab.loadTemplate('empty');
  const [a,b,c,sw]=['router','router','router','switch'].map(type=>lab.addDevice(type));
  for(const [i,node] of [a,b,c].entries()){
    info(node,0,'10.1.0.'+(i+1));
    lab.addLink(node.id,sw.id);
  }
  info(c,1,'192.168.9.1');
  lab.startSimulation();
  lab.cli(a,'sys','rip 1','network 10.0.0.0','return');
  lab.cli(b,'sys','rip 2','version 1','network 10.0.0.0','return');
  lab.cli(c,'sys','rip 3','version 2','network 10.0.0.0','network 192.168.9.0','return');
  return [a,b,c,sw];
}
function chain(lab,count=4){
  lab.loadTemplate('empty');
  const client=lab.addDevice('pc'), list=Array.from({length:count},()=>lab.addDevice('router')), target=lab.addDevice('pc');
  info(client,0,'192.168.1.10');
  client.gateway='192.168.1.1';
  info(target,0,'192.168.2.10');
  target.gateway='192.168.2.1';
  const path=[client,...list,target];
  for(let i=1;i<path.length;i++) lab.addLink(path[i-1].id,path[i].id);
  list.forEach((node,i)=>{
    info(node,0,i?'10.0.'+i+'.2':client.gateway);
    info(node,1,i===count-1?target.gateway:'10.0.'+(i+1)+'.1');
  });
  lab.startSimulation();
  return {client,list,target};
}
export function backbone(lab,areas=[0,1,0]){
 const {client,list,target}=chain(lab,areas.length+1);
 const zones=[areas[0],...areas,areas.at(-1)];
 for(const [i,node] of list.entries()){
  lab.cli(node,'sys','ospf 1','area '+zones[i],'network '+node.interfaces[0].ip+' 0.0.0.0',
    'area '+zones[i+1],'network '+node.interfaces[1].ip+' 0.0.0.0','return');
 }
 return {client,list,target};
}
export function deep(lab){
 const {client,list,target}=chain(lab,17);
 for(const [i,node] of list.entries()){
   lab.cli(node,'sys','rip 1','version 2','network 10.0.0.0',
     ...(i===0?['network 192.168.1.0']:i===16?['network 192.168.2.0']:[]),'return');
 }
 return {client,list,target};
}

export function pair(lab) {
  const [client,left,right,target]=lab.startLab('lab-static');
  for(const [i,node] of [left,right].entries()) {
    node.routes=[];
    lab.cli(node,'system-view','sysname R'+(i+1),'rip 1','version 2','network 10.0.0.0','network 192.168.'+(i+1)+'.0');
  }
  return {client,left,right,target};
}

const learned=(lab,node,prefix)=>lab.displayRoutingTableText(node).includes(prefix+'/24 RIP');
const silent='silent-interface GigabitEthernet 0/0/0';

function ripView(lab) {
  const {client,left,right,target}=pair(lab);
  lab.cli(left,'system-view','rip 1');
  let prompts=0,learnedBoth=0,delivered=0;
  const rows=monitor(lab,()=>{
    lab.runCommand('quit');
    lab.runCommand('rip 1');
    if(lab.document.getElementById('prompt').textContent==='[R1-rip-1]') prompts++;
    for(const c of ['version 2','network 10.0.0.0','network 192.168.1.0']) lab.runCommand(c);
    if(left.rip.version==='2'&&learned(lab,left,'192.168.2.0')&&learned(lab,right,'192.168.1.0')) learnedBoth++;
    if(lab.runPing(client.id,target.id).result==='Success') delivered++;
  },()=>({prompts,learnedBoth,delivered}));
  return outcome(rows,(r,n)=>r.prompts===n&&r.learnedBoth===n&&r.delivered===n);
}

function splitTokens(lab,mode) {
  const {left,right}=pair(lab);
  const has=()=>learned(lab,left,'192.168.2.0');
  if(!has()) return blocked('未配置静默前无邻居宣告');
  const undo=mode==='undo';
  if(undo) {
    lab.runCommand('silent-interface GE0/0/0');
    if(has()||!right.rip.silentInterfaces.length) return blocked('紧凑接口写法未静默');
  }
  const config=lab.buildConfig(right).replace(/(rip 1\r?\n)/,'$1 '+silent+'\n');
  let success=0;
  const rows=monitor(lab,()=>{
    if(mode==='text') lab.applyVrpConfig(right,config);
    else lab.runCommand((undo?'undo ':'')+silent);
    if(right.rip.silentInterfaces.length===(undo?0:1)&&has()===undo) success++;
  },()=>({success,silent:right.rip.silentInterfaces.length}));
  return outcome(rows,(r,n)=>r.success===n);
}

function alias(lab) {
  const {left,right}=pair(lab);
  right.rip.silentInterfaces=['GigabitEthernet0/0/0'];
  if(learned(lab,left,'192.168.2.0')) return blocked('原长名未生效');
  const rows=monitor(lab,()=>lab.runCommand('silent-interface g0/0/0'),
    ()=>({size:right.rip.silentInterfaces.length,first:right.rip.silentInterfaces[0],blocked:!learned(lab,left,'192.168.2.0')}));
  return outcome(rows,r=>r.size===1&&r.first==='GigabitEthernet0/0/0'&&r.blocked);
}

function horizon(lab) {
  const [relay,receiver]=trio(lab);
  if(!learned(lab,relay,'192.168.9.0')) return blocked('混合版本邻居没有收到 v2 宣告');
  let legit=0,leaks=0;
  const rows=monitor(lab,()=>{
    if(learned(lab,relay,'192.168.9.0')) legit++;
    if(learned(lab,receiver,'192.168.9.0')) leaks++;
  },()=>({legit,leaks}));
  return outcome(rows,(r,n)=>r.legit===n&&!r.leaks);
}

function limit(lab) {
  const {list}=deep(lab);
  if(!learned(lab,list[15],'192.168.2.0')) return blocked('直连邻居未学到路由');
  let fifteen=0,sixteen=0;
  const rows=monitor(lab,()=>{
    if(lab.displayRoutingTableText(list[1]).includes('192.168.2.0/24 RIP Pre 100 Cost 15 via 10.0.2.2')) fifteen++;
    if(learned(lab,list[0],'192.168.2.0')) sixteen++;
  },()=>({fifteen,sixteen}));
  return outcome(rows,(r,n)=>r.fifteen===n&&!r.sixteen);
}

function areas(lab,valid) {
  const {client,list,target}=backbone(lab,valid?[1,0,2]:[0,1,0]);
  if(!lab.displayRoutingTableText(list[0]).includes('10.0.2.0/24 OSPF')) return blocked('未形成相邻区域学习');
  let learnedRemote=0,passed=0;
  const rows=monitor(lab,()=>{
    if(lab.displayRoutingTableText(list[0]).includes('192.168.2.0/24 OSPF')) learnedRemote++;
    if(lab.runPing(client.id,target.id).result==='Success') passed++;
  },()=>({learnedRemote,passed}));
  return outcome(rows,(r,n)=>r.learnedRemote===(valid?n:0)&&r.passed===(valid?n:0));
}

export const probes={
  '109:control':ripView,
  '109-1':lab=>splitTokens(lab,'enable'),
  '109-1:undo':lab=>splitTokens(lab,'undo'),
  '109-1:text':lab=>splitTokens(lab,'text'),
  '109-2':alias,
  '110-1':horizon,
  '110:control':limit,
  '111-1':lab=>areas(lab,false),
  '111:control':lab=>areas(lab,true)
};
