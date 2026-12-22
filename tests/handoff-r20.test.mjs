import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {assertQuiet,monitor,copy,points,quiet,startMeter} from './gates-r9.mjs';
import {terminal,checkpoint} from './terminal-session.mjs';
import {probes,interfacePair} from './handoff-r20.mjs';

for(const cloud of [false,true]) {
  const fresh=()=>createLab({cloud});
  const page=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 管理交接与进程核查',()=>{
    const {rows,verdict,reason}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    if(key==='134:service') {
      assert.deepEqual(rows.map(r=>[r.correct,r.history,r.writes]),points.map(n=>[n,n,n]));
    } else assert.deepEqual(rows,points.map(correct=>({...quiet,correct})));
  });

  for(const popup of [false,true]) {
    const side=page+(popup?' 浮窗':' 底栏');
    test(side+' QA134 | 双人交接，服务集合、子范围继承、异值拆分和原文回读',async()=>{
      const lab=fresh();
      const [,router]=lab.startLab('lab-static');
      lab.cli(router,'sys','aaa','local-user Demo service-type ssh ftp','user-interface vty 0 4','authentication-mode aaa','return');
      router.rawConfig='aaa\n local-user Demo service-type ssh ftp\n#\nuser-interface vty 0 4\n authentication-mode aaa\n idle-timeout 10 0\n#\nreturn';
      const {node,run,show,reject,stable}=checkpoint(lab,router.id,popup);
      const other=terminal(lab,node.id,!popup);
      const user=node.users[0], parent=node.userInterfaces[0];
      other.run('sys');other.run('user-interface vty 0 4');
      run('sys');
      assertQuiet(monitor(lab,()=>{
        run('aaa');run('aaa');
        assert.equal(run('local-user Demo service-type FTP ssh').mutated,false);
        show('display this',/Demo service-type ssh ftp/i);
        reject('local-user Demo service-type ssh bad');
        run('user-interface vty 02');
        show('display this',/authentication-mode aaa/);
        assert.equal(run('authentication-mode AAA').mutated,false);
        reject('authentication-mode aaa more');
        reject('user-interface vty 2 21');
        assert.equal(node.users[0],user);
        assert.equal(node.userInterfaces[0],parent);
        assert.equal(node.userInterfaces.length,1);
        assert.equal(user.serviceType,'ssh ftp');
        other.show('display this',/authentication-mode aaa/);
        stable();
      }));
      const edit=startMeter(lab);
      assert.equal(run('authentication-mode password').mutated,true);
      lab.clock.tick(700);
      assert.deepEqual([edit().history,edit().writes,edit().redo],[1,1,-1]);
      other.show('display this',/vty 0 1\s+authentication-mode aaa[\s\S]*vty 2\s+authentication-mode password[\s\S]*vty 3 4\s+authentication-mode aaa/);
      lab.undoTopology();
      assert.deepEqual(copy(lab.getNode(node.id).userInterfaces),[copy(parent)]);
      lab.redoTopology();
      const restored=lab.getNode(node.id);
      const text=await readDeviceZip(lab,restored);
      assert.match(text,/user-interface vty 0 4\s+idle-timeout 10 0/);
      assert.match(text,/authentication-mode password/);
      lab.startSimulation();
      const cli=terminal(lab,node.id,popup);
      cli.run('sys');
      for(const n of [0,1,2,3,4]) {
        assert.equal(cli.run('user-interface vty '+n).mutated,false);
        cli.show('display this',n===2?/authentication-mode password/:/authentication-mode aaa/);
      }
      cli.run('user-interface vty 1 3');
      assert.equal(cli.run('authentication-mode none').mutated,true);
      cli.run('user-interface vty 0 4');
      cli.show('display this',/vty 0\s+authentication-mode aaa[\s\S]*vty 1 3\s+authentication-mode none[\s\S]*vty 4\s+authentication-mode aaa/);
      cli.run('authentication-mode aaa');
      cli.run('aaa');
      assert.equal(cli.run('local-user Demo service-type ssh').mutated,true);
      assert.equal(restored.users[0].serviceType,'ssh');
      assert.match(await readDeviceZip(lab,restored),/Demo service-type ssh\s*\n/);
      // DEV134-A：另一个入口整体替换表后，即使新范围包含原选区，也不能把旧命令转交给它。
      cli.run('user-interface vty 2');
      lab.applyVrpConfig(restored,'user-interface vty 1 3\n authentication-mode none\n#');
      const {send}=cli;
      const rows=monitor(lab,()=>{
        lab.applyVrpConfig(restored,'user-interface vty 1 3\n authentication-mode none\n#');
        const stale=send('authentication-mode aaa');
        assert.ok(!stale.ok&&stale.stale&&!stale.mutated);
        assert.equal(restored.userInterfaces[0].authenticationMode,'none');
        assert.ok(send('user-interface vty 2').ok);
        assert.match(send('display this').outputs[0].text,/authentication-mode none/);
      });
      assertQuiet(rows);
      assert.equal(send('authentication-mode aaa').mutated,true);
    });

    // 两种值班角色在各自管理视图内交接同一支行。每次操作都验证业务或目标对象。
    for(const role of ['aaa','user-interface vty 0 4'])test(side+' QA134/135 | '+role+' 远端开通、阻断、撤防、动态接管与割接',()=>{
      const lab=fresh();
      const [client,local,remote,server]=lab.startLab('lab-static');
      local.routes=[];
      lab.cli(remote,'sys','rip 9','version 2','network 10.0.0.0','network 192.168.2.0','quit',
        'ospf 9','area 0','network 0.0.0.0 255.255.255.255','return');
      const {run,show}=terminal(lab,local.id,popup);
      const ping=expected=>assert.equal(lab.runPing(client.id,server.id).result,expected?'Success':'Failed');
      const route=()=>lab.displayRoutingTableText(local);
      const staticRoute='ip route-static 192.168.2.0 24 10.0.0.2';
      run('sys');run(role);
      if(role==='aaa'){
        run('local-user BranchOp service-type ssh');
        run('aaa');
        show('display this',/BranchOp service-type ssh/);
        assert.equal(run('system-view').nextView.mode,'system');run(role);
      }else run('authentication-mode aaa');
      run('sysname BranchA');assert.equal(local.name,'BranchA');
      run('dhcp enable');assert.ok(local.dhcpEnabled);
      run('vlan batch 10 20 30');
      show('display vlan 10',/10/);
      run('undo vlan 10');
      assert.ok(!local.vlans.map(String).includes('10')&&local.vlans.map(String).includes('20'));
      run('undo vlan batch 20 30');
      assert.ok(!local.vlans.map(String).some(v=>['20','30'].includes(v)));
      ping(false);
      run(staticRoute);
      assert.match(route(),/192\.168\.2\.0\/24 Static/);ping(true);
      run('acl 3100');run('rule 5 deny ip');
      run('int g0/0/1');run('traffic-filter outbound acl 3100');ping(false);
      assert.ok(local.acls['3100'].rules[0].matches>0);
      run(role);run('undo acl 3100');ping(true);
      assert.ok(!local.acls['3100']);
      run('rip 1');run('version 2');run('network 10.0.0.0');run('network 192.168.1.0');
      show('display rip 1 route',/192\.168\.2\.0\/24/);
      run(role);run('undo '+staticRoute);
      assert.match(route(),/192\.168\.2\.0\/24 RIP/);ping(true);
      run('undo rip 1');ping(false);
      run('ospf 1');run('area 0');run('network 0.0.0.0 255.255.255.255');
      assert.match(route(),/192\.168\.2\.0\/24 OSPF/);ping(true);
      show('display ospf 1 peer brief',/Full/);
      const saved=copy(lab.serialize());
      assert.ok(lab.hydrate(saved));lab.startSimulation();ping(true);
      assert.match(lab.displayRoutingTableText(lab.getNode(local.id)),/192\.168\.2\.0\/24 OSPF/);
    });

    test(side+' QA135 | 异号邻居、接口摘要、告警、失联与双向恢复',()=>{
      const lab=fresh();
      const {client,left,right,server}=interfacePair(lab);
      const {node,run,show,reject,stable}=checkpoint(lab,left.id,popup);
      const iface=node.interfaces[1], binding=iface.ospf;
      binding.process=7;
      run('sys');run('int g0/0/1');
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('ospf enable 7 area 0.0.0.0').mutated,false);
        assert.equal(iface.ospf,binding);
        assert.equal(binding.process,7);
        show('display ospf 7',/OSPF Process 7/);
        show('dis ospf 7 interface brief',/GE0\/0\/1.*10\.0\.0\.1.*Area 0.*Cost 1.*Peers 1/);
        show('display ospf interface',/GE0\/0\/0.*Peers 0/);
        show('dis ospf peer brief',/192\.168\.2\.1\s+Full\s+10\.0\.0\.2/);
        show('display ospf 7 routing',/192\.168\.2\.0\/24 OSPF/);
        for(const c of ['display ospf 1','display ospf 9 peer','display ospf 0','display ospf 65536 routing',
          'display ospf 7 interface unknown','display ospf peer brief extra','display ospf 7 peer x'])reject(c);
        stable();
      }));
      run('ospf cost 50');
      show('display ospf 7 interface',/GE0\/0\/1.*Cost 50/);
      show('display ospf 7 routing',/Cost 51/);
      const online=up=>{
        const result=up?'Success':'Failed';
        show('display ospf 7 peer brief',up?/Total peers: 1/:/Total peers: 0/);
        assert.equal(lab.displayRoutingTableText(lab.getNode(right.id)).includes('192.168.1.0/24 OSPF'),up);
        assert.equal(lab.runPing(client.id,server.id).result,result);
        assert.equal(lab.runPing(server.id,client.id).result,result);
      };
      const rows=monitor(lab,()=>{
        run('shutdown');online(false);lab.clock.tick(700);
        run('undo shutdown');online(true);
      });
      assert.deepEqual(rows.map(r=>r.writes),points.map(n=>2*n));
      assert.equal(run('ospf enable 7 area 1').mutated,true);online(false);
      run('ospf enable 7 area 0');online(true);
    });
  }
}
