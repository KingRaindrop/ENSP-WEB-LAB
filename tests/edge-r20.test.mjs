import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {bridge,campus,probes} from './edge-r20.mjs';

function terminal(lab,node,popup){
  lab.handleNodeClick(node.id);
  const session=lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:node.id,terminalId:'campus'});
  const output=lab.createMockElement(),win={querySelector:()=>output};
  const send=c=>popup?lab.runVrpWindowCommand(win,node,session,c):lab.runCommand(c);
  const run=c=>{
    const r=send(c);
    assert.ok(r.ok&&!r.stale,c+' '+(r.error||r.warning));
    return r;
  };
  const change=c=>assert.equal(run(c).mutated,true,c);
  const reject=c=>{
    const r=send(c);
    assert.ok(!r.ok&&(r.error||r.warning)&&!r.stale&&!r.action&&!r.viewChanged&&!r.mutated&&!r.runtimeChanged,c);
  };
  const show=(c,re)=>{
    const r=run(c),text=r.outputs.map(o=>o.text).join('\n');
    assert.equal(r.effect,'readonly',c);
    assert.ok(!r.viewChanged&&!r.runtimeChanged&&!r.mutated,c);
    assert.match(text,re,c+' '+text);
    return text;
  };
  run('system-view');
  return {run,change,reject,show};
}

const route='ip route-static 192.168.2.0 24 10.0.0.2';
function staticPath(node){
  assert.deepEqual(copy(node.routes),[{dest:'192.168.2.0',mask:'255.255.255.0',nextHop:'10.0.0.2',preference:60}]);
}
function removeStaging({change},gateway) {
  change('vlan batch 801 802 803');
  assert.deepEqual(copy(gateway.vlans),['10','20','801','802','803']);
  change('undo vlan 801');
  assert.deepEqual(copy(gateway.vlans),['10','20','802','803']);
  change('undo vlan batch 802 803');
  assert.deepEqual(copy(gateway.vlans),['10','20']);
}

