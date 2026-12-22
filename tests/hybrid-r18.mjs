import {copy,monitor,points,quiet} from './gates-r9.mjs';
import {switched,binding} from './network-r17.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
const result=(rows,test)=>({verdict:rows.every((r,i)=>test(r,points[i]))?'PASS':'FAIL',rows});
const unchanged=row=>Object.entries(quiet).every(([key,value])=>row[key]==null||row[key]===value);

export const numeric = {
  hybrid:['port hybrid pvid vlan','pvid'],
  trunk:['port trunk pvid vlan','pvid'],
  access:['port default vlan','vlan'],
  dot1q:['dot1q termination vid','dot1q']
};

export function legacyPort(lab,type){
  lab.loadTemplate('empty');
  const router=type==='dot1q';
  const start=lab.addDevice(router?'router':'switch',null,{running:true});
  const port=router?'interface GE0/0/0.10':'interface GE0/0/1';
  const [cmd,field]=numeric[type];
  lab.startSimulation();
  lab.cli(start,'sys','vlan batch 10 20',port,...(router?[]:['port link-type '+type]),cmd+' 10');
  const data=copy(lab.serialize());
  const read=node=>node.interfaces.find(p=>p.name===port.slice(10));
  const target=read(data.nodes[0]);
  if(String(target?.[field])!=='10') return null;
  target[field]=10;
  lab.hydrate(data);
  lab.startSimulation();
  const node=lab.getNode(start.id);
  lab.cli(node,'sys',port);
  return {node,iface:read(node),field,cmd,port};
}
function resend(lab,type) {
  const ready=legacyPort(lab,type);
  if(!ready||ready.iface[ready.field]!==10) return pre('未恢复旧 v2 数字 VLAN 字段');
  const {iface,field,cmd,node}=ready;
  const text=lab.buildConfig(node);
  let preserved=0;
  const rows=monitor(lab,()=>{
    lab.runCommand(cmd+' 10');
    preserved+=Number(iface[field]===10 && text===lab.buildConfig(node));
  },()=>({preserved}));
  return result(rows,(r,n)=>r.preserved===n&&unchanged(r));
}

export function shared(lab) {
  lab.loadTemplate('empty');
  const [a,b,server,sw]=['pc','pc','server','switch'].map(type=>lab.addDevice(type));
  const commands=['sys','vlan batch 10 20 100'];
  for(const [i,node] of [a,b,server].entries()) {
    Object.assign(node.interfaces[0],{ip:'192.168.8.'+(i+2),mask:'24'});
    lab.addLink(node.id,sw.id);
    commands.push('interface GigabitEthernet 0/0/'+(i+1),'port link-type hybrid',
      'port hybrid pvid vlan '+[10,20,100][i],'undo port hybrid vlan 1',
      'port hybrid untagged vlan '+['10 100','20 100','10 20 100'][i],'quit');
  }
  server.services.http.enabled=true;
  lab.startSimulation();
  lab.cli(sw,...commands);
  return {a,b,server,sw,commands};
}

function hybrid(lab) {
  const {a,b,server,sw}=shared(lab);
  const http=node=>lab.simulateHttpRequest(node,server.interfaces[0].ip,80,'/').includes('200 OK');
  const ping=(x,y)=>lab.runPing(x.id,y.id).result==='Success';
  let reached=0,isolated=0,configured=0;
  const rows=monitor(lab,()=>{
    configured+=Number([10,20,100].every((v,i)=>String(sw.interfaces[i].pvid)===String(v)
      && sw.interfaces[i].linkType==='hybrid' && sw.interfaces[i].hybridUntagged.join()===['10,100','20,100','10,20,100'][i]));
    reached+=Number(http(a)&&http(b));
    isolated+=Number(!ping(a,b)&&!ping(b,a));
  },()=>({configured,reached,isolated}));
  return result(rows,(r,n)=>r.configured===n&&r.reached===n&&r.isolated===n);
}

