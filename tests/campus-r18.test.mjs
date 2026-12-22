import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,monitor,points,quiet,copy,startMeter} from './gates-r9.mjs';
import {probes,scoped} from './campus-r18.mjs';

function growCampus(lab) {
  lab.loadTemplate('empty');
  const {Topology,appStore}=lab.EnspLab;
  const project=appStore.domains.project;
  const add=type=>Topology.addDevice(project,type,null,{running:true});
  const wire=(a,b)=>Topology.addLink(project,a.id,b.id);
  const left=add('router'),right=add('router'),via=add('router'),server=add('server'),core=add('switch');
  wire(left,core);wire(right,server);wire(left,right);wire(left,via);wire(via,right);
  const ip=(node,port,addr)=>Object.assign(node.interfaces[port],{ip:addr,mask:'24'});
  ip(left,0,'192.168.1.1');ip(right,0,'192.168.2.1');ip(server,0,'192.168.2.10');
  ip(left,1,'10.0.0.1');ip(right,1,'10.0.0.2');
  ip(left,2,'172.16.1.1');ip(via,0,'172.16.1.2');ip(via,1,'172.16.2.1');ip(right,2,'172.16.2.2');
  server.gateway='192.168.2.1';
  Object.assign(server.services.dns,{enabled:true,records:{'campus.test':'192.168.2.10'}});
  Object.assign(server.services.http,{enabled:true,index:'CampusReady'});
  const clients=[],leaves=[];
  let aggregation,access;
  for(let i=0;i<32;i++) {
    if(i%16===0) {aggregation=add('switch');wire(core,aggregation);}
    if(i%4===0) {access=add('switch');wire(aggregation,access);}
    const leaf=add('switch');leaves.push(leaf);wire(access,leaf);
    for(let j=0;j<4;j++) {
      const client=add('client');clients.push(client);wire(leaf,client);
    }
  }
  lab.startSimulation();
  for(const [node,network] of [[left,'192.168.1.0'],[right,'192.168.2.0']]) {
    lab.cli(node,'sys','ospf 1','area 0','network 10.0.0.0 0.0.0.255','network '+network+' 0.0.0.255','quit','quit',
      'rip 1','version 2','network 172.16.0.0','network '+network,'return');
  }
  lab.cli(via,'sys','rip 1','version 2','network 172.16.0.0','quit','acl 3100',
    'rule 5 permit udp destination-port eq 53','rule 10 permit tcp destination-port eq 80',
    'rule 15 permit ip','quit','int g0/0/0','traffic-filter inbound acl 3100','return');
  lab.cli(left,'sys','dhcp enable','ip pool USERS','network 192.168.1.0 mask 24','gateway-list 192.168.1.1',
    'dns-list 192.168.2.10','quit','int g0/0/0','dhcp select global','return');
  return {left,right,server,via,core,clients,leaves};
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) test(page+' QA'+id+' | 六点对照',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    rows.forEach((row,i)=>{
      assert.equal(row.correct??row.both,points[i]);
      if(!id.endsWith(':offset')) for(const [key,v] of Object.entries(quiet)) assert.equal(row[key],v,key);
    });
  });
  test(page+' QA114 | 网段耗尽、接口变化与拒绝续租时保留旧状态，恢复后新租约可通信',()=>{
    const lab=createLab({cloud});
    const {router,a,b,c}=scoped(lab,1,29);
    for(const [n,ip] of [[a,2],[b,3],[c,4]]) assert.equal(lab.requestDhcpLease(n).ip,'192.168.7.'+ip);
    const change=prefix=>lab.cli(live(router),'sys','interface GE0/0/0','ip address 192.168.7.1 '+prefix,'return');
    const live=node=>lab.getNode(node.id);
    change(30);
    lab.saveProjectCopy();
    lab.addAnnotationAt({x:215,y:198});
    lab.undoTopology();
    lab.startSimulation();
    const redo=lab.state.redoHistory[0];
    assert.ok(redo);
    const refs=[a,b,c].map(node=>live(node).dhcpLease);
    assertQuiet(monitor(lab,()=>{
      assert.ok(lab.requestDhcpLease(live(a)).unchanged);
      for(const n of [b,c]) assert.equal(lab.requestDhcpLease(live(n)).ok,false);
      for(const [i,n] of [a,b,c].entries()) assert.equal(live(n).dhcpLease,refs[i]);
      assert.equal(lab.state.redoHistory[0],redo);
    }));
    change(29);
    for(const n of [a,b,c]) {
      assert.ok(lab.requestDhcpLease(live(n)).unchanged);
      assert.equal(lab.runPing(n.id,router.id).result,'Success');
    }
    const other=createLab({cloud}), {router:r,a:pc}=scoped(other,9);
    const lease=other.requestDhcpLease(pc);
    assert.equal(lease.ip,'192.168.7.10');
    assert.equal(other.runPing(r.id,pc.id).result,'Success');
    assert.equal(other.runPing(pc.id,r.id).result,'Success');
  });
  test(page+' QA114 | 175 台设备，128 个 DHCP 终端经过 OSPF、RIP 备路、ACL、DNS 和 HTTP，双断后恢复',()=>{
    const lab=createLab({cloud});
    const {clients,left,server,via}=growCampus(lab);
    assert.deepEqual([lab.state.nodes.length,lab.state.links.length],[175,175]);
    const leases=new Set();
    for(const [i,c] of clients.entries()){
      const offer=lab.requestDhcpLease(c);
      assert.ok(offer.ok);
      leases.add(offer.ip);
      assert.equal(c.gateway,'192.168.1.1');
      assert.equal(c.dns,'192.168.2.10');
      if(points.includes((i+1)/4)) assert.equal(leases.size,i+1);
    }
    assert.equal(leases.size,128);
    const live=node=>lab.getNode(node.id);
    const cmd=(n,command)=>lab.cli(live(n),'sys','int g0/0/1',command,'return');
    const http=c=>lab.simulateHttpRequest(live(c),'campus.test',80,'/');
    const hits=()=>Array.from(live(via).acls[3100].rules,r=>r.matches);
    const phase=(mode)=>{
      const before=hits();
      let correct=0;
      const rows=monitor(lab,i=>{
        const group=clients.slice(4*(i-1),4*i);
        for(const c of group) {
          const response=http(c);
          if(mode==='down') assert.match(response,/could not resolve/);
          else assert.match(response,/CampusReady/);
          correct++;
        }
        const packet=lab.runPing(group[0].id,server.id);
        assert.equal(packet.result,mode==='down'?'Failed':'Success');
        if(mode!=='down'){
          assert.equal(packet.pathIds.includes(via.id),mode==='rip');
          assert.equal(packet.pathIds.length,mode==='rip'?9:8);
          assert.equal(new Set(packet.pathIds).size,packet.pathIds.length);
        }
      },()=>({correct,counts:hits().map((n,i)=>n-before[i])}));
      rows.forEach((r,i)=>{
        const n=points[i];
        assert.equal(r.correct,4*n);
        assert.deepEqual(r.counts,mode==='rip'?[4*n,4*n,n]:[0,0,0]);
        assert.deepEqual([r.edits,r.network,r.writes,r.history,r.redo,r.unchanged],[0,0,0,0,0,true]);
      });
    };
    phase('ospf');
    cmd(left,'shutdown');
    phase('rip');
    cmd(via,'shutdown');
    phase('down');
    cmd(via,'undo shutdown');
    phase('rip');
    cmd(left,'undo shutdown');
    phase('ospf');
    const data=copy(lab.serialize());
    const restored=createLab({cloud});
    assert.ok(restored.hydrate(data));
    restored.startSimulation();
    const renewed=clients.map(c=>restored.requestDhcpLease(restored.getNode(c.id)));
    assert.equal(new Set(renewed.map(x=>x.ip)).size,128);
    assert.ok(renewed.every(x=>x.ok));
    assert.match(restored.simulateHttpRequest(restored.getNode(clients.at(-1).id),'campus.test',80,'/'),/CampusReady/);
  });
  for(const popup of [false,true]) test(page+(popup?' 浮窗':' 底栏')+' QA115 | 完整查询、旧查询和缺参提示均不修改绑定',()=>{
    const lab=createLab({cloud});
    lab.loadTemplate('empty');
    const sw=lab.addDevice('switch');
    lab.startSimulation();
    lab.cli(sw,'sys','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 3','return');
    lab.saveProjectCopy();
    lab.addAnnotationAt({x:202,y:103});
    lab.undoTopology();
    lab.startSimulation();
    const redo=lab.state.redoHistory[0];
    assert.ok(redo);
    const node=lab.getNode(sw.id),bindings=node.macVlans;
    lab.handleNodeClick(node.id);
    const out=lab.createMockElement(),win={querySelector:()=>out};
    const session=lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:node.id,terminalId:'r18'});
    const send=c=>popup?lab.runVrpWindowCommand(win,node,session,c):lab.runCommand(c);
    const original=send('display mac-vlan').outputs[0].text;
    assert.ok(send('sys').ok);
    assert.match(send('help').outputs[0].text,/display mac-vlan \[mac-address all\]/);
    assertQuiet(monitor(lab,()=>{
      assert.ok(send('vlan 10').ok);
      assert.match(send('mac-vlan').error,/mac-vlan mac-address/);
      assert.ok(send('int g0/0/1').ok);
      assert.match(send('mac-vlan').error,/mac-vlan enable/);
      for(const bad of ['port hybrid pvid vlan','port hybrid untagged vlan','display mac-vlan all','dis mac-vlan mac-address','display mac-vlan mac-address all extra','display mac-vlan mac-address other']) {
        const result=send(bad);
        assert.ok(!result.ok&&!result.mutated&&!result.viewChanged,bad);
      }
      for(const c of ['display mac-vlan','dis mac-vlan MAC-ADDRESS ALL','display mac-vlan mac-address all']) {
        const result=send(c);
        assert.ok(result.ok);
        assert.equal(result.outputs[0].text,original);
      }
      assert.equal(node.macVlans,bindings);
      assert.equal(lab.state.redoHistory[0],redo);
    }));
    send('vlan 10');
    const measure=startMeter(lab);
    assert.ok(send('undo mac-vlan mac-address 5489-9801-0001').mutated);
    lab.clock.tick(750);
    assert.equal(measure().writes,1);
    assert.match(send('display mac-vlan mac-address all').outputs[0].text,/empty/);
  });
}
