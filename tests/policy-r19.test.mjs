import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { monitor, points, assertQuiet, quiet, startMeter, copy } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';
import { probes, roam, oldBindings } from './policy-r19.mjs';

function business(lab) {
  lab.loadTemplate('empty');
  const {Topology,appStore}=lab.EnspLab;
  const add=type=>Topology.addDevice(appStore.domains.project,type,null,{running:true});
  const link=(a,b)=>Topology.addLink(appStore.domains.project,a.id,b.id);
  const edge=add('router'), gateway=add('router'), server=add('server'), core=add('switch');
  link(edge,core);link(edge,gateway);link(gateway,server);
  const clients=[];
  let aggregation,branch;
  for(let i=0;i<32;i++) {
    if(i%16===0) {aggregation=add('switch');link(core,aggregation);}
    if(i%4===0) {branch=add('switch');link(aggregation,branch);}
    const floor=add('switch');
    link(branch,floor);
    for(let j=0;j<4;j++) {
      const client=add('client');
      link(floor,client);
      clients.push(client);
    }
  }
  lab.startSimulation();
  Object.assign(server.interfaces[0],{ip:'192.168.2.10',mask:'24'});
  server.gateway='192.168.2.1';
  Object.assign(server.services.dns,{enabled:true,records:{'campus.test':'192.168.2.10'}});
  Object.assign(server.services.http,{enabled:true,index:'Learning site'});
  Object.assign(server.services.ftp,{enabled:true,files:[{path:'guide.txt',name:'guide.txt',size:4,content:'test'}]});
  lab.cli(edge,'sys','interface g0/0/0','ip address 192.168.1.1 24','dhcp select global','quit',
    'int g0/0/1','ip address 10.0.0.1 30','quit','rip 1','version 2','network 10.0.0.0','network 192.168.1.0','quit',
    'dhcp enable','ip pool USERS','network 192.168.1.0 mask 24','gateway-list 192.168.1.1','dns-list 192.168.2.10','return');
  lab.cli(gateway,'sys','interface g0/0/0','ip address 10.0.0.2 30','quit',
    'int g0/0/1','ip address 192.168.2.1 24','quit','rip 1','version 2','network 10.0.0.0','network 192.168.2.0','quit',
    'acl 3101','rule 5 permit udp destination-port eq domain','rule 10 permit tcp destination-port eq www',
    'rule 15 permit tcp destination-port eq ftp','rule 20 permit tcp destination-port eq ftp-data',
    'quit','int g0/0/0','traffic-filter inbound acl 3101','return');
  return {clients,edge,gateway,server};
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  test(page+' QA122–123 | 174 节点 DHCP、RIP、DNS、HTTP 与 FTP 双通道分层拒绝、逐步恢复',()=>{
    const lab=createLab({cloud});
    const {clients,gateway}=business(lab);
    assert.equal(lab.state.nodes.length,174);
    assert.equal(lab.state.links.length,173);
    const leased=new Set();
    for(const [i,c] of clients.entries()){
      const offer=lab.requestDhcpLease(c);
      assert.equal(offer.ip,'192.168.1.'+(i+2));
      assert.equal(offer.dns,'192.168.2.10');
      leased.add(offer.ip);
      if(points.includes((i+1)/4)) assert.equal(leased.size,i+1);
    }
    const live=node=>lab.getNode(node.id);
    const counts=()=>Array.from(live(gateway).acls[3101].rules,r=>r.matches);
    const ftp=(c,source=lab)=>{
      const out=source.createMockElement();
      source.runEndpointCommand({querySelector:()=>out},source.getNode(c.id),'ftp campus.test');
      return out.textContent;
    };
    const phase=(dns,http,data)=>{
      const before=counts();
      const rows=monitor(lab,i=>{
        const client=live(clients[4*(i-1)]),file=live(clients[4*(i-1)+1]);
        const result=lab.simulateHttpRequest(client,'campus.test',80,'/');
        assert.match(result,!dns?/could not resolve/:http?/Learning site/:/network unreachable.*3101/);
        assert.match(ftp(file),!dns?/unknown host/:data?/230 Login successful[\s\S]*guide\.txt/:/230 Login successful[\s\S]*425 .*3101/);
      },()=>({delta:counts().map((value,i)=>value-before[i])}));
      rows.forEach((row,i)=>{
        const n=points[i];
        assert.deepEqual(row.delta,dns?[2*n,n,n,n]:[2*n,0,0,0]);
        assert.deepEqual([row.history,row.redo,row.edits,row.writes,row.unchanged],[0,0,0,0,true]);
      });
    };
    const change=(...rules)=>lab.cli(live(gateway),'sys','acl 3101',...rules,'return');
    phase(true,true,true);
    change('rule 5 deny udp destination-port eq 53');
    phase(false,false,false);
    change('rule 5 permit udp destination-port eq 53','rule 10 deny tcp destination-port eq 80','rule 20 deny tcp destination-port eq 20');
    phase(true,false,false);
    change('rule 10 permit tcp destination-port eq 80');
    phase(true,true,false);
    change('rule 20 permit tcp destination-port eq 20');
    phase(true,true,true);
    const restored=createLab({cloud});
    assert.ok(restored.hydrate(copy(lab.serialize())));
    restored.startSimulation();
    const renewed=clients.map(c=>restored.requestDhcpLease(restored.getNode(c.id)).ip);
    assert.deepEqual(renewed,[...leased]);
    assert.match(ftp(clients.at(-1),restored),/guide\.txt/);
  });
}

