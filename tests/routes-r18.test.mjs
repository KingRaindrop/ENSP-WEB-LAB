import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet, copy, monitor, points, quiet, startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {backbone, deep, pair, probes, trio} from './routes-r18.mjs';

function seedRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:145,y:123});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  return ()=>assert.equal(lab.state.redoHistory[0],redo);
}

function terminal(lab,node,popup) {
  lab.handleNodeClick(node.id);
  const cli=lab.EnspLab.CLI;
  const session=popup?cli.createSession({
    nodeId:node.id,projectId:lab.state.project.id,terminalId:'qa109'
  }):lab.EnspLab.appStore.domains.bottomSession;
  const out=lab.createMockElement();
  const send=c=>popup?lab.runVrpWindowCommand({querySelector:()=>out},node,session,c):lab.runCommand(c);
  const ok=c=>{
    const r=send(c);
    assert.ok(r.ok&&!r.stale,c+' '+r.error);
    return r;
  };
  return {session,ok,send};
}

for(const cloud of [false,true]) {
  const label=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) test(label+' QA'+id+' | 六点路由与业务判据',()=>{
    const {rows,verdict,reason}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS',reason);
    assert.equal(rows.length,6);
    rows.forEach((r,i)=>{
      const change=['109-1','109-1:undo'].includes(id)?1:0;
      const traffic=id==='109:control'||id.startsWith('111')?points[i]:0;
      const expected={...quiet,history:change,writes:change,events:traffic+change,edits:change,
        network:change,runtime:traffic,unchanged:!change&&id!=='109-1:text'};
      for(const [k,v] of Object.entries(expected)) assert.equal(r[k],v,id+'/'+k);
    });
  });

  for(const popup of [false,true]) {
    test(label+' QA109 '+(popup?'浮窗':'底部')+' | RIP 视图、学习、静默分词、非法尾参、撤销重做',async()=>{
      const lab=createLab({cloud});
      const [client,first,second,target]=lab.startLab('lab-static');
      first.routes=[];second.routes=[];
      lab.cli(second,'system-view','rip 2','version 2','network 10.0.0.0','network 192.168.2.0','return');
      const {ok,send,session}=terminal(lab,first,popup);
      const alive=()=>lab.endpointReachabilityStatus(client.id,target.id,{countAcl:false}).ok;
      assert.ok(!alive());
      assert.equal(send('rip 1').ok,false);
      ok('system-view');
      ok('sysname R1');
      ok('interface GigabitEthernet 0/0/1');
      assert.equal(send('rip 1').ok,false);
      assert.equal(session.mode,'interface');
      ok('quit');
      ok('rip 1');
      assert.equal(lab.EnspLab.CLI.vrpPrompt(first,session),'[R1-rip-1]');
      ok('version 2');
      assert.equal(first.rip.version,'2');
      assert.equal(send('version 3').ok,false);
      assert.equal(send('network 10.0.0.1').ok,false);
      ok('network 10.0.0.0');
      assert.ok(!alive());
      ok('network 192.168.1.0');
      assert.ok(alive());
      assert.match(ok('display rip 1 route').outputs[0].text,/192\.168\.2\.0\/24\s+1\s+10\.0\.0\.2/);
      ok('silent-interface GigabitEthernet 0/0/1');
      assert.ok(!alive());
      assert.match(lab.displayRoutingTableText(first),/192\.168\.2\.0\/24 RIP/);
      assert.doesNotMatch(lab.displayRoutingTableText(second),/192\.168\.1\.0\/24 RIP/);
      // 旧 v2 存档保留接口全名，不能因重发设备缩写创建第二条静默记录。
      first.rip.silentInterfaces=['GigabitEthernet0/0/1'];
      const same=seedRedo(lab);
      const router=lab.getNode(first.id);
      const again=terminal(lab,router,popup);
      again.ok('sys');
      again.ok('rip 1');
      const {networks,silentInterfaces}=router.rip, ports=router.interfaces.length;
      assertQuiet(monitor(lab,()=>{
        for(const c of ['version 2','network 10.0.0.0','silent-interface g0/0/1','silent-interface GE 0/0/1',
          'silent-interface GigabitEthernet   0/0/1','undo silent-interface GE 0/0/2']) assert.equal(again.ok(c).mutated,false,c);
        for(const target of ['GE0/0/ 1','G E0/0/1','GigabitEthernet 0/0/1 extra','GE 0/0/9','LoopBack 99','all 0']){
          for(const prefix of ['','undo ']) assert.equal(again.send(prefix+'silent-interface '+target).ok,false);
        }
        assert.ok(!alive());
        assert.equal(router.interfaces.length,ports);
        assert.equal(router.rip.silentInterfaces,silentInterfaces);
        assert.equal(router.rip.networks,networks);
        assert.deepEqual(copy(silentInterfaces),['GigabitEthernet0/0/1']);
        same();
      }));
      const read=startMeter(lab);
      assert.ok(again.ok('undo silent-interface GigabitEthernet 0/0/1').mutated);
      lab.clock.tick(700);
      assert.ok(alive());
      assert.deepEqual([read().writes,read().history,read().redo],[1,1,-1]);
      lab.undoTopology();
      assert.ok(!alive());
      lab.redoTopology();
      assert.ok(alive());
      const node=lab.getNode(first.id);
      const preserved=' silent-interface GE0/0/ 2';
      const raw=lab.buildConfig(node).replace('rip 1\n','rip 1\n silent-interface GigabitEthernet 0/0/1\n'+preserved+'\n');
      lab.applyVrpConfig(node,raw);
      assert.deepEqual(copy(node.rip.silentInterfaces),['GE0/0/1']);
      lab.cli(node,'sys','rip 1','undo silent-interface GigabitEthernet 0/0/1','return');
      let passed=0;
      for(let i=1;i<=32;i++) {
        const saved=await readDeviceZip(lab,node);
        if(saved.includes(preserved)&&!saved.includes('silent-interface GigabitEthernet 0/0/1')
          &&node.rip.silentInterfaces.length===0&&alive()) passed++;
        if(points.includes(i)) assert.equal(passed,i);
      }
    });
  }

  test(label+' QA110 | 广播网不向同一接口泄漏，另一接口仍转发，版本恢复后直接学到',()=>{
    const lab=createLab({cloud});
    const [relay,receiver,sender]=trio(lab);
    const remote=lab.addDevice('router',null,{running:true});
    lab.addLink(relay.id,remote.id);
    lab.cli(relay,'sys','interface GE0/0/1','ip address 10.1.1.1 24','return');
    lab.cli(remote,'sys','interface GE0/0/0','ip address 10.1.1.2 24','quit','rip 4','version 1','network 10.0.0.0','return');
    const same=seedRedo(lab);
    const live=n=>lab.getNode(n.id);
    const read=n=>lab.displayRoutingTableText(live(n));
    const prefix=/192\.168\.9\.0\/24 RIP/;
    assertQuiet(monitor(lab,()=>{
      assert.doesNotMatch(read(receiver),prefix);
      assert.match(read(relay),/Cost 1 via 10\.1\.0\.3/);
      assert.match(read(remote),/192\.168\.9\.0\/24 RIP Pre 100 Cost 2 via 10\.1\.1\.1/);
      same();
    }));
    lab.cli(live(receiver),'sys','rip 2','version 2','return');
    assert.match(read(receiver),/192\.168\.9\.0\/24 RIP Pre 100 Cost 1 via 10\.1\.0\.3/);
    lab.cli(live(sender),'sys','int g0/0/0','shutdown','return');
    for(const router of [relay,receiver,remote]) assert.doesNotMatch(read(router),prefix);
    lab.cli(live(sender),'sys','int g0/0/0','undo shutdown','return');
    for(const router of [relay,receiver,remote]) assert.match(read(router),prefix);
  });

  test(label+' QA110 | 17 路由器链，15/16 跳与双向静态补偿、故障、撤销及恢复',()=>{
    const lab=createLab({cloud});
    const {client,list,target}=deep(lab);
    const live=n=>lab.getNode(n.id);
    const run=(node,...commands)=>lab.cli(live(node),'sys',...commands,'return');
    const ping=()=>lab.runPing(client.id,target.id);
    assert.equal(ping().result,'Failed');
    assert.equal(lab.runPing(list[1].id,target.id).result,'Success');
    run(list[0],'ip route-static 192.168.2.0 24 10.0.1.2');
    assert.equal(ping().result,'Failed');
    run(list[16],'ip route-static 192.168.1.0 24 10.0.16.1');
    const success=ping();
    assert.equal(success.replyTtl,111);
    assert.deepEqual(copy(success.pathIds),[client,...list,target].map(n=>n.id));
    const trace=lab.runTracert(client.id,target.id);
    assert.deepEqual(Array.from(trace.hops,h=>h.ip),['192.168.1.1',...Array.from({length:16},(_,i)=>'10.0.'+(i+1)+'.2'),'192.168.2.10']);
    run(list[7],'interface GE0/0/1','shutdown');
    const failed=()=>{
      assert.equal(ping().result,'Failed');
      assert.doesNotMatch(lab.displayRoutingTableText(live(list[1])),/192\.168\.2\.0\/24 RIP/);
    };
    failed();
    lab.undoTopology();
    assert.equal(ping().result,'Success');
    lab.redoTopology();
    failed();
    run(list[7],'interface GE0/0/1','undo shutdown');
    assert.equal(ping().result,'Success');
    assert.ok(lab.hydrate(copy(lab.serialize())));
    lab.startSimulation();
    assert.equal(ping().result,'Success');
    assert.doesNotMatch(lab.displayRoutingTableText(live(list[0])),/192\.168\.2\.0\/24 RIP/);
  });

  test(label+' QA111 | OSPF 骨干断开后依次走静态和 RIP，双断失败，逐级恢复',()=>{
    const lab=createLab({cloud});
    const {client,list,target}=backbone(lab,[0,0,0]);
    const [first,left,right,last]=list;
    const live=node=>lab.getNode(node.id);
    const run=(node,...commands)=>lab.cli(live(node),'sys',...commands,'return');
    for(const node of list) run(node,'rip 1','version 2','undo summary','network 10.0.0.0',
      ...(node===first?['network 192.168.1.0']:node===last?['network 192.168.2.0']:[]));
    lab.addLink(first.id,last.id);
    run(first,'int g0/0/2','ip address 172.16.1.1 30','quit','ip route-static 192.168.2.0 24 172.16.1.2');
    run(last,'int g0/0/2','ip address 172.16.1.2 30','quit','ip route-static 192.168.1.0 24 172.16.1.1');
    const path=(short,ospf)=>{
      const response=lab.runPing(client.id,target.id);
      assert.equal(response.result,'Success');
      assert.deepEqual(copy(response.pathIds),[client,first,...(short?[]:[left,right]),last,target].map(n=>n.id));
      assert.equal(lab.displayRoutingTableText(live(first)).includes('192.168.2.0/24 OSPF'),ospf);
    };
    path(false,true);
    run(left,'int g0/0/1','ospf enable 1 area 1');
    path(true,false);
    run(right,'int g0/0/0','ospf enable 1 area 1');
    path(true,false);
    run(first,'int g0/0/2','shutdown');
    path(false,false);
    run(left,'rip 1','silent-interface GigabitEthernet 0/0/0');
    assert.equal(lab.runPing(client.id,target.id).result,'Failed');
    run(left,'rip 1','undo silent-interface GigabitEthernet 0/0/0');
    path(false,false);
    run(first,'int g0/0/2','undo shutdown');
    path(true,false);
    run(right,'int g0/0/0','undo ospf enable');
    run(left,'int g0/0/1','undo ospf enable');
    path(false,true);
    const same=seedRedo(lab);
    const identities=list.map(n=>live(n).ospf.networks);
    assertQuiet(monitor(lab,()=>{
      assert.match(lab.displayRoutingTableText(live(first)),/192\.168\.2\.0\/24 OSPF Pre 10 Cost 4/);
      assert.ok(lab.endpointReachabilityStatus(client.id,target.id,{countAcl:false}).ok);
      assert.deepEqual(list.map(n=>live(n).ospf.networks===identities[list.indexOf(n)]),[true,true,true,true]);
      same();
    }));
    assert.ok(lab.hydrate(copy(lab.serialize())));
    lab.startSimulation();
    path(false,true);
  });
}