for(const cloud of [false,true]){
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes))test(page+' QA'+id+' | 首败与反例六点',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    rows.forEach((r,i)=>{
      assert.equal(r.correct,points[i]);
      if(id.includes(':range')||id.includes(':all')||id.startsWith('131'))assert.deepEqual(r,{...quiet,correct:points[i]});
      if(['129:control','130:control'].includes(id))assert.equal(r.writes,2*points[i]);
    });
  });

  for(const popup of [false,true]){
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA129 | 来向 VID 匹配时接收，回程剥签，错配、恢复及重新打开项目',()=>{
      const lab=createLab({cloud});
      const {edge,access,client,server,ping}=bridge(lab);
      const {run,change}=terminal(lab,edge,popup);
      run('int g0/0/2');
      change('port link-type hybrid');
      change('port hybrid pvid vlan 10');
      change('port hybrid tagged vlan 10');
      const l2=lab.EnspLab.Engine.L2,port=access.interfaces[0];
      assert.deepEqual(copy(l2.switchEgressFrame(port,'10')),{vlan:'10',tagged:false});
      assert.equal(l2.switchEgressFrame(port,'20'),null);
      const http=()=>lab.simulateHttpRequest(client,'192.168.5.3',80,'/').includes('200 OK');
      assert.ok(ping()&&ping(server,client)&&http());
      const other=terminal(lab,access,!popup);
      other.show('display mac-address vlan 10',/VLAN 10\s+GE0\/0\/1\s+dynamic PC1/);
      other.run('int g0/0/1');
      other.change('port default vlan 20');
      assert.ok(!ping()&&!http());
      other.change('port default vlan 10');
      assert.ok(ping()&&http());
      lab.hydrate(copy(lab.serialize()));
      lab.startSimulation();
      assert.ok(ping());
      assert.equal(lab.getNode(edge.id).interfaces[1].hybridTagged[0],'10');
    });

    test(label+' QA129 | 接口视图退役临时 VLAN 和 RIP，静态替代与过滤器恢复',()=>{
      const lab=createLab({cloud}),{gateway,ping,http}=campus(lab);
      lab.cli(gateway,'sys','rip 1','version 2','network 10.0.0.0','return');
      assert.ok(ping()&&http());
      const cli=terminal(lab,gateway,popup),{run,change,reject,show}=cli;
      run('interface vlanif 10');
      change('sysname Floor');
      assert.equal(gateway.name,'Floor');
      change('dhcp enable');
      assert.ok(gateway.dhcpEnabled);
      removeStaging(cli,gateway);
      change(route);
      staticPath(gateway);
      change('undo rip 1');
      assert.equal(gateway.rip.process,'');
      assert.ok(http());
      change('undo '+route);
      assert.ok(!gateway.routes.length&&!ping());
      change(route);
      change('acl number 3100');
      change('rule 5 deny tcp destination-port eq 80');
      change('rule 10 permit ip');
      run('interface vlanif 10');
      change('traffic-filter inbound acl 3100');
      assert.ok(ping()&&!http());
      show('display acl 3100',/deny tcp .*matches 1/);
      assertQuiet(monitor(lab,()=>{
        reject('undo acl 3100 extra');
        reject('undo vlan batch 10 4095');
        reject('ip route-static 192.168.2.0 33 10.0.0.2');
        assert.equal(run(route).mutated,false);
        assert.equal(run('dhcp enable').mutated,false);
        assert.equal(gateway.acls[3100].rules[0].matches,1);
      }));
      change('undo acl 3100');
      assert.equal(gateway.acls[3100],undefined);
      assert.equal(gateway.interfaces.find(i=>i.name==='Vlanif10').trafficFilters.inbound,undefined);
      assert.ok(ping()&&http());
    });

    test(label+' QA130 | VLAN 视图从静态切到 RIP 和 OSPF，DHCP、NAT、过滤、上联故障及恢复',()=>{
      const lab=createLab({cloud}),{gateway,client,ping,http}=campus(lab);
      const {run,change,reject,show}=terminal(lab,gateway,popup);
      run('vlan 10');
      change('sysname Campus');
      assert.equal(gateway.name,'Campus');
      change('dhcp enable');
      change('ip pool CAMPUS');
      change('network 192.168.1.0 mask 24');
      change('gateway-list 192.168.1.1');
      run('int vlanif 10');
      change('dhcp select global');
      run('quit');
      change('nat address-group 5 203.0.113.10 203.0.113.20');
      run('vlan 10');
      change('acl number 3100');
      change('rule 5 permit ip');
      run('int vlanif 20');
      change('traffic-filter outbound acl 3100');
      change('nat outbound 3100 address-group 5');
      run('vlan 10');
      show('display dhcp',/Vlanif10[\s\S]*Pool CAMPUS : network 192\.168\.1\.0\/24 gateway 192\.168\.1\.1/);
      assert.equal(lab.requestDhcpLease(client).ip,'192.168.1.2');
      assert.equal(client.gateway,'192.168.1.1');
      change(route);
      staticPath(gateway);
      assert.ok(ping()&&http());
      change('undo '+route);
      assert.ok(!gateway.routes.length&&!http());
      change('rip 1');
      change('version 2');
      change('network 10.0.0.0');
      run('vlan 10');
      show('display rip',/Learned RIP routes : 1/);
      show('display rip route',/192\.168\.2\.0\/24\s+1\s+10\.0\.0\.2\s+Vlanif20/);
      assert.ok(ping()&&http());
      change('ospf 1');
      run('area 0');
      change('network 10.0.0.0 0.0.0.255');
      run('vlan 10');
      show('display ospf',/Router ID 192\.168\.1\.1/);
      show('display ospf peer',/AR1 Full 10\.0\.0\.2 Vlanif20 Area 0/);
      show('display ospf routing',/192\.168\.2\.0\/24 OSPF Pre 10 Cost 2 via 10\.0\.0\.2/);
      show('display ip routing-table',/OSPF Pre 10[\s\S]*RIP Pre 100/);
      change('undo rip 1');
      show('display rip route',/empty|not enabled/i);
      assert.ok(ping()&&http());
      show('display nat',/address-group 5[\s\S]*Vlanif20[\s\S]*nat outbound 3100/);
      show('display nat address-group 5',/203\.0\.113\.10 203\.0\.113\.20/);
      show('display nat outbound',/Vlanif20[\s\S]*nat outbound 3100 address-group 5/);
      show('display traffic-filter applied-record',/Vlanif20\s+outbound acl 3100/);
      assert.match(run('ping 192.168.2.10').outputs[0].text,/5 packet.*received/);
      assert.match(run('tracert 192.168.2.10').outputs[0].text,/1 10\.0\.0\.2[\s\S]*2 192\.168\.2\.10/);
      show('display arp all',/10\.0\.0\.2.*AR1/);
      show('display acl all',/3100[\s\S]*matches [1-9]/);
      run('reset acl counter 3100');
      show('display acl 3100',/matches 0/);
      const lease=client.dhcpLease,acl=gateway.acls[3100],rule=acl.rules[0];
      assertQuiet(monitor(lab,()=>{
        reject('undo rip 65536');
        reject('reset acl counter 3100 extra');
        reject('display nat address-group 256');
        reject('tracert 192.168.2.256');
        reject('ping 192.168.2.10 extra');
        run('reset acl counter 3100');
        show('display acl 3100',/matches 0/);
        assert.equal(client.dhcpLease,lease);
        assert.equal(gateway.acls[3100].rules[0],rule);
      }));
      run('int vlanif 20');
      change('shutdown');
      run('vlan 10');
      show('display ospf peer',/No peer/);
      show('display ospf routing',/No OSPF route/);
      assert.ok(!ping()&&!http());
      run('int vlanif 20');
      change('undo shutdown');
      run('vlan 10');
      show('display ospf peer',/Full 10\.0\.0\.2/);
      assert.ok(ping()&&http());
      change('undo acl 3100');
      show('display traffic-filter applied-record',/No traffic-filter/);
      show('display nat outbound',/inactive: ACL 3100 is missing or empty/);
      show('display nat address-group 5',/203\.0\.113\.10/);
      change('acl number 3100');
      change('rule 5 permit ip');
      assert.doesNotMatch(show('display nat outbound',/nat outbound 3100/),/inactive/);
      assert.ok(http());
    });

    test(label+' QA131 | 基本与高级 ACL 交接、端口和 MAC 核验、保存与重做隔离',()=>{
      const lab=createLab({cloud}),{gateway,ping,http}=campus(lab);
      lab.cli(gateway,'sys','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 3',
        'rip 1','version 2','network 10.0.0.0','acl number 3000','rule 5 permit ip','return');
      assert.ok(ping());
      const cli=terminal(lab,gateway,popup),{run,change,show}=cli;
      change('acl number 2000');
      change('rule 5 deny source 192.168.1.0 0.0.0.255');
      change('sysname PolicyCore');
      assert.equal(gateway.name,'PolicyCore');
      change('dhcp enable');
      assert.ok(gateway.dhcpEnabled);
      removeStaging(cli,gateway);
      change(route);
      staticPath(gateway);
      change('undo rip 1');
      assert.equal(gateway.rip.process,'');
      assert.ok(http());
      change('undo '+route);
      assert.ok(!gateway.routes.length&&!ping());
      change(route);
      run('interface vlanif 10');
      change('traffic-filter inbound acl 2000');
      assert.ok(!ping()&&!http());
      run('acl number 2000');
      show('display acl 2000',/^Basic ACL 2000[\s\S]*matches 2/);
      show('display acl all',/^Basic ACL 2000[\s\S]*Advanced ACL 3000/);
      change('rule 5 permit source 192.168.1.0 0.0.0.255');
      assert.ok(http()&&ping());
      show('display acl 2000',/permit ip source 192\.168\.1\.0[\s\S]*matches 2/);
      show('display mac-address',/VLAN 10\s+GE1\/0\/1\s+dynamic PC1/);
      show('display mac-vlan mac-address all',/5489-9801-0001\s+10\s+3/);
      show('display port vlan',/GE1\/0\/1\s+VLAN 10\s+access/);
      show('display vlan brief',/20\s+UT: GE1\/0\/2/);
      lab.saveProjectCopy();
      lab.addAnnotationAt({x:50,y:50});
      lab.undoTopology();
      lab.startSimulation();
      const redo=lab.state.redoHistory[0],live=lab.getNode(gateway.id);
      assert.ok(redo&&ping()&&http());
      const current=terminal(lab,live,popup);
      current.run('acl number 2000');
      const read=startMeter(lab);
      assert.equal(current.run('save').action,'save');
      lab.clock.tick(700);
      assert.equal(read().writes,2);
      const rules=live.acls[2000].rules,rule=rules[0],hits=rule.matches,ports=live.interfaces;
      const learned=current.show('display mac-address',/dynamic PC1/);
      assertQuiet(monitor(lab,()=>{
        current.reject('display acl 2000 extra');
        current.reject('save override');
        current.reject('clear all');
        current.reject('undo vlan 4095');
        current.reject('undo vlan batch 10 4095');
        assert.equal(current.run('clear').action,'clear');
        assert.equal(current.run('save').action,'save');
        current.show('display acl all',/^Basic ACL 2000[\s\S]*Advanced ACL 3000/);
        assert.equal(current.show('display mac-address',/dynamic PC1/),learned);
        assert.equal(lab.state.redoHistory[0],redo);
        assert.equal(lab.getNode(gateway.id),live);
        assert.equal(live.interfaces,ports);
        assert.equal(live.acls[2000].rules,rules);
        assert.equal(rules[0],rule);
        assert.ok(live.running);
        assert.equal(rule.matches,hits);
      }));
      current.change('rule 5 deny source 192.168.1.0 0.0.0.255');
      assert.equal(lab.state.redoHistory.length,0);
      assert.ok(!ping());
      lab.hydrate(copy(lab.serialize()));
      lab.startSimulation();
      assert.ok(!ping());
      const restored=terminal(lab,lab.getNode(gateway.id),popup);
      restored.run('acl number 2000');
      restored.change('rule 5 permit source 192.168.1.0 0.0.0.255');
      assert.ok(ping());
    });
  }
}

