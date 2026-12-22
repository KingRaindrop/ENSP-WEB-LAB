import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {bridge,campus} from './edge-r20.mjs';
import {probes} from './edge-r21.mjs';

function branch(cloud) {
  const lab=createLab({cloud});
  const {client,server,gateway,ping}=campus(lab);
  lab.cli(gateway,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.255','network 192.168.1.0 0.0.0.255',
    'rip 1','version 2','network 10.0.0.0','network 192.168.1.0','return');
  Object.assign(server.services.dns,{enabled:true,records:{'campus.test':'192.168.2.10'}});
  client.dns='192.168.2.10';
  const web=(port=80)=>lab.simulateHttpRequest(lab.getNode(client.id),'campus.test',port,'/').includes('200 OK');
  assert.ok(ping()&&web());
  return {lab,client,gateway,server,ping,web};
}

for(const cloud of [false,true]){
  const page=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes))test(page+' QA'+key+' | 逐版本六点断言与正常控制',()=>{
    const {rows,verdict,reason}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS',reason);
    rows.forEach((row,i)=>{
      const {correct,count,...stats}=row;
      assert.equal(correct,points[i]);
      if(key.startsWith('140-1'))assert.equal(count,3);
      if(key.startsWith('140-2'))assert.equal(count,2);
      if(key==='140:control'){
        assert.equal(row.history,2*points[i]);
        assert.equal(row.writes,2*points[i]);
        assert.equal(row.edits,2*points[i]);
      }else assert.deepEqual(stats,quiet);
    });
  });

  for(const popup of [false,true]){
    const side=page+(popup?' 浮窗':' 底栏');
    for(const type of ['access','trunk','hybrid'])test(side+' QA139 | '+type+' 预置源 MAC、Hybrid 接管和恢复',async()=>{
      const lab=createLab({cloud});
      const {client,edge,server,ping}=bridge(lab);
      client.mac='5489-9801-0001';
      lab.cli(edge,'sys','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 7','int g0/0/1','port link-type '+type,'mac-vlan enable','return');
      const {node,run,stable,reject,show}=checkpoint(lab,edge.id,popup);
      const iface=node.interfaces[0],bindings=node.macVlans,member=bindings[0],raw=lab.buildConfig(node);
      const allowed=iface.trunkAllow,tagged=iface.hybridTagged,untagged=iface.hybridUntagged;
      run('sys');run('int GE0/0/1');
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('PORT LINK-TYPE '+type.toUpperCase()).mutated,false);
        assert.equal(run('mac-vlan enable').mutated,false);
        reject('port link-type '+type+' 10');
        reject('undo mac-vlan enable 10');
        reject('port hybrid tagged vlan 10 4095');
        show('display this',/mac-vlan enable/);
        show('display mac-vlan mac-address all',/5489-9801-0001\s+10\s+7/);
        assert.equal(iface.macVlanEnabled,true);
        assert.equal(iface.trunkAllow,allowed);
        assert.equal(iface.hybridTagged,tagged);
        assert.equal(iface.hybridUntagged,untagged);
        assert.equal(node.macVlans,bindings);
        assert.equal(bindings[0],member);
        assert.equal(lab.buildConfig(node),raw);
        stable();
      }));
      run('port link-type hybrid');
      run('port hybrid pvid vlan 20');
      run('port hybrid untagged vlan 10 - 20');
      assert.equal(lab.state.redoHistory.length,0);
      assert.ok(ping()&&ping(server,client));
      const flow=monitor(lab,()=>{
        assert.equal(run('undo mac-vlan enable').mutated,true);
        assert.equal(ping(),false);
        lab.clock.tick(700);
        assert.equal(run('mac-vlan enable').mutated,true);
        assert.ok(ping());
      });
      assert.deepEqual(flow.map(r=>[r.writes,r.edits]),points.map(n=>[2*n,2*n]));
      const text=await readDeviceZip(lab,node);
      assert.match(text,/mac-vlan enable/);
      assert.ok(ping());
      const other=terminal(lab,edge.id,!popup);
      other.run('sys');other.run('int g0/0/1');
      other.run('port link-type access');
      assert.equal(node.interfaces[0].macVlanEnabled,false);
      assert.ok(!ping());
      lab.undoTopology();
      assert.ok(lab.getNode(edge.id).interfaces[0].macVlanEnabled&&ping());
      lab.redoTopology();
      assert.equal(lab.getNode(edge.id).interfaces[0].macVlanEnabled,false);
    });

    test(side+' QA140 | 显式和自动序号边界、重复条件与命中保留、真修改和恢复',async()=>{
      const {lab,gateway,ping,web}=branch(cloud);
      lab.cli(gateway,'sys','acl number 3100','rule 0 permit icmp','rule deny tcp destination-port eq www',
        'rule 4294967294 permit ip','int vlanif 10','traffic-filter inbound acl 3100','return');
      const {node,run,stable,reject,show}=checkpoint(lab,gateway.id,popup);
      assert.ok(ping()&&!web());
      const rules=node.acls[3100].rules,block=rules[1],hits=block.matches;
      assert.deepEqual(copy(rules.map(r=>r.seq)),[0,5,4294967294]);
      assert.ok(hits>0);
      run('sys');run('acl 3100');
      assertQuiet(monitor(lab,()=>{
        for(const line of ['rule 4294967295 deny ip','rule 9007199254740992 deny ip','rule -1 permit udp',
          'rule 5.1 permit ip','undo rule 4294967295','undo rule -1','rule deny ip',
          'rule 5 permit udp destination-port neq 65536','rule 5 permit tcp source-port neq',
          'rule 5 permit icmp destination-port neq 0'])reject(line);
        for(const c of ['rule 000 permit icmp','rule permit ip','rule deny tcp dest-port eq 00080','rule 4294967294 permit ip'])
          assert.equal(run(c).mutated,false);
        show('display acl 3100',/rule 4294967294 permit ip/);
        assert.equal(node.acls[3100].rules,rules);
        assert.equal(rules[1],block);
        assert.equal(block.matches,hits);
        stable();
      }));
      const meter=startMeter(lab);
      assert.equal(run('undo rule 4294967294').mutated,true);
      lab.clock.tick(700);
      assert.deepEqual([meter().history,meter().writes,meter().redo],[1,1,-1]);
      assert.equal(run('rule permit udp').mutated,true);
      assert.equal(node.acls[3100].rules.at(-1).seq,10);
      assert.equal(run('rule 11 deny tcp destination-port eq www').mutated,true);
      assert.ok(!web());
      assert.equal(run('rule 5 permit tcp destination-port eq 80').mutated,true);
      assert.ok(ping()&&web());
      lab.undoTopology();assert.ok(!web());
      lab.redoTopology();assert.ok(web());
      const restored=lab.getNode(node.id);
      const text=await readDeviceZip(lab,restored);
      assert.match(text,/rule 11 deny tcp/);
      assert.deepEqual(copy(restored.acls[3100].rules.map(r=>r.seq)),[0,5,10,11]);
      assert.ok(web());
    });

    test(side+' QA140 | 原文按序导入、越界行保留、显式重复和隐式撤销隔离',async()=>{
      const lab=createLab({cloud}),[,router]=lab.startLab('lab-static');
      const raw=['acl number 3100',' rule deny tcp destination-port eq www',' rule deny tcp destination-port eq 80',
        ' undo rule 5',' rule 4294967295 deny ip',' undo rule 4294967295',' rule 4294967294 permit udp',
        ' rule permit tcp',' #','return'].join('\n');
      lab.applyVrpConfig(router,raw);
      const ids=()=>copy(router.acls[3100].rules.map(r=>r.seq));
      assert.deepEqual(ids(),[10,4294967294]);
      const {run}=terminal(lab,router.id,popup);
      run('sys');run('acl 3100');
      assert.equal(run('rule deny tcp destination-port eq 80').mutated,false);
      assert.equal(run('rule 15 deny tcp destination-port eq 80').mutated,true);
      assert.deepEqual(ids(),[10,15,4294967294]);
      const text=await readDeviceZip(lab,router);
      assert.match(text,/rule 4294967295 deny ip/);
      assert.match(text,/undo rule 4294967295/);
      assert.deepEqual(ids(),[10,15,4294967294]);
    });

    test(side+' QA140 | neq 配置、别名、端口边界、请求和反向应答、重载',async()=>{
      const {lab,client,gateway,server,ping,web}=branch(cloud);
      lab.cli(gateway,'sys','acl number 3100','rule 5 deny tcp destination-port neq www',
        'rule 10 deny udp destination-port neq domain','rule 15 permit ip','int vlanif 10','traffic-filter inbound acl 3100','return');
      const {run,reject,show,stable,node}=checkpoint(lab,gateway.id,popup);
      const policy=lab.EnspLab.Engine.Policy;
      const evaluate=(protocol,destinationPort)=>policy.evaluateAcl(node,'3100','192.168.1.10','192.168.2.10',{protocol,destinationPort});
      run('sys');run('acl 3100');
      const rules=node.acls[3100].rules;
      assert.ok(ping()&&web());
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('rule deny tcp destination-port neq 00080').mutated,false);
        assert.equal(run('rule 10 deny udp destination-port neq 53').mutated,false);
        reject('rule 5 deny udp destination-port neq bgp');
        reject('rule 5 deny tcp destination-port neq 80 81');
        reject('rule 5 deny tcp destination-port neq -1');
        reject('rule 5 deny tcp destination-port neq 80 dest-port gt 80');
        for(const [protocol,except] of [['tcp',80],['udp',53]]){
          for(const n of [0,1,except-1,except,except+1,65534,65535])
            assert.equal(evaluate(protocol,n),n===except?'permit':'deny');
          for(const invalid of [undefined,null,'','xyz',65536,-1])assert.equal(evaluate(protocol,invalid),'permit');
        }
        show('display acl 3100',/destination-port neq 80[\s\S]*destination-port neq 53/);
        assert.equal(node.acls[3100].rules,rules);
        stable();
      }));
      run('rule 5 deny tcp destination-port neq 443');
      assert.ok(ping()&&!web());
      assert.ok(node.acls[3100].rules[0].matches>0);
      run('rule 5 deny tcp destination-port neq 80');
      assert.ok(web());
      run('acl 3101');run('rule 5 deny tcp source-port neq 443');
      run('int vlanif 10');run('traffic-filter outbound acl 3101');
      assert.ok(ping()&&!web());
      assert.ok(node.acls[3101].rules[0].matches>0);
      run('acl 3101');run('rule 5 deny tcp source-port neq www');
      assert.ok(web());
      run('rule 10 deny tcp source-port neq 65535 destination-port neq 0');
      const port=node.acls[3101].rules[1];
      assert.equal(policy.aclRuleMatches(port,'192.168.2.10','192.168.1.10',{protocol:'tcp',sourcePort:0,destinationPort:65535}),true);
      assert.equal(policy.aclRuleMatches(port,'192.168.2.10','192.168.1.10',{protocol:'tcp',sourcePort:65535,destinationPort:65535}),false);
      assert.equal(policy.aclRuleMatches(port,'192.168.2.10','192.168.1.10',{protocol:'tcp',sourcePort:0,destinationPort:0}),false);
      run('undo rule 10');
      assert.match(await readDeviceZip(lab,node),/source-port neq 80/);
      lab.hydrate(copy(lab.serialize()));lab.startSimulation();
      assert.ok(web()&&lab.runPing(server.id,client.id).result==='Success');
    });

    test(side+' QA141 | NAT 地址池临界值、冲突、占用保护、ACL 失效与恢复',()=>{
      const {lab,gateway,ping,web}=branch(cloud);
      lab.cli(gateway,'sys','nat address-group 0 203.0.113.1 203.0.113.1',
        'nat address-group 255 203.0.113.2 203.0.113.6','acl number 3100','rule permit ip','int vlanif 20',
        'nat outbound 3100 address-group 0','return');
      const {node,run,reject,show,stable}=checkpoint(lab,gateway.id,popup);
      run('sys');run('int vlanif 20');
      const groups=node.natAddressGroups,port=node.interfaces.find(p=>p.name==='Vlanif20'),bindings=port.natOutbound;
      assertQuiet(monitor(lab,()=>{
        reject('nat outbound 3100 address-group 256');
        reject('nat outbound 3100 address-group 254');
        reject('nat outbound 4000 address-group 255');
        reject('undo nat outbound 3100 address-group 0 extra');
        assert.equal(run('nat outbound 3100 address-group 0').mutated,false);
        run('quit');
        reject('nat address-group 256 203.0.113.1 203.0.113.1');
        reject('nat address-group 7 203.0.113.6 203.0.113.7');
        reject('nat address-group 8 203.0.113.9 203.0.113.8');
        reject('undo nat address-group 0');
        show('display nat address-group 255',/203\.0\.113\.2 203\.0\.113\.6/);
        show('display nat outbound',/address-group 0/);
        run('int vlanif 20');
        assert.equal(node.natAddressGroups,groups);
        assert.equal(port.natOutbound,bindings);
        assert.equal(bindings.length,1);
        stable();
      }));
      assert.ok(web()&&ping());
      run('undo nat outbound 3100 address-group 0');run('quit');run('undo nat address-group 0');
      run('int vlanif 20');run('nat outbound 3100 address-group 255');
      assert.doesNotMatch(show('display nat outbound',/address-group 255/),/inactive/);
      run('undo acl 3100');
      show('display nat outbound',/inactive: ACL 3100/);
      run('acl number 3100');run('rule 5 permit ip');
      assert.doesNotMatch(show('display nat outbound',/address-group 255/),/inactive/);
      assert.ok(web());
    });
  }
}

