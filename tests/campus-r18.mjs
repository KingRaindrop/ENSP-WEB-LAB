import {monitor,points} from './gates-r9.mjs';

const pre=reason=>({verdict:'PRE',rows:null,reason});
const outcome=(rows,test)=>({verdict:rows.every((r,i)=>test(r,points[i]))?'PASS':'FAIL',rows});

export function scoped(lab,host=1,prefix=30) {
  lab.loadTemplate('empty');
  const [router,sw,a,b,c]=['router','switch','pc','pc','pc'].map(t=>lab.addDevice(t));
  for(const n of [router,a,b,c]) lab.addLink(n.id,sw.id);
  lab.startSimulation();
  lab.cli(router,'sys','dhcp enable','ip pool LAN','network 192.168.7.0 mask 24','quit',
    'interface GE0/0/0','ip address 192.168.7.'+host+' '+prefix,'dhcp select global');
  return {router,sw,a,b,c};
}

function scope(lab,kind) {
  const {router,a,b,c}=scoped(lab,kind==='offset'?9:1,kind==='renew'?29:30);
  if(!router.dhcpEnabled||!router.dhcpPools[0]||!router.interfaces[0].ip) return pre('地址池或服务接口未配置');
  const offset=kind==='offset';
  if(!offset&&lab.requestDhcpLease(a).ip!=='192.168.7.2') return pre('首个合法租约未生效');
  if(kind==='renew') {
    if(lab.requestDhcpLease(b).ip!=='192.168.7.3'||lab.requestDhcpLease(c).ip!=='192.168.7.4') return pre('未建立 /29 租约');
    lab.cli(router,'sys','interface GE0/0/0','ip address 192.168.7.1 30');
    if(String(router.interfaces[0].mask)!=='30') return pre('未切到 /30');
  } else if(kind==='outside') b.interfaces[0].ip='192.168.7.3';
  let correct=0,assigned=0;
  const rows=monitor(lab,()=>{
    const offer=lab.requestDhcpLease(kind==='broadcast'?b:c);
    assigned+=Number(offer.ok);
    correct+=Number(offset ? offer.ok&&offer.ip==='192.168.7.10'&&offer.gateway==='192.168.7.9' : !offer.ok);
  },()=>({correct,assigned,ip:(kind==='broadcast'?b:c).interfaces[0].ip||''}));
  return outcome(rows,(r,n)=>r.correct===n);
}

function macTable(lab,command) {
  lab.loadTemplate('empty');
  const sw=lab.addDevice('switch');
  lab.startSimulation();
  lab.cli(sw,'sys','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 3','vlan 20',
    'mac-vlan mac-address 5489-9801-0002 priority 5','return');
  if(sw.macVlans?.length!==2) return pre('双 VLAN 绑定未生效');
  let both=0;
  const rows=monitor(lab,()=>{
    const result=lab.runCommand(command);
    const text=result?.outputs[0]?.text??lab.document.getElementById('terminal').children.at(-1)?.textContent??'';
    both+=Number(/5489-9801-0001\s+10\s+3/.test(text)&&/5489-9801-0002\s+20\s+5/.test(text));
  },()=>({both}));
  return outcome(rows,(r,n)=>r.both===n);
}

export const probes={
  '114-1':lab=>scope(lab,'outside'),
  '114-1:broadcast':lab=>scope(lab,'broadcast'),
  '114-1:offset':lab=>scope(lab,'offset'),
  '114-1:renew':lab=>scope(lab,'renew'),
  '115-1':lab=>macTable(lab,'display mac-vlan mac-address all'),
  '115-1:short':lab=>macTable(lab,'dis mac-vlan mac-address all'),
  '115:control':lab=>macTable(lab,'display mac-vlan')
};