// 32 层接入，2 个分区、8 个汇聚、32 个接入交换机、128 名用户，另保留直连基线。
function district(lab){
  const {gateway,router,server,ping}=campus(lab);
  lab.cli(gateway,'sys','vlan 30','int vlanif 30','ip address 192.168.3.1 24','quit',
    'ospf 1','area 0','network 10.0.0.0 0.0.0.255','network 192.168.3.0 0.0.0.255',
    'acl number 3100','rule 5 deny tcp destination-port eq 80','rule 10 permit ip',
    'int vlanif 30','traffic-filter inbound acl 3100','return');
  Object.assign(server.services.dns,{enabled:true,records:{'campus.test':'192.168.2.10'}});
  const {Topology,appStore}=lab.EnspLab,project=appStore.domains.project;
  const add=t=>Topology.addDevice(project,t,null,{running:true});
  const trunk=iface=>Object.assign(iface,{linkType:'trunk',pvid:'1',trunkAllow:['10','30']});
  const attach=(upstream,port)=>{
    const sw=add('switch');
    Topology.addLink(project,upstream.id,sw.id);
    trunk(upstream.interfaces[port]);
    trunk(sw.interfaces[0]);
    sw.vlans=['10','30'];
    return sw;
  };
  let zone,group;
  const floors=[];
  for(let i=0;i<32;i++){
    if(i%16===0)zone=attach(gateway,2+i/16);
    if(i%4===0)group=attach(zone,1+(i%16)/4);
    const floor=attach(group,1+i%4);
    floors.push(Array.from({length:4},(_,j)=>{
      const user=add('client'),subnet=j%2?3:1;
      Topology.addLink(project,floor.id,user.id);
      floor.interfaces[j+1].vlan=String(subnet*10);
      Object.assign(user.interfaces[0],{ip:'192.168.'+subnet+'.'+(20+2*i+Math.floor(j/2)),mask:'24'});
      user.gateway='192.168.'+subnet+'.1';
      user.dns='192.168.2.10';
      return user;
    }));
  }
  lab.startSimulation();
  return {floors,gateway,router,server,ping};
}