// 保留一台总部直连终端。每个区域有 4 个汇聚，汇聚下各 4 栋，每栋两层，每层四台用户设备。
function districts(cloud) {
  const {lab,gateway,server,ping,web}=branch(cloud);
  lab.cli(gateway,'sys','vlan 30','int vlanif 30','ip address 192.168.3.1 24','quit',
    'ospf 1','area 0','network 192.168.3.0 0.0.0.255','rip 1','network 192.168.3.0',
    'acl number 3100','rule 0 deny tcp destination-port neq 443','rule 5 permit ip',
    'int vlanif 30','traffic-filter inbound acl 3100','return');
  const {Topology,appStore}=lab.EnspLab,project=appStore.domains.project;
  const add=type=>Topology.addDevice(project,type,null,{running:true});
  const trunk=port=>Object.assign(port,{linkType:'trunk',pvid:'1',trunkAllow:['10','30']});
  function attach(upstream,index) {
    const sw=add('switch');
    Topology.addLink(project,upstream.id,sw.id);
    trunk(upstream.interfaces[index]);trunk(sw.interfaces[0]);
    sw.vlans=['10','30'];
    return sw;
  }
  let district,distribution;
  const buildings=Array.from({length:32},(_,i)=>{
    if(i%16===0)district=attach(gateway,2+i/16);
    if(i%4===0)distribution=attach(district,1+(i%16)/4);
    const building=attach(distribution,1+i%4);
    return Array.from({length:2},(_,j)=>{
      const floor=attach(building,j+1);
      return Array.from({length:4},(_,k)=>{
        const user=add('client'),net=k%2?3:1;
        Topology.addLink(project,floor.id,user.id);
        floor.interfaces[k+1].vlan=String(net*10);
        Object.assign(user.interfaces[0],{ip:'192.168.'+net+'.'+(20+4*i+2*j+Math.floor(k/2)),mask:'24'});
        user.gateway='192.168.'+net+'.1';
        user.dns='192.168.2.10';
        return user;
      });
    }).flat();
  });
  lab.startSimulation();
  return {lab,gateway,server,ping,web,buildings};
}

