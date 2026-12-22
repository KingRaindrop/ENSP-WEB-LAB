import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {copy,assertQuiet,monitor,points,startMeter} from './gates-r9.mjs';
import {terminal,checkpoint} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {campus} from './edge-r20.mjs';
import {probes} from './policy-r22.mjs';

function site(cloud){
  const lab=createLab({cloud});
  const {client,gateway,router,server,ping}=campus(lab);
  lab.cli(gateway,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.255','network 192.168.1.0 0.0.0.255',
    'rip 1','version 2','network 10.0.0.0','network 192.168.1.0','return');
  Object.assign(server.services.dns,{enabled:true,records:{'branch.test':'192.168.2.10'}});
  client.dns='192.168.2.10';
  const web=()=>lab.simulateHttpRequest(lab.getNode(client.id),'branch.test',80,'/').includes('200 OK');
  const deliver=(protocol,destinationPort)=>lab.endpointReachabilityStatus(client.id,server.id,
    {protocol,destinationPort,countAcl:false}).ok;
  assert.ok(ping()&&web());
  return {lab,gateway,router,ping,web,deliver};
}

for(const cloud of [false,true]){
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes))test(page+' QA'+id+' | 存量 ACL 绑定与 NAT 状态对照',()=>{
    const {verdict,reason,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS',reason);
    assert.deepEqual(rows.map(({correct})=>correct),points);
    assertQuiet(rows.map(({correct,...stats})=>stats));
  });
  for(const popup of [false,true]){
    const side=page+(popup?' 浮窗':' 底栏');
    test(side+' QA152 | 访客端口放行、首条匹配、双向访问交接与撤销',async()=>{
      const {lab,gateway,ping,web,deliver}=site(cloud);
      lab.cli(gateway,'sys','acl 3000','rule 5 deny tcp destination-port eq 80',
        'acl Branch-A','rule 5 deny tcp source-port eq 80','int vlanif 10',
        'traffic-filter inbound acl 3000','traffic-filter outbound acl Branch-A','return');
      const {node,run,show,reject,stable}=checkpoint(lab,gateway.id,popup);
      const port=node.interfaces.find(p=>p.name==='Vlanif10'),filters=port.trafficFilters;
      const rules=node.acls[3000].rules,block=rules[0],reply=node.acls['Branch-A'].rules[0];
      assert.ok(ping()&&!web()&&block.matches>0&&!reply.matches);
      const hits=block.matches;
      run('sys');
      assertQuiet(monitor(lab,()=>{
        reject('acl 3000 extra');reject('acl Lab!');reject('acl Lab - A');
        reject('acl number 3000 extra');reject('acl number 3000!');reject('acl number number');
        reject('undo acl 3000 extra');reject('undo acl number 3000 more');
        reject('display acl number');reject('display acl number 3000 extra');reject('display acl 3001');
        reject('reset acl counter 3000 extra');reject('reset acl counter 3999');
        show('display acl number 3000',/destination-port eq 80/);
        show('display acl 3000',/rule 5 deny tcp/);
        run('acl 3000');
        reject('rule -1 permit ip');reject('rule 4294967295 deny ip');reject('rule 1 deny icmp destination-port eq 80');
        reject('rule permit udp destination-port eq 65536');reject('rule permit icmp destination-port eq 80');
        reject('rule permit tcp source any source any');reject('rule deny udp destination-port eq 65536');
        reject('rule deny icmp destination-port eq 80');reject('rule deny tcp source any source any');
        reject('undo rule -1');reject('undo rule 4294967295');reject('undo rule 5 extra');
        run('int vlanif 10');
        reject('traffic-filter inbound acl number');reject('traffic-filter outbound acl NuMbEr');
        reject('traffic-filter inbound acl 3000 extra');reject('traffic-filter outbound acl 3000 extra');
        reject('traffic-filter inbound acl Branch-A!');reject('traffic-filter outbound acl Branch-A!');
        assert.equal(run('traffic-filter inbound acl 3000').mutated,false);
        assert.equal(run('traffic-filter outbound acl Branch-A').mutated,false);
        assert.equal(port.trafficFilters,filters);
        assert.deepEqual(copy(filters),{inbound:'3000',outbound:'Branch-A'});
        assert.equal(node.acls[3000].rules,rules);
        assert.equal(rules[0],block);assert.equal(block.matches,hits);
        assert.equal(deliver('tcp',80),false);assert.equal(deliver('tcp',81),true);
        stable();run('quit');
      }));
      const meter=startMeter(lab);
      assert.equal(run('reset acl counter 3000').runtimeChanged,true);
      lab.clock.tick(700);
      assert.deepEqual([block.matches,meter().history,meter().writes],[0,0,0]);
      assertQuiet(monitor(lab,()=>{assert.equal(run('reset acl counter 3000').runtimeChanged,false);stable();}));
      run('acl 3999');run('rule permit tcp destination-port eq 1');run('rule permit udp destination-port eq 65535');
      run('rule 4294967294 deny ip');run('acl number 3999');
      assert.deepEqual(copy(node.acls[3999].rules.map(r=>r.seq)),[5,10,4294967294]);
      run('int vlanif 10');run('traffic-filter inbound acl 3999');
      assert.ok(deliver('tcp',1)&&deliver('udp',65535)&&!deliver('tcp',2)&&!deliver('udp',65534));
      assert.ok(!web()&&!ping());
      run('acl 3999');run('rule 0 permit ip');
      assert.ok(ping()&&!web()&&reply.matches>0);
      run('undo rule 0');assert.ok(!ping());
      run('undo rule 5');assert.ok(!deliver('tcp',1)&&deliver('udp',65535));
      run('acl Branch-A');run('rule deny tcp destination-port eq 1');run('rule deny udp destination-port eq 65535');
      run('int vlanif 10');run('traffic-filter inbound acl Branch-A');run('traffic-filter outbound acl 3000');
      assert.ok(!deliver('tcp',1)&&!deliver('udp',65535)&&deliver('tcp',2)&&deliver('udp',65534));
      assert.ok(ping()&&web());
      run('quit');run('undo acl Branch-A');
      assert.deepEqual(copy(filters),{outbound:'3000'});
      assert.ok(deliver('tcp',1)&&deliver('udp',65535));
      lab.undoTopology();assert.equal(deliver('tcp',1),false);
      lab.redoTopology();assert.equal(deliver('tcp',1),true);
      const other=terminal(lab,node.id,!popup);
      other.run('sys');other.run('undo acl number 3000');
      const live=lab.getNode(node.id);
      assert.deepEqual(copy(live.interfaces.find(p=>p.name==='Vlanif10').trafficFilters),{});
      const text=await readDeviceZip(lab,live);
      assert.doesNotMatch(text,/traffic-filter|Branch-A|acl number 3000/);
      assert.match(text,/rule 4294967294 deny ip/);
      assert.ok(ping()&&web());
    });

    test(side+' QA152 | 原文中错误表名不替换有效过滤，重配后保留扩展行并复核双向',async()=>{
      const {lab,router,ping,web}=site(cloud);
      const text=lab.buildConfig(router).replace('interface GE0/0/0',
        'acl number 3000\n rule 5 deny tcp destination-port eq www\n#\ninterface GE0/0/0\n'+
        ' traffic-filter inbound acl 3000\n traffic-filter inbound acl number\n traffic-filter outbound acl NUMBER');
      lab.applyVrpConfig(router,text);
      assert.ok(ping()&&!web());
      assert.deepEqual(copy(router.interfaces[0].trafficFilters),{inbound:'3000'});
      const {run,show}=terminal(lab,router.id,popup);
      run('sys');run('acl number _number_');run('rule 5 permit ip');
      run('acl number Number-A');run('rule 5 deny tcp source-port eq 80');
      run('int g0/0/0');run('traffic-filter inbound acl _number_');assert.ok(web());
      run('traffic-filter outbound acl Number-A');assert.ok(!web());
      show('display acl number Number-A',/source-port eq 80/);
      const saved=await readDeviceZip(lab,router);
      assert.match(saved,/traffic-filter inbound acl number\s/);
      assert.match(saved,/traffic-filter outbound acl NUMBER\s/);
      assert.deepEqual(copy(router.interfaces[0].trafficFilters),{inbound:'_number_',outbound:'Number-A'});
      assert.ok(ping()&&!web());
      lab.hydrate(copy(lab.serialize()));lab.startSimulation();
      assert.ok(ping()&&!web());
    });

    test(side+' QA153 | 旧表、无效原文和自定义规则的读取与激活判断一致',()=>{
      const lab=createLab({cloud}),[,router]=lab.startLab('lab-static');
      lab.cli(router,'sys','acl 3000','rule 5 permit ip','int g0/0/1','nat outbound 3000','return');
      const {node,run,show,stable}=checkpoint(lab,router.id,popup);
      run('sys');run('int g0/0/1');
      const binding=node.interfaces[1].natOutbound[0];
      const legacy=node.aclRules=['rule 5 permit ip'];
      delete node.acls[3000];
      assertQuiet(monitor(lab,()=>{
        assert.doesNotMatch(show('display nat outbound',/nat outbound 3000/),/inactive/);
        show('display acl number 3000',/rule 5 permit ip/);
        assert.ok(!run('nat outbound 3000').warning);
        assert.equal(node.aclRules,legacy);assert.equal(node.acls[3000],undefined);
        assert.equal(legacy[0],'rule 5 permit ip');
        assert.equal(node.interfaces[1].natOutbound[0],binding);
        stable();
      }));
      delete node.aclRules;
      const invalid={seq:5,raw:'rule 5 deny tcp destination-port eq 65536'};
      const rules=[invalid];
      node.acls[3000]={id:'3000',rules};
      assertQuiet(monitor(lab,()=>{
        show('display acl 3000',/<empty>/);
        show('display nat outbound',/inactive: ACL 3000 is missing or empty/);
        assert.match(run('nat outbound 3000').warning,/inactive/);
        assert.equal(node.acls[3000].rules,rules);assert.equal(rules[0],invalid);
        assert.deepEqual(Object.keys(invalid),['seq','raw']);stable();
      }));
      const custom={seq:10,action:'permit',protocol:'ip',matches:7,notes:'keep'};
      rules.push(custom);
      assertQuiet(monitor(lab,()=>{
        assert.doesNotMatch(show('display nat',/nat outbound 3000/),/inactive/);
        show('display acl 3000',/rule 10 permit ip.*matches 7/);
        assert.equal(node.acls[3000].rules,rules);assert.equal(rules.length,2);
        assert.equal(rules[1],custom);assert.equal(custom.matches,7);
        assert.equal(custom.notes,'keep');assert.equal(custom.source,undefined);
        stable();
      }));
      const snapshot=copy(lab.serialize());
      const incoming=snapshot.nodes.find(n=>n.id===node.id);
      incoming.acls={};incoming.aclRules=legacy;
      assert.ok(lab.hydrate(snapshot));lab.startSimulation();
      const after=terminal(lab,node.id,!popup);
      after.show('display acl number 3000',/rule 5 permit ip/);
      assert.doesNotMatch(after.show('display nat outbound',/nat outbound 3000/),/inactive/);
    });

    test(side+' QA153 | 两池相邻、备用 Easy IP、出口故障与策略恢复',async()=>{
      const {lab,router,ping,web}=site(cloud);
      const setup=terminal(lab,router.id,popup);
      setup.run('sys');setup.run('acl 2000');setup.run('rule permit source 192.168.1.0 0.0.0.255');
      setup.run('acl number 2000');setup.show('display acl 2000',/Basic ACL 2000/);
      setup.run('acl 3000');setup.run('rule permit ip');setup.run('acl 3001');setup.run('rule permit ip');setup.run('quit');
      setup.run('nat address-group 0 203.0.113.1 203.0.113.2');setup.run('nat address-group 255 203.0.113.3 203.0.113.4');
      setup.run('int g0/0/1');setup.run('nat outbound 3000 address-group 0');
      setup.run('int g0/0/2');setup.run('nat outbound 3001');
      setup.show('display nat outbound interface GE0/0/2',/Easy IP requires/);
      setup.run('ip address 198.51.100.1 24');setup.run('return');
      const {node,run,show,reject,stable}=checkpoint(lab,router.id,popup);
      const [,main,backup]=node.interfaces,groups=node.natAddressGroups;
      const active=main.natOutbound[0],standby=backup.natOutbound[0],pool=groups[0];
      run('sys');
      assertQuiet(monitor(lab,()=>{
        reject('nat address-group -1 203.0.113.1 203.0.113.2');reject('nat address-group 256 203.0.113.1 203.0.113.2');
        reject('nat address-group 1 203.0.113.2 203.0.113.1');reject('nat address-group 1 203.0.113.2 203.0.113.3');
        reject('undo nat address-group -1');reject('undo nat address-group 256');
        reject('undo nat address-group 0 extra');reject('undo nat address-group 0');
        run('nat address-group 0 203.0.113.1 203.0.113.2');run('nat address-group 255 203.0.113.3 203.0.113.4');
        reject('display nat outboundx');reject('display nat address-groupX');
        reject('display nat address-group -1');reject('display nat address-group 256');reject('display nat address-group 0 extra');
        reject('display nat outbound interface');reject('display nat outbound interface GE0/0/2 extra');
        show('display nat',/address-group 255[\s\S]*nat outbound 3001/);
        show('display nat address-group all',/203\.0\.113\.2[\s\S]*203\.0\.113\.3/);
        assert.doesNotMatch(show('display nat address-group 0',/203\.0\.113\.1 203\.0\.113\.2/),/255/);
        assert.doesNotMatch(show('display nat outbound all',/nat outbound 3000 address-group 0/),/inactive/);
        assert.doesNotMatch(show('display nat outbound interface GE0/0/2',/nat outbound 3001/),/inactive|3000/);
        run('int g0/0/1');run('nat outbound 3000 address-group 0');
        reject('nat outbound 1999');reject('nat outbound 4000');reject('nat outbound 3000 extra');
        reject('nat outbound 3000 address-group 256');reject('undo nat outbound 3000 extra');
        reject('undo nat outbound 1999');reject('undo nat outbound 4000');reject('undo nat outbound 3000 address-group 256');
        run('int g0/0/2');run('nat outbound 3001');run('quit');
        assert.equal(node.natAddressGroups,groups);assert.equal(groups[0],pool);assert.equal(groups.length,2);
        assert.equal(main.natOutbound[0],active);assert.equal(backup.natOutbound[0],standby);
        stable();
      }));
      assert.ok(ping()&&web());
      run('int g0/0/1');run('shutdown');
      show('display nat outbound interface GE0/0/1',/inactive: interface is down/);
      assert.doesNotMatch(show('display nat outbound interface GE0/0/2',/3001/),/inactive/);
      assert.ok(!ping()&&!web());
      run('undo shutdown');assert.ok(ping()&&web());
      run('undo nat outbound 3000 address-group 0');run('quit');run('undo nat address-group 0');
      assert.deepEqual(copy(groups.map(g=>g.id)),['255']);
      run('int g0/0/1');run('nat outbound 3000 address-group 255');run('quit');
      run('undo acl number 3000');
      show('display nat outbound all',/inactive: ACL 3000/);
      run('acl 3000');run('rule 5 permit ip');
      assert.doesNotMatch(show('display nat outbound all',/3000 address-group 255/),/inactive/);
      const restored=await readDeviceZip(lab,node);
      assert.doesNotMatch(restored,/address-group 0/);
      assert.equal(main.natOutbound[0].group,'255');assert.equal(backup.natOutbound[0].acl,'3001');
      assert.ok(ping()&&web());
    });
  }
}
