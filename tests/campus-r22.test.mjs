import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points} from './gates-r9.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';

// 同一物理上联并行承载管理网和生产网。两侧按一致顺序连接，第三口为上联。
function dualService(lab) {
  lab.loadTemplate('empty');
  const edge=lab.addDevice('switch'),core=lab.addDevice('switch');
  function pair(net,vlan){
    const client=lab.addDevice('pc'),server=lab.addDevice('server');
    lab.addLink(client.id,edge.id);
    lab.addLink(server.id,core.id);
    Object.assign(client.interfaces[0],{ip:net+'.2',mask:'24'});
    Object.assign(server.interfaces[0],{ip:net+'.3',mask:'24'});
    server.services.http.enabled=true;
    return {client,server,vlan};
  }
  const low=pair('192.168.1','1'),high=pair('192.168.2','4094');
  high.client.mac='5489-9801-0002';
  lab.addLink(edge.id,core.id);
  lab.startSimulation();
  for(const sw of [edge,core])lab.cli(sw,'sys','vlan batch 1 2 3 4093 4094','int g0/0/1',
    'port link-type access','port default vlan 1','int g0/0/2','port link-type access',
    'port default vlan 4094','int g0/0/3','port link-type trunk','port trunk allow-pass vlan 1 2 4093 4094','return');
  function check(pair,online) {
    const {client,server,vlan}=pair;
    const ping=(a,b)=>lab.runPing(a.id,b.id).result==='Success';
    assert.equal(ping(client,server),online,'正向 VLAN '+vlan);
    assert.equal(ping(server,client),online,'反向 VLAN '+vlan);
    const http=lab.simulateHttpRequest(lab.getNode(client.id),server.interfaces[0].ip,80,'/');
    assert.equal(http.includes('200 OK'),online,'HTTP VLAN '+vlan);
  }
  const service=(management,production)=>{check(low,management);check(high,production);};
  service(true,true);
  return {edge,core,service};
}

function reload(lab){
  assert.ok(lab.hydrate(copy(lab.serialize())));
  lab.startSimulation();
}

