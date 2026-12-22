import {monitor,points} from './gates-r9.mjs';

function check(lab,step) {
  let correct=0;
  const rows=monitor(lab,()=>{ if(step()) correct++; },()=>({correct}));
  return {rows,verdict:rows.every((row,i)=>row.correct===points[i])?'PASS':'FAIL'};
}
const blocked=reason=>({verdict:'PRE',rows:null,reason});
function ip(n,i,address,mask='24'){Object.assign(n.interfaces[i],{ip:address,mask});}
export function subnets(lab,version='1',mask='25') {
  const [client,left,right,target]=lab.startLab('lab-static');
  left.routes=[];right.routes=[];
  ip(client,0,'10.1.1.10');
  ip(left,0,client.gateway='10.1.1.1');
  ip(left,1,'10.0.0.1');
  ip(right,0,'10.0.0.2');
  ip(right,1,target.gateway='10.1.2.1',mask);
  ip(target,0,'10.1.2.10',mask);
  for(const n of [left,right]) {
    lab.cli(n,'sys','rip 1',...(version?['version '+version]:[]),'network 10.0.0.0','return');
  }
  return {client,left,right,target};
}

function subnetLearning(lab,version,mask='25') {
  const {client,left,right,target}=subnets(lab,version,mask);
  const read=n=>lab.displayRoutingTableText(n);
  if(!read(right).includes('10.1.1.0/24 RIP')) return blocked('等长前缀未学习');
  const expect=version==='2'||mask==='24';
  return check(lab,()=>{
    const learned=read(left).includes('10.1.2.0/'+mask+' RIP');
    const ok=lab.runPing(client.id,target.id).result==='Success';
    return learned===expect&&ok===expect;
  });
}

// 两条可独立建邻的支路。两端 LAN 都在区域 1，低成本备用经骨干。
export function branch(lab,{primaryCost=20,backupArea=0}={}) {
  lab.loadTemplate('empty');
  const [client,left,right,upper,lower,target]=['pc','router','router','router','router','pc'].map(type=>lab.addDevice(type));
  for(const [a,b] of [[client,left],[target,right],[left,upper],[upper,right],[left,lower],[lower,right]]) lab.addLink(a.id,b.id);
  for(const [i,router] of [left,right].entries()) {
    const host=i?target:client;
    ip(router,0,host.gateway='192.168.'+(i+1)+'.1');
    ip(host,0,'192.168.'+(i+1)+'.10');
    ip(router,1,'10.1.'+(i+1)+'.1');
    ip(upper,i,'10.1.'+(i+1)+'.2');
    ip(router,2,'10.2.'+(i+1)+'.1');
    ip(lower,i,'10.2.'+(i+1)+'.2');
  }
  lab.startSimulation();
  for(const [i,router] of [left,right].entries()) {
    lab.cli(router,'sys','int g0/0/1','ospf cost '+primaryCost,'quit','ospf 1',
      'area 1','network 192.168.'+(i+1)+'.0 0.0.0.255','network 10.1.0.0 0.0.255.255',
      'area '+backupArea,'network 10.2.0.0 0.0.255.255','return');
  }
  lab.cli(upper,'sys','ospf 1','area 1','network 10.1.0.0 0.0.255.255','return');
  lab.cli(lower,'sys','ospf 1','area '+backupArea,'network 10.2.0.0 0.0.255.255','return');
  return {client,left,right,upper,lower,target};
}
const routes=(lab,n,proto='OSPF')=>lab.displayRoutingTableText(n).split('\n').filter(s=>s.includes('192.168.2.0/24 '+proto));

function areaPreference(lab,primaryCost,backupArea=0) {
  const {client,left,upper,target}=branch(lab,{primaryCost,backupArea});
  const read=()=>routes(lab,left);
  if(!read().length) return blocked('OSPF 未学到远端 LAN');
  return check(lab,()=>{
    const lines=read();
    const packet=lab.runPing(client.id,target.id);
    if(packet.result!=='Success') return false;
    if(backupArea===1) return lines.length===2&&lines.some(s=>s.includes('10.1.1.2'))&&lines.some(s=>s.includes('10.2.1.2'));
    return lines.length===1&&lines[0].includes('10.1.1.2')&&packet.pathIds.includes(upper.id);
  });
}

export function lossyLink(lab,proto,switched) {
  lab.loadTemplate('empty');
  const [client,left,right,target]=['pc','router','router','pc'].map(t=>lab.addDevice(t));
  lab.addLink(client.id,left.id);
  lab.addLink(target.id,right.id);
  if(switched) {
    const sw=lab.addDevice('switch');
    lab.addLink(left.id,sw.id);
    lab.addLink(sw.id,right.id);
  } else lab.addLink(left.id,right.id);
  const inter=lab.state.links.at(-1);
  lab.startSimulation();
  for(const [i,node] of [left,right].entries()) {
    const host=i?target:client;
    ip(host,0,'192.168.'+(i+1)+'.10');
    ip(node,0,host.gateway='192.168.'+(i+1)+'.1');
    ip(node,1,'10.0.0.'+(i+1));
    if(proto==='RIP') lab.cli(node,'sys','rip 1','version 2','network 10.0.0.0','network 192.168.'+(i+1)+'.0','return');
    else lab.cli(node,'sys','ospf 1','area 0','network 0.0.0.0 255.255.255.255','return');
  }
  return {client,left,right,target,inter};
}

function noUpdates(lab,proto,switched=false,loss=100) {
  const {left,right,inter}=lossyLink(lab,proto,switched);
  const learned=()=>[routes(lab,left,proto).length,Number(lab.displayRoutingTableText(right).includes('192.168.1.0/24 '+proto))];
  if(!learned().every(x=>x===1)) return blocked('无丢包时未双向学习');
  inter.loss=loss;
  return check(lab,()=>learned().every(x=>x===(loss===100?0:1)));
}

export const probes={
  '119-1':lab=>subnetLearning(lab,'1'),
  '119-1:default':lab=>subnetLearning(lab,''),
  '119:control':lab=>subnetLearning(lab,'2'),
  '119:fixed':lab=>subnetLearning(lab,'1','24'),
  '120-1':lab=>areaPreference(lab,20),
  '120-1:equal':lab=>areaPreference(lab,1),
  '120:control':lab=>areaPreference(lab,1,1),
  '121-1':lab=>noUpdates(lab,'OSPF'),
  '121-1:switched':lab=>noUpdates(lab,'OSPF',true),
  '121-1:rip':lab=>noUpdates(lab,'RIP'),
  '121-1:ripswitch':lab=>noUpdates(lab,'RIP',true),
  '121:control':lab=>noUpdates(lab,'OSPF',true,50),
  '121:partial':lab=>noUpdates(lab,'RIP',true,50)
};
