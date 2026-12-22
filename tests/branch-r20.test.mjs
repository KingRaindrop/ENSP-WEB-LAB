import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { monitor, points, quiet, assertQuiet, copy } from './gates-r9.mjs';
import { services } from './workflow-r17.mjs';
import { probes, summaryLab, dualPath } from './branch-r20.mjs';

function session(lab,node,popup) {
  lab.handleNodeClick(node.id);
  const out=lab.createMockElement(),win={querySelector:()=>out};
  const terminal=lab.EnspLab.CLI.createSession({nodeId:node.id,projectId:lab.state.project.id,terminalId:'branch20'});
  return (command,mode,ok=true)=>{
    const result=popup ? lab.runVrpWindowCommand(win,node,terminal,command) : lab.runCommand(command);
    assert.equal(result.ok,ok,command+' '+result.error);
    if(mode) assert.equal(result.nextView.mode,mode,command);
    if(!ok) assert.equal(result.mutated,false);
    return result.outputs.map(row=>row.text).join('\n');
  };
}

function branch(lab,popup) {
  const {client,left,right,server,lease}=services(lab);
  assert.equal(lease.ip,'192.168.1.2');
  for(const router of [left,right]) {
    router.routes=[];
    const lan=router===left?'192.168.1.0':'192.168.2.0';
    lab.cli(router,'sys','rip 1','version 2','network 10.0.0.0','network '+lan,'return');
  }
  lab.cli(left,'sys','nat address-group 5 203.0.113.10 203.0.113.20','acl number 3120','rule 5 permit ip',
    'int g0/0/1','traffic-filter outbound acl 3120','nat outbound 3120 address-group 5','return');
  const send=session(lab,left,popup);
  send('sys','system');
  const web=()=>lab.simulateHttpRequest(client,'lab.test',80,'/').includes('READY');
  const path=()=>lab.runPing(client.id,server.id).result;
  const table=()=>lab.displayRoutingTableText(left);
  assert.match(table(),/192\.168\.2\.0\/24 RIP Pre 100 Cost 1 via 10\.0\.0\.2 GE0\/0\/1/);
  assert.equal(web(),true);
  assert.equal(left.acls['3120'].rules[0].matches,2);
  return {client,left,right,server,send,web,path,table};
}

const staticRoute='ip route-static 192.168.2.0 24 10.0.0.2';
const staticEntry=/192\.168\.2\.0\/24 Static Pre 60 via 10\.0\.0\.2/;
const ospfEntry=/192\.168\.2\.0\/24 OSPF Pre 10 Cost 2 via 10\.0\.0\.2 GE0\/0\/1/;
const ripEntry=/192\.168\.2\.0\/24 RIP/;

