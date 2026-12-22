import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {branch,lossyLink,probes,subnets} from './routes-r19.mjs';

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
    nodeId:node.id,projectId:lab.state.project.id,terminalId:'routes19'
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

// 三段不同二层传输路径。主路只学 OSPF，备路经中继路由器收发 RIP。
function corridor(lab,n) {
  lab.loadTemplate('empty');
  const {Topology,appStore}=lab.EnspLab;
  const project=appStore.domains.project;
  const add=t=>Topology.addDevice(project,t,null,{running:true});
  const wire=(a,b)=>Topology.addLink(project,a.id,b.id);
  const left=add('router'),right=add('router'),via=add('router');
  const client=add('client'),server=add('server');
  wire(client,left);
  wire(server,right);
  const chain=(a,b)=>{
    let prev=a,middle;
    for(let i=0;i<2*n;i++) {
      const next=add('switch');
      const link=wire(prev,next);
      if(i===n) middle=link;
      prev=next;
    }
    wire(prev,b);
    return middle;
  };
  const primary=chain(left,right);
  const first=chain(left,via),last=chain(via,right);
  const ip=(r,i,addr)=>Object.assign(r.interfaces[i],{ip:addr,mask:'24'});
  ip(client,0,'192.168.1.10');
  ip(left,0,client.gateway='192.168.1.1');
  ip(server,0,'192.168.2.10');
  ip(right,0,server.gateway='192.168.2.1');
  ip(left,1,'10.0.0.1');
  ip(right,1,'10.0.0.2');
  ip(left,2,'172.16.1.1');
  ip(via,0,'172.16.1.2');
  ip(via,1,'172.16.2.2');
  ip(right,2,'172.16.2.1');
  client.dns='192.168.2.10';
  Object.assign(server.services.dns,{enabled:true,records:{'rail.test':'192.168.2.10'}});
  Object.assign(server.services.http,{enabled:true,index:'branch online'});
  lab.startSimulation();
  for(const [i,node] of [left,right].entries()) {
    const lan='192.168.'+(i+1)+'.0';
    lab.cli(node,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.255','network '+lan+' 0.0.0.255','quit','quit',
      'rip 1','version 2','undo summary','network 172.16.0.0','network '+lan,'return');
  }
  lab.cli(via,'sys','rip 1','version 2','network 172.16.0.0','return');
  return {left,right,via,client,server,primary,first,last};
}

// 由两个出口的实际地址、配置、邻居、路由、ACL 和探测回程核对当前选择，区分路由故障与过滤。
function diagnose(t,selected) {
  const {show}=t;
  show('display version',/AR2220 Simulator/);
  show('display device',/AR1 AR2220 interfaces:4/);
  show('display topology',/AR3\s+AR2220\s+Running/);
  show('display current-configuration',/ospf cost 20[\s\S]*traffic-filter outbound acl 3100/);
  show('display ip interface brief',/GE0\/0\/2\s+10\.2\.1\.1\s+up/);
  show('display interface brief',/GE0\/0\/0\s+192\.168\.1\.1\s+up/);
  show('display interface GE0/0/1',/Internet Address is 10\.1\.1\.1 24/);
  show('display port vlan',/GE0\/0\/1\s+VLAN 1/);
  show('display acl all',/rule 5 permit ip/);
  show('display acl 3100',/matches [1-9]/);
  show('display traffic-filter applied-record',/GE0\/0\/1\s+outbound acl 3100/);
  show('display ospf',/OSPF Process 1/);
  const peers=show('display ospf peer',/10\.2\.1\.2 GE0\/0\/2 Area 0/);
  const main=selected==='upper';
  assert.equal(peers.includes('10.1.1.2 GE0/0/1 Area 1'),main);
  const path=main?/Cost 22 via 10\.1\.1\.2/:/Cost 3 via 10\.2\.1\.2/;
  const route=show('display ospf routing',path);
  const remote=route.split('\n').filter(s=>s.includes('192.168.2.0/24'));
  assert.equal(remote.length,1);
  assert.match(remote[0],path);
  assert.ok(show('display ip routing-table',path).includes(remote[0]));
  assert.doesNotMatch(show('display ip routing-table protocol ospf',path),/ RIP | Direct /);
  assert.doesNotMatch(show('display ip routing-table protocol rip',/192\.168\.2\.0\/24 RIP/),/ OSPF | Direct /);
  show('display rip',/RIP version : 2/);
  show('display rip route',/192\.168\.2\.0\/24\s+2/);
  show('ping 192.168.2.10',/Sequence=5/);
  show('tracert 192.168.2.10',main?/1 10\.1\.1\.2[\s\S]*3 192\.168\.2\.10/:/1 10\.2\.1\.2[\s\S]*3 192\.168\.2\.10/);
  show('display arp',main?/10\.1\.1\.2/:/10\.2\.1\.2/);
}

