import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet} from './gates-r9.mjs';
import {campus,pair,probes} from './ospf-r20.mjs';
import {backbone} from './routes-r18.mjs';

function seedRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:351,y:132});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  return ()=>assert.equal(lab.state.redoHistory[0],redo);
}

function open(lab,node,popup) {
  lab.handleNodeClick(node.id);
  const cli=lab.EnspLab.CLI;
  const session=popup?cli.createSession({
    nodeId:node.id,projectId:lab.state.project.id,terminalId:'ospf20'
  }):lab.EnspLab.appStore.domains.bottomSession;
  const out=lab.createMockElement(),win={querySelector:()=>out};
  const send=c=>popup?lab.runVrpWindowCommand(win,node,session,c):lab.runCommand(c);
  const run=c=>{
    const r=send(c);
    assert.ok(r.ok&&!r.stale,c+' '+r.error);
    return r;
  };
  const show=(c,re)=>{
    const r=run(c);
    assert.ok(!r.mutated&&!r.viewChanged,c);
    const text=r.outputs[0].text;
    assert.match(text,re,c);
    return text;
  };
  const reject=c=>{
    const r=send(c);
    assert.ok(!r.ok&&!r.stale&&!r.mutated&&!r.viewChanged,c);
    assert.match(r.error||r.warning,/Error:|Unrecognized display command/i);
  };
  run('system-view');
  return {run,show,reject,session};
}

// 两个营业点共用一台 ABR。先在总部进程视图开通，再在分支所属区域视图迁移。
function provision(lab,node,popup,site,source,dest) {
  const {run,show,reject,session}=open(lab,node,popup);
  const hq=site===1, view=hq?'ospf':'ospf-area';
  const lan=hq?'GE0/0/0':'GE0/0/1',wan=hq?'GE0/0/1':'GE0/0/0';
  const office='192.168.'+site;
  const next=hq?'10.0.1.2':'10.0.2.1',prefix='192.168.'+(3-site)+'.0';
  const resume=()=>{
    run('ospf 1');
    if(!hq)run('area 2');
    assert.equal(session.mode,view);
  };
  resume();
  run('sysname Site'+site);
  run('vlan batch 110 111 112 113');
  run('vlan 110');
  const mac='5489-9801-000'+site;
  run('mac-vlan mac-address '+mac+' priority 3');
  resume();
  run('undo vlan 111');
  run('undo vlan batch 112 113');
  run('dhcp enable');
  run('ip pool FLOOR');
  run('network '+office+'.0 mask 24');
  run('gateway-list '+office+'.1');
  resume();
  run('interface '+lan);
  run('dhcp select global');
  run('quit');
  resume();
  run('aaa');
  run('local-user Operator privilege level 3');
  resume();
  run('user-interface vty 0 4');
  run('authentication-mode aaa');
  resume();
  run('acl 3001');
  run('rule 5 deny icmp');
  resume();
  show('display acl 3001',/deny icmp/);
  run('undo acl 3001');
  run('acl number 3100');
  run('rule 5 permit ip');
  resume();
  run('rip 1');
  run('version 2');
  run('network 10.0.0.0');
  resume();
  assert.ok(node.protocols.RIP);
  run('undo rip 1');
  assert.ok(!node.protocols.RIP&&node.protocols.OSPF);
  run('system-view');
  run('nat address-group 5 203.0.113.10 203.0.113.20');
  resume();
  run('interface '+wan);
  run('nat outbound 3100 address-group 5');
  run('traffic-filter outbound acl 3100');
  run('quit');
  resume();
  const backup='ip route-static '+prefix+' 24 '+next;
  run(backup+' preference 90');
  assert.ok(show('display ip routing-table',/Static Pre 90/).includes(prefix+'/24 OSPF Pre 10 Cost 3 via '+next));
  run('undo '+backup);
  assert.doesNotMatch(show('display ip routing-table',/OSPF Pre 10 Cost 3/),/Static/);
  assert.equal(lab.runPing(source.id,dest.id).result,'Success');
  show('display acl 3100',/matches [1-9]/);
  run('reset acl counter 3100');
  show('display acl 3100',/matches 0/);
  assert.equal(run('save').action,'save');
  const verify=()=>{
    assert.ok(show('display dhcp',/Pool FLOOR/).includes(office+'.0/24 gateway '+office+'.1'));
    assert.ok(show('display mac-vlan',/\s110\s+3/).includes(mac));
    assert.ok(show('display vlan',/VLAN 1/).includes(lan));
    show('display mac-address',/empty/);
    show('display nat',/nat outbound 3100/);
    show('display nat address-group 5',/203\.0\.113\.20/);
    assert.ok(show('display nat outbound',/nat outbound 3100 address-group 5/).includes(wan));
    const cfg=show('display current-configuration',/authentication-mode aaa/);
    assert.match(cfg,/local-user Operator privilege level 3/);
    assert.ok(cfg.includes('sysname Site'+site)&&cfg.includes('area '+site));
    assert.doesNotMatch(cfg,/acl number 3001|vlan 11[123]\b/);
    return cfg;
  };
  const expected=verify();
  assertQuiet(monitor(lab,()=>{
    run('sysname Site'+site);
    run('dhcp enable');
    reject(backup+' preference 999');
    run('reset acl counter 3100');
    assert.equal(verify(),expected);
    assert.equal(run('save').action,'save');
    assert.equal(run('clear').action,'clear');
    assert.equal(session.mode,view);
  }));
  return expected;
}

