import { copy, monitor, points } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';

const pre = reason => ({ verdict:'PRE', reason, rows:null });
const verdict = rows => ({ verdict:rows.every((r,i)=>r.good===points[i]&&r.control===points[i])?'PASS':'FAIL', rows });

export function roam(lab) {
  lab.loadTemplate('empty');
  const pc=lab.addDevice('pc',null,{model:'Laptop',running:true});
  const [router,sw,ap]=['router','switch','ap'].map(type=>lab.addDevice(type,null,{running:true}));
  lab.addLink(pc.id,sw.id);
  lab.addLink(pc.id,ap.id,{aPort:'WLAN0',bPort:'WLAN-Radio0',cable:'Wireless'});
  lab.addLink(ap.id,sw.id,{aPort:'GE0/0/0',bPort:'GE0/0/2'});
  lab.addLink(router.id,sw.id);
  lab.cli(router,'sys','dhcp enable','ip pool LAN','network 192.168.7.0 mask 30','quit',
    'int g0/0/0','ip address 192.168.7.1 30','dhcp select global','return');
  lab.startSimulation();
  return {pc,router,sw,ap};
}

function transition(lab,mode) {
  const {pc,router}=roam(lab);
  const [wire,wifi]=pc.interfaces;
  const leased='192.168.7.2';
  const active=mode==='reverse'?wifi:wire, standby=active===wire?wifi:wire;
  standby.status='down';
  if(lab.requestDhcpLease(pc).ip!==leased || active.ip!==leased || lab.runPing(pc.id,router.id).result!=='Success') return pre('首口无法取得唯一地址或网关不可达');
  if(mode!=='control') {
    active.status='down';
    standby.status='up';
  }
  const expected=mode==='control'?active:standby;
  const ui=['command','button'].includes(mode)?endpointWindow(lab,pc):null;
  const button=ui?.field('[data-dhcp-pc]');
  if(mode==='button'&&!button.listenerCount('click')) return {verdict:'N/A',reason:'旧版本没有 DHCP 按钮',rows:null};
  let good=0,control=0;
  const rows=monitor(lab,()=>{
    if(mode==='command') lab.runEndpointCommand(ui.win,pc,'ipconfig /renew');
    else if(mode==='button') button.click();
    else lab.requestDhcpLease(pc);
    good+=Number(expected.ip===leased && pc.dhcpLease?.ifaceName===expected.name &&
      lab.runPing(pc.id,router.id).result==='Success');
    control+=Number(pc.interfaces.filter(iface=>iface.ip===leased).length===1 && pc.gateway==='192.168.7.1');
  },()=>({good,control,iface:pc.dhcpLease?.ifaceName}));
  return verdict(rows);
}

function filter(lab,kind,field='destination') {
  const [client,router,,target]=lab.startLab('lab-static');
  const echo=kind==='echo', reply=kind==='reply', icmp=echo||reply;
  const port=kind==='bgp'?179:80;
  const rule=icmp?'icmp icmp-type '+(echo?'008':'000'):
    'tcp '+field+'-port eq '+(kind==='bgp'?'bgp':port);
  const direction=reply?'outbound':'inbound';
  lab.cli(router,'sys','acl 3100','rule 5 deny '+rule,'rule 10 deny udp '+(reply?'source':'destination')+'-port eq 53',
    'quit','int g0/0/0','traffic-filter '+direction+' acl 3100','return');
  if(kind==='legacy') {
    const fixture=copy(lab.serialize());
    fixture.nodes.find(n=>n.id===router.id).acls[3100].rules[0][field+'Port']='00080';
    lab.hydrate(fixture);
    lab.startSimulation();
  }
  const run=flow=>lab.endpointReachabilityStatus(client.id,target.id,{countAcl:false,...flow}).ok;
  if(run({protocol:'udp',destinationPort:53})||!run({protocol:'udp',destinationPort:54})) return pre('未建立 UDP 拒绝与放行对照');
  const flow=value=>({protocol:'tcp',[field+'Port']:value});
  let good=0,control=0;
  return verdict(monitor(lab,()=>{
    good+=Number(!run(icmp?{protocol:'icmp',icmpType:'echo'}:flow(kind==='flow'?'00080':port)));
    control+=Number(run(flow(port+1)));
  },()=>({good,control,rules:lab.getNode(router.id).acls[3100].rules.length})));
}

export function oldBindings(lab) {
  const [client,router,,server]=lab.startLab('lab-static');
  lab.cli(router,'sys','acl 3100','rule 5 deny tcp destination-port eq 80','quit','int g0/0/0',
    'traffic-filter inbound acl 3100','traffic-filter outbound acl 3100','return');
  const saved=copy(lab.serialize());
  const port=saved.nodes.find(node=>node.id===router.id).interfaces[0];
  port.trafficFilters={inbound:3100,outbound:3100};
  lab.hydrate(saved);
  lab.startSimulation();
  const node=lab.getNode(router.id);
  const allowed=()=>lab.endpointReachabilityStatus(client.id,server.id,{protocol:'tcp',destinationPort:80,countAcl:false}).ok;
  return {node,port:node.interfaces[0],allowed};
}

function binding(lab,remove) {
  const {node,port,allowed}=oldBindings(lab);
  if(allowed()||port.trafficFilters.inbound!==3100||port.trafficFilters.outbound!==3100) return pre('双向数字绑定或拒绝未建立');
  lab.cli(node,'sys',...(remove?[]:['int g0/0/0']));
  let good=0, control=0;
  return verdict(monitor(lab,()=>{
    if(remove) lab.runCommand('undo acl 3100');
    else for(const direction of ['inbound','outbound']) lab.runCommand('traffic-filter '+direction+' acl 3100');
    good+=Number(['inbound','outbound'].every(key=>remove?!Object.hasOwn(port.trafficFilters,key):port.trafficFilters[key]===3100));
    control+=Number(allowed()===remove);
  },()=>({good,control})));
}

export const probes={
  '122:control':lab=>transition(lab,'control'),
  '122-1':lab=>transition(lab,'api'),
  '122-1:command':lab=>transition(lab,'command'),
  '122-1:button':lab=>transition(lab,'button'),
  '122-1:reverse':lab=>transition(lab,'reverse'),
  '123:control':lab=>filter(lab,'numeric'),
  '123-1':lab=>filter(lab,'bgp'),
  '123-1:source':lab=>filter(lab,'bgp','source'),
  '123-2':lab=>filter(lab,'echo'),
  '123-2:reply':lab=>filter(lab,'reply'),
  '123-3':lab=>filter(lab,'legacy'),
  '123-3:source':lab=>filter(lab,'legacy','source'),
  '123-3:flow':lab=>filter(lab,'flow'),
  '123-4':lab=>binding(lab,false),
  '123-4:remove':lab=>binding(lab,true)
};
