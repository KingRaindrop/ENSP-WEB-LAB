import {monitor,points,quiet} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
function measure(lab,action,readonly=false) {
  let correct=0;
  const rows=monitor(lab,()=>{correct+=Number(action())},()=>({correct}));
  const good=rows.every((r,i)=>r.correct===points[i]&&(!readonly||Object.entries(quiet).every(([k,v])=>r[k]==null||r[k]===v)));
  return {verdict:good?'PASS':'FAIL',rows};
}

export function bridge(lab) {
  lab.loadTemplate('empty');
  const [client,edge,access,server]=['pc','switch','switch','server'].map(type=>lab.addDevice(type));
  for(const [a,b] of [[client,edge],[edge,access],[access,server]])lab.addLink(a.id,b.id);
  Object.assign(client.interfaces[0],{ip:'192.168.5.2',mask:'24'});
  Object.assign(server.interfaces[0],{ip:'192.168.5.3',mask:'24'});
  server.services.http.enabled=true;
  lab.startSimulation();
  for(const sw of [edge,access])lab.cli(sw,'sys','vlan batch 10 20','int g0/0/1','port link-type access',
    'port default vlan 10','int g0/0/2','port link-type access','port default vlan 10','return');
  const ping=(a=client,b=server)=>lab.runPing(a.id,b.id).result==='Success';
  return {client,edge,access,server,ping};
}

function tagged(lab,token) {
  const {client,edge,access,server,ping}=bridge(lab);
  if(!ping()||access.interfaces[0].vlan!=='10')return pre('Access 10 基线失败');
  lab.cli(edge,'sys','int g0/0/2','port link-type hybrid','port hybrid pvid vlan 10','port hybrid tagged vlan 10');
  const port=edge.interfaces[1];
  if(port.pvid!=='10'||!port.hybridTagged.includes('10'))return pre('未配置 Hybrid 标签');
  if(token) {
    const accepts=lab.EnspLab?.Engine?.L2?.portAcceptsSampleFrame||lab.portAcceptsSampleFrame;
    if(!accepts)return pre('无链路采样入口');
    const receive=vlan=>accepts(access,access.interfaces[0],{tagged:true,vlan},edge,port);
    return measure(lab,()=>receive(token)&&!receive('11-20')&&!receive('11'),true);
  }
  return measure(lab,()=>ping()&&ping(server,client));
}

function control(lab) {
  const {edge,ping}=bridge(lab);
  if(!ping())return pre('Access 10 基线失败');
  lab.cli(edge,'sys','int g0/0/2');
  return measure(lab,()=>{
    lab.runCommand('port default vlan 20');
    lab.clock.tick(700);
    const denied=!ping();
    lab.runCommand('port default vlan 10');
    return denied&&ping();
  });
}

export function campus(lab) {
  lab.loadTemplate('empty');
  const [client,gateway,router,server]=['pc','l3switch','router','server'].map(type=>lab.addDevice(type));
  for(const [a,b] of [[client,gateway],[gateway,router],[router,server]])lab.addLink(a.id,b.id);
  Object.assign(client.interfaces[0],{ip:'192.168.1.10',mask:'24'});
  client.gateway='192.168.1.1';
  Object.assign(server.interfaces[0],{ip:'192.168.2.10',mask:'24'});
  server.gateway='192.168.2.1';
  server.services.http.enabled=true;
  lab.startSimulation();
  lab.cli(router,'sys','int g0/0/0','ip address 10.0.0.2 24','int g0/0/1','ip address 192.168.2.1 24',
    'ip route-static 192.168.1.0 24 10.0.0.1','quit','ospf 1','area 0','network 10.0.0.0 0.0.0.255',
    'network 192.168.2.0 0.0.0.255','rip 1','version 2','network 10.0.0.0','network 192.168.2.0','return');
  lab.cli(gateway,'sys','vlan 10','int g1/0/1','port link-type access','port default vlan 10',
    'int vlanif 10','ip address 192.168.1.1 24','vlan 20','int g1/0/2','port link-type access','port default vlan 20','int vlanif 20','ip address 10.0.0.1 24','return');
  const ping=()=>lab.runPing(client.id,server.id).result==='Success';
  const http=()=>lab.simulateHttpRequest(client,'192.168.2.10',80,'/').includes('200 OK');
  return {client,gateway,router,server,ping,http};
}

function gatewayControl(lab) {
  const {gateway,ping}=campus(lab);
  lab.cli(gateway,'sys','ip route-static 192.168.2.0 24 10.0.0.2','int vlanif 10');
  if(!ping())return pre('跨 VLAN 静态路由前提失败');
  return measure(lab,()=>{
    lab.runCommand('shutdown');
    lab.clock.tick(700);
    const lost=!ping();
    lab.runCommand('undo shutdown');
    return lost&&ping();
  });
}

function acl(lab,id,all=false) {
  lab.loadTemplate('empty');
  const sw=lab.addDevice('l3switch');
  lab.startSimulation();
  lab.cli(sw,'sys','acl number '+id,'rule 5 permit source 10.0.0.0 0.0.0.255');
  if(sw.acls?.[id]?.rules?.[0]?.source!=='10.0.0.0')return pre('未配置指定 ACL');
  const display=lab.EnspLab?.Engine?.Policy?.displayAclText||lab.displayAclText;
  if(!display)return pre('无 ACL 回显入口');
  return measure(lab,()=>{
    const text=display(sw,all?'':id);
    return text.startsWith((Number(id)<3000?'Basic':'Advanced')+' ACL '+id+'\n')&&text.includes('source 10.0.0.0');
  },true);
}

export const probes={
  '129-1':lab=>tagged(lab),
  '129-1:range':lab=>tagged(lab,'5-10'),
  '129-1:all':lab=>tagged(lab,'*'),
  '129:control':control,
  '130:control':gatewayControl,
  '131-1':lab=>acl(lab,'2000'),
  '131-1:all':lab=>acl(lab,'2999',true),
  '131:control':lab=>acl(lab,'3000')
};
