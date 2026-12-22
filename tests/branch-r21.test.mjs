import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {copy,monitor,points,quiet,assertQuiet,startMeter} from './gates-r9.mjs';
import {terminal,checkpoint} from './terminal-session.mjs';
import {pair} from './routes-r18.mjs';
import {branch} from './routes-r19.mjs';
import {probes,route,gateway,hostRoute,indirect} from './branch-r21.mjs';

const address='192.168.2.10';
const via='10.0.0.2';
const hops=(lab,left)=>[...lab.bestRouteNextHops(left,address,null,{forwarding:true})].sort();
const staticLine=/192\.168\.2\.0\/24 Static Pre 60 via 10\.0\.0\.2/;
const ripLine=/192\.168\.2\.0\/24 RIP/;
const fullRoute='ip route-static 192.168.2.0 255.255.255.0 10.0.0.2';
const alternate='ip route-static 192.168.2.255 24 10.0.0.2 preference 60';

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  const fresh=()=>createLab({cloud});
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 逐版本六点反向对照',()=>{
    const {rows,verdict,reason}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    const changed=['142-1:undo','142-2','142-2:missing'].includes(key);
    assert.deepEqual(rows,points.map(good=>({
      ...quiet,...(changed?{history:1,writes:1,edits:1,network:1,events:1,unchanged:false}:{}),good,
      ...(key.startsWith('142')?{size:key==='142-1:undo'?0:1}:key.startsWith('143:')&&key!=='143:control'?{}:{size:1,receives:true})
    })));
  });

  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底栏');
    test(label+' QA142-1 | 旧 v2 主机位、等价网络及掩码写法，不触碰相邻路由，撤销和重读',async()=>{
      const lab=fresh();
      const [client,left,,target]=lab.startLab('lab-static');
      left.routes[0].dest='192.168.2.77';
      left.routes.push({dest:'192.168.2.0',mask:25,nextHop:'10.0.0.9',preference:60});
      left.rawConfig=lab.buildConfig(left).replace(fullRoute,route.replace('2.0 24','2.77 24')+'\n! keep route note');
      const {node,run,reject,show,stable}=checkpoint(lab,left.id,popup);
      const [original,other]=node.routes;
      const path=()=>lab.findPath(client.id,target.id).length;
      assert.equal(path(),4);
      run('sys');
      assertQuiet(monitor(lab,i=>{
        assert.equal(run(i%2?alternate:fullRoute).mutated,false);
        assert.equal(run('undo '+route+' preference 61').mutated,false);
        assert.equal(run('undo ip route-static 192.168.2.0 24 10.0.0.3').mutated,false);
        for(const bad of [' preference 0',' preference 256',' preference 1.5',' preference 1 2',' preference']) {
          reject(route+bad);
          reject('undo '+route+bad);
        }
        show('display ip routing-table protocol static',staticLine);
        assert.equal(node.routes[0],original);
        assert.equal(node.routes[1],other);
        assert.equal(original.dest,'192.168.2.77');
        assert.equal(path(),4);
        stable();
      }));
      const read=startMeter(lab);
      assert.equal(run(route+' preference 255').mutated,true);
      lab.clock.tick(700);
      assert.deepEqual([read().history,read().writes,read().redo],[1,1,-1]);
      assert.equal(node.routes.length,2);
      assert.equal(node.routes[1],other);
      assert.equal(node.routes[0].preference,255);
      assert.equal(run('undo '+alternate).mutated,false);
      assert.equal(run('undo '+route+' preference 255').mutated,true);
      assert.equal(path(),0);
      assert.equal(node.routes.length,1);
      assert.equal(node.routes[0],other);
      lab.undoTopology();
      assert.equal(path(),4);
      lab.redoTopology();
      assert.equal(path(),0);
      const restored=lab.getNode(left.id);
      const out=await readDeviceZip(lab,restored);
      assert.match(out,/! keep route note/);
      assert.doesNotMatch(out,/ip route-static 192\.168\.2\.\d+ (?:24|255\.255\.255\.0) 10\.0\.0\.2/);
      assert.equal(restored.routes.length,1);
      lab.startSimulation();
      const again=terminal(lab,left.id,popup);
      again.run('sys');
      again.run(route+' preference 1');
      assert.equal(path(),4);
    });

    for(const badMask of ['',undefined])test(label+' QA142-2 | '+(badMask==null?'缺失':'空')+'掩码无法转发，显式修复与真正 /0 互不影响',async()=>{
      const lab=fresh();
      const [client,left,,target]=lab.startLab('lab-static');
      if(badMask==null)delete left.routes[0].mask;
      else left.routes[0].mask=badMask;
      left.routes.push({dest:'0.0.0.0',mask:0,nextHop:'10.0.0.9'});
      const {node,run,reject,show,stable}=checkpoint(lab,left.id,popup);
      const [bad,other]=node.routes;
      const path=()=>lab.findPath(client.id,target.id).length;
      assert.equal(path(),0);
      assert.equal(lab.routeMaskKey(badMask),'');
      assert.equal(lab.routeMaskKey(0),'0');
      run('sys');
      assertQuiet(monitor(lab,()=>{
        const text=show('display ip routing-table protocol static',/0\.0\.0\.0\/0 Static/);
        assert.doesNotMatch(text,/192\.168\.2\.0\/24/);
        assert.doesNotMatch(lab.buildConfig(node),/ip route-static 192\.168\.2\./);
        assert.equal(run('undo '+route).mutated,false);
        assert.equal(run('ip route-static 0.0.0.0 0 10.0.0.9').mutated,false);
        for(const mask of ['-1','33','255.255.0.255','24.0']) {
          reject('ip route-static 192.168.2.0 '+mask+' 10.0.0.2');
          reject('undo ip route-static 192.168.2.0 '+mask);
        }
        assert.equal(node.routes[0],bad);
        assert.equal(node.routes[1],other);
        assert.equal(path(),0);
        stable();
      }));
      assert.equal(run(route).mutated,true);
      assert.equal(node.routes.length,2);
      assert.equal(node.routes[1],other);
      show('display ip routing-table',staticLine);
      assert.equal(path(),4);
      lab.undoTopology();
      assert.equal(path(),0);
      lab.redoTopology();
      assert.equal(path(),4);
      const repaired=lab.getNode(left.id);
      assert.equal((await readDeviceZip(lab,repaired)).split(fullRoute).length,2);
      lab.startSimulation();
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      assert.equal(lab.runPing(target.id,client.id).result,'Success');
    });

    test(label+' QA143-1 | 旧静默 ALL 只禁发，命令重入与静默撤销，配置保存恢复',async()=>{
      const lab=fresh();
      const {client,left,right,target}=pair(lab);
      right.rip.silentInterfaces=['ALL'];
      const {node,run,reject,show,stable}=checkpoint(lab,right.id,popup);
      const list=node.rip.silentInterfaces;
      const reverse=()=>lab.displayRoutingTableText(lab.getNode(right.id));
      const forward=()=>lab.displayRoutingTableText(lab.getNode(left.id));
      run('sys');run('rip 1');
      assertQuiet(monitor(lab,i=>{
        assert.equal(run(i%2?'silent-interface all':'SILENT-INTERFACE ALL').mutated,false);
        reject('silent-interface ALL extra');
        reject('undo silent-interface AL L');
        show('display this',/silent-interface ALL/);
        assert.match(reverse(),/192\.168\.1\.0\/24 RIP/);
        assert.doesNotMatch(forward(),ripLine);
        assert.equal(node.rip.silentInterfaces,list);
        assert.deepEqual(copy(list),['ALL']);
        stable();
      }));
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      assert.equal(run('undo silent-interface ALL').mutated,true);
      assert.match(forward(),ripLine);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      lab.undoTopology();
      assert.doesNotMatch(forward(),ripLine);
      lab.redoTopology();
      assert.match(forward(),ripLine);
      const second=terminal(lab,right.id,popup);
      second.run('sys');second.run('rip 1');
      second.run('silent-interface GigabitEthernet 0/0/0');
      assert.doesNotMatch(forward(),ripLine);
      second.run('undo silent-interface GE0/0/0');
      second.run('silent-interface all');
      const restored=lab.getNode(right.id);
      assert.match(await readDeviceZip(lab,restored),/silent-interface all/);
      lab.startSimulation();
      assert.doesNotMatch(forward(),ripLine);
      assert.match(reverse(),/192\.168\.1\.0\/24 RIP/);
    });

    test(label+' QA143 | 非直连静态网关、多级迭代与循环断开恢复',()=>{
      const lab=fresh();
      const {left,hops:next,ping}=gateway(lab,'static');
      const {run,reject,show}=terminal(lab,left.id,popup);
      run('sys');
      assert.equal(next(),via);
      assert.equal(ping(),'Success');
      run('undo '+hostRoute);
      assert.equal(next(),'');
      assert.equal(ping(),'Failed');
      const fallback='ip route-static 0.0.0.0 0 10.0.0.2';
      run(fallback);
      assert.equal(lab.staticRouteNextHopUsable(left,left.routes[0]),false);
      assert.equal(next(),via);
      run('undo '+fallback);
      const host=i=>'ip route-static 172.20.1.'+i+' 32 ';
      const chain=i=>host(i)+'172.20.1.'+(i+1);
      const ref=left.routes[0];
      let previous=0;
      for(const depth of points) {
        for(let i=previous+1;i<=depth;i++)run(chain(i));
        previous=depth;
        const loop=host(depth+1)+'172.20.1.1';
        run(loop);
        assert.equal(next(),'');
        assert.equal(ping(),'Failed');
        run('undo '+loop);
        const tail=host(depth+1)+via;
        run(tail);
        assert.equal(left.routes.length,depth+2);
        assert.equal(next(),via);
        assert.equal(ping(),'Success');
        assert.equal(lab.staticRouteNextHopUsable(left,ref),true);
        run('undo '+tail);
      }
      assert.equal(left.routes[0],ref);
      assert.equal(left.routes.length,33);
      assertQuiet(monitor(lab,()=>{
        assert.equal(next(),'');
        assert.equal(run(indirect).mutated,false);
        reject('ip route-static 172.20.1.33 32 0.0.0.0');
        show('display current-configuration',/ip route-static 172\.20\.1\.32 255\.255\.255\.255 172\.20\.1\.33/);
      }));
      run(host(33)+via);
      assert.equal(ping(),'Success');
      assert.deepEqual(hops(lab,left),[via]);
    });

    test(label+' QA143 | OSPF 双等价、RIP 单支与原目的回退，静态迭代不替代真实入口',()=>{
      const lab=fresh();
      const {client,left,right,upper,lower,target}=branch(lab,{primaryCost:1,backupArea:1});
      lab.cli(right,'sys','int LoopBack0','ip address 172.20.1.1 32','ospf enable 1 area 1','return');
      lab.cli(left,'sys',indirect+' preference 5','return');
      for(const r of [left,right,upper,lower]) lab.cli(r,'sys','rip 2','version 2','network 10.0.0.0',
        ...(r===right?['network 172.20.0.0','silent-interface GE0/0/1']:[]),'return');
      const {run,show}=terminal(lab,right.id,popup);
      const top='10.1.1.2',bottom='10.2.1.2';
      const ref=left.routes[0];
      const check=(expected,active)=>{
        assert.deepEqual(hops(lab,left),expected);
        assert.equal(lab.staticRouteNextHopUsable(left,ref),active);
        assert.equal(left.routes[0],ref);
        const packet=lab.runPing(client.id,target.id);
        assert.equal(packet.result,expected.length?'Success':'Failed');
        assert.equal(lab.runPing(target.id,client.id).result,packet.result);
        if(!expected.length)return;
        const above=expected.includes(top);
        assert.equal(packet.pathIds.join(),[client.id,left.id,(above?upper:lower).id,right.id,target.id].join());
        assert.equal(lab.runTracert(client.id,target.id).hops.map(h=>h.ip).join(),above?
          '192.168.1.1,10.1.1.2,10.1.2.1,192.168.2.10':'192.168.1.1,10.2.1.2,10.2.2.1,192.168.2.10');
      };
      run('sys');run('int LoopBack0');
      show('display this',/ospf enable 1 area 1/);
      check([top,bottom],true);
      run('undo ospf enable');
      assert.doesNotMatch(lab.displayRoutingTableText(left),/172\.20\.1\.1\/32 OSPF/);
      assert.match(lab.displayRoutingTableText(left),/172\.20\.1\.1\/32 RIP.*via 10\.2\.1\.2/);
      check([bottom],true);
      run('quit');run('rip 2');run('silent-interface all');
      check([top,bottom],false);
      run('undo silent-interface all');run('silent-interface g0/0/1');
      check([bottom],true);
      run('int LoopBack0');run('ospf enable 1 area 1');
      check([top,bottom],true);
      const links=lab.state.links.filter(link=>link.a===left.id);
      assert.equal(links.length,2);
      const rows=monitor(lab,()=>{
        links[0].loss=100;check([bottom],true);
        links[1].loss=100;check([],false);
        links[0].loss=0;check([top],true);
        links[1].loss=0;check([top,bottom],true);
      });
      assert.deepEqual(rows.map(r=>[r.history,r.redo,r.writes,r.edits]),points.map(()=>[0,0,0,0]));
      assert.ok(lab.hydrate(copy(lab.serialize())));
      lab.startSimulation();
      assert.deepEqual(hops(lab,lab.getNode(left.id)),[top,bottom]);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
    });
  }
}