export const macCases={
  '107-1':['vlan 20','mac-vlan mac-address 5489-9801-0001-'],
  '107-1:undo':['vlan 10','undo mac-vlan mac-address 5489-9801-0001 -'],
  '107-1:short':['vlan 20','mac-vlan mac-address 5489-9801-1'],
  '107-2':['vlan 20','mac-vlan mac-address 0100-5e00-0001'],
  '107-2:zero':['vlan 20','mac-vlan mac-address 0000-0000-0000'],
  '107-2:broadcast':['vlan 20','mac-vlan mac-address ffff-ffff-ffff']
};
function mac(lab,key) {
  const {client,first,server,other}=switched(lab);
  const service=node=>lab.simulateHttpRequest(client,node.interfaces[0].ip,80,'/').includes('200 OK');
  const control=key==='107:control', short=key==='107-1:short';
  if(!control && (!service(server)||service(other))) return pre('原始绑定未导向 VLAN 10');
  const [view,command]=macCases[key]||['vlan 10',binding];
  lab.cli(first,'sys',view);
  let configured=0,forwarded=0;
  const rows=monitor(lab,()=>{
    if(!control) lab.runCommand(command);
    configured+=Number(first.macVlans.length===1 && first.macVlans[0].mac==='5489-9801-0001' && first.macVlans[0].vlan===(short?'20':'10'));
    forwarded+=Number(service(server)===!short && service(other)===short);
  },()=>({configured,forwarded}));
  return result(rows,(r,n)=>r.configured===n&&r.forwarded===n);
}

// 每段由两台交换机并联至下一汇合点，菱形之间共用汇合交换机。
// 仅物理接线和初始 Trunk 成员按固定样本生成，故障、恢复走终端。
export function diamonds(lab,count){
  lab.loadTemplate('empty');
  const add=type=>lab.addDevice(type,null,{running:true});
  const client=add('pc'),entry=add('switch'),server=add('server');
  Object.assign(client.interfaces[0],{ip:'10.10.1.2',mask:'24'});
  Object.assign(server.interfaces[0],{ip:'10.10.1.3',mask:'24'});
  server.services.http.enabled=true;
  lab.addLink(client.id,entry.id);
  let last=entry;
  const stages=[];
  for(let i=0;i<count;i++) {
    const main=add('switch'), spare=add('switch'), exit=add('switch');
    for(const arm of [main,spare]) {
      lab.addLink(last.id,arm.id);
      lab.addLink(arm.id,exit.id);
    }
    stages.push({main,spare,exit});
    last=exit;
  }
  lab.addLink(last.id,server.id);
  for(const sw of lab.state.nodes.filter(n=>n.type==='switch')) {
    sw.protocols.VLAN=true;
    sw.vlans=['10','20'];
    for(const p of sw.interfaces) Object.assign(p,{linkType:'trunk',pvid:'1',trunkAllow:['1','10','20']});
  }
  for(const p of [entry.interfaces[0],last.interfaces[2]]) Object.assign(p,{linkType:'access',vlan:'10',pvid:'',trunkAllow:[]});
  lab.startSimulation();
  const ping=()=>lab.runPing(client.id,server.id);
  const change=(arm,command)=>{
    lab.cli(arm,'sys','interface GE0/0/1',command);
    lab.clock.tick(700);
  };
  return {client,entry,server,stages,ping,change};
}
function recover(lab) {
  const {stages:[{main,spare}],ping,change}=diamonds(lab,1);
  if(ping().result!=='Success') return pre('初始直达路径未建立');
  let switched=0,blocked=0,restored=0;
  const rows=monitor(lab,()=>{
    change(main,'shutdown');
    const alt=ping();
    switched+=Number(alt.result==='Success'&&alt.pathIds.includes(spare.id)&&!alt.pathIds.includes(main.id));
    change(spare,'shutdown');
    blocked+=Number(ping().result==='Failed');
    change(main,'undo shutdown');
    const direct=ping();
    restored+=Number(direct.result==='Success'&&direct.pathIds.includes(main.id)&&!direct.pathIds.includes(spare.id));
    change(spare,'undo shutdown');
  },()=>({switched,blocked,restored}));
  return result(rows,(r,n)=>r.switched===n&&r.blocked===n&&r.restored===n);
}

export const probes={
  '106:control':hybrid,
  '106-1':lab=>resend(lab,'hybrid'),
  ...Object.fromEntries(['trunk','access','dot1q'].map(type=>['106-1:'+type,lab=>resend(lab,type)])),
  '107:control':lab=>mac(lab,'107:control'),
  ...Object.fromEntries(Object.keys(macCases).map(key=>[key,lab=>mac(lab,key)])),
  '108:control':recover
};
