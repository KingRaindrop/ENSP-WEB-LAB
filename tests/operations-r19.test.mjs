import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {probes} from './operations-r19.mjs';

import {terminal, checkpoint} from './terminal-session.mjs';

// 先将新产生的探测报文保存到历史项目与自动存档，再测内容相同的连续保存。
function saveTraffic(lab,run) {
  const read=startMeter(lab);
  assert.equal(run('save').action,'save');
  lab.clock.tick(700);
  assert.equal(read().writes,2);
  assert.equal(read().history,0);
}

function branch(lab) {
  const [client,left,right,host]=lab.startLab('lab-static');
  for(const [router,lan] of [[left,1],[right,2]]) {
    lab.cli(router,'sys','dhcp enable','ip pool FLOOR','network 192.168.'+lan+'.0 mask 24','gateway-list 192.168.'+lan+'.1',
      'aaa','local-user Demo privilege level 0','local-user Ops privilege level 15','local-user Ops service-type ssh',
      'user-interface vty 0 4','authentication-mode aaa','acl number 3100','rule 5 permit ip',
      'interface g0/0/0','dhcp select global','traffic-filter inbound acl 3100','quit',
      'ospf 1','area 0','network 10.0.0.0 0.0.0.3','network 192.168.'+lan+'.0 0.0.0.255',
      'rip 1','version 2','network 10.0.0.0','network 192.168.'+lan+'.0','return');
  }
  return {client,left,right,host};
}