for(const cloud of [false,true])for(const popup of [false,true]){
  const side=(cloud?'CF':'根版')+(popup?' 浮窗':' 底栏');

  test(side+' QA149 | 根桥切换和两端 Trunk 改配，管理与生产 VLAN 分别断开恢复',async()=>{
    const lab=createLab({cloud}),{edge,core,service}=dualService(lab);
    const peer=terminal(lab,core.id,popup);
    peer.run('sys');peer.run('stp mode rstp');peer.run('stp root secondary');peer.run('return');
    assert.equal(core.stp.root,'secondary');
    lab.cli(edge,'sys','stp enable','stp mode mstp','return');
    const {run,reject,node,show,stable}=checkpoint(lab,edge.id,popup);
    const port=node.interfaces[2],members=port.trunkAllow,tree=node.stp;
    const change=cmd=>assert.ok(run(cmd).mutated,cmd);
    service(true,true);
    run('sys');
    assertQuiet(monitor(lab,()=>{
      reject('stp mode rstp x');reject('stp mode unknown');
      for(const n of [-1,1,4095,61441,65536])reject('stp priority '+n);
      reject('stp root secondary x');reject('stp root tertiary');
      reject('display vlan brief extra');reject('display vlan 0');reject('display vlan 4095');
      reject('display mac-address vlan 0');reject('display mac-address vlan 4095');reject('display mac-address vlan 1 extra');
      show('display vlan 1',/1\s+UT: .*GE0\/0\/1.*GE0\/0\/3/);
      show('display vlan 4094',/4094\s+UT: .*GE0\/0\/2.*TG: GE0\/0\/3/);
      show('display vlan brief',/1\s+UT:[\s\S]*4094\s+UT:/);
      show('display mac-address vlan 1',/VLAN 1\s+GE0\/0\/1/);
      show('display mac-address vlan 4094',/VLAN 4094\s+GE0\/0\/2/);
      assert.equal(node.stp,tree);
      assert.equal(tree.mode,'mstp');
      run('int g0/0/2');
      reject('port link-type trunk extra');reject('port link-type auto');
      reject('port default vlan 0');reject('port default vlan 4095');reject('port default vlan 1 extra');
      run('int g0/0/3');
      for(const range of ['1 to 0','4094 to 4095','8 to 3','10 to','10 4095']){
        reject('port trunk allow-pass vlan '+range);
        reject('undo port trunk allow-pass vlan '+range);
      }
      reject('port trunk allow-pass vlan all 1');
      reject('port trunk pvid vlan 0');reject('port trunk pvid vlan 4095');reject('port trunk pvid vlan 1 extra');
      run('port trunk pvid vlan 1');
      run('port trunk allow-pass vlan 1 to 2');
      run('port trunk allow-pass vlan 4093 - 4094');
      assert.equal(port.trunkAllow,members);
      run('quit');stable();
    }));
    change('stp mode stp');assert.equal(node.stp.mode,'stp');
    change('stp priority 61440');assert.equal(Number(node.stp.priority),61440);
    change('stp mode rstp');change('stp priority 4096');assert.equal(Number(node.stp.priority),4096);
    change('stp priority 0');assert.equal(Number(node.stp.priority),0);
    change('stp root primary');
    assert.equal(node.stp.root,'primary');
    show('display current-configuration',/stp mode rstp[\s\S]+stp root primary/);
    run('int g0/0/3');
    // 临时放开上联排障，再按两端已交付的业务收窄到管理及生产范围。
    change('port trunk allow-pass vlan all');
    assert.ok(lab.EnspLab.Engine.L2.trunkAllowsVlan(port,'100'));
    change('undo port trunk allow-pass vlan 3 to 4092');
    assert.ok(!lab.EnspLab.Engine.L2.trunkAllowsVlan(port,'100'));
    service(true,true);
    change('undo port trunk allow-pass vlan 1 to 2');service(false,true);
    change('undo port trunk allow-pass vlan 4093 - 4094');service(false,false);
    change('port trunk allow-pass vlan 1 to 2');service(true,false);
    change('port trunk allow-pass vlan 4093 - 4094');service(true,true);
    change('port trunk pvid vlan 4094');
    assert.deepEqual(copy(lab.EnspLab.Engine.L2.switchEgressFrame(port,'4094')),{vlan:'4094',tagged:false});
    // 本端的 4094 去程和对端的 1 回程分别在未打标时被对方归入另一条 VLAN。
    service(false,false);
    lab.cli(lab.getNode(core.id),'sys','int g0/0/3','port trunk pvid vlan 4094','return');
    service(true,true);
    const text=await readDeviceZip(lab,node);
    assert.match(text,/port trunk pvid vlan 4094/);
    assert.equal(node.stp.mode,'rstp');
    assert.equal(node.stp.root,'primary');
    reload(lab);service(true,true);
  });

  test(side+' QA149 | 扩建及回收预留 VLAN，拒绝带活动端口的批量删除',async()=>{
    const lab=createLab({cloud}),{edge,service}=dualService(lab);
    const {run,reject,stable,node}=checkpoint(lab,edge.id,popup);
    const vlans=node.vlans,up=node.interfaces[2],members=up.trunkAllow;
    run('sys');
    assertQuiet(monitor(lab,()=>{
      reject('vlan 0');reject('vlan 4095');reject('vlan 2.5');reject('vlan 1 extra');
      reject('undo vlan 0');reject('undo vlan 4095');reject('undo vlan 2 extra');
      for(const batch of ['1 to 0','4094 to 4095','8 to 3','10 4095','10 to']){
        reject('vlan batch '+batch);reject('undo vlan batch '+batch);
      }
      reject('undo vlan 4094');reject('undo vlan batch 4093 - 4094');
      run('vlan batch 1 to 2');run('vlan batch 4093 - 4094');
      assert.equal(run('vlan 1').nextView.mode,'vlan');run('quit');
      assert.equal(run('vlan 4094').nextView.mode,'vlan');run('quit');
      assert.equal(node.vlans,vlans);assert.equal(up.trunkAllow,members);stable();
    }));
    const list=()=>Array.from(node.vlans,Number).sort((a,b)=>a-b);
    run('undo vlan 2');assert.deepEqual(list(),[1,3,4093,4094]);
    run('vlan batch 1 to 2');run('undo vlan batch 2 to 3');
    assert.deepEqual(list(),[1,4093,4094]);
    service(true,true);
    run('int g0/0/2');run('port default vlan 1');run('quit');
    service(true,false);
    run('undo vlan 4094');assert.deepEqual(list(),[1,4093]);
    run('vlan 4094');run('quit');run('undo vlan batch 4093 - 4094');
    assert.deepEqual(list(),[1]);assert.equal(lab.EnspLab.Engine.L2.trunkAllowsVlan(up,'4094'),false);
    run('vlan batch 4093 - 4094');run('int g0/0/2');run('port default vlan 4094');
    service(true,false);
    run('int g0/0/3');run('port trunk allow-pass vlan 4093 - 4094');
    service(true,true);
    await readDeviceZip(lab,node);service(true,true);
  });

  test(side+' QA150 | 按源 MAC 分到生产网，Hybrid 两个方向的成员撤销、回滚及恢复',async()=>{
    const lab=createLab({cloud}),{edge,service}=dualService(lab);
    const bind='mac-vlan mac-address 5489-9801-0002 priority 7';
    lab.cli(edge,'sys','vlan 4094','mac-vlan mac-address 5489-9801-0001 priority 0',bind,
      'int g0/0/2','port link-type hybrid','port hybrid pvid vlan 2','port hybrid untagged vlan 1 2 4093 4094',
      'mac-vlan enable','port-security enable','port-security protect-action restrict',
      'int g0/0/3','port link-type hybrid','port hybrid tagged vlan 1 2 4093 4094','return');
    const {run,reject,node,stable,show}=checkpoint(lab,edge.id,popup);
    const table=node.macVlans,subscriber=node.interfaces[1],up=node.interfaces[2];
    const access=subscriber.hybridUntagged,tagged=up.hybridTagged;
    service(true,true);
    const learned=lab.currentComputeSnapshot().learnedTables.get(node).mac;
    const row=[...learned.values()].find(r=>r.port===subscriber);
    assert.equal(row.vlan,'4094');
    run('sys');
    assertQuiet(monitor(lab,()=>{
      run('vlan 4094');
      run('mac-vlan mac-address 5489-9801-0001 priority 0');
      reject('mac-vlan mac-address 5489-9801-0001 priority -1');
      reject('mac-vlan mac-address 5489-9801-0001 priority 8');
      reject('mac-vlan mac-address 0000-0000-0000');
      reject('mac-vlan mac-address 0100-0000-0001');
      reject('undo mac-vlan mac-address all extra');
      reject('undo mac-vlan mac-address 5489-9801-0001-');
      reject('undo mac-vlan mac-address 5489-9801-0001 xx');
      reject('display mac-vlan mac-address');reject('display mac-vlan mac-address all extra');
      run(bind);
      show('display mac-vlan mac-address all',/5489-9801-0002\s+4094\s+7/);
      assert.equal(node.macVlans,table);
      run('int g0/0/2');
      reject('port-security enable extra');
      reject('port-security max-mac-num 0');reject('port-security max-mac-num 1025');
      reject('port-security protect-action invalid');
      reject('port hybrid pvid vlan 0');reject('port hybrid pvid vlan 4095');reject('port hybrid pvid vlan 1 extra');
      for(const range of ['1 to 0','4094 to 4095','8 to 3','10 4095','10 to']){
        reject('port hybrid untagged vlan '+range);
        reject('undo port hybrid vlan '+range);
      }
      run('port hybrid untagged vlan 1 to 2');
      run('port hybrid untagged vlan 4093 - 4094');
      assert.equal(subscriber.hybridUntagged,access);
      run('int g0/0/3');
      for(const range of ['1 to 0','4094 to 4095','8 to 3','10 to','10 4095'])reject('port hybrid tagged vlan '+range);
      run('port hybrid tagged vlan 1 to 2');
      run('port hybrid tagged vlan 4093 - 4094');
      assert.equal(up.hybridTagged,tagged);
      assert.equal([...lab.currentComputeSnapshot().learnedTables.get(node).mac.values()].find(r=>r.port===subscriber),row);
      stable();
    }));
    run('undo port hybrid vlan 1 to 2');service(false,true);
    run('port hybrid tagged vlan 1 to 2');service(true,true);
    run('undo port hybrid vlan 4093 - 4094');service(true,false);
    run('port hybrid tagged vlan 4093 - 4094');service(true,true);
    run('int g0/0/2');
    run('undo port hybrid vlan 4093 - 4094');service(true,false);
    run('port hybrid untagged vlan 4093 - 4094');service(true,true);
    run('port-security max-mac-num 1024');show('display this',/port-security max-mac-num 1024/);
    run('port-security max-mac-num 1');show('display this',/port-security max-mac-num 1\s/);
    run('port hybrid pvid vlan 1');service(true,true);
    run('vlan 4094');
    run('undo mac-vlan mac-address 5489-9801-0001');
    assert.equal(node.macVlans.length,1);service(true,true);
    run('undo mac-vlan mac-address all');assert.equal(node.macVlans.length,0);
    service(true,false);
    run('int g0/0/2');run('port hybrid pvid vlan 4094');service(true,true);
    run('port hybrid pvid vlan 2');service(true,false);
    run('vlan 4094');
    run('mac-vlan mac-address 5489-9801-0001 priority 0');run(bind);service(true,true);
    const cycles=monitor(lab,()=>{
      run('undo mac-vlan mac-address 5489-9801-0002');
      assert.equal(node.macVlans.length,1);
      assert.equal(node.macVlans[0].mac,'5489-9801-0001');
      lab.clock.tick(700);
      service(true,false);
      run(bind);
      service(true,true);
    });
    assert.deepEqual(cycles.map(r=>[r.writes,r.edits,r.network]),points.map(n=>[2*n,2*n,2*n]));
    lab.undoTopology();service(true,false);
    lab.redoTopology();service(true,true);
    const text=await readDeviceZip(lab,lab.getNode(edge.id));
    assert.ok(text.includes(bind));
    assert.match(text,/port-security protect-action restrict/);
    reload(lab);service(true,true);
  });

  test(side+' QA151 | 网关迁移到高位子接口，VID 漂移、恢复与撤销',async()=>{
    const lab=createLab({cloud});
    lab.loadTemplate('empty');
    const [client,sw,router]=['pc','switch','router'].map(type=>lab.addDevice(type));
    lab.addLink(client.id,sw.id);
    lab.addLink(router.id,sw.id,{aPort:'GE0/0/2',bPort:'GE0/0/2'});
    Object.assign(client.interfaces[0],{ip:'192.0.2.11',mask:'24'});
    client.gateway='192.0.2.2';
    lab.startSimulation();
    lab.cli(sw,'sys','vlan 4094','int g0/0/1','port link-type access','port default vlan 4094',
      'int g0/0/2','port link-type trunk','port trunk allow-pass vlan 4094','return');
    const {run,reject,node,stable}=checkpoint(lab,router.id,popup);
    const size=node.interfaces.length;
    run('sys');
    assertQuiet(monitor(lab,()=>{
      reject('interface LoopBack1024');reject('interface GE0/0/2.4097');reject('interface GE0/0/ 2');
      reject('interface Vlanif0');reject('interface Vlanif4095');
      assert.equal(node.interfaces.length,size);
      stable();
    }));
    run('interface LoopBack0');run('description Management-ID');
    run('interface LoopBack1023');
    run('description Transit-ID');
    run('interface GE0/0/2.4096');
    run('dot1q termination vid 1');
    run('ip address 192.0.2.2 24');
    run('arp broadcast enable');
    const status=expected=>{
      assert.equal(lab.runPing(client.id,router.id).result,expected);
      assert.equal(lab.runPing(router.id,client.id).result,expected);
    };
    status('Failed');
    run('dot1q termination vid 4094');
    status('Success');
    const keep=checkpoint(lab,router.id,popup);
    const sub=keep.node.interfaces.find(i=>i.name==='GE0/0/2.4096');
    keep.run('sys');
    assertQuiet(monitor(lab,()=>{
      keep.run('interface LoopBack0');keep.show('display this',/Management-ID/);
      keep.run('interface LoopBack1023');keep.show('display this',/Transit-ID/);
      keep.run('interface GE0/0/2.4096');
      keep.reject('dot1q termination vid 0');keep.reject('dot1q termination vid 4095');keep.reject('dot1q termination vid 1 extra');
      keep.run('dot1q termination vid 4094');
      assert.equal(keep.node.interfaces.length,size+3);
      assert.equal(sub.dot1q,'4094');keep.stable();
    }));
    keep.run('dot1q termination vid 1');status('Failed');
    lab.undoTopology();status('Success');
    lab.redoTopology();status('Failed');
    lab.cli(lab.getNode(router.id),'sys','int g0/0/2.4096','dot1q termination vid 4094','return');
    status('Success');
    const text=await readDeviceZip(lab,lab.getNode(router.id));
    assert.match(text,/interface GE0\/0\/2\.4096[\s\S]*dot1q termination vid 4094/);
    reload(lab);status('Success');
  });

  test(side+' QA151 | 分支网关备份组切换及串口认证交接，现网双向 Ping 不受影响',async()=>{
    const lab=createLab({cloud});
    const [left,router,,right]=lab.startLab('lab-static');
    const config=lab.buildConfig(router).replace(/return\s*$/,'');
    lab.applyVrpConfig(router,config+'\n#\ninterface Serial0/0/0\n link-protocol ppp\n ppp authentication-mode pap\n ppp chap user Branch-B\n#\nreturn');
    lab.cli(router,'sys','int g0/0/2','eth-trunk 5','int Vlanif4094','ip address 192.0.2.2 24',
      'vrrp vrid 1 virtual-ip 192.0.2.254 priority 1','return');
    const {run,reject,show,node,stable}=checkpoint(lab,router.id,popup);
    const port=name=>node.interfaces.find(i=>i.name===name);
    const gateway=port('Vlanif4094'),serial=port('Serial0/0/0'),backup=gateway.vrrp;
    const live=()=>{
      assert.equal(lab.runPing(left.id,right.id).result,'Success');
      assert.equal(lab.runPing(right.id,left.id).result,'Success');
    };
    live();
    run('sys');
    assertQuiet(monitor(lab,()=>{
      run('interface Vlanif4094');
      reject('vrrp vrid 0 priority 1');reject('vrrp vrid 256 priority 1');
      reject('vrrp vrid 1 priority 0');reject('vrrp vrid 1 priority 255');reject('vrrp vrid 1 virtual-ip 224.0.0.1');
      run('vrrp vrid 1 priority 1');
      assert.equal(gateway.vrrp,backup);assert.equal(backup.virtualIp,'192.0.2.254');
      run('int g0/0/2');reject('eth-trunk -1');reject('eth-trunk 1024');reject('eth-trunk 1 extra');
      assert.equal(Number(port('GE0/0/2').ethTrunk),5);
      run('interface Serial0/0/0');
      reject('ppp authentication-mode');reject('ppp chap user');
      reject('ppp authentication-mode bogus');reject('ppp chap user A B');
      assert.deepEqual(copy(serial.ppp),['ppp authentication-mode pap','ppp chap user Branch-B']);
      stable();
    }));
    run('ppp authentication-mode chap pap');run('ppp chap user Branch-A');
    show('display this',/ppp authentication-mode chap pap[\s\S]+ppp chap user Branch-A/);
    run('int g0/0/2');run('eth-trunk 0');assert.equal(Number(port('GE0/0/2').ethTrunk),0);
    run('eth-trunk 1023');assert.equal(Number(port('GE0/0/2').ethTrunk),1023);
    run('interface Vlanif4094');
    const group='vrrp vrid 255 virtual-ip 192.0.2.1 priority 254';
    run(group);
    assert.deepEqual(copy(gateway.vrrp),{vrid:'255',virtualIp:'192.0.2.1',priority:'254'});
    live();
    const text=await readDeviceZip(lab,node);
    assert.ok(text.includes(group));
    assert.equal(Number(port('GE0/0/2').ethTrunk),1023);
    assert.doesNotMatch(text,/Branch-B|vrrp vrid 1 virtual-ip/);
    assert.deepEqual(copy(port('Serial0/0/0').ppp),['ppp authentication-mode chap pap','ppp chap user Branch-A']);
    reload(lab);live();
  });
}
