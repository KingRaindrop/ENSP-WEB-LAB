import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { monitor, points, quiet, copy, assertQuiet } from './gates-r9.mjs';
import { probes, dnsLab, chain, visible } from './trace-r18.mjs';

function preserveRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:260,y:98});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  return ()=>assert.equal(lab.state.redoHistory[0],redo);
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  test(page+' QA112、113 | 已知目标与失败分支，逐一核对六点、实际执行次数与项目状态',()=>{
    for(const [key,probe] of Object.entries(probes)){
      const {verdict,rows,reason}=probe(createLab({cloud}));
      assert.equal(verdict,'PASS',key+' '+reason);
      assert.equal(rows.length,points.length);
      rows.forEach((row,i)=>{
        const n=points[i],effects=key.startsWith('112-3')?0:n;
        const expected={...quiet,events:effects,runtime:effects};
        for(const [name,value] of Object.entries(expected)) assert.equal(row[name],value,key+' '+name);
        if(key==='113-1') assert.equal(row.depth,Math.min(n,30));
      });
    }
  });

  test(page+' QA112-1 | VRP 双端与独立执行器保持 RIP 视图，合法地址探测至最后已知跳，未知名称不发包',()=>{
    const lab=createLab({cloud}), [,left,,right]=lab.startLab('lab-static');
    lab.cli(left,'sys','rip 1','version 2');
    const redo=preserveRedo(lab);
    const router=lab.getNode(left.id);
    const cli=lab.EnspLab.CLI;
    const newSession=()=>cli.createSession({nodeId:left.id,projectId:lab.state.project.id,terminalId:'trace18'});
    const popup=newSession(),direct=newSession();
    lab.handleNodeClick(left.id);
    const out=lab.createMockElement();
    const endpoints=[
      c=>lab.runCommand(c),
      c=>lab.runVrpWindowCommand({querySelector:()=>out},router,popup,c),
      c=>cli.executeCommand({snapshot:lab.currentComputeSnapshot(),source:'headless'},direct,c)
    ];
    for(const send of endpoints) {
      assert.ok(send('sys').ok);
      assert.ok(send('rip 1').ok);
      const r=send('traceroute 192.168.2.99');
      assert.equal(r.ok,false);
      assert.equal(r.nextView.mode,'rip');
      assert.match(r.outputs[0].text,/10\.0\.0\.2[\s\S]*\*  \*  \*.*192\.168\.2\.99/);
      const correct=send('TRACERT '+right.name);
      assert.ok(correct.ok);
      assert.match(correct.outputs[0].text,/10\.0\.0\.2[\s\S]*192\.168\.2\.10/);
    }
    const count=lab.state.packets.length;
    const rip=router.rip.networks;
    assertQuiet(monitor(lab,()=>{
      for(const send of endpoints) for(const c of ['tracert','traceroute','tracert 192.168.2.10 extra','tracert absent.lab','tracert 224.0.0.1']) {
        const r=send(c);
        assert.ok(!r.ok && !r.runtimeChanged && !r.mutated && !r.viewChanged,c);
        assert.equal(r.nextView.mode,'rip');
      }
      assert.equal(router.rip.networks,rip);
      assert.equal(lab.state.packets.length,count);
      redo();
    }));
    assert.ok(endpoints[0]('version 1').mutated);
    assert.equal(lab.state.redoHistory.length,0);
  });

  test(page+' QA112-2 | 本机只在已启用的自有地址响应，不外发、不学邻居，关口和停机仍失败',()=>{
    const lab=createLab({cloud});
    const [pc,router,,other]=lab.startLab('lab-static');
    lab.cli(router,'sys','acl 3011','rule 5 deny icmp','int g0/0/1','traffic-filter outbound acl 3011');
    const hits=()=>router.acls[3011].rules[0].matches;
    const self=()=>lab.runTracert(router.id,router.id,{destIp:'10.0.0.1'});
    const local=self();
    assert.deepEqual(copy(local.pathIds),[router.id]);
    assert.equal(visible(local),'10.0.0.1');
    assert.equal(local.sourceIp,local.destIp);
    assert.equal(local.hops[0].probes.length,3);
    const response=lab.runPing(router.id,router.id,{destIp:'10.0.0.1',sourceIp:'192.168.1.1'});
    assert.equal(response.result,'Success');
    assert.equal(response.sourceIp,'192.168.1.1');
    assert.equal(response.replyTtl,255);
    assert.equal(lab.runPing(pc.id,pc.id).replyTtl,128);
    assert.equal(hits(),0);
    assert.equal(lab.arpTable(router).length,0);
    assert.match(lab.runPing(router.id,other.id).reason,/ACL 3011/);
    assert.equal(hits(),1);
    lab.cli(router,'sys','int g0/0/1','shutdown');
    assert.equal(self().result,'Failed');
    assert.equal(lab.runPing(router.id,router.id,{destIp:'10.0.0.1'}).result,'Failed');
    assert.equal(lab.runPing(router.id,router.id,{destIp:'192.168.1.1'}).result,'Success');
    lab.cli(router,'sys','int g0/0/1','undo shutdown');
    assert.equal(self().result,'Success');
    lab.setNodePower(router,false);
    assert.equal(self().result,'Failed');
    assert.equal(hits(),1);
  });

  test(page+' QA112-1、112-3 | DNS 确实解析出无主地址时追踪，错误参数不查 DNS，含空格的真实设备名仍可用',()=>{
    const lab=createLab({cloud});
    const {pc,router,server}=dnsLab(lab);
    server.name='Lab Host';
    const redo=preserveRedo(lab);
    const client=lab.getNode(pc.id);
    const send=c=>{
      const out=lab.createMockElement();
      lab.runEndpointCommand({querySelector:()=>out},client,c);
      return out.textContent;
    };
    const hits=()=>lab.getNode(router.id).acls[3009].rules[0].matches;
    assertQuiet(monitor(lab,()=>{
      assert.match(send('tracert'),/Usage/);
      for(const c of ['tracert srv.test extra','traceroute 10.10.10.10 extra','ping srv.test extra']) send(c);
      assert.equal(hits(),0);
      assert.equal(lab.state.packets.length,0);
      assert.equal(lab.arpTable(client).length,0);
      redo();
    }));
    assert.match(send('tracert Lab Host'),/Trace complete/);
    assert.equal(hits(),0);
    assert.match(send('traceroute\tabsent.test'),/10\.10\.10\.99[\s\S]*192\.168\.10\.1[\s\S]*Trace failed/);
    assert.equal(lab.state.packets[0].dest,'10.10.10.99');
    assert.equal(hits(),1);
    assert.equal(lab.findEndpointTargetInfo('absent.test',client),null);
    assert.equal(hits(),2);
    assert.match(send('tracert srv.test'),/Trace complete/);
    assert.equal(hits(),3);
    redo();
  });

  test(page+' QA113-1 | 30 跳边界先于过滤与学习，终点未开机的部分路径也不追加第 31 跳',()=>{
    const lab=createLab({cloud});
    const {source,target,gateway,routers}=chain(lab);
    const evaluate=()=>lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(),source.id,target.id);
    const hits=()=>gateway.acls[3000].rules[0].matches;
    assert.equal(visible(lab.runTracert(source.id,gateway.id)).split(',').length,30);
    assert.equal(lab.runTracert(source.id,gateway.id).result,'Success');
    const check=()=>{
      const t=evaluate();
      assert.equal(t.status.failure.code,'HOP_LIMIT');
      assert.equal(t.status.learnedFrames.length,0);
      assert.equal(t.path.at(-1),gateway.id);
      assert.equal(t.hops.length,30);
      assert.equal(t.hops.at(-1).ip,'10.1.29.2');
      assert.equal(t.status.aclHits.length,0);
      assert.equal(hits(),0);
    };
    check();
    target.running=false;
    check();
    target.running=true;
    const packet=lab.runTracert(source.id,target.id);
    assert.match(lab.formatVrpTracert(packet,target),/上限 30/);
    assert.match(lab.formatPcTracert(packet,target),/Trace failed.*30/);
    assert.equal(hits(),0);
    assert.equal(lab.runPing(source.id,target.id).result,'Success');
    assert.equal(hits(),1);
    lab.cli(gateway,'sys','acl 3003','rule 5 deny icmp icmp-type echo','int g0/0/0','traffic-filter inbound acl 3003');
    const denied=evaluate();
    assert.equal(denied.status.failure.code,'ACL_DENY');
    assert.equal(denied.hops.at(-1).hop,30);
    assert.equal(denied.hops.at(-1).timeout,true);
    assert.equal(denied.path.at(-1),routers[28].id);
    assert.equal(gateway.acls[3003].rules[0].matches,0);
    assert.match(lab.runTracert(source.id,target.id).reason,/ACL 3003/);
    assert.equal(gateway.acls[3003].rules[0].matches,1);
    assert.equal(hits(),1);
  });

  test(page+' QA113-2 | 过滤、撤销路由与恢复叠加，核对首跳、命中及报文高亮路径',()=>{
    const lab=createLab({cloud});
    const [a,r1,r2,b]=lab.startLab('lab-static');
    const run=(...commands)=>lab.cli(lab.getNode(r1.id),'sys',...commands,'return');
    const probe=()=>lab.runTracert(a.id,b.id);
    const hits=()=>lab.getNode(r1.id).acls[3001].rules[0].matches;
    run('acl 3001','rule 5 deny icmp','int g0/0/0','traffic-filter inbound acl 3001');
    assert.deepEqual(copy(probe().pathIds),[a.id]);
    run('undo ip route-static 192.168.2.0 24 10.0.0.2');
    const redo=preserveRedo(lab);
    const original=hits();
    const diagnose=()=>lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(),a.id,b.id);
    assertQuiet(monitor(lab,()=>{
      const t=diagnose();
      assert.equal(visible(t),'*');
      assert.deepEqual(copy(t.path),[a.id]);
      assert.equal(t.status.aclHits.length,1);
      assert.equal(hits(),original);
      redo();
    }));
    const denied=probe();
    assert.match(denied.reason,/ACL 3001/);
    assert.deepEqual(copy(denied.pathIds),[a.id]);
    assert.equal(hits(),original+1);
    run('int g0/0/0','undo traffic-filter inbound');
    assert.equal(visible(probe()),'192.168.1.1,*');
    assert.equal(lab.runPing(a.id,b.id).result,'Failed');
    run('ip route-static 192.168.2.0 24 10.0.0.2');
    const recovered=probe();
    assert.deepEqual(copy(recovered.pathIds),[a.id,r1.id,r2.id,b.id]);
    assert.equal(visible(recovered),'192.168.1.1,10.0.0.2,192.168.2.10');
    assert.equal(lab.runPing(a.id,b.id).result,'Success');
    lab.undoTopology();
    assert.equal(visible(probe()),'192.168.1.1,*');
    lab.redoTopology();
    assert.equal(probe().result,'Success');
    assert.ok(lab.hydrate(copy(lab.serialize())));
    lab.startSimulation();
    assert.equal(probe().result,'Success');
  });
}