for(const cloud of [false,true]) {
  const label=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes)) test(label+' QA'+key+' | 六点动态学习与转发',()=>{
    const v=probe(createLab({cloud}));
    assert.equal(v.verdict,'PASS',v.reason);
    assert.equal(v.rows.length,6);
    for(const [i,row] of v.rows.entries()) {
      const traffic=key.startsWith('121')?0:points[i];
      assert.deepEqual(row,{...quiet,events:traffic,runtime:traffic,correct:points[i]});
    }
  });
  for(const popup of [false,true]) {
    const source=popup?'浮窗':'底部';
    test(label+' QA119 '+source+' | 同主类变长掩码的协议升级、版本误操作与备份恢复',()=>{
      const lab=createLab({cloud});
      const {left,right,client,target}=subnets(lab);
      const same=seedRedo(lab);
      const first=lab.getNode(left.id),second=lab.getNode(right.id);
      const t=open(lab,first,popup);
      t.run('rip 1');
      const {networks,silentInterfaces}=first.rip;
      assertQuiet(monitor(lab,()=>{
        t.show('display this',/rip 1[\s\S]*version 1/);
        t.show('display rip',/RIP version : 1/);
        t.show('display rip route',/empty/);
        t.show('display ip routing-table',/10\.1\.1\.0\/24 Direct/);
        t.show('display ip interface brief',/10\.0\.0\.1\s+up/);
        for(const bad of ['version 1 2','version 2 1','undo version 2','undo summary 1','summary 2',
          'display ip routing-table protocol unknown','display ospf peer bad','display ospf routing bad']) t.reject(bad);
        assert.equal(t.run('version 1').mutated,false);
        assert.equal(t.run('summary').mutated,false);
        assert.equal(t.session.mode,'rip');
        assert.equal(first.rip.networks,networks);
        assert.equal(first.rip.silentInterfaces,silentInterfaces);
        same();
      }));
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      const read=startMeter(lab);
      assert.ok(t.run('version 2').mutated);
      lab.clock.tick(700);
      assert.deepEqual([read().writes,read().history,read().redo],[1,1,-1]);
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      lab.undoTopology();
      assert.equal(lab.getNode(left.id).rip.version,'1');
      lab.redoTopology();
      assert.equal(lab.getNode(left.id).rip.version,'2');
      const update=open(lab,lab.getNode(second.id),popup);
      update.run('rip 1');
      update.run('version 2');
      update.run('undo summary');
      update.show('display rip',/Auto-summary : Disabled/);
      update.show('display current-configuration',/rip 1\n version 2\n undo summary/);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      update.run('summary');
      update.show('display rip',/Auto-summary : Enabled/);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
      update.run('undo version');
      assert.equal(lab.runPing(client.id,target.id).result,'Failed');
      update.run('version 2');
      assert.ok(lab.hydrate(copy(lab.serialize())));
      lab.startSimulation();
      assert.match(lab.displayRoutingTableText(lab.getNode(left.id)),/10\.1\.2\.0\/25 RIP/);
      assert.equal(lab.runPing(client.id,target.id).result,'Success');
    });

    test(label+' QA120 '+source+' | 双 ABR 低成本备路、协议共存与 ACL 计数核对',()=>{
      const lab=createLab({cloud});
      const {left,right,client,target,upper,lower}=branch(lab);
      for(const [i,n] of [left,right,upper,lower].entries()) {
        lab.cli(n,'sys','rip 1','version 2','network 10.0.0.0',...(i<2?['network 192.168.'+(i+1)+'.0']:[]),'return');
      }
      lab.cli(left,'sys','acl 3100','rule 5 permit ip','quit','int g0/0/1','traffic-filter outbound acl 3100','return');
      const t=open(lab,left,popup);
      const report=(via)=>{
        const packet=lab.runPing(client.id,target.id);
        assert.equal(packet.result,'Success');
        assert.deepEqual(copy(packet.pathIds),[client,left,via,right,target].map(n=>n.id));
        diagnose(t,via===upper?'upper':'lower');
      };
      t.run('ospf 1');
      t.show('help',/display ospf peer/);
      t.show('display this',/ospf 1/);
      report(upper);
      const hits=()=>left.acls[3100].rules[0].matches;
      const prev=hits();
      t.run('area 1');
      t.show('display this',/network 10\.1\.0\.0 0\.0\.255\.255/);
      t.show('help',/display ospf routing/);
      upper.interfaces[0].status='down';
      report(lower);
      assert.equal(hits(),prev);
      t.run('rip 1');
      t.show('help',/undo summary/);
      upper.interfaces[0].status='up';
      report(upper);
      assert.ok(hits()>prev);
      t.run('return');
      const same=seedRedo(lab);
      const router=lab.getNode(left.id);
      const {run,show,reject}=open(lab,router,popup);
      run('ospf 1');
      run('area 1');
      const refs=[router.ospf.networks,router.rip.networks,router.interfaces,router.acls[3100].rules];
      const count=router.acls[3100].rules[0].matches;
      assertQuiet(monitor(lab,()=>{
        reject('display ospf peer invalid');
        reject('display ospf routing invalid');
        reject('display ip routing-table protocol ospf invalid');
        show('display ospf routing',/Cost 22 via 10\.1\.1\.2/);
        show('display ospf peer',/Full 10\.1\.1\.2/);
        show('display rip route',/192\.168\.2\.0\/24/);
        show('display ip routing-table',/Cost 22 via 10\.1\.1\.2/);
        const result=lab.endpointReachabilityStatus(client.id,target.id,{countAcl:false});
        assert.ok(result.ok&&result.path.includes(upper.id));
        [router.ospf.networks,router.rip.networks,router.interfaces,router.acls[3100].rules].forEach((value,i)=>assert.equal(value,refs[i]));
        assert.equal(router.acls[3100].rules[0].matches,count);
        same();
      }));
    });
  }

  test(label+' QA121 | 链路面板重设零损、全损切换、持久化及撤销重做',()=>{
    const lab=createLab({cloud});
    const {primary,left,client,server,via}=corridor(lab,1);
    const same=seedRedo(lab);
    const current=lab.getLink(primary.id);
    const input=lab.document.getElementById('linkLoss');
    lab.bindLinkInspector(current);
    const change=loss=>{input.value=loss; input.emit('change');};
    const path=()=>lab.endpointReachabilityStatus(client.id,server.id,{countAcl:false}).path;
    const main=()=>lab.displayRoutingTableText(lab.getNode(left.id)).includes('192.168.2.0/24 OSPF');
    assertQuiet(monitor(lab,()=>{
      change('0.0');
      assert.equal(lab.getLink(primary.id),current);
      assert.ok(main()&&path().length===6&&!path().includes(via.id));
      same();
    }));
    const read=startMeter(lab);
    change('100');
    lab.clock.tick(700);
    assert.deepEqual([read().history,read().writes,read().redo],[1,1,-1]);
    assert.ok(!main()&&path().includes(via.id));
    const saved=JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
    assert.equal(saved.links.find(l=>l.id===primary.id).loss,100);
    lab.undoTopology();
    assert.ok(main()&&!path().includes(via.id));
    lab.redoTopology();
    assert.ok(!main()&&path().includes(via.id));
    assert.ok(lab.hydrate(saved));
    lab.startSimulation();
    assert.ok(!main()&&path().includes(via.id));
    assert.match(lab.simulateHttpRequest(lab.getNode(client.id),'rail.test',80,'/'),/branch online/);
  });

  test(label+' QA121 | 普通丢包、全损及静态路由独立诊断，缓存与读取恢复',()=>{
    const lab=createLab({cloud});
    const {client,left,target,inter}=lossyLink(lab,'RIP',true);
    const routing=lab.EnspLab.Engine.Routing;
    const cache=routing.createRoutingCache();
    const table=()=>cache.getRipTables(lab.state);
    const prefix='192.168.2.0/24';
    const original=table();
    assert.ok(original.get(left.id).has(prefix));
    inter.loss=99;
    assert.equal(original,table());
    inter.loss=100;
    assert.ok(!table().get(left.id).has(prefix));
    assert.equal(lab.runPing(client.id,target.id).result,'Failed');
    inter.loss=0;
    assert.ok(table().get(left.id).has(prefix));
    assert.equal(lab.runPing(client.id,target.id).result,'Success');
    const [pc,a,b,dest]=lab.startLab('lab-static');
    lab.state.links[1].loss=100;
    const failed=lab.runPing(pc.id,dest.id);
    assert.equal(failed.result,'Failed');
    assert.match(failed.reason,/100%/);
    assert.match(lab.displayRoutingTableText(a),/192\.168\.2\.0\/24 Static/);
    assert.match(lab.displayRoutingTableText(b),/192\.168\.1\.0\/24 Static/);
    lab.state.links[1].loss=0;
    assert.equal(lab.runPing(pc.id,dest.id).result,'Success');
  });

  test(label+' QA121 | 扩展至 197 节点，OSPF 主路全损、RIP 备路双端故障、DNS 和 HTTP 恢复',()=>{
    for(const n of points) {
      const lab=createLab({cloud});
      const {primary,first,last,client,server,left,via}=corridor(lab,n);
      assert.equal(lab.state.nodes.length,6*n+5);
      assert.equal(lab.state.links.length,6*n+5);
      const read=startMeter(lab);
      const phase=(mode)=>{
        const table=lab.displayRoutingTableText(left);
        assert.equal(table.includes('192.168.2.0/24 OSPF'),mode==='main',table);
        assert.equal(table.includes('192.168.2.0/24 RIP'),mode!=='down',table);
        const probe=lab.runPing(client.id,server.id);
        const http=lab.simulateHttpRequest(client,'rail.test',80,'/');
        if(mode==='down') {
          assert.equal(probe.result,'Failed');
          assert.match(http,/could not resolve/);
        } else {
          assert.equal(probe.result,'Success');
          assert.equal(probe.pathIds.includes(via.id),mode==='backup');
          assert.equal(probe.pathIds.length,mode==='main'?2*n+4:4*n+5);
          assert.equal(probe.pathIds.length,new Set(probe.pathIds).size);
          assert.match(http,/branch online/);
        }
        lab.clock.tick(700);
        assert.deepEqual([read().writes,read().history,read().edits],[0,0,0]);
      };
      phase('main');
      primary.loss=100;phase('backup');
      last.loss=100;phase('down');
      first.loss=100;last.loss=0;phase('down');
      first.loss=0;phase('backup');
      const restored=createLab({cloud});
      assert.ok(restored.hydrate(copy(lab.serialize())));
      restored.startSimulation();
      const packet=restored.runPing(client.id,server.id);
      assert.equal(packet.result,'Success');
      assert.ok(packet.pathIds.includes(via.id));
      primary.loss=0;phase('main');
    }
  });
}
