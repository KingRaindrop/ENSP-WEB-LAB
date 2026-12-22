import { monitor, points } from './gates-r9.mjs';

const outcome = (rows, check) => ({ rows, verdict: rows.every((row,i)=>check(row,points[i])) ? 'PASS':'FAIL' });
const pre = reason => ({ rows:null, verdict:'PRE', reason });
export const visible = trace => Array.from(trace.hops,h=>h.timeout?'*':h.ip).join();

function entry(lab, mode) {
  const [source, router] = lab.startLab('lab-static');
  lab.handleNodeClick(router.id);
  const endpoint = mode==='pc'||mode==='client';
  if (mode==='client') source.type='client';
  const out=lab.createMockElement(), win={querySelector:()=>out};
  const session={nodeId:router.id,mode:'user',history:[]};
  return {
    source:endpoint?source:router,
    send(command) {
      out.textContent='';
      const previous=lab.state.packets[0];
      if (endpoint) lab.runEndpointCommand(win,source,command);
      else if(mode==='popup') lab.runVrpWindowCommand(win,router,session,command);
      else lab.runCommand(command);
      return lab.state.packets[0]===previous ? null : lab.state.packets[0];
    }
  };
}

function remote(lab, mode, assigned=false) {
  const {send}=entry(lab, mode);
  const via=mode==='pc'||mode==='client'?'192.168.1.1,10.0.0.2,':'10.0.0.2,';
  const known=send('tracert 192.168.2.10');
  if (known?.result!=='Success'||visible(known)!==via+'192.168.2.10') return pre('正常目标逐跳输出未建立');
  const ip=assigned?'192.168.2.10':'192.168.2.99';
  let probes=0,correct=0;
  const rows=monitor(lab,()=>{
    const packet=send('tracert '+ip);
    if (!packet) return;
    probes++;
    if (packet.destIp===ip && packet.result===(assigned?'Success':'Failed') &&
      visible(packet)===via+(assigned?ip:'*')) correct++;
  },()=>({probes,correct}));
  return outcome(rows,(row,n)=>row.correct===n);
}

function local(lab,mode,ping=false) {
  const {send,source}=entry(lab,mode);
  const ip=source.interfaces[mode==='pc'?0:1].ip;
  let complete=0,leak=0;
  const rows=monitor(lab,()=>{
    const packet=send((ping?'ping ':'tracert ')+ip);
    if (packet?.result==='Success' && packet.destIp===ip && packet.path===source.name &&
      (ping?packet.probes.every(p=>p.ok):visible(packet)===ip)) complete++;
    if (packet?.path!==source.name) leak++;
  },()=>({complete,leak}));
  return outcome(rows,(row,n)=>row.complete===n&&!row.leak);
}

export function dnsLab(lab) {
  const [pc,,,router,server]=lab.startLab('lab-acl');
  pc.dns='10.10.10.10';
  Object.assign(server.services.dns,{enabled:true,records:{'srv.test':pc.dns,'absent.test':'10.10.10.99'}});
  lab.cli(router,'sys','acl 3009','rule 5 permit udp destination-port eq 53','quit',
    'int g0/0/0','traffic-filter inbound acl 3009');
  const send=command=>{
    const out=lab.createMockElement();
    lab.runEndpointCommand({querySelector:()=>out},pc,command);
    return out.textContent;
  };
  const hits=()=>router.acls[3009].rules[0].matches;
  return {send,hits,pc,router,server};
}

function excess(lab,command) {
  const {send,hits}=dnsLab(lab);
  if (!send('tracert srv.test').includes('Trace complete')||hits()!==1) return pre('DNS 与 UDP 53 命中前置失败');
  const initial=lab.state.packets.length;
  const rows=monitor(lab,()=>send(command+' 10.10.10.10 extra'),()=>({dns:hits()-1,packets:lab.state.packets.length-initial}));
  return outcome(rows,row=>row.dns===0&&row.packets===0);
}

