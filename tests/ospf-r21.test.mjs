import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet} from './gates-r9.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {offices,probes,remote,threeBorders} from './ospf-r21.mjs';

function expectPath(lab,nodes) {
  const result=lab.runPing(nodes[0].id,nodes.at(-1).id);
  assert.equal(result.result,'Success',result.reason);
  assert.deepEqual(copy(result.pathIds),nodes.map(n=>n.id));
}
function expectReachability(lab,client,target,up) {
  for (const [a,b] of [[client,target],[target,client]]) {
    assert.equal(lab.runPing(a.id,b.id).result,up?'Success':'Failed');
  }
}
function expectExits(lab,s,cost,...hops) {
  const lines=remote(lab,lab.getNode(s.id));
  assert.equal(lines.length,hops.length,lines.join('\n'));
  for(const hop of hops) assert.ok(lines.some(line=>line.includes('Cost '+cost+' via '+hop+' ')),lines.join('\n'));
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版',fresh=()=>createLab({cloud});
  for(const [key,probe] of Object.entries(probes))test(page+' QA'+key+' | 历史重放，核对本地选路、端到端结果及六点副作用',()=>{
    const {verdict,rows,reason}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    assert.deepEqual(rows,points.map(correct=>({...quiet,events:correct,runtime:correct,correct})));
  });
  test(page+' QA136 | 区域 1 逐档延伸至 32 段，多出口切换、区内回程、双断与恢复',()=>{
    for(const n of points) {
      const lab=fresh();
      const {client,s,a,b,z,d,target,branch}=threeBorders(lab,8,20,1,n);
      const start=[client,...[...branch].reverse(),s];
      const toggle=(router,index,up)=>lab.cli(router,'sys','int g0/0/'+index,up?'undo shutdown':'shutdown','return');
      const phase=(cost,hop,forward,reverse)=>{
        expectExits(lab,s,cost,hop);
        expectExits(lab,branch.at(-1),cost+n,'172.19.'+n+'.1');
        expectPath(lab,[...start,...forward,d,target]);
        expectPath(lab,[target,d,...reverse,s,...branch,client]);
      };
      phase(10,'10.1.2.2',[b,z],[a]);
      toggle(b,1,false);
      phase(22,'10.1.1.2',[a],[a]);
      toggle(a,1,false);
      phase(4,'10.1.1.2',[a,z],[z,a]);
      toggle(a,2,false);
      assert.equal(remote(lab,s).length,0);
      assert.equal(remote(lab,branch.at(-1)).length,0);
      assert.doesNotMatch(lab.displayRoutingTableText(d),/192\.168\.1\.0\/24 OSPF/);
      expectReachability(lab,client,target,false);
      toggle(a,2,true);toggle(a,1,true);toggle(b,1,true);
      phase(10,'10.1.2.2',[b,z],[a]);
    }
  });

  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA136 | OSPF 成本上下限与两出口等价，核查 ABR 入选路由和业务恢复',async()=>{
      const lab=fresh();
      const {client,s,a,b,z,d,target}=threeBorders(lab);
      const {node,run,show,reject,stable}=checkpoint(lab,b.id,popup);
      const iface=node.interfaces[1],binding=iface.ospf;
      run('sys');run('interface GE0/0/1');
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('ospf cost 00007').mutated,false);
        assert.equal(run('ospf enable 1 area 0.0.0.0').mutated,false);
        for(const cost of ['0','65536','1.0','-1','5 extra'])reject('ospf cost '+cost);
        show('display ospf 1 routing',/192\.168\.2\.0\/24 OSPF Pre 10 Cost 9 via 10\.0\.2\.2/);
        show('display ospf interface brief',/GE0\/0\/1.*Cost 7.*Peers 1/);
        expectExits(lab,a,21,'10.2.1.2');
        expectExits(lab,s,10,'10.1.2.2');
        assert.equal(iface.ospf,binding);
        stable();
      }));
      const edit=cost=>assert.equal(run('ospf cost '+cost).mutated,true);
      edit(65535);
      expectExits(lab,s,22,'10.1.1.2');
      expectPath(lab,[client,s,a,d,target]);
      edit(1);
      expectExits(lab,s,4,'10.1.2.2');
      expectPath(lab,[client,s,b,z,d,target]);
      edit(19);
      expectExits(lab,s,22,'10.1.1.2','10.1.2.2');
      expectReachability(lab,client,target,true);
      lab.undoTopology();expectExits(lab,s,4,'10.1.2.2');
      lab.redoTopology();expectExits(lab,s,22,'10.1.1.2','10.1.2.2');
      const restored=lab.getNode(b.id);
      assert.match(await readDeviceZip(lab,restored),/ospf cost 19/);
      expectExits(lab,s,22,'10.1.1.2','10.1.2.2');
      const api=terminal(lab,b.id,popup);
      api.run('sys');api.run('int g0/0/1');api.run('ospf cost 7');
      expectExits(lab,s,10,'10.1.2.2');
      expectPath(lab,[client,s,b,z,d,target]);
    });
    test(label+' QA137 | /24 与 /25 边界、精确反掩码、接口优先级、等价区域和重读',async()=>{
      const lab=fresh();
      const {client,left,right,target}=offices(lab);
      lab.cli(left,'sys','ospf 65535 router-id 10.100.10.10','area 0','network 10.0.0.0 0.0.0.3',
        'area 4294967295','network 192.168.1.0 0.0.0.127','return');
      const {node,run,show,reject,stable}=checkpoint(lab,left.id,popup);
      const lists=node.ospf.networks,area=node.ospf.areas;
      const routes=()=>lab.displayRoutingTableText(lab.getNode(right.id));
      const absent=()=>assert.doesNotMatch(routes(),/192\.168\.1\.0\//);
      const live=prefix=>{
        assert.ok(routes().includes('192.168.1.0/'+prefix+' OSPF Pre 10 Cost 2 via 10.0.0.1'));
        expectReachability(lab,client,target,true);
      };
      run('sys');run('ospf 65535');run('area 255.255.255.255');
      assertQuiet(monitor(lab,()=>{
        assert.equal(run('area 4294967295').mutated,false);
        assert.equal(run('network 192.168.1.0 0.0.0.127').mutated,false);
        for(const c of ['ospf 65536','ospf 0','ospf 1 router-id 0.0.0.0','area 4294967296','area 255.255.256.0',
          'area -1','network 192.168.1.0 0.0.0.256','network 192.168.1.0 0 trailing'])reject(c);
        const text=show('display ospf 65535 interface',/GE0\/0\/1.*Peers 1/);
        assert.doesNotMatch(text,/GE0\/0\/0/);
        assert.equal(node.ospf.areas,area);assert.equal(node.ospf.networks,lists);
        assert.deepEqual(copy(area),['0','4294967295']);
        absent();stable();
      }));
      expectReachability(lab,client,target,false);
      run('int g0/0/0');
      run('ip address 192.168.1.1 25');live(25);
      show('display ospf interface',/GE0\/0\/0.*Area 4294967295/);
      run('ip address 192.168.1.1 255.255.255.0');absent();
      run('ospf enable 65535 area 3');live(24);
      show('display ospf interface',/GE0\/0\/0.*Area 3/);
      run('undo ospf enable');absent();
      run('quit');run('ospf 65535');run('area 2');
      run('network 192.168.1.1 0');
      assert.equal(run('network 192.168.1.1 0.0.0.0').mutated,false);
      live(24);
      show('display ospf interface',/GE0\/0\/0.*Area 2/);
      assert.match(await readDeviceZip(lab,node),/area 4294967295[\s\S]*area 2/);
      live(24);
      show('display ospf interface',/GE0\/0\/0.*Area 2/);
    });

    test(label+' QA138 | 仅接口使能，撤掉最后绑定不得开启全接口，非末条撤销与工程回读',async()=>{
      const lab=fresh();
      const {client,left,right,target}=offices(lab);
      lab.cli(left,'sys','int g0/0/1','ospf enable 7 area 0','return');
      const {run,show,reject}=terminal(lab,left.id,popup);
      const reverse=()=>lab.displayRoutingTableText(lab.getNode(right.id)).includes('192.168.1.0/24 OSPF');
      run('sys');run('int g0/0/1');
      const rows=monitor(lab,()=>{
        show('display ospf 7 peer brief',/Total peers: 1/);
        assert.equal(run('undo ospf enable').mutated,true);
        assert.equal(left.protocols.OSPF,false);
        assert.equal(remote(lab,left).length,0);
        assert.equal(reverse(),false);
        show('display ospf peer',/No peer found/);
        reject('display ospf 7 peer');
        lab.clock.tick(700);
        assert.equal(run('ospf enable 7 area 0').mutated,true);
        assert.equal(remote(lab,left).length,1);
        assert.equal(reverse(),false);
      });
      assert.deepEqual(rows.map(r=>[r.writes,r.edits,r.network]),points.map(n=>[2*n,2*n,2*n]));
      run('int g0/0/0');run('ospf enable 7 area 1');
      expectReachability(lab,client,target,true);
      run('undo ospf enable');
      assert.equal(left.protocols.OSPF,true);
      assert.equal(reverse(),false);
      show('display ospf 7 peer brief',/Total peers: 1/);
      run('int g0/0/1');run('undo ospf enable');
      const api=checkpoint(lab,left.id,popup);
      api.run('sys');api.run('int g0/0/1');
      assertQuiet(monitor(lab,()=>{
        assert.equal(api.run('undo ospf enable').mutated,false);
        api.reject('undo ospf enable 7');
        api.show('display ospf interface',/No OSPF interface found/);
        assert.equal(api.node.protocols.OSPF,false);
        assert.equal(reverse(),false);
        api.stable();
      }));
      const text=await readDeviceZip(lab,api.node);
      assert.doesNotMatch(text,/ospf-auto|ospf enable/);
      const saved=copy(lab.serialize());
      assert.ok(lab.hydrate(saved));
      lab.startSimulation();
      assert.equal(lab.getNode(left.id).protocols.OSPF,false);
      expectReachability(lab,client,target,false);
      const active=terminal(lab,left.id,popup);
      active.run('sys');active.run('ospf 7');active.run('area 0');active.run('network 0.0.0.0 255.255.255.255');
      active.run('int g0/0/1');active.run('ospf enable 7 area 1');
      expectReachability(lab,client,target,false);
      active.run('undo ospf enable');expectReachability(lab,client,target,true);
      active.show('display ospf 7 peer brief',/Total peers: 1/);
    });
  }
}
