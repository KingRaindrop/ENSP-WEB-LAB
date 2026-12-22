import {monitor,points} from './gates-r9.mjs';
import {backbone} from './routes-r18.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
function observe(lab,check) {
  let correct=0;
  const rows=monitor(lab,()=>{if(check())correct++;},()=>({correct}));
  return {rows,verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL'};
}
function display(lab,node,query) {
  lab.handleNodeClick(node.id);
  const out=lab.runCommand(query);
  return out?.outputs[0]?.text??lab.document.getElementById('terminal').children.at(-1)?.textContent??'';
}

export function campus(lab,peer=true) {
  const {client,list:[left,border,right],target}=backbone(lab,[1,2]);
  let core;
  if(peer) {
    core=lab.addDevice('router');
    lab.addLink(border.id,core.id);lab.startSimulation();
    lab.cli(core,'sys','int GE0/0/0','ip address 172.16.1.2 24','quit','ospf 5',
      'area 0','network 172.16.1.0 0.0.0.255','return');
  }
  lab.cli(border,'sys','int GE0/0/2','ip address 172.16.1.1 24','quit','ospf 1',
    'area 0','network 172.16.1.0 0.0.0.255','return');
  return {client,left,border,right,core,target};
}
function interArea(lab,peer,weighted=false) {
  const {client,left,border,target}=campus(lab,peer);
  if(weighted)lab.cli(border,'sys','int GE0/0/2','ospf cost 50','return');
  if(!lab.displayRoutingTableText(left).includes('172.16.1.0/24 OSPF'))return pre('左侧未学到骨干段');
  return observe(lab,()=>{
    const route=lab.displayRoutingTableText(left);
    const packet=lab.runPing(client.id,target.id);
    return route.includes('192.168.2.0/24 OSPF Pre 10 Cost 3 via 10.0.1.2')&&packet.result==='Success'&&packet.pathIds.length===5;
  });
}

export function pair(lab,{loop=true,manual=false,clash=false,prefix=24}={}) {
  const [client,left,right,target]=lab.startLab('lab-static');
  left.routes=[];right.routes=[];
  const selected=loop?'2.2.22.1':'192.168.2.1';
  const other=manual?'9.9.9.9':selected;
  const setup=loop?['int LoopBack1','ip address 2.2.9.1 '+prefix,'quit','int LoopBack2','ip address 2.2.22.1 '+prefix,'quit']:[];
  lab.cli(right,'sys',...setup,manual?'ospf 2 router-id '+other:'ospf 2','area 0','network 0.0.0.0 255.255.255.255','return');
  lab.cli(left,'sys',clash?'ospf 1 router-id '+other:'ospf 1','area 0','network 0.0.0.0 255.255.255.255','return');
  return {client,left,right,target,other};
}

function identity(lab,options) {
  const {right,other}=pair(lab,options);
  if(!right.protocols.OSPF||!right.ospf.process)return pre('右侧进程未启用');
  return observe(lab,()=>display(lab,right,'display ospf peer').includes('Router ID '+other+'\n'));
}

function duplicate(lab,options) {
  const {client,left,right,target,other}=pair(lab,{...options,clash:true});
  if(left.ospf.routerId!==other||!right.protocols.OSPF)return pre('未设置重号');
  return observe(lab,()=>{
    const peers=display(lab,left,'display ospf peer');
    const table=lab.displayRoutingTableText(left);
    return !peers.includes(' Full ')&&!table.includes('192.168.2.0/24 OSPF')&&lab.runPing(client.id,target.id).result==='Failed';
  });
}

function hostRoute(lab,prefix) {
  const {left,right}=pair(lab,{prefix});
  if(!right.interfaces.some(i=>i.ip==='2.2.22.1')||!lab.displayRoutingTableText(left).includes('192.168.2.0/24 OSPF'))return pre('LoopBack 或邻接缺失');
  return observe(lab,()=>{
    const table=lab.displayRoutingTableText(left);
    return table.includes('2.2.22.1/32 OSPF')&&!table.includes('2.2.22.0/24 OSPF')&&!table.includes('2.2.0.0/16 OSPF');
  });
}
export const probes={
  '126-1':lab=>interArea(lab,true),
  '126-1:weighted':lab=>interArea(lab,true,true),
  '126-1:stub':lab=>interArea(lab,false),
  '126:control':lab=>{
    const {client,list,target}=backbone(lab,[1,0,2]);
    return observe(lab,()=>lab.displayRoutingTableText(list[0]).includes('192.168.2.0/24 OSPF Pre 10 Cost 4')&&lab.runPing(client.id,target.id).result==='Success');
  },
  '127-1':lab=>identity(lab,{}),
  '127-1:physical':lab=>identity(lab,{loop:false}),
  '127-2':lab=>duplicate(lab,{}),
  '127-2:physical':lab=>duplicate(lab,{loop:false}),
  '127:control':lab=>identity(lab,{manual:true}),
  '127:conflict':lab=>duplicate(lab,{manual:true}),
  '128-1':lab=>hostRoute(lab,24),
  '128-1:short':lab=>hostRoute(lab,16),
  '128:control':lab=>hostRoute(lab,32)
};
