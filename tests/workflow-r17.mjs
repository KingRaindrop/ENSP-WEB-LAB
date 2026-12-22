import {monitor, points} from './gates-r9.mjs';

export function services(lab) {
  const [client, left, right, server] = lab.startLab('lab-static');
  client.type = 'client';
  server.type = 'server';
  const address = '192.168.2.10';
  server.services = {
    dns: {enabled:true, records:{'lab.test':address}},
    http: {enabled:true,port:80,root:'wwwroot',index:'READY',files:[]},
    ftp: {enabled:true,port:21,user:'Lab',root:'public',files:[{path:'demo.txt',size:1,modified:1,content:'a'}]}
  };
  lab.cli(left, 'sys', 'dhcp enable', 'ip pool LAN', 'network 192.168.1.0 mask 24',
    'gateway-list 192.168.1.1', 'dns-list '+address, 'quit', 'interface GE0/0/0', 'dhcp select global');
  lab.cli(right, 'sys', 'acl 3100', 'rule 5 permit udp destination-port eq 53',
    'rule 10 permit tcp destination-port eq 80', 'rule 15 permit tcp destination-port eq 21',
    'rule 20 permit tcp destination-port eq 20', 'rule 25 permit ip', 'quit', 'interface GE0/0/1', 'traffic-filter outbound acl 3100');
  const send = command => {
    const out = lab.createMockElement();
    lab.runEndpointCommand({querySelector:()=>out},client,command);
    return out.textContent || out.children.map(x=>x.textContent).join(' ');
  };
  const hits = () => right.acls['3100'].rules.map(r=>r.matches||0);
  return {client, left, right, server, send, hits, lease:lab.requestDhcpLease(client)};
}

function result(rows, passes) {
  return {rows, verdict:rows.every((row,i)=>passes(row,points[i]))?'PASS':'FAIL'};
}
const blocked = reason => ({rows:null,verdict:'PRE',reason});
export const fields = {
  level:['aaa','local-user Alice privilege level 15','local-user Alice privilege level 16','local-user Alice privilege level 0',n=>n.users[0]?.privilege,'15','0'],
  kind:['aaa','local-user Alice password simple Lab','local-user Alice password other Bad','local-user Alice password cipher New',n=>n.users[0]?.password,'Lab','New'],
  services:['aaa','local-user Alice service-type ssh ftp','local-user Alice service-type ssh unknown','local-user Alice service-type http',n=>n.users[0]?.serviceType,'ssh ftp','http'],
  dns:['ip pool LAN','dns-list 192.168.2.10','dns-list 127.0.0.1','dns-list 192.168.2.11',n=>n.dhcpPools[0]?.dns,'192.168.2.10','192.168.2.11'],
  gateway:['ip pool LAN','gateway-list 192.168.1.1','gateway-list 224.0.0.1','gateway-list 192.168.1.3',n=>n.dhcpPools[0]?.gateway,'192.168.1.1','192.168.1.3'],
  mask:['ip pool LAN','network 192.168.1.0 mask 24','network 10.0.0.0 mask 33','network 192.168.1.0 25',n=>n.dhcpPools[0]?.mask,'24','25'],
  suffix:['ip pool LAN','network 192.168.1.0 mask 24','network 10.0.0.0 mask 8 extra','network 192.168.1.0 25',n=>n.dhcpPools[0]?.mask,'24','25']
};

function imported(name, edit) {
  const [view,good,bad,real,read,start,end] = fields[name];
  return lab => {
    const [,router] = lab.startLab('lab-static');
    const text = [view,...(edit?[bad,good]:[good,bad]),'#','return'].join('\r\n');
    lab.applyVrpConfig(router, [view,good,'#'].join('\n'));
    if (String(read(router))!==start) return blocked('有效初值未建立');
    let success=0;
    const rows=monitor(lab,()=>{
      lab.applyVrpConfig(router,text);
      if(edit) lab.cli(router,'sys',view,real,'return');
      const kept = lab.buildConfig(router).split(/\r?\n/).filter(s=>s.trim()===bad).length;
      if(kept===1 && String(read(router))===(edit?end:start)) success++;
    },()=>({success, value:read(router)??null, kept:lab.buildConfig(router).includes(bad)}));
    return result(rows,(r,n)=>r.success===n);
  };
}

function sessionAlias(first,second) {
  return lab=>{
    const [,router]=lab.startLab('lab-static');
    lab.cli(router,'sys','user-interface '+first,'authentication-mode aaa');
    if(router.userInterfaces?.[0]?.authenticationMode!=='aaa') return blocked('源用户接口不可用');
    let success=0;
    const rows=monitor(lab,()=>{
      lab.applyVrpConfig(router,'user-interface '+second+'\n authentication-mode aaa\n#');
      lab.runCommand('authentication-mode password');
      if(router.userInterfaces.length===1 && router.userInterfaces[0].authenticationMode==='password') success++;
    },()=>({success, size:router.userInterfaces.length,mode:router.userInterfaces[0]?.authenticationMode??null}));
    return result(rows,(r,n)=>r.success===n);
  };
}
function ftp(lab) {
  const {lease,send,hits,client}=services(lab);
  if(!lease.ok || !send('ftp lab.test:00021').includes('demo.txt') || hits().join()!=='1,0,1,1,0') return blocked('正常租约、域名或双通道 FTP 前置失败');
  const original=client.dhcpLease;
  let rejected=0;
  const rows=monitor(lab,()=>{
    if(send('ftp lab.test:000021').includes('invalid host or port')) rejected++;
  },()=>({rejected, hits:hits(), lease:original===client.dhcpLease}));
  return result(rows,(r,n)=>r.rejected===n&&r.hits.join()==='1,0,1,1,0'&&r.lease);
}

export const probes = {
  '101-1':imported('level',false),'101-1:kind':imported('kind',false),'101-1:service':imported('services',false),
  '101-2':imported('level',true),'101-2:kind':imported('kind',true),'101-2:service':imported('services',true),
  '101-3':sessionAlias('vty 02 02','vty 2'),'101-3:console':sessionAlias('Console 00','console 0'),
  '101-3:aux':sessionAlias('aux 00','aux 0'),
  '102-1':imported('dns',false),'102-1:gateway':imported('gateway',false),
  '102-1:mask':imported('mask',false),'102-1:suffix':imported('suffix',false),
  '102-2':imported('dns',true),'102-2:gateway':imported('gateway',true),'102-2:network':imported('mask',true),
  '105-1':ftp
};
