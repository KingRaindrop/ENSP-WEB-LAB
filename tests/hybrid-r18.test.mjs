import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {copy,monitor,points,quiet,assertQuiet,startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {switched} from './network-r17.mjs';
import {probes,numeric,legacyPort,shared,diamonds} from './hybrid-r18.mjs';

function prepare(lab,initial,popup) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:150,y:250});
  lab.undoTopology();
  lab.startSimulation();
  const node=()=>lab.getNode(initial.id);
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  lab.handleNodeClick(initial.id);
  const session=lab.EnspLab.CLI.createSession({nodeId:initial.id,terminalId:'hybrid',projectId:lab.state.project.id});
  const out=lab.createMockElement(),win={querySelector:()=>out};
  const send=command=>popup?lab.runVrpWindowCommand(win,node(),session,command):lab.runCommand(command);
  const ok=command=>{
    const r=send(command);
    assert.ok(r.ok&&!r.stale,command+' '+r.error);
    return r;
  };
  const stable=()=>{
    assert.equal(lab.state.redoHistory[0],redo);
    assert.ok(node().running);
  };
  const reject=command=>{
    const r=send(command);
    assert.ok(!r.ok&&!r.mutated&&!r.stale&&!r.viewChanged,command);
  };
  ok('system-view');
  return {node,ok,stable,reject};
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 六点命令、业务和故障轨迹',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS',key);
    rows.forEach((r,i)=>{
      const n=points[i];
      if(key==='108:control'){
        assert.deepEqual([r.edits,r.network,r.writes,r.runtime,r.events,r.history,r.unchanged],[4*n,4*n,4*n,3*n,7*n,Math.min(4*n,67),true]);
      } else if(key==='107-1:short') {
        assert.deepEqual([r.history,r.edits,r.writes,r.network],[1,1,1,1]);
      } else {
        const expected={...quiet};
        if(key==='106:control') expected.events=expected.runtime=2*n;
        for(const field of Object.keys(expected))assert.equal(r[field],expected[field],field);
      }
    });
  });
  for(const popup of [false,true]) {
    const label=page+(popup?' 浮窗':' 底部');
    test(label+' QA106 | 双客户隔离和共享 HTTP，错误视图、缺参及同值无副作用，真实修改可恢复',()=>{
      const lab=createLab({cloud}), {a,b,sw,server,commands}=shared(lab);
      const {node,ok,stable,reject}=prepare(lab,sw,popup);
      const path=()=>[[a,b],[a,server],[b,server]].map(([src,dst])=>lab.endpointReachabilityStatus(src.id,dst.id,{countAcl:false}).ok);
      const current=node().interfaces[0],u=current.hybridUntagged,t=current.hybridTagged;
      const before=lab.buildConfig(node());
      assertQuiet(monitor(lab,()=>{
        for(const bad of ['port hybrid pvid vlan 10','port hybrid untagged vlan 10 100']) reject(bad);
        for(const c of commands.slice(1)) assert.equal(ok(c).mutated,false,c);
        ok('interface GE0/0/1');
        for(const c of ['port hybrid pvid vlan','port hybrid untagged vlan','port hybrid pvid vlan 4095',
          'port hybrid pvid vlan 1 2','port hybrid untagged vlan 10 to','port hybrid untagged vlan 100 to 10',
          'port hybrid untagged vlan 0 20','port hybrid untagged vlan all 10','port hybrid tagged vlan 20 4095']) reject(c);
        assert.equal(ok('PORT HYBRID PVID VLAN 010').mutated,false);
        assert.equal(ok('port hybrid untagged vlan 100 10 10').mutated,false);
        assert.match(ok('display this').outputs[0].text,/port hybrid untagged vlan 10 100/);
        assert.equal(node().interfaces[0],current);
        assert.equal(current.hybridUntagged,u);
        assert.equal(current.hybridTagged,t);
        assert.equal(lab.buildConfig(node()),before);
        assert.deepEqual(path(),[false,true,true]);
        ok('quit');
        stable();
      }));
      ok('int g0/0/1');
      assert.ok(ok('port hybrid tagged vlan 100').mutated);
      assert.deepEqual(path(),[false,false,true]);
      assert.ok(ok('port hybrid untagged vlan 100').mutated);
      assert.deepEqual(path(),[false,true,true]);
      assert.ok(ok('port hybrid pvid vlan 4094').mutated);
      assert.deepEqual(path(),[false,false,true]);
      lab.undoTopology();
      assert.deepEqual(path(),[false,true,true]);
      lab.redoTopology();
      assert.deepEqual(path(),[false,false,true]);
    });
    test(label+' QA106-1 | 四种数值 VLAN 旧字段原样保留，修改后只写一次，撤销重做和 ZIP 一致',async()=>{
      for(const type of Object.keys(numeric)){
        const lab=createLab({cloud}), {node:sw,cmd,field,port}=legacyPort(lab,type);
        const {node,ok,stable,reject}=prepare(lab,sw,popup);
        const value=()=>node().interfaces.find(p=>p.name===port.slice(10))[field];
        ok(port);
        assertQuiet(monitor(lab,()=>{
          assert.equal(ok(cmd+' 010').mutated,false);
          assert.equal(value(),10);
          reject(cmd+' 4095');
          stable();
        }));
        const read=startMeter(lab);
        assert.equal(ok(cmd+' 20').mutated,true);
        lab.clock.tick(800);
        assert.equal(value(),'20');
        const {writes,edits,history,redo}=read();
        assert.deepEqual([writes,edits,history,redo],[1,1,1,-1]);
        lab.undoTopology();
        assert.equal(value(),10);
        lab.redoTopology();
        assert.ok((await readDeviceZip(lab,node())).includes(cmd+' 20'));
        assert.equal(value(),'20');
      }
    });
    test(label+' QA107 | 逐组补零和兼容格式，拒绝全零、多播、广播与尾参，保留原有学习行',()=>{
      const lab=createLab({cloud}), {client,first,server,other}=switched(lab);
      const {node,ok,stable,reject}=prepare(lab,first,popup);
      const paths=()=>[server,other].map(dst=>lab.endpointReachabilityStatus(client.id,dst.id,{countAcl:false}).ok);
      assert.equal(lab.runPing(client.id,server.id).result,'Success');
      const table=lab.currentComputeSnapshot().learnedTables.get(node()).mac;
      const row=[...table.values()][0],bindings=node().macVlans,original=bindings[0];
      assertQuiet(monitor(lab,()=>{
        ok('vlan 10');
        for(const mac of ['5489-9801-1','5489-9801-0001','5489.9801.0001','54:89:98:01:00:01','54-89-98-01-00-01','548998010001']) {
          assert.equal(ok('mac-vlan mac-address '+mac+' priority 03').mutated,false);
        }
        reject('mac-vlan');
        reject('mac-vlan enable');
        reject('undo mac-vlan mac-address 5489-9801-0001 -');
        reject('undo mac-vlan mac-address 5489-9801-0001-');
        ok('vlan 20');
        for(const mac of ['0-0-0','0000-0000-0000','ffff-ffff-ffff','0100-5e00-0001','33:33:00:00:00:01','5489-9801-0001-','5489--9801-0001','5489-9801-1 priority 8','5489-9801-1 extra']) reject('mac-vlan mac-address '+mac);
        ok('int g0/0/1');
        reject('mac-vlan mac-address 5489-9801-1');
        assert.equal(ok('mac-vlan enable').mutated,false);
        assert.equal(node().macVlans,bindings);
        assert.equal(bindings[0],original);
        assert.equal([...lab.currentComputeSnapshot().learnedTables.get(node()).mac.values()][0],row);
        assert.deepEqual(paths(),[true,false]);
        stable();
      }));
      ok('vlan 20');
      assert.ok(ok('mac-vlan mac-address 5489-9801-1 priority 7').mutated);
      assert.deepEqual(paths(),[false,true]);
      assert.match(ok('display this').outputs[0].text,/5489-9801-0001 priority 7/);
      assert.ok(ok('undo mac-vlan mac-address 5489-9801-1').mutated);
      assert.equal(node().macVlans.length,0);
      assert.ok(ok('mac-vlan mac-address 2-A-1 priority 0').mutated);
      assert.equal(node().macVlans[0].mac,'0002-000a-0001');
      lab.undoTopology();
      assert.equal(node().macVlans.length,0);
      lab.redoTopology();
      assert.equal(node().macVlans[0].priority,'0');
    });
  }
  test(page+' QA107 | 重读简写后改绑，保留不合法与扩展行，设备 ZIP 不复活旧绑定',async()=>{
    const lab=createLab({cloud}), {first}=switched(lab);
    const preserved=[' mac-vlan mac-address 5489-9801-0001-',' mac-vlan mac-address 0100-5e00-0001',' undo mac-vlan mac-address 5489-9801-0001 -',' mac-vlan mac-address 5489-9801-0001 mask 24'];
    lab.applyVrpConfig(first,['vlan 10',' mac-vlan mac-address 5489-9801-1 priority 7','#','vlan 20',...preserved,'#','return'].join(cloud?'\r\n':'\n'));
    assert.deepEqual(copy(first.macVlans),[{mac:'5489-9801-0001',vlan:'10',priority:'7'}]);
    lab.cli(first,'sys','vlan 20','mac-vlan mac-address 5489-9801-1 priority 0');
    const source=lab.buildConfig(first);
    let kept=0;
    for(let i=1;i<=32;i++){
      const text=await readDeviceZip(lab,first);
      assert.equal(text,source);
      assert.deepEqual(copy(first.macVlans),[{mac:'5489-9801-0001',vlan:'20',priority:'0'}]);
      if(preserved.every(line=>text.split(/\r?\n/).includes(line))) kept++;
      if(points.includes(i))assert.equal(kept,i);
    }
    lab.cli(first,'sys','vlan 20','undo mac-vlan mac-address 5489-9801-1');
    await readDeviceZip(lab,first);
    assert.equal(first.macVlans.length,0);
  });
  test(page+' QA108 | 1–32 段菱形交换网，单路断链、两路同断、逐级恢复与工程重载',()=>{
    for(const n of points){
      const lab=createLab({cloud}), {client,server,stages,ping,change}=diamonds(lab,n);
      const {main,spare}=stages[Math.floor(n/2)];
      const observe=()=>{
        const delivery=ping();
        assert.equal(delivery.result,'Success');
        assert.equal(delivery.pathIds.length,2*n+3);
        assert.equal(new Set(delivery.pathIds).size,2*n+3);
        assert.match(lab.simulateHttpRequest(client,server.interfaces[0].ip,80,'/'),/200 OK/);
        return delivery.pathIds;
      };
      assert.equal(lab.state.nodes.length,3*n+3);
      assert.equal(lab.state.links.length,4*n+2);
      assert.ok(observe().includes(main.id));
      const measure=startMeter(lab);
      change(main,'shutdown');
      assert.ok(observe().includes(spare.id));
      assert.ok(!lab.macTable(main).some(row=>row.endsWith(client.name)));
      change(spare,'shutdown');
      assert.equal(ping().result,'Failed');
      assert.doesNotMatch(lab.simulateHttpRequest(client,server.interfaces[0].ip,80,'/'),/200 OK/);
      change(spare,'undo shutdown');
      assert.ok(observe().includes(spare.id));
      change(main,'undo shutdown');
      assert.ok(observe().includes(main.id));
      assert.deepEqual([measure().writes,measure().edits],[4,4]);
      const data=copy(lab.serialize());
      assert.ok(lab.hydrate(data));
      lab.startSimulation();
      assert.equal(lab.macTable(lab.getNode(main.id)).length,0);
      assert.ok(ping().pathIds.includes(main.id));
    }
  });
}
