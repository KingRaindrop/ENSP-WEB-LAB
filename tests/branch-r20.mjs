import { monitor, points } from './gates-r9.mjs';

function observe(lab, step) {
  let good = 0;
  const rows = monitor(lab, () => { if (step()) good++; }, () => ({ good }));
  return { rows, verdict: rows.every((row, i) => row.good === points[i]) ? 'PASS' : 'FAIL' };
}
const blocked = reason => ({rows:null, verdict:'PRE', reason});

function version(value) {
  return lab => {
    lab.loadTemplate('empty');
    const r = lab.addDevice('router', null, {running:true});
    lab.cli(r,'sys','rip 1','version '+value,'network 10.0.0.0');
    if (String(r.rip?.version)!==String(value)) return blocked('未启用指定 RIP 版本');
    lab.saveProjectCopy();
    lab.handleNodeClick(r.id);
    lab.runCommand('sys');
    lab.runCommand('rip 1');
    r.rip.version = value;
    return observe(lab, () => {
      lab.runCommand('version '+value);
      return r.rip.version === value;
    });
  };
}

export function summaryLab(lab) {
  const [pc, a, b] = lab.startLab('lab-static');
  for (const r of [a,b]) {
    r.routes=[];
    lab.cli(r,'sys','rip 1','version 2','network 10.0.0.0','network 192.168.'+(r===a?1:2)+'.0');
  }
  lab.cli(b,'sys','interface loopback 0','ip address 172.19.8.1 24','quit','rip 1','network 172.19.0.0');
  return {a,b,pc};
}

function always(lab) {
  const {a,b}=summaryLab(lab);
  const table=()=>lab.displayRoutingTableText(a);
  if (!table().includes('172.19.8.0/24')) return blocked('未学习 RIP-2 明细路由');
  lab.cli(b,'sys','rip 1','summary always');
  if (!b.rip.summaryAlways) return blocked('该样本未实现 summary always');
  return observe(lab,()=>table().includes('172.19.0.0/16')&&!table().includes('172.19.8.0/24'));
}

export function dualPath(lab) {
  lab.loadTemplate('empty');
  const add=type=>lab.addDevice(type,null,{running:true});
  const client=add('pc'),a=add('switch'),b=add('switch'),relay=add('switch'),server=add('router');
  const join=(x,y)=>{ lab.addLink(x.id,y.id); return lab.state.links.at(-1); };
  join(client,a);
  const primary=join(a,b);
  const backup=join(a,relay);
  join(relay,b);
  join(b,server);
  lab.cli(server,'sys','dhcp enable','ip pool LAN','network 192.168.40.0 mask 24',
    'gateway-list 192.168.40.1','quit','int g0/0/0','ip address 192.168.40.1 24','dhcp select global');
  lab.startSimulation();
  return {client,server,primary,backup,pool:server.dhcpPools[0]};
}

function leaseCheck(gateway,loss=0,renew=false) {
  return lab=>{
    const {client,pool,primary}=dualPath(lab);
    if (!pool || !lab.requestDhcpLease(client).ok) return blocked('主链路可用时无法获得租约');
    if (!renew) {
      delete client.dhcpLease;
      client.interfaces[0].ip='';
      client.gateway='';
    }
    const original=client.dhcpLease;
    primary.loss=loss;
    pool.gateway=gateway;
    return observe(lab,()=>{
      const result=lab.requestDhcpLease(client);
      return gateway==='192.168.40.1'
        ? result.ok && result.ip==='192.168.40.2' && client.gateway===gateway
        : !result.ok && original===client.dhcpLease && client.gateway===(renew?'192.168.40.1':'');
    });
  };
}

function implicitGateway(lab) {
  const {server,client,pool}=dualPath(lab);
  pool.gateway='';
  pool.network='192.168.40.128';
  pool.mask='25';
  server.interfaces[0].ip='192.168.40.128';
  const observed=observe(lab,()=>!lab.requestDhcpLease(client).ok && !client.interfaces[0].ip);
  server.interfaces[0].ip='192.168.40.129';
  if (lab.requestDhcpLease(client).gateway!=='192.168.40.129') return blocked('同池有效非网络号网关也未能下发');
  return observed;
}

export const extensions=['132:always'];
export const probes={
  '132-1':version(2),
  '132-1:v1':version(1),
  '132:control':version('2'),
  '132:always':always,
  '133-1':leaseCheck('192.168.41.1'),
  '133-1:network':leaseCheck('192.168.40.0'),
  '133-1:broadcast':leaseCheck('192.168.40.255',0,true),
  '133-1:implicit':implicitGateway,
  '133-2':leaseCheck('192.168.40.1',100),
  '133-2:renew':leaseCheck('192.168.40.1',100,true),
  '133:control':leaseCheck('192.168.40.1',0,true)
};