for(const cloud of [false,true])test((cloud?'CF':'根版')+' QA130 | 174 节点双 VLAN、域名和 HTTP 隔离，汇聚故障及恢复',()=>{
  const lab=createLab({cloud}),{gateway,floors,server,ping}=district(lab);
  assert.equal(lab.state.nodes.length,174);
  assert.equal(lab.state.links.length,173);
  const request=user=>lab.simulateHttpRequest(user,'campus.test',80,'/').includes('200 OK');
  let users=0,allowed=0,blocked=0;
  const rows=monitor(lab,i=>{
    for(const [j,user] of floors[i-1].entries()){
      assert.equal(lab.runPing(user.id,server.id).result,'Success',user.name);
      users++;
      if(j%2){
        assert.ok(!request(user));
        blocked++;
      }else{
        assert.ok(request(user));
        allowed++;
      }
    }
  },()=>({users,allowed,blocked,hits:gateway.acls[3100].rules[0].matches}));
  rows.forEach((r,i)=>{
    assert.equal(r.users,4*points[i]);
    assert.equal(r.allowed,2*points[i]);
    assert.equal(r.blocked,2*points[i]);
    assert.equal(r.hits,r.blocked);
    assert.equal(r.history,0);
    assert.equal(r.writes,0);
  });
  const {run,change}=terminal(lab,gateway,false);
  run('interface g1/0/3');
  change('shutdown');
  assert.ok(!request(floors[0][0])&&request(floors[31][0])&&ping());
  change('undo shutdown');
  assert.ok(request(floors[0][0])&&!request(floors[0][1]));
  run('acl number 3100');
  change('rule 5 permit tcp destination-port eq 80');
  assert.ok(request(floors[0][1])&&request(floors[31][3]));
});
