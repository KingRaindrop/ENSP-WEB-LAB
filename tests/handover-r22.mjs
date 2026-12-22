import {monitor,points} from './gates-r9.mjs';

export function office(lab) {
  lab.loadTemplate('empty');
  const add=type=>lab.addDevice(type,null,{running:true});
  const client=add('pc'),gateway=add('router');
  lab.addLink(client.id,gateway.id);
  lab.startSimulation();
  return {client,gateway};
}

// 错误的段头仍须终止上一地址池。只有有效的单名称段才能对客户端发放租约。
export function officeConfig(heading) {
  return ['sysname HQ-2','dhcp enable','ip pool HQ-1',' dns-list 192.0.2.1',heading,
    ' network 192.0.2.0 mask 24',' gateway-list 192.0.2.1',' dns-list 192.0.2.254',
    '#','interface GE0/0/0',' ip address 192.0.2.1 24',' dhcp select global','#','return'].join('\n');
}

function offer(lab,heading,valid=false) {
  const {client,gateway}=office(lab);
  lab.applyVrpConfig(gateway,officeConfig('ip pool HQ-2'));
  const lease=lab.requestDhcpLease(client);
  if(!lease.ok||client.dhcpLease?.ip!=='192.0.2.2'||client.dhcpLease.pool!=='HQ-2'||gateway.dhcpPools?.length!==2)
    return {verdict:'PRE',reason:'单名地址池未能实际下发租约',rows:null};
  delete client.dhcpLease;
  Object.assign(client.interfaces[0],{ip:'',mask:''});
  client.gateway=client.dns='';
  lab.applyVrpConfig(gateway,officeConfig(heading));
  let correct=0;
  const rows=monitor(lab,()=>{
    const reply=lab.requestDhcpLease(client);
    const first=gateway.dhcpPools[0];
    if(first?.name!=='HQ-1'||first.network||first.dns!=='192.0.2.1')return;
    if(valid ? reply.ok&&client.dhcpLease?.pool==='HQ-2'&&client.dns==='192.0.2.254'
      : !reply.ok&&gateway.dhcpPools.length===1&&!client.dhcpLease&&!client.interfaces[0].ip) correct++;
  },()=>({correct,pools:gateway.dhcpPools.length,assigned:!!client.dhcpLease}));
  return {verdict:rows.every((r,i)=>r.correct===points[i])?'PASS':'FAIL',rows};
}

export const probes={
  '154-1':lab=>offer(lab,'ip pool HQ x'),
  '154-1:hyphen':lab=>offer(lab,'ip pool HQ - 2'),
  '154:control':lab=>offer(lab,'ip pool HQ-2',true)
};