function uplinkChecks({show},healthy) {
  show('display device',/AR_Left AR2220 interfaces:4/);
  show('display topology',/AR_Right\s+AR2220\s+Running/);
  show('display version',/AR2220 Simulator[\s\S]+Uptime/);
  show('display interface brief',healthy?/10\.0\.0\.1\s+up/:/10\.0\.0\.1\s+down/);
  show('display ip interface brief',/GE0\/0\/0\s+192\.168\.1\.1\s+up/);
  show('display interface GigabitEthernet 0/0/1',healthy?/current state : UP/:/current state : DOWN/);
  const current=show('display current-configuration interface GE0/0/1',/ip address 10\.0\.0\.1 30/);
  assert.doesNotMatch(current,/GE0\/0\/0|local-user/);
  assert.match(current,healthy?/ undo shutdown/:/^ shutdown$/m);
  show('display ospf',/Router ID 192\.168\.1\.1/);
  show('display ospf peer',healthy?/AR_Right Full 10\.0\.0\.2/:/No peer/);
  const destination=/192\.168\.2\.0\/24/;
  show('display ospf routing',healthy?destination:/No OSPF route/);
  show('display rip',healthy?/Learned RIP routes : 1/:/Learned RIP routes : 0/);
  show('display rip route',healthy?destination:/empty/i);
  const direct=show('dis ip route protocol direct',/192\.168\.1\.0\/24 Direct/);
  assert.doesNotMatch(direct,/Static|OSPF|RIP/);
  const fixed=show('display ip routing-table protocol static',/Static Pre 60 via 10\.0\.0\.2/);
  assert.doesNotMatch(fixed,/Direct|OSPF|RIP/);
  const ospf=show('display ip routing-table protocol OSPF',healthy?/OSPF Pre 10/:/empty/);
  const rip=show('display ip routing-table protocol rip',healthy?/RIP Pre 100/:/empty/);
  assert.doesNotMatch(ospf,/Direct|RIP|Static/);
  assert.doesNotMatch(rip,/Direct|OSPF|Static/);
  show('display dhcp',/Pool FLOOR : network 192\.168\.1\.0\/24 gateway 192\.168\.1\.1/);
  show('display acl all',/3100[\s\S]*permit ip/);
  show('display acl 3100',/rule 5 permit ip/);
  show('display traffic-filter applied-record',/GE0\/0\/0\s+inbound\s+acl 3100/);
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) test(page+' QA'+id+' | 视图输出与副作用六点',()=>{
    const {rows,verdict}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    assert.deepEqual(rows,points.map(correct=>({...quiet,correct})));
  });
  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA124 | AAA 授权、VTY 管理及远端可达性，另一会话关闭上联再恢复',()=>{
      const lab=createLab({cloud}),{client,left,host}=branch(lab);
      const current=checkpoint(lab,left.id,popup);
      const {run,show,reject,stable,node}=current;
      const peer=terminal(lab,left.id,!popup);
      const path=()=>lab.endpointReachabilityStatus(client.id,host.id,{countAcl:false,protocol:'icmp'}).ok;
      run('system-view');
      assert.ok(!run('aaa').mutated);
      const local=show('display this',/Demo privilege level 0/);
      assert.match(local,/Ops service-type ssh[\s\S]*Ops privilege level 15/);
      assert.doesNotMatch(local,/service-type -/);
      assert.match(run('help').outputs[0].text,/local-user/);
      uplinkChecks(current,true);
      assert.ok(path());
      assert.match(run('ping 192.168.2.10').outputs[0].text,/5 packet.*received/i);
      show('display arp all',/10\.0\.0\.2.*AR_Right/);
      assert.match(run('tracert 192.168.2.10').outputs[0].text,/1 10\.0\.0\.2[\s\S]*2 192\.168\.2\.10/);
      saveTraffic(lab,run);
      const original=copy(node.users);
      assertQuiet(monitor(lab,()=>{
        for(const invalid of ['aaa extra','local-user Demo privilege level 16','local-user Ops service-type missing',
          'help aaa','save override','clear terminal','quit aaa','return user','system-view immediate','display this bad',
          'display version extra','display current-configuration interface GE0/0/ 1','display interface brief 1',
          'display arp all extra','ping 192.168.2.10 extra','display nat outbound interface GE0/0/ 1']) reject(invalid);
        assert.equal(run('save').action,'save');
        assert.equal(run('clear').action,'clear');
        assert.equal(show('display this',/aaa/),local);
        assert.equal(run('local-user Demo privilege level 00').mutated,false);
        assert.deepEqual(copy(node.users),original);
        stable();
      }));
      assert.ok(!run('user-interface vty 0 4').mutated);
      assert.match(run('help').outputs[0].text,/authentication-mode/);
      show('display this',/vty 0 4[\s\S]*authentication-mode aaa/);
      show('dis cu',/Ops privilege level 15[\s\S]*authentication-mode aaa/);
      assertQuiet(monitor(lab,()=>{
        reject('authentication-mode aaa extra');
        reject('user-interface vty 4 0');
        assert.ok(!run('authentication-mode aaa').mutated);
        assert.equal(run('save').action,'save');
        assert.equal(run('clear').action,'clear');
        stable();
      }));
      peer.run('sys');
      peer.run('int g0/0/1');
      assert.doesNotMatch(peer.show('display this',/ip address/),/port link-type|port default vlan/);
      const meter=startMeter(lab);
      assert.ok(peer.run('shutdown').mutated);
      lab.clock.tick(700);
      assert.equal(meter().writes,1);
      assert.ok(!path());
      uplinkChecks(current,false);
      show('display this',/authentication-mode aaa/);
      assert.ok(peer.run('undo shutdown').mutated);
      lab.clock.tick(700);
      assert.equal(meter().writes,2);
      assert.ok(path());
      uplinkChecks(current,true);
      run('ping 192.168.2.10');
      show('display arp',/10\.0\.0\.2.*AR_Right/);
      run('tracert 192.168.2.10');
      assert.equal(run('aaa').nextView.mode,'aaa');
      assert.ok(run('local-user Demo privilege level 3').mutated);
      show('display this',/Demo privilege level 3/);
      assert.ok(run('local-user Ops password simple LabOnly').mutated);
      assert.doesNotMatch(show('display this',/Ops privilege level 15/),/LabOnly/);
      assert.equal(run('quit').nextView.mode,'system');
      const saved=copy(lab.serialize()),restored=createLab({cloud});
      assert.ok(restored.hydrate(saved));restored.startSimulation();
      const reload=terminal(restored,left.id,popup);
      reload.run('sys');reload.run('aaa');
      reload.show('display this',/Demo privilege level 3/);
      assert.equal(restored.runPing(client.id,host.id).result,'Success');
    });

    test(label+' QA124 | 按端口核查配置与 NAT 绑定，错误分词不寻址，虚接口不创建',()=>{
      const lab=createLab({cloud}),[,left]=lab.startLab('lab-static');
      lab.cli(left,'sys','acl 2000','rule 5 permit source any','interface g0/0/1','nat outbound 2000','return');
      const {run,reject,show,node,stable}=checkpoint(lab,left.id,popup);
      run('sys');run('int g0/0/1');
      const size=node.interfaces.length;
      const config=show('display this',/nat outbound 2000/);
      assertQuiet(monitor(lab,()=>{
        for(const bad of ['display g0/0/ 1','dis int GE0/0/ 1','display ip interface GE0/0/ 1',
          'display current-configuration interface Vlanif 333','dis cu int GE0/0/ 1',
          'display current-configuration interface GE0/0/1 extra','display nat outbound interface GE0/0/ 1'])reject(bad);
        assert.equal(show('dis cur int GigabitEthernet 0/0/1',/ip address/),config);
        show('display nat outbound interface GigabitEthernet 0/0/1',/nat outbound 2000/);
        show('display interface g0/0/1',/10\.0\.0\.1/);
        assert.equal(node.interfaces.length,size);
        stable();
      }));
      assert.ok(run('undo nat outbound 2000').mutated);
      assert.doesNotMatch(show('dis cu int g0/0/1',/10\.0\.0\.1/),/nat outbound/);
      assert.ok(run('nat outbound 2000').mutated);
      assert.equal(show('display this',/nat outbound/),config);
    });

    test(label+' QA125 | 单臂互通按 VLAN 查表、撤销放行、学习失效、恢复和跨视图复核',()=>{
      const lab=createLab({cloud}),[a,b,sw,r]=lab.startLab('lab-trunk-stick');
      const {run,show,reject,stable}=checkpoint(lab,sw.id,popup);
      const ping=()=>lab.runPing(a.id,b.id).result;
      assert.equal(ping(),'Success');
      run('system-view');
      run('vlan 10');
      assert.match(run('help').outputs[0].text,/mac-vlan mac-address/);
      show('display this',/^vlan 10/);
      show('display topology',/PC_VLAN20.*Running/);
      show('display device',/S5700 S5700 interfaces:6/);
      show('display version',/S5700 Simulator/);
      show('display interface brief',/GE0\/0\/3\s+unassigned\s+up/);
      show('display ip interface brief',/GE0\/0\/1\s+unassigned\s+up/);
      show('display interface GE0/0/3',/Trunk allow-pass VLAN : 10 20/);
      show('display current-configuration interface GE0/0/3',/port trunk allow-pass vlan 10 20/);
      show('display port vlan',/GE0\/0\/3.*allow:\[10 20\]/);
      show('display mac-vlan mac-address all',/empty/);
      const all=show('display mac-address',/PC_VLAN10/);
      assert.match(all,/PC_VLAN20/);
      saveTraffic(lab,run);
      assertQuiet(monitor(lab,()=>{
        for(const bad of ['display port vlan bad','display vlan 0','display vlan 4095','display vlan 10 20',
          'display vlan 11','display mac-address vlan','display mac-address vlan 10 extra','display mac-address vlan 4095'])reject(bad);
        const only=show('dis vlan 010',/10\s+UT: GE0\/0\/1\s+TG: GE0\/0\/3/);
        assert.doesNotMatch(only,/GE0\/0\/2/);
        show('display vlan brief',/20\s+UT: GE0\/0\/2\s+TG: GE0\/0\/3/);
        const table=show('display mac-address vlan 10',/VLAN 10.*PC_VLAN10/);
        assert.doesNotMatch(table,/VLAN 20/);
        assert.equal(show('display mac-address',/PC_VLAN20/),all);
        assert.equal(run('save').action,'save');
        stable();
      }));
      run('interface GE0/0/3');
      assert.ok(run('undo port trunk allow-pass vlan 20').mutated);
      assert.equal(ping(),'Failed');
      assert.doesNotMatch(show('display vlan 20',/GE0\/0\/2/),/GE0\/0\/3/);
      assert.doesNotMatch(show('display mac-address vlan 20',/empty|VLAN 20/),/GE0\/0\/3/);
      show('display mac-address vlan 10',/PC_VLAN10/);
      assert.ok(run('port trunk allow-pass vlan 20').mutated);
      assert.equal(ping(),'Success');
      show('display mac-address vlan 20',/GE0\/0\/3.*AR_Stick/);
      const router=terminal(lab,r.id,popup);
      router.run('sys');
      router.run('int g0/0/0.10');
      const arp=router.show('display arp all',/192\.168\.10\.10/);
      assert.equal(router.show('display arp',/192\.168\.20\.10/),arp);
      router.reject('display interface g0/0/0.1 0');
      router.reject('display ip interface g0/0/0.1 0');
      const config=router.show('display this',/dot1q termination vid 10/);
      assert.equal(router.show('dis cu int GE0/0/0.10',/192\.168\.10\.1/),config);
      assert.doesNotMatch(config,/port default vlan|port link-type/);
    });
    test(label+' QA125 | Hybrid 在同一 VLAN 下切换去标签与带标签，支持边界及数值型存档',()=>{
      const lab=createLab({cloud});
      lab.loadTemplate('empty');
      const sw=lab.addDevice('switch');lab.startSimulation();
      const {run,show,reject}=terminal(lab,sw.id,popup);
      run('sys');run('vlan batch 10 20 4094');
      run('interface GE0/0/1');run('port link-type hybrid');
      run('port hybrid pvid vlan 20');run('port hybrid untagged vlan 10 20');
      run('port hybrid tagged vlan 4094');
      run('interface GE0/0/2');run('port link-type trunk');run('port trunk allow-pass vlan 10 to 20');
      run('interface Vlanif 10');
      sw.vlans=sw.vlans.map(Number);
      assertQuiet(monitor(lab,()=>{
        const text=show('display vlan 10',/UT: GE0\/0\/1\s+TG: GE0\/0\/2/);
        assert.doesNotMatch(text,/Vlanif/);
        show('display vlan 4094',/UT: -\s+TG: GE0\/0\/1/);
        reject('display vlan -1');
        reject('display vlan 10.0');
      }));
      run('interface GE0/0/1');
      run('port hybrid tagged vlan 10');
      show('display vlan 10',/UT: -\s+TG: GE0\/0\/1 GE0\/0\/2/);
      run('port hybrid untagged vlan 10');
      show('display vlan 10',/UT: GE0\/0\/1\s+TG: GE0\/0\/2/);
    });

    test(label+' QA125 | 分支上线，从系统和接口排查出口地址池、过滤与主备协议，权限变更后撤销',()=>{
      const lab=createLab({cloud}),{client,left,host}=branch(lab);
      const {run,show,reject}=terminal(lab,left.id,popup);
      run('sys');
      assert.ok(run('nat address-group 5 203.0.113.10 203.0.113.20').mutated);
      run('interface GE0/0/1');
      assert.ok(run('nat outbound 3100 address-group 5').mutated);
      const ping=()=>lab.runPing(client.id,host.id).result;
      assert.equal(ping(),'Success');
      // 验证实际流量产生的命中。NAT 仅验证配置关系，不以仿真 Ping 认定发生地址转换。
      const checkPolicy=()=>{
        show('display nat',/nat outbound 3100 address-group 5/);
        show('display nat address-group 5',/203\.0\.113\.10 203\.0\.113\.20/);
        show('display nat outbound interface g0/0/1',/interface GE0\/0\/1[\s\S]*nat outbound 3100/);
        show('display acl 3100',/matches [1-9]/);
        run('reset acl counter 3100');
        show('display acl all',/matches 0/);
        assert.equal(ping(),'Success');
        show('display acl all',/matches [1-9]/);
      };
      const checkService=()=>{
        uplinkChecks({show},true);
        const packet=run('ping 192.168.2.10');
        assert.match(packet.outputs[0].text,/5 packet.*received/i);
        assert.match(run('tracert 192.168.2.10').outputs[0].text,/1 10\.0\.0\.2[\s\S]*2 192\.168\.2\.10/);
        show('display arp all',/10\.0\.0\.2/);
        checkPolicy();
        saveTraffic(lab,run);
        assertQuiet(monitor(lab,()=>{
          assert.equal(run('save').action,'save');
          assert.equal(run('clear').action,'clear');
          reject('display ip routing-table protocol');
          reject('dis ip route protocol ospf all');
          reject('display nat address-group 256');
        }));
      };
      show('display this',/nat outbound 3100/);
      checkService();
      run('quit');
      show('display this',/nat address-group 5/);
      checkService();
      run('user-interface vty 0 4');
      checkPolicy();
      run('aaa');
      checkPolicy();
      assert.ok(run('local-user Demo privilege level 3').mutated);
      run('acl number 3100');
      assert.ok(run('rule 1 deny icmp').mutated);
      assert.equal(ping(),'Failed');
      show('display acl all',/rule 1 deny icmp.*matches [1-9]/);
      run('user-interface vty 0 4');
      show('display this',/authentication-mode aaa/);
      run('acl 3100');
      run('undo rule 1');
      assert.equal(ping(),'Success');
      run('aaa');
      run('local-user Demo privilege level 0');
      show('display this',/Demo privilege level 0/);
      run('interface g0/0/1');
      run('undo nat outbound 3100 address-group 5');
      run('user-interface vty 0 4');
      show('display nat outbound',/No matching/);
      run('system-view');
      run('undo nat address-group 5');
      show('display nat',/No matching/);
      assert.equal(ping(),'Success');
    });

    test(label+' QA125 | 交换机管理交接时核对授权与访客隔离，按源 MAC 恢复业务',()=>{
      const lab=createLab({cloud});
      const input=lab.parseImportedTopology(readFileSync(new URL('../examples/vrp-r18.json',import.meta.url),'utf8'),'vrp-r18.json');
      assert.ok(lab.hydrate(input.data));lab.startSimulation();
      const [client,sw,,,server,guest]=lab.state.nodes;
      const {run,show}=terminal(lab,sw.id,popup);
      const inspect=enabled=>{
        const allowed=enabled?server:guest,blocked=enabled?guest:server;
        assert.equal(lab.runPing(client.id,allowed.id).result,'Success');
        assert.equal(lab.runPing(client.id,blocked.id).result,'Failed');
        const body=lab.simulateHttpRequest(client,'lab.test',80,'/');
        assert.equal(body.includes('RIP v2 OK'),enabled);
        show('display vlan brief',/20\s+UT: GE0\/0\/1 GE0\/0\/3/);
        show('display mac-vlan mac-address all',/5489-9801-0001\s+10\s+3/);
        const summary=show('display port vlan',/GE0\/0\/1\s+PVID 20/);
        assert.equal(summary.includes('mac-vlan'),enabled);
        const learned=show('display mac-address vlan '+(enabled?10:20),/Client1/);
        assert.match(learned,/5489-9801-0001.*GE0\/0\/1/);
        assert.doesNotMatch(learned,enabled?/VLAN 20/:/VLAN 10/);
        show('display interface GE0/0/1',/Hybrid untagged VLAN : 10 20/);
      };
      run('sys');inspect(true);
      run('vlan 10');run('aaa');run('local-user Operator privilege level 3');
      inspect(true);
      run('user-interface vty 0 4');run('authentication-mode aaa');
      show('display current-configuration',/Operator privilege level 3[\s\S]*authentication-mode aaa/);
      run('interface g0/0/1');run('undo mac-vlan enable');
      run('user-interface vty 0 4');inspect(false);
      run('vlan 20');show('display this',/vlan 20/);
      assert.equal(run('clear').action,'clear');
      run('interface g0/0/1');run('mac-vlan enable');
      run('aaa');inspect(true);
      run('vlan 10');show('display this',/5489-9801-0001/);
      run('user-interface vty 0 4');inspect(true);
    });
  }
}