for(const cloud of [false,true])test((cloud?'CF':'根版')+' QA141 | 366 节点园区、两业务 VLAN、DNS、ACL 分流及跨协议切换恢复',()=>{
  const {lab,gateway,server,ping,web,buildings}=districts(cloud);
  assert.equal(lab.state.nodes.length,366);
  assert.equal(lab.state.links.length,365);
  const http=user=>lab.simulateHttpRequest(lab.getNode(user.id),'campus.test',80,'/');
  const echo=user=>lab.runPing(user.id,server.id).result;
  const employee=buildings[0][0],guest=buildings.at(-1).at(-1),other=buildings.at(-1)[0];
  let allowed=0,blocked=0,reached=0;
  const flow=monitor(lab,n=>{
    for(const [k,user] of buildings[n-1].entries()){
      assert.equal(echo(user),'Success',user.name);
      reached++;
      if(k%2===0){assert.match(http(user),/200 OK/);allowed++;}
      else {assert.match(http(user),/ACL 3100/);blocked++;}
    }
  },()=>({reached,allowed,blocked,hits:gateway.acls[3100].rules[0].matches}));
  flow.forEach((r,i)=>{
    const n=points[i];
    assert.deepEqual([r.reached,r.allowed,r.blocked,r.hits,r.history,r.writes],[8*n,4*n,4*n,4*n,0,0]);
  });
  const {run,show}=terminal(lab,gateway.id,cloud);
  const verify=()=>{
    assert.match(http(employee),/200 OK/);
    assert.match(http(other),/200 OK/);
    assert.equal(echo(guest),'Success');
    assert.match(http(guest),/ACL 3100/);
  };
  run('sys');
  show('display ip routing-table',/OSPF Pre 10[\s\S]*RIP Pre 100/);
  run('int g1/0/3');run('shutdown');
  assert.equal(echo(employee),'Failed');
  assert.match(http(other),/200 OK/);
  assert.match(http(guest),/ACL 3100/);
  assert.ok(ping()&&web());
  run('undo shutdown');verify();
  run('int vlanif 20');run('ospf enable 1 area 9');
  show('display ospf peer',/No peer/);
  assert.doesNotMatch(show('display ip routing-table',/192\.168\.2\.0\/24 RIP/),/192\.168\.2\.0\/24 OSPF/);
  verify();
  run('shutdown');
  assert.equal(echo(employee),'Failed');
  assert.equal(echo(guest),'Failed');
  assert.ok(!web()&&!ping());
  run('undo shutdown');verify();
  show('display ospf peer',/No peer/);
  run('undo ospf enable');
  show('display ospf peer',/Full 10\.0\.0\.2/);
  show('display ip routing-table',/OSPF Pre 10[\s\S]*RIP Pre 100/);
  verify();
  run('acl number 3100');
  run('rule 0 deny tcp destination-port neq www');
  assert.match(http(guest),/200 OK/);
  run('rule 0 deny tcp destination-port neq 443');
  verify();
  lab.hydrate(copy(lab.serialize()));lab.startSimulation();
  verify();
});
