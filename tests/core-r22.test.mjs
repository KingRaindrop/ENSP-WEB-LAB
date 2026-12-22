import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet} from './gates-r9.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {threeBorders} from './ospf-r21.mjs';

function pair(lab,x,y,up) {
  for(const [a,b] of [[x,y],[y,x]]) {
    const outcome=lab.runPing(a.id,b.id);
    assert.equal(outcome.result,up?'Success':'Failed',a.name+' → '+b.name+' '+outcome.reason);
  }
}
const text=reply=>reply.outputs.map(o=>o.text).join('\n');
const table=(lab,node)=>lab.displayRoutingTableText(lab.getNode(node.id));
const ripRoute=/192\.168\.2\.0\/24 RIP Pre 100 Cost 1 via 10\.0\.0\.2/;
const ospfRoute=/192\.168\.2\.0\/24 OSPF Pre 10 Cost 2 via 10\.0\.0\.2/;

for (const cloud of [false,true]) {
  const page=cloud?'CF':'根版',fresh=()=>createLab({cloud});
  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA146 | 管理支路从 /30 割接到 /31，保留单主机路由并撤销旧网段',async()=>{
      const lab=fresh();
      const [client,left,right,target]=lab.startLab('lab-static');
      const peer=lab.addDevice('router');
      lab.addLink(right.id,peer.id);lab.startSimulation();
      lab.cli(peer,'sys','interface GE0/0/0','ip address 192.0.2.2 30',
        'ip route-static 0.0.0.0 0 192.0.2.1','return');
      lab.cli(right,'sys','interface GE0/0/2','ip address 192.0.2.1 30','return');
      lab.cli(left,'sys','ip route-static 192.0.2.0 24 10.0.0.2','return');
      const edge=checkpoint(lab,right.id,popup);
      const uplink=edge.node.interfaces[2];
      edge.run('sys');edge.run('interface GE0/0/2');
      assertQuiet(monitor(lab,()=>{
        edge.reject('ip address 192.0.2.0 30');
        edge.reject('ip address 192.0.2.3 30');
        edge.reject('ip address 192.0.2.1 33');
        edge.reject('ip address 192.0.2.1 255.0.255.0');
        assert.equal(edge.run('ip address 192.0.2.1 30').mutated,false);
        edge.show('display ip routing-table protocol direct',/192\.0\.2\.0\/30 Direct GE0\/0\/2/);
        edge.reject('display ip routing-table protocol static extra');
        edge.reject('display ip routing-table protocol bgp');
        edge.reject('display ip routing-table protocol');
        edge.stable();assert.equal(edge.node.interfaces[2],uplink);
      }));
      pair(lab,client,peer,true);
      assert.ok(edge.run('ip address 192.0.2.0 31').mutated);
      edge.show('display ip routing-table protocol direct',/192\.0\.2\.0\/31 Direct GE0\/0\/2/);
      edge.run('interface LoopBack1');
      edge.run('ip address 192.0.2.255 32');
      edge.show('display ip routing-table protocol direct',/192\.0\.2\.255\/32 Direct LoopBack1/);
      edge.run('return');
      pair(lab,client,peer,false);
      const remote=terminal(lab,peer.id,popup);
      remote.run('sys');remote.run('interface GE0/0/0');
      remote.run('ip address 192.0.2.1 31');
      remote.run('undo ip route-static 0.0.0.0 0 192.0.2.1');
      remote.run('ip route-static 0.0.0.0 0 192.0.2.0');
      remote.run('return');
      pair(lab,client,peer,true);
      const home=checkpoint(lab,left.id,popup);
      const subnet=home.node.routes.find(r=>r.dest==='192.0.2.0');
      home.run('system-view');
      assertQuiet(monitor(lab,()=>{
        home.reject('ip route-static 192.0.2.0 33 10.0.0.2');
        home.reject('ip route-static 192.0.2.0 24 10.0.0.2 preference 0');
        home.reject('ip route-static 192.0.2.0 24 10.0.0.2 preference 256');
        home.reject('undo ip route-static 192.0.2.0 33');
        home.reject('undo ip route-static 192.0.2.0 24 10.0.0.2 extra');
        home.show('display ip routing-table protocol static',/192\.0\.2\.0\/24 Static Pre 60/);
        assert.ok(home.node.routes.includes(subnet));
        home.stable();
      }));
      home.run('ip route-static 192.0.2.1 32 10.0.0.2 preference 255');
      home.run('undo ip route-static 192.0.2.0 24 10.0.0.2');
      assert.ok(!home.node.routes.includes(subnet));
      home.show('display ip routing-table protocol static',/192\.0\.2\.1\/32 Static Pre 255/);
      pair(lab,client,peer,true);
      home.run('undo ip route-static 192.168.2.0 255.255.255.0');
      pair(lab,client,target,false);
      pair(lab,client,peer,true);
      home.run('ip route-static 0.0.0.0 0 10.0.0.2 preference 1');
      pair(lab,client,target,true);
      lab.undoTopology();pair(lab,client,target,false);
      lab.redoTopology();pair(lab,client,target,true);
      const stored=await readDeviceZip(lab,lab.getNode(left.id));
      assert.match(stored,/192\.0\.2\.1 255\.255\.255\.255 10\.0\.0\.2 preference 255/);
      assert.doesNotMatch(stored,/ip route-static 192\.0\.2\.0 /);
      lab.startSimulation();pair(lab,client,peer,true);
    });

    test(label+' QA146 | 异地值班台从网关按地址、名称定位故障，核对双向回程',()=>{
      const lab=fresh();
      const [client,left,right,target]=lab.startLab('lab-static');
      const {run,reject,stable}=checkpoint(lab,right.id,popup);
      assertQuiet(monitor(lab,()=>{
        reject('ping 192.168.1.10 extra');reject('ping not-found-21');
        reject('tracert 192.168.1.10 extra');reject('tracert not-found-21');
        stable();
      }));
      const checks=monitor(lab,()=>{
        assert.match(text(run('ping 192.168.1.10')), /5 packet\(s\) received/);
        assert.match(text(run('ping PC_Left')), /Reply from 192\.168\.1\.10/);
        assert.match(text(run('tracert 192.168.1.10')), /1 10\.0\.0\.1 .*\n\s+2 192\.168\.1\.10/);
        assert.match(text(run('tracert PC_Left')), /1 10\.0\.0\.1 .*\n\s+2 192\.168\.1\.10/);
        stable();
      });
      assert.deepEqual(checks,points.map(n=>({...quiet,events:4*n,runtime:4*n})));
      const fault=terminal(lab,left.id,popup);
      fault.run('sys');fault.run('interface GE0/0/1');fault.run('shutdown');
      pair(lab,client,target,false);
      fault.run('undo shutdown');
      pair(lab,client,target,true);
      const recovered=terminal(lab,right.id,popup);
      assert.match(text(recovered.run('tracert PC_Left')), /2 192\.168\.1\.10/);
    });

    test(label+' QA147 | 两地不同 RIP 进程、静默收发、撤销宣告与 OSPF 接管',async()=>{
      const lab=fresh();
      const [client,left,right,target]=lab.startLab('lab-static');
      left.routes=[];right.routes=[];
      const hub=terminal(lab,left.id,popup);
      hub.run('sys');hub.run('rip 65535');hub.run('version 2');
      hub.run('network 10.0.0.0');hub.run('network 192.168.1.0');
      hub.run('return');
      const access=terminal(lab,right.id,popup);
      access.run('sys');access.run('rip 1');access.run('version 2');access.run('summary always');
      access.run('network 10.0.0.0');access.run('network 192.168.2.0');
      access.run('silent-interface GE0/0/1');access.run('return');
      pair(lab,client,target,true);
      const {run,reject,stable,node,show}=checkpoint(lab,right.id,popup);
      const store=node.rip,networks=store.networks,silent=store.silentInterfaces;
      run('system-view');
      assertQuiet(monitor(lab,()=>{
        reject('rip 0');reject('rip 65536');reject('rip 2 extra');
        reject('undo rip 0');reject('undo rip 65536');reject('undo rip 2');reject('undo rip 1 extra');
        show('display rip 1',/RIP version : 2[\s\S]*Enabled \(always\)/);
        show('display rip 1 route',/192\.168\.1\.0\/24\s+1\s+10\.0\.0\.1/);
        reject('display rip 0');reject('display rip 65536 route');reject('display rip 1 route extra');
        assert.match(table(lab,left),ripRoute);stable();
      }));
      run('rip 1');
      assertQuiet(monitor(lab,()=>{
        reject('network 127.0.0.0');reject('network 10.1.0.0');
        reject('network 224.0.0.0');reject('network 10.0.0.0 extra');
        reject('undo network 127.0.0.0');reject('undo network 10.1.0.0');
        reject('undo network 224.0.0.0');reject('undo network 10.0.0.0 extra');
        reject('silent-interface GE0/0/99');reject('silent-interface all extra');
        reject('undo silent-interface GE0/0/99');reject('undo silent-interface all extra');
        reject('summary sometimes');reject('summary always extra');
        assert.equal(run('summary always').mutated,false);
        assert.equal(run('network 10.0.0.0').mutated,false);
        assert.equal(run('silent-interface GE0/0/1').mutated,false);
        assert.equal(node.rip,store);assert.equal(store.networks,networks);
        assert.equal(store.silentInterfaces,silent);
        show('display ip routing-table protocol rip',/192\.168\.1\.0\/24 RIP Pre 100 Cost 1/);
        assert.match(table(lab,left),ripRoute);stable();
      }));
      run('silent-interface all');
      run('undo silent-interface GE0/0/1');
      show('display rip 1',/Silent interfaces : all/);
      show('display rip 1 route',/192\.168\.1\.0\/24/);
      assert.doesNotMatch(table(lab,left),ripRoute);
      pair(lab,client,target,false);
      run('undo silent-interface all');pair(lab,client,target,true);
      run('undo network 192.168.2.0');
      assert.doesNotMatch(table(lab,left),ripRoute);
      show('display rip 1 route',/192\.168\.1\.0\/24/);
      pair(lab,client,target,false);
      run('network 192.168.2.0');
      run('undo network 10.0.0.0');
      show('display rip 1 route',/empty/);pair(lab,client,target,false);
      run('network 10.0.0.0');pair(lab,client,target,true);
      run('return');
      for(const gateway of [left,right]) {
        const local=terminal(lab,gateway.id,popup);
        local.run('system-view');local.run('ospf 1');local.run('area 0');
        local.run('network 0.0.0.0 255.255.255.255');local.run('return');
      }
      assert.match(table(lab,left),ospfRoute);
      assert.match(table(lab,left),ripRoute);
      const backup=terminal(lab,right.id,popup);
      backup.run('sys');backup.run('undo rip 1');
      assert.doesNotMatch(table(lab,left),ripRoute);
      assert.match(table(lab,left),ospfRoute);pair(lab,client,target,true);
      lab.undoTopology();assert.match(table(lab,left),ripRoute);
      lab.redoTopology();assert.doesNotMatch(table(lab,left),ripRoute);
      const cfg=await readDeviceZip(lab,lab.getNode(right.id));
      assert.doesNotMatch(cfg,/^rip 1/m);assert.match(cfg,/^ospf 1/m);
      lab.startSimulation();pair(lab,client,target,true);
    });

    test(label+' QA148 | 进程上界、精确声明和显式区域争用，诊断邻居后修复',async()=>{
      const lab=fresh();
      const [client,left,right,target]=lab.startLab('lab-static');
      left.routes=[];right.routes=[];
      const branch=terminal(lab,right.id,popup);
      branch.run('system-view');
      branch.run('ospf 65535 router-id 2.2.2.2');branch.run('area 0');
      branch.run('network 0.0.0.0 255.255.255.255');
      branch.run('interface GE0/0/0');
      branch.run('ospf enable 65535 area 4294967295');
      branch.show('display ospf 65535 interface brief',/GE0\/0\/0.*Area 4294967295.*Peers 0/);
      branch.run('return');
      const hub=terminal(lab,left.id,popup);
      hub.run('sys');hub.run('ospf 1');hub.run('area 0');
      hub.run('network 10.0.0.1 0.0.0.0');
      hub.run('area 4294967295');hub.run('network 192.168.1.0 0.0.0.255');hub.run('return');
      pair(lab,client,target,false);
      const fix=terminal(lab,right.id,popup);
      fix.run('sys');fix.run('interface GE0/0/0');fix.run('undo ospf enable');fix.run('return');
      pair(lab,client,target,true);
      const {node,run,reject,show,stable}=checkpoint(lab,left.id,popup);
      const process=node.ospf,ads=process.networks,areas=process.areas;
      run('system-view');
      assertQuiet(monitor(lab,()=>{
        reject('ospf 0');reject('ospf 65536');reject('ospf 1 router-id 999.0.0.1');reject('ospf 1 router-id');
        reject('display ospf 0');reject('display ospf 65536');reject('display ospf 1 peer xyz');
        reject('display ospf 1 routing extra');reject('display ospf peer full');reject('display ospf peer brief extra');
        show('display ospf 1',/OSPF Process 1[\s\S]*Full 10\.0\.0\.2/);
        show('display ospf 1 interface brief',/GE0\/0\/1.*Area 0.*Peers 1/);
        show('display ospf 1 peer brief',/2\.2\.2\.2\s+Full/);
        show('display ospf peer brief',/Total peers: 1/);
        show('display ospf 1 routing',ospfRoute);
        show('display ip routing-table protocol ospf',ospfRoute);
        assert.equal(node.ospf,process);stable();
      }));
      run('ospf 1');
      assertQuiet(monitor(lab,()=>{
        reject('area -1');reject('area 4294967296');reject('area 1.2.3.256');reject('area 1 extra');
        run('area 255.255.255.255');run('area 4294967295');run('area 0');
        reject('network 10.0.0.1 0.0.0.256');reject('network 10.0.0.1 0.0.0.0 extra');
        assert.equal(run('network 10.0.0.1 0.0.0.0').mutated,false);
        assert.equal(process.networks,ads);assert.equal(process.areas,areas);
        assert.deepEqual(copy(areas),['0','4294967295']);
        assert.match(table(lab,left),ospfRoute);
        run('quit');stable();
      }));
      run('interface GE0/0/1');
      assertQuiet(monitor(lab,()=>{
        reject('ospf enable 0 area 0');reject('ospf enable 65536 area 1');
        reject('ospf enable 1 area 4294967296');reject('ospf enable 1 area 1.2.3.256');
        reject('ospf cost 0');reject('ospf cost 65536');reject('ospf cost 1.1');reject('ospf cost 1 extra');
        show('display ospf 1 peer brief',/Total peers: 1/);
        assert.match(table(lab,left),ospfRoute);stable();
      }));
      run('ospf enable 1 area 0');run('ospf cost 65535');
      show('display ospf 1 routing',/Cost 65536 via 10\.0\.0\.2/);
      pair(lab,client,target,true);
      run('ospf cost 1');
      show('display ospf 1 routing',ospfRoute);
      const cfg=await readDeviceZip(lab,node);
      assert.match(cfg,/network 10\.0\.0\.1 0\.0\.0\.0/);
      lab.startSimulation();assert.match(table(lab,left),ospfRoute);pair(lab,client,target,true);
    });
  }

  test(page+' QA148 | 三个 ABR 加长支路，跨协议双向切换及 RIP 15 跳边界',()=>{
    // 客户端至 S 前有 n 跳。经 A 的 RIP 距离 n+2，经 B、Z 的距离 n+3。
    // 12、13、14 分别检验两路可用、只剩短路、两路均超限。
    for(const n of [...points,12,13,14].sort((a,b)=>a-b)) {
      const lab=fresh();
      const {client,s,a,b,z,d,target,branch}=threeBorders(lab,8,20,1,n);
      for(const router of [...branch,s,a,b,z,d]) {
        lab.cli(router,'sys','rip 1','version 2','network 172.19.0.0','network 10.0.0.0',
          'network 192.168.1.0','network 192.168.2.0','return');
      }
      const edge=branch.at(-1);
      const start=[client,...[...branch].reverse(),s];
      const path=(nodes)=>{
        const result=lab.runPing(nodes[0].id,nodes.at(-1).id);
        assert.equal(result.result,'Success',n+' hops '+result.reason);
        assert.deepEqual(copy(result.pathIds),nodes.map(r=>r.id));
      };
      const verify=(ospf,viaA)=>{
        const out=table(lab,edge),back=table(lab,d);
        const ripDistance=n+(viaA?2:3);
        for(const [lines,prefix,metric] of [[out,'192.168.2.0/24',10+n],[back,'192.168.1.0/24',3+n]]) {
          const prefixRows=lines.split('\n').filter(s=>s.startsWith(prefix+' '));
          const cost=(proto)=>prefixRows.filter(s=>s.includes(' '+proto+' ')).map(s=>Number(s.match(/Cost (\d+)/)[1]));
          assert.deepEqual(cost('RIP'),ripDistance<=15?[ripDistance]:[],n+' '+lines);
          assert.deepEqual(cost('OSPF'),ospf?[metric]:[],n+' '+lines);
        }
        if(!ospf&&ripDistance>15) {
          pair(lab,client,target,false);return;
        }
        path([...start,...(!ospf&&viaA?[a]:[b,z]),d,target]);
        path([target,d,...(viaA?[a]:[z,b]),s,...branch,client]);
      };
      const setArea=area=>lab.cli(s,'sys','interface GE0/0/0','ospf enable 1 area '+area,
        'interface GE0/0/1','ospf enable 1 area '+area,'return');
      const silent=(router,enabled)=>lab.cli(router,'sys','rip 1',enabled?'silent-interface all':'undo silent-interface all','return');
      verify(true,true);
      setArea(9);verify(false,true);
      silent(a,true);verify(false,false);
      silent(b,true);
      assert.doesNotMatch(table(lab,edge),/192\.168\.2\.0\/24 (RIP|OSPF)/);
      assert.doesNotMatch(table(lab,d),/192\.168\.1\.0\/24 (RIP|OSPF)/);
      pair(lab,client,target,false);
      silent(b,false);verify(false,false);
      silent(a,false);verify(false,true);
      setArea(1);verify(true,true);
    }
  });
}