for(const cloud of [false,true]) {
  const entry=cloud?'CF':'root';
  for(const [name,probe] of Object.entries(probes))test(entry+' QA'+name+' | 六点路由、邻接与传播',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    const ping=/^(126|127-2|127:conflict)/.test(name);
    assert.deepEqual(rows,points.map(n=>({...quiet,...(ping?{runtime:n,events:n}:{}),correct:n})));
  });

  test(entry+' QA126 | 1 至 32 段骨干，双向逐跳断链与修复',()=>{
    for(const n of points) {
      const lab=createLab({cloud});
      const {client,list,target}=backbone(lab,[1,...Array(n).fill(0),2]);
      const chain=[client,...list,target].map(node=>node.id);
      const middle=list[1+Math.floor(n/2)];
      const header='192.168.2.0/24 OSPF Pre 10 Cost '+(n+3)+' via 10.0.1.2';
      const verify=()=>{
        assert.ok(lab.displayRoutingTableText(list[0]).includes(header));
        const forward=lab.runPing(client.id,target.id),reverse=lab.runPing(target.id,client.id);
        assert.equal(forward.result,'Success');
        assert.equal(reverse.result,'Success');
        assert.deepEqual(copy(forward.pathIds),chain);
        assert.deepEqual(copy(reverse.pathIds),[...chain].reverse());
      };
      verify();
      lab.cli(middle,'sys','int GE0/0/1','shutdown','return');
      assert.doesNotMatch(lab.displayRoutingTableText(list[0]),/192\.168\.2\.0\/24 OSPF/);
      assert.doesNotMatch(lab.displayRoutingTableText(list.at(-1)),/192\.168\.1\.0\/24 OSPF/);
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      assert.equal(lab.runPing(target.id,client.id).result,'Failed');
      lab.cli(middle,'sys','int GE0/0/1','undo shutdown','return');
      verify();
    }
  });

  for(const popup of [false,true]) {
    const label=entry+' '+(popup?'浮窗':'底部');
    test(label+' QA126 | 总部与分支切至 OSPF，开通地址池、接入控制与出口服务，重载后验证双向',()=>{
      const lab=createLab({cloud});
      const {client,left,right,target}=campus(lab);
      const hq=provision(lab,left,popup,1,client,target);
      const branch=provision(lab,right,popup,2,target,client);
      const fresh=createLab({cloud});
      assert.ok(fresh.hydrate(copy(lab.serialize())));
      fresh.startSimulation();
      for(const [node,expected] of [[left,hq],[right,branch]]) {
        const {show}=open(fresh,fresh.getNode(node.id),popup);
        assert.equal(show('display current-configuration',/ospf 1/),expected);
      }
      assert.equal(fresh.runPing(client.id,target.id).result,'Success');
      assert.equal(fresh.runPing(target.id,client.id).result,'Success');
    });
    test(label+' QA126 | 同一台 ABR 的唯一骨干接口退出、重复关闭与恢复',()=>{
      const lab=createLab({cloud});
      const {client,left,border,target}=campus(lab);
      const {run}=open(lab,border,popup);
      run('int g0/0/2');
      run('shutdown');
      assert.doesNotMatch(lab.displayRoutingTableText(left),/192\.168\.2\.0\/24 OSPF/);
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      assertQuiet(monitor(lab,()=>run('shutdown')));
      run('undo shutdown');
      assert.match(lab.displayRoutingTableText(left),/192\.168\.2\.0\/24 OSPF Pre 10 Cost 3/);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
    });
    test(label+' QA127 | 重号隔离、修正、撤销重做与身份重放',()=>{
      const lab=createLab({cloud});
      const {client,left,right,target}=pair(lab,{clash:true});
      const keep=seedRedo(lab);
      const {run,show}=open(lab,lab.getNode(left.id),popup);
      const peer=()=>show('display ospf peer',/Router ID 2\.2\.22\.1/);
      const rightIdentity=lab.getNode(right.id).ospf;
      assertQuiet(monitor(lab,()=>{
        run('ospf 1 router-id 2.2.22.1');
        assert.doesNotMatch(peer(),/ Full /);
        assert.equal(lab.getNode(right.id).ospf,rightIdentity);
        keep();
      }));
      run('ospf 1 router-id 1.1.1.1');
      show('display ospf peer',/ Full /);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      lab.undoTopology();lab.startSimulation();
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      lab.redoTopology();lab.startSimulation();
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
    });
    test(label+' QA128 | 单独撤回环回地址，其他主机路由与物理 LAN 不受影响',()=>{
      const lab=createLab({cloud});
      const {client,left,right,target}=pair(lab);
      const present=/2\.2\.22\.1\/32 OSPF Pre 10 Cost 1/;
      const read=()=>lab.displayRoutingTableText(left);
      assert.match(read(),present);
      const {run,show}=open(lab,right,popup);
      run('int LoopBack2');
      const checkCost=cost=>assertQuiet(monitor(lab,()=>{
        const row=new RegExp('LoopBack2 .*Cost '+cost+'  Peers 0');
        assert.match(show('display ospf interface',row),/GE0\/0\/0 .*Cost 1  Peers 1/);
        show('display ospf interface brief',row);
        assert.ok(read().includes('2.2.22.1/32 OSPF Pre 10 Cost '+(cost+1)+' via'));
      }));
      checkCost(0);
      run('ospf cost 33');
      checkCost(33);
      run('undo ospf cost');
      checkCost(0);
      run('shutdown');
      assert.doesNotMatch(read(),present);
      assert.match(read(),/2\.2\.9\.1\/32 OSPF Pre 10 Cost 1/);
      assert.match(read(),/192\.168\.2\.0\/24 OSPF Pre 10 Cost 2/);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      run('undo shutdown');
      assert.match(read(),present);
      const fresh=createLab({cloud});
      assert.ok(fresh.hydrate(copy(lab.serialize())));
      fresh.startSimulation();
      assert.match(fresh.displayRoutingTableText(fresh.getNode(left.id)),present);
    });
  }
}