function terminal(lab,node,popup) {
  lab.handleNodeClick(node.id);
  const out=lab.createMockElement(), win={querySelector:()=>out};
  const session=lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:node.id,terminalId:'policy19'});
  return (command,ok=true)=>{
    const result=popup?lab.runVrpWindowCommand(win,node,session,command):lab.runCommand(command);
    assert.equal(result.ok,ok,command+' '+result.error);
    if(!ok) {
      assert.equal(result.mutated,false);
      assert.equal(result.viewChanged,false);
    }
    return result.outputs.map(line=>line.text).join('\n');
  };
}

function withRedo(lab,node) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:220,y:250});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  return {live:lab.getNode(node.id), check:()=>assert.equal(lab.state.redoHistory[0],redo)};
}

for(const cloud of [false,true]){
  const page=cloud?'CF':'根版';
  const fresh=()=>createLab({cloud});
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 两侧端口、转发或双网卡切换六点对照',()=>{
    const {rows,verdict,reason}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    rows.forEach((r,i)=>{
      const n=points[i], command=key.endsWith(':command'),button=key.endsWith(':button');
      const delta=key.startsWith('122')?{events:n+Number(button),network:Number(command||button),runtime:n+Number(command||button)}
        :key.endsWith(':remove')?{history:1,writes:1,events:1,edits:1,network:1,unchanged:false}:{};
      for(const [name,value] of Object.entries({...quiet,...delta,good:n,control:n})) assert.equal(r[name],value,key+' '+name);
      if(key.startsWith('122')) assert.equal(r.iface,['122:control','122-1:reverse'].includes(key)?'Ethernet0/0/1':'WLAN0');
    });
  });

  test(page+' QA122 | 切换前保留旧租约、静态地址、其他终端与重做，切回后仍能通信',()=>{
    const lab=fresh(), {pc,router}=roam(lab);
    const conflict=lab.addDevice('pc',null,{running:true});
    const {live,check}=withRedo(lab,pc);
    const active=live.interfaces[0], standby=live.interfaces[1], other=lab.getNode(conflict.id).interfaces[0];
    const ip='192.168.7.2';
    assert.equal(lab.requestDhcpLease(live).ip,ip);
    const original=live.dhcpLease;
    active.status='down';
    other.ip=ip;
    assertQuiet(monitor(lab,()=>{
      assert.equal(lab.requestDhcpLease(live).ok,false);
      assert.equal(live.dhcpLease,original);
      assert.equal(active.ip,ip);
      assert.equal(standby.ip,'');
      check();
    }));
    other.ip='';
    // 手工静态地址不属于原租约，不能被切换过程释放。
    active.ip='192.168.7.9';
    assert.equal(lab.requestDhcpLease(live).iface,standby);
    assert.equal(active.ip,'192.168.7.9');
    assert.equal(standby.ip,ip);
    const wireless=live.dhcpLease;
    active.status='up';
    const {win,field}=endpointWindow(lab,live);
    assertQuiet(monitor(lab,()=>{
      field('[data-dhcp-pc]').click();
      lab.runEndpointCommand(win,live,'ipconfig /renew');
      assert.equal(live.dhcpLease,wireless);
      assert.equal(active.ip,'192.168.7.9');
      check();
    }));
    active.ip='';
    standby.status='down';
    lab.runEndpointCommand(win,live,'ipconfig /renew');
    assert.equal(standby.ip,'');
    assert.equal(active.ip,ip);
    assert.equal(lab.runPing(live.id,router.id).result,'Success');
    const loaded=fresh();
    assert.ok(loaded.hydrate(copy(lab.serialize())));
    loaded.startSimulation();
    assert.equal(loaded.requestDhcpLease(loaded.getNode(pc.id)).ip,ip);
    assert.equal(loaded.runPing(router.id,live.id).result,'Success');
  });

  for(const popup of [false,true]){
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA122 | 地址池、分配口、无线回退、网关回程排障与真实切换',()=>{
      const lab=fresh(), {router,pc}=roam(lab);
      const {live,check}=withRedo(lab,router), laptop=lab.getNode(pc.id);
      const send=terminal(lab,live,popup);
      assert.equal(lab.requestDhcpLease(laptop).ip,'192.168.7.2');
      const lease=laptop.dhcpLease, pool=live.dhcpPools[0];
      send('sys');
      send('dhcp enable');
      send('ip pool LAN');
      assert.match(send('help'),/gateway-list/);
      assert.match(send('dis device'),/Laptop interfaces:2/);
      assert.match(send('dis topology'),/AP1\s+AP6050DN\s+Running/);
      assert.match(send('dis int br'),/GE0\/0\/0\s+192\.168\.7\.1\s+up/);
      assert.match(send('dis ip int br'),/192\.168\.7\.1/);
      assert.match(send('dis int g0/0/0'),/current state : UP/);
      assert.match(send('dis ip route'),/192\.168\.7\.0\/30 Direct/);
      assert.match(send('dis port vlan'),/GE0\/0\/0\s+VLAN 1/);
      assert.match(send('dis vlan'),/GE0\/0\/0\s+VLAN 1/);
      assert.match(send('dis mac-vlan'),/empty/);
      assert.match(send('dis mac-address'),/empty/);
      assert.match(send('dis traffic-filter applied-record'),/No traffic-filter/);
      assert.match(send('dis acl all'),/No ACL/);
      assert.match(send('dis nat'),/No matching NAT/);
      assert.match(send('dis rip route'),/not enabled/);
      assert.match(send('dis ospf peer'),/No peer found/);
      assert.match(send('dis ospf routing'),/No OSPF route/);
      assert.match(send('ping 192.168.7.2'),/Reply from 192.168.7.2/);
      assert.match(send('tracert 192.168.7.2'),/1 192.168.7.2/);
      assert.match(send('dis arp'),/192\.168\.7\.2/);
      assertQuiet(monitor(lab,()=>{
        assert.match(send('dis this'),/network 192.168.7.0 mask 30/);
        assert.match(send('dis cu'),/dhcp select global/);
        assert.match(send('dis dhcp'),/Pool LAN.*192.168.7.0\/30/);
        send('display dhcp extra',false);
        send('network 192.168.7.0 mask 33',false);
        send('dhcp enable twice',false);
        send('int g0/0/0');
        send('dhcp select global pool LAN',false);
        send('dhcp select global');
        send('ip pool LAN');
        assert.equal(lab.requestDhcpLease(laptop).unchanged,true);
        assert.equal(laptop.dhcpLease,lease);
        assert.equal(live.dhcpPools[0],pool);
        check();
      }));
      send('int g0/0/0');
      send('undo dhcp select global');
      assert.equal(lab.requestDhcpLease(laptop).ok,false);
      send('dhcp select global');
      assert.equal(lab.requestDhcpLease(laptop).ip,'192.168.7.2');
      send('ip pool LAN');
      send('dns-list 192.168.7.1');
      assert.equal(lab.requestDhcpLease(laptop).dns,'192.168.7.1');
      send('return');
    });

    test(label+' QA123 | 端口服务名、ICMP 及 NAT 引用、绑定恢复与非法参数隔离',async()=>{
      const lab=fresh(), [client,left,,server]=lab.startLab('lab-static');
      lab.cli(left,'sys','acl 3100','rule deny tcp destination-port eq bgp','rule 10 deny icmp icmp-type 008','quit',
        'nat address-group 1 203.0.113.1 203.0.113.9','int g0/0/1','nat outbound 3100 address-group 1','quit',
        'int g0/0/0','traffic-filter inbound acl 3100','traffic-filter outbound acl 3100','return');
      const {live,check}=withRedo(lab,left),send=terminal(lab,live,popup);
      const allowed=port=>lab.endpointReachabilityStatus(client.id,server.id,{protocol:'tcp',destinationPort:port,countAcl:false}).ok;
      assert.equal(lab.runPing(client.id,server.id).result,'Failed');
      assert.equal(allowed(179),false);
      assert.equal(allowed(180),true);
      send('sys');send('acl 3100');
      assert.match(send('dis this'),/destination-port eq 179/);
      assert.match(send('help'),/undo rule/);
      assert.match(send('dis cu'),/traffic-filter inbound acl 3100/);
      assert.match(send('dis version'),/Versatile Routing Platform/);
      assert.match(send('dis device'),/interfaces:/);
      assert.match(send('dis topology'),/Running/);
      assert.match(send('dis int br'),/192.168.1.1/);
      assert.match(send('dis ip int br'),/10.0.0.1/);
      assert.match(send('dis int g0/0/0'),/current state : UP/);
      assert.match(send('dis ip route'),/192.168.2.0\/24/);
      assert.match(send('dis rip'),/not enabled/);
      assert.match(send('dis rip route'),/not enabled/);
      assert.match(send('dis ospf'),/No peer found/);
      assert.match(send('dis ospf peer'),/No peer found/);
      assert.match(send('dis ospf routing'),/No OSPF route/);
      assert.match(send('dis dhcp'),/DHCP is not configured/);
      assert.match(send('dis nat'),/nat outbound 3100/);
      assert.match(send('dis nat address-group 1'),/203.0.113.9/);
      assert.match(send('dis nat outbound'),/nat outbound 3100 address-group 1/);
      assert.match(send('ping 192.168.2.10'),/Reply from 192.168.2.10/);
      assert.match(send('tracert 192.168.2.10'),/2 192.168.2.10/);
      assert.match(send('dis arp'),/10.0.0.2/);
      const acl=live.acls[3100], first=acl.rules[0], second=acl.rules[1];
      assert.equal(second.matches,1);
      assertQuiet(monitor(lab,()=>{
        assert.match(send('dis acl 3100'),/destination-port eq 179/);
        assert.match(send('dis acl all'),/matches 1/);
        assert.match(send('dis traffic-filter applied-record'),/inbound\s+acl 3100[\s\S]*outbound\s+acl 3100/);
        for(const command of ['display acl all 3100','display traffic-filter applied-record bogus','display nat pool 1',
          'rule deny tcp destination-port eq 65536','rule deny udp source-port eq bgp','rule deny tcp destination-port eq bgpX',
          'rule deny icmp icmp-type 256','undo acl 3100 extra']) send(command,false);
        send('rule 5 deny tcp destination-port eq 179');
        send('rule 10 deny icmp icmp-type echo');
        send('int g0/0/0');
        send('traffic-filter inbound acl 3100 extra',false);
        send('undo traffic-filter inbound all',false);
        send('undo traffic-filter outbound all',false);
        send('acl 3100');
        assert.equal(acl.rules[0],first);
        assert.equal(acl.rules[1],second);
        assert.equal(second.matches,1);
        check();
      }));
      const text=lab.buildConfig(live);
      const zip=lab.createStoredZip([{name:'vrpcfg.cfg',content:text}]);
      const loaded=fresh(), [,router]=loaded.startLab('lab-static');
      loaded.applyVrpConfig(router,await lab.readZipEntryText(zip,'vrpcfg.cfg'));
      assert.equal(loaded.runPing(loaded.state.nodes[0].id,loaded.state.nodes[3].id).result,'Failed');
      assert.equal(loaded.endpointReachabilityStatus(loaded.state.nodes[0].id,loaded.state.nodes[3].id,{protocol:'tcp',destinationPort:179,countAcl:false}).ok,false);
      send('reset acl counter 3100');
      assert.equal(second.matches,0);
      send('rule deny tcp source-port eq bgp');
      assert.equal(acl.rules[2].sourcePort,'179');
      send('interface g0/0/0');
      send('undo traffic-filter inbound');
      send('undo traffic-filter outbound');
      assert.equal(allowed(179),true);
      assert.equal(lab.runPing(client.id,server.id).result,'Success');
      send('traffic-filter inbound acl 3100');
      assert.equal(allowed(179),false);
      send('acl 3100');
      send('undo acl 3100');
      assert.equal(allowed(179),true);
      assert.match(send('dis nat outbound'),/inactive: ACL 3100/);
      send('return');
    });
  }
  test(page+' QA123 | 旧 v2 数字绑定、命名 ACL、精确撤销和重载',()=>{
    const lab=fresh(), {node}=oldBindings(lab);
    lab.cli(node,'sys','acl Lab','rule 5 permit ip','acl lab','rule 5 deny ip','int g0/0/1',
      'traffic-filter inbound acl Lab','traffic-filter outbound acl lab','return');
    const {live,check}=withRedo(lab,node),send=terminal(lab,live,false);
    const [port,other]=live.interfaces;
    const filters=port.trafficFilters;
    send('sys');send('int g0/0/0');
    assertQuiet(monitor(lab,()=>{
      send('traffic-filter inbound acl 3100');
      send('traffic-filter outbound acl 3100');
      assert.equal(port.trafficFilters,filters);
      assert.equal(filters.inbound,3100);
      assert.equal(filters.outbound,3100);
      check();
    }));
    send('quit');
    const read=startMeter(lab);
    send('undo acl 3100');
    lab.clock.tick(750);
    assert.equal(read().writes,1);
    assert.equal(Object.keys(filters).length,0);
    assert.equal(other.trafficFilters.inbound,'Lab');
    lab.undoTopology();
    assert.equal(lab.getNode(node.id).interfaces[0].trafficFilters.inbound,3100);
    lab.redoTopology();
    const restored=fresh();
    assert.ok(restored.hydrate(copy(lab.serialize())));
    restored.startSimulation();
    const router=restored.getNode(node.id);
    assert.equal(Object.keys(router.interfaces[0].trafficFilters).length,0);
    restored.cli(router,'sys','undo acl Lab','return');
    assert.equal(router.interfaces[1].trafficFilters.inbound,undefined);
    assert.equal(router.interfaces[1].trafficFilters.outbound,'lab');
  });

  test(page+' QA123 | v2 补零端口重发保留规则与计数，改端口重新匹配',()=>{
    const lab=fresh(), [source,router,,dest]=lab.startLab('lab-static');
    lab.cli(router,'sys','acl 3100','rule 5 deny tcp destination-port eq 80','rule 10 deny tcp source-port range 21 23',
      'quit','int g0/0/0','traffic-filter inbound acl 3100','return');
    const data=copy(lab.serialize());
    const old=data.nodes[1].acls[3100].rules;
    old[0].destinationPort='00080';
    old[1].sourcePort={op:'range',lo:'00021',hi:'00023'};
    assert.ok(lab.hydrate(data));
    lab.startSimulation();
    const {live,check}=withRedo(lab,router),send=terminal(lab,live,true);
    const list=live.acls[3100].rules;
    const allowed=(destinationPort,sourcePort)=>lab.endpointReachabilityStatus(source.id,dest.id,
      {protocol:'tcp',destinationPort,sourcePort,countAcl:false}).ok;
    send('sys');send('acl 3100');
    list[0].matches=7;
    assertQuiet(monitor(lab,()=>{
      send('rule 5 deny tcp destination-port eq www');
      send('rule 10 deny tcp source-port range ftp telnet');
      assert.equal(live.acls[3100].rules,list);
      assert.equal(list[0].matches,7);
      assert.equal(allowed(80,20),false);
      assert.equal(allowed(81,21),false);
      assert.equal(allowed(81,23),false);
      assert.equal(allowed(81,24),true);
      check();
    }));
    send('rule 5 deny tcp destination-port eq 81');
    assert.equal(allowed(80,20),true);
    assert.equal(allowed(81,20),false);
    lab.undoTopology();
    assert.equal(allowed(80,20),false);
    lab.redoTopology();
    assert.equal(allowed(81,20),false);
  });
}