for(const cloud of [false,true]) {
  const fresh=()=>createLab({cloud});
  const page=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 版本重放、RIP 传播或 DHCP 租约六点',()=>{
    const {rows,verdict,reason}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    assert.deepEqual(rows,points.map(good=>({...quiet,unchanged:key!=='133-2',good})));
  });

  test(page+' QA133 | 接口的可用地址恰为较小地址池的网络号，回退网关须按租约掩码判定',()=>{
    const lab=fresh();
    const {server,client,pool}=dualPath(lab);
    pool.gateway='';
    pool.network='192.168.40.128';
    pool.mask='25';
    server.interfaces[0].ip='192.168.40.128';
    assertQuiet(monitor(lab,()=>{
      assert.equal(lab.requestDhcpLease(client).ok,false);
      assert.equal(client.interfaces[0].ip,'');
    }));
    server.interfaces[0].ip='192.168.40.129';
    const lease=lab.requestDhcpLease(client);
    assert.equal(lease.ip,'192.168.40.130');
    assert.equal(lease.gateway,'192.168.40.129');
    assert.equal(lab.runPing(client.id,server.id).result,'Success');
  });

  test(page+' QA133 | 备用二层路径、双断、池迁移、竞争池与持久恢复',()=>{
    const lab=fresh();
    const {server,client,primary,backup,pool}=dualPath(lab);
    const renew=()=>lab.requestDhcpLease(client);
    primary.loss=100;
    assert.equal(renew().ip,'192.168.40.2');
    const old=client.dhcpLease;
    backup.loss=100;
    assertQuiet(monitor(lab,()=>{
      assert.equal(renew().ok,false);
      assert.equal(client.dhcpLease,old);
    }));
    primary.loss=0;
    assert.equal(renew().unchanged,true);
    assert.equal(lab.runPing(client.id,server.id).result,'Success');
    assertQuiet(monitor(lab,()=>{
      primary.loss=100;
      assert.equal(renew().ok,false);
      backup.loss=0;
      assert.equal(renew().unchanged,true);
      backup.loss=100;
      primary.loss=0;
      assert.equal(renew().unchanged,true);
      assert.equal(client.dhcpLease,old);
    }));
    lab.cli(server,'sys','ip pool LAN','gateway-list 192.168.40.255');
    assert.equal(pool.gateway,'192.168.40.255');
    assertQuiet(monitor(lab,()=>{
      assert.equal(renew().ok,false);
      assert.equal(client.dhcpLease,old);
      assert.equal(client.gateway,'192.168.40.1');
    }));
    lab.cli(server,'sys','ip pool FAILOVER','network 192.168.40.0 mask 24','gateway-list 192.168.40.254');
    assert.equal(renew().poolName,'FAILOVER');
    assert.equal(client.gateway,'192.168.40.254');
    lab.cli(server,'sys','ip pool LAN','gateway-list 192.168.40.1');
    assert.equal(renew().poolName,'FAILOVER');
    lab.cli(server,'sys','ip pool FAILOVER','gateway-list 192.168.41.1');
    assert.equal(renew().poolName,'LAN');
    assert.equal(client.gateway,'192.168.40.1');
    const restored=fresh();
    assert.ok(restored.hydrate(copy(lab.serialize())));
    restored.startSimulation();
    assert.equal(restored.requestDhcpLease(restored.getNode(client.id)).gateway,'192.168.40.1');
    assert.equal(restored.runPing(client.id,server.id).result,'Success');
  });

  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA132 | RIP-2 跨主类汇总、撤销、静默恢复与旧版本字段重发',()=>{
      const lab=fresh();
      const {a,b}=summaryLab(lab);
      lab.cli(b,'sys','int loopback 1','ip address 10.33.0.1 25','return');
      lab.saveProjectCopy();
      lab.addAnnotationAt({x:130,y:200});
      lab.undoTopology();
      lab.startSimulation();
      const live=lab.getNode(b.id),redo=lab.state.redoHistory[0];
      assert.ok(redo);
      const send=session(lab,live,popup);
      send('sys');send('rip 1','rip');
      const table=()=>lab.displayRoutingTableText(lab.getNode(a.id));
      const networks=live.rip.networks;
      live.rip.version=2;
      assert.match(table(),/172\.19\.8\.0\/24 RIP/);
      assertQuiet(monitor(lab,()=>{
        send('version 2','rip');
        send('summary sometimes','rip',false);
        send('summary always extra','rip',false);
        assert.equal(live.rip.version,2);
        assert.equal(live.rip.networks,networks);
        assert.equal(lab.state.redoHistory[0],redo);
      }));
      send('version 1');
      assert.equal(live.rip.version,'1');
      assert.doesNotMatch(table(),/172\.19\./);
      send('version 2');
      send('summary always');
      assert.match(send('display rip'),/Enabled \(always\)/);
      assert.match(table(),/172\.19\.0\.0\/16 RIP/);
      assert.doesNotMatch(table(),/172\.19\.8\.0\/24/);
      assert.match(table(),/10\.33\.0\.0\/25 RIP/);
      const text=send('display current-configuration');
      assert.match(text,/summary always/);
      const restored=fresh();
      assert.ok(restored.hydrate(copy(lab.serialize())));
      restored.startSimulation();
      assert.match(restored.displayRoutingTableText(restored.getNode(a.id)),/172\.19\.0\.0\/16 RIP/);
      send('silent-interface g0/0/0');
      assert.doesNotMatch(table(),/172\.19\./);
      send('undo silent-interface g0/0/0');
      assert.match(table(),/172\.19\.0\.0\/16 RIP/);
      send('undo summary');
      assert.match(table(),/172\.19\.8\.0\/24 RIP/);
      lab.applyVrpConfig(live,text);
      assert.equal(live.rip.summaryAlways,true);
      send('summary');
      assert.match(table(),/172\.19\.8\.0\/24 RIP/);
      assert.doesNotMatch(send('display current-configuration'),/summary always/);
    });

    test(label+' QA132 | 分支从 RIP 迁移到 OSPF，静态兜底、边界访问与远程管理',()=>{
      const lab=fresh();
      const {send,web,path,table,client,left,right}=branch(lab,popup);
      send('rip 1','rip');
      assert.match(send('display dhcp'),/Pool LAN .*gateway 192\.168\.1\.1 dns 192\.168\.2\.10/);
      assert.match(send('display vlan'),/GE0\/0\/0\s+VLAN 1/);
      assert.match(send('display mac-vlan'),/MAC-VLAN table is empty/);
      assert.match(send('display mac-address'),/MAC address table is empty/);
      send('vlan batch 210 211 212');
      assert.equal(left.vlans.join(),'210,211,212');
      send('undo vlan 210');
      assert.equal(left.vlans.join(),'211,212');
      send('undo vlan batch 211 212');
      assert.equal(left.vlans.length,0);
      send('reset acl counter 3120');
      assert.equal(left.acls['3120'].rules[0].matches,0);
      assert.match(send('display nat'),/nat outbound 3120 address-group 5/);
      assert.match(send('display nat address-group'),/5 203\.0\.113\.10 203\.0\.113\.20/);
      send('undo acl 3120');
      assert.match(send('display nat outbound'),/inactive: ACL 3120/);
      send('acl number 3120','acl');
      send('rule 5 permit ip');
      send('rip 1');
      assert.doesNotMatch(send('display nat outbound'),/inactive/);
      send('sysname EDGE');
      assert.equal(left.name,'EDGE');
      send('aaa','aaa');
      send('local-user tech password cipher Lab@1234');
      assert.equal(left.users[0].name,'tech');
      send('rip 1');
      send('user-interface vty 0 4','user-interface');
      send('authentication-mode aaa');
      assert.equal(left.userInterfaces[0].authenticationMode,'aaa');
      send('rip 1');
      send('dhcp enable');
      send('ip pool LAN','ip-pool');
      assert.equal(lab.requestDhcpLease(client).unchanged,true);
      send('rip 1');
      send(staticRoute);
      assert.match(table(),staticEntry);
      send('ospf 1','ospf');
      send('area 0');send('network 0.0.0.0 255.255.255.255');
      lab.cli(right,'sys','ospf 1','area 0','network 0.0.0.0 255.255.255.255');
      assert.match(table(),ospfEntry);
      lab.handleNodeClick(left.id);
      send('return');send('sys');send('rip 1');
      send('undo '+staticRoute);
      assert.doesNotMatch(table(),staticEntry);
      assert.equal(web(),true);
      const wan=lab.state.links.find(link=>[link.a,link.b].includes(left.id)&&[link.a,link.b].includes(right.id));
      wan.loss=100;
      assert.doesNotMatch(table(),/192\.168\.2\.0\/24/);
      assert.equal(web(),false);
      wan.loss=0;
      assert.match(table(),ospfEntry);
      assert.match(table(),ripEntry);
      assert.equal(path(),'Success');
      assert.equal(web(),true);
      send('save');
      assertQuiet(monitor(lab,()=>{send('clear','rip');send('save','rip');send('dhcp enable','rip');}));
    });

    test(label+' QA133 | 地址池视图修复 DNS、边界 ACL，停 RIP 后静态接管并恢复',()=>{
      const lab=fresh();
      const {send,web,table,client,left,right,path}=branch(lab,popup);
      send('ip pool LAN','ip-pool');
      assert.match(send('display version'),/AR2220 Simulator/);
      assert.match(send('display ospf'),/No peer found/);
      assert.match(send('display rip'),/RIP process : 1\s+RIP version : 2/);
      assert.match(send('display rip route'),/192\.168\.2\.0\/24\s+1\s+10\.0\.0\.2/);
      assert.match(send('display acl 3120'),/matches 2/);
      send('reset acl counter 3120');
      assert.equal(left.acls['3120'].rules[0].matches,0);
      assert.match(send('display nat address-group'),/5 203\.0\.113\.10/);
      send('undo acl 3120');
      assert.match(send('display nat outbound'),/inactive/);
      send('acl 3120','acl');
      send('rule 5 permit ip');
      send('ip pool LAN');
      send('acl number 3120','acl');
      assert.equal(left.acls['3120'].rules.length,1);
      send('ip pool LAN');
      assert.doesNotMatch(send('display nat outbound'),/inactive/);
      send('vlan 401','vlan');
      send('ip pool LAN');
      send('vlan batch 402 403');
      assert.equal(left.vlans.join(),'401,402,403');
      send('undo vlan 401');
      assert.equal(left.vlans.join(),'402,403');
      send('undo vlan batch 402 403');
      assert.equal(left.vlans.length,0);
      send('sysname BRANCH');
      assert.equal(left.name,'BRANCH');
      send('dhcp enable');
      send('ip pool STAGING','ip-pool');
      send('network 192.168.7.0 mask 24');
      assert.equal(left.dhcpPools[1].network,'192.168.7.0');
      send('ip pool LAN','ip-pool');
      send('dns-list 192.168.2.11');
      assert.equal(lab.requestDhcpLease(client).dns,'192.168.2.11');
      assert.equal(web(),false);
      assert.equal(path(),'Success');
      send('dns-list 192.168.2.10');
      assert.equal(lab.requestDhcpLease(client).dns,'192.168.2.10');
      assert.equal(web(),true);
      send('undo rip 1','ip-pool');
      assert.doesNotMatch(table(),ripEntry);
      assert.equal(web(),false);
      send(staticRoute);
      assert.match(table(),staticEntry);
      assert.equal(web(),false);
      lab.cli(right,'sys','ip route-static 192.168.1.0 24 10.0.0.1','return');
      assert.equal(web(),true);
      lab.handleNodeClick(left.id);
      send('sys');send('ip pool LAN');
      send('rip 1','rip');
      send('version 2');send('network 10.0.0.0');send('network 192.168.1.0');
      assert.equal(web(),true);
      send('ip pool LAN');
      send('undo '+staticRoute);
      assert.doesNotMatch(table(),staticEntry);
      assert.match(table(),ripEntry);
      lab.cli(right,'sys','undo ip route-static 192.168.1.0 24 10.0.0.1','return');
      assert.equal(right.routes.length,0);
      assert.match(lab.displayRoutingTableText(right),/192\.168\.1\.0\/24 RIP/);
      assert.equal(web(),true);
      lab.handleNodeClick(left.id);
      send('sys');send('ip pool LAN');
      send('save');
      assertQuiet(monitor(lab,()=>{
        send('clear','ip-pool');send('save','ip-pool');
        send('ip pool LAN','ip-pool');
        assert.equal(lab.requestDhcpLease(client).unchanged,true);
      }));
      send('system-view','system');
    });
  }
}