// 31 台路由器、两个端点，每跳一个 /24。单独的 /24 反向路由优先于向前的 /16。
export function chain(lab,depth=31) {
  lab.loadTemplate('empty');
  const routers=Array.from({length:depth},()=>lab.addDevice('router'));
  const source=lab.addDevice('pc'), target=lab.addDevice('pc');
  const path=[source,...routers,target];
  for(let i=1;i<path.length;i++) {
    const prev=path[i-1],next=path[i];
    const prefix='10.1.'+(i-1)+'.';
    lab.addLink(prev.id,next.id);
    Object.assign(prev.interfaces[i===1?0:1],{ip:prefix+'1',mask:'24'});
    Object.assign(next.interfaces[0],{ip:prefix+'2',mask:'24'});
    if(prev===source) source.gateway=prefix+'2';
    else if(next!==target) prev.routes.push({dest:'10.1.0.0',mask:'16',nextHop:prefix+'2'});
    if(next===target) target.gateway=prefix+'1';
    else if(prev!==source) next.routes.push({dest:'10.1.0.0',mask:'24',nextHop:prefix+'1'});
  }
  lab.startSimulation();
  const gateway=routers[29];
  lab.cli(gateway,'sys','acl 3000','rule 5 permit icmp icmp-type echo','quit','int g0/0/1','traffic-filter outbound acl 3000');
  return {source,target,routers,path,gateway};
}

function limit(lab,ping) {
  const {source,path,target,gateway}=chain(lab);
  const hits=()=>gateway.acls[3000].rules[0].matches;
  if(lab.runPing(source.id,target.id).result!=='Success'||hits()!==1) return pre('32 跳实际连通或第 30 跳出向 ACL 未建立');
  let reached=0,capped=0,wrong=0,depth=0;
  const rows=monitor(lab,i=>{
    const packet=ping?lab.runPing(source.id,path[i].id):lab.runTracert(source.id,path[i].id);
    if(packet.result==='Success') reached++;
    if(!ping) {
      depth=packet.hops.length;
      if(i>30 && packet.result==='Failed' && depth===30 && packet.hops.at(-1).ip==='10.1.29.2') capped++;
      if(depth!==Math.min(30,i) || packet.hops.some((h,j)=>h.ip!=='10.1.'+j+'.2')) wrong++;
    }
  },()=>({depth,reached,capped,wrong,hits:hits()-1}));
  return outcome(rows,(r,n)=>ping ? r.reached===n && r.hits===Math.max(0,n-30)
    : !r.wrong&&r.reached===Math.min(n,30)&&r.capped===Math.max(0,n-30)&&!r.hits);
}

function prefix(lab,noGateway=false) {
  const [pc,router,,target]=lab.startLab('lab-static');
  if(lab.runTracert(pc.id,target.id).result!=='Success') return pre('正常的三跳链路不可用');
  if(noGateway) pc.gateway='';
  else {
    lab.cli(router,'sys','acl 3001','rule 5 deny icmp','quit','int g0/0/0','traffic-filter inbound acl 3001');
    router.routes=[];
  }
  let sourceOnly=0,failed=0;
  const rows=monitor(lab,()=>{
    const packet=lab.runTracert(pc.id,target.id);
    if(packet.path===pc.name) sourceOnly++;
    if(packet.result==='Failed' && visible(packet)==='*') failed++;
  },()=>({sourceOnly,failed}));
  return outcome(rows,(row,n)=>row.sourceOnly===n&&row.failed===n);
}

export const probes={
  '112:control':lab=>remote(lab,'bottom',true),
  '112:popup':lab=>remote(lab,'popup',true),
  '112:pc':lab=>remote(lab,'pc',true),
  '112:client':lab=>remote(lab,'client',true),
  '112-1':lab=>remote(lab,'bottom'),
  '112-1:popup':lab=>remote(lab,'popup'),
  '112-1:pc':lab=>remote(lab,'pc'),
  '112-1:client':lab=>remote(lab,'client'),
  '112-2':lab=>local(lab,'bottom'),
  '112-2:ping':lab=>local(lab,'popup',true),
  '112-2:pc':lab=>local(lab,'pc'),
  '112-3':lab=>excess(lab,'tracert'),
  '112-3:alias':lab=>excess(lab,'traceroute'),
  '112-3:ping':lab=>excess(lab,'ping'),
  '113:control':lab=>limit(lab,true),
  '113-1':lab=>limit(lab,false),
  '113-2':lab=>prefix(lab),
  '113-2:gateway':lab=>prefix(lab,true)
};
