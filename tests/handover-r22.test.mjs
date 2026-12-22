import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points} from './gates-r9.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {office,officeConfig,probes} from './handover-r22.mjs';

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes))test(page+' QA'+id+' | 地址池段与实际发放结果',()=>{
    const result=probe(createLab({cloud}));
    assert.equal(result.verdict,'PASS',result.reason);
    for(const [i,row] of result.rows.entries()){
      assert.equal(row.correct,points[i]);
      assert.deepEqual([row.history,row.redo,row.writes,row.edits,row.network,row.runtime],[0,0,0,0,0,0]);
    }
  });
  for(const popup of [false,true]){
    const side=page+(popup?'浮窗':'底栏');
    test(side+' QA154 | 数据中心迁移前审查网关配置，远程账号交接与权限回退',async()=>{
      const lab=createLab({cloud});
      const {gateway}=office(lab);
      const initial=terminal(lab,gateway.id,popup);
      initial.run('system-view');initial.run('sysname HQ-1');
      assert.equal(gateway.name,'HQ-1');
      initial.run('sysname HQ-2');
      initial.run('aaa');initial.run('local-user Demo privilege level 0');
      initial.run('local-user Demo service-type ssh ftp');
      initial.show('display this',/local-user Demo privilege level 0/);
      initial.run('user-interface vty 0');initial.run('authentication-mode password');
      initial.run('user-interface console 0');initial.run('authentication-mode none');
      initial.run('user-interface aux 0');initial.run('authentication-mode password');
      initial.run('user-interface vty 0 20');initial.run('authentication-mode aaa');
      initial.run('return');
      const {run,show,reject,stable,node}=checkpoint(lab,gateway.id,popup);
      const user=node.users[0];
      const count=node.interfaces.length;
      run('system-view');
      assertQuiet(monitor(lab,()=>{
        run('sysname HQ-2');
        reject('sysname');reject('sysname HQ - 2');reject('sysname x y');
        reject('user-interface vty 3 2');reject('user-interface vty -1');reject('user-interface vty 21');
        reject('user-interface console 1');reject('user-interface aux 1');
        run('user-interface vty 0 20');
        reject('authentication-mode invalid');reject('authentication-mode aaa extra');
        show('display this',/authentication-mode aaa/);
        run('aaa');
        reject('local-user Demo privilege level -1');reject('local-user Demo privilege level 16');
        reject('local-user Demo service-type ssh bogus');reject('local-user Demo - QA privilege level 1');
        run('local-user Demo service-type ssh ftp');
        show('display this',/local-user Demo privilege level 0/);
        run('system-view');
        assert.equal(node.users.length,1);assert.equal(node.users[0],user);
        assert.equal(user.serviceType,'ssh ftp');assert.equal(node.name,'HQ-2');
        assert.equal(node.interfaces.length,count);stable();
      }));
      run('aaa');assert.ok(run('local-user Demo privilege level 15').mutated);
      show('display this',/local-user Demo privilege level 15/);
      lab.undoTopology();assert.equal(Number(lab.getNode(gateway.id).users[0].privilege),0);
      lab.redoTopology();
      const next=lab.getNode(gateway.id);
      assert.equal(Number(next.users[0].privilege),15);
      const text=await readDeviceZip(lab,next);
      assert.match(text,/local-user Demo privilege level 15/);
      assert.equal(next.users[0].serviceType,'ssh ftp');
      assert.equal(next.userInterfaces.find(ui=>ui.name==='vty 0 20').authenticationMode,'aaa');
      assert.equal(next.userInterfaces.find(ui=>ui.name==='console 0').authenticationMode,'none');
    });
    test(side+' QA154 | 无效备用池隔离、真实换池、客户端续租与设备回读',async()=>{
      const lab=createLab({cloud});
      const devices=office(lab);
      const original=officeConfig('ip pool HQ x');
      lab.applyVrpConfig(devices.gateway,original);
      const {node,run,reject,show,stable}=checkpoint(lab,devices.gateway.id,popup);
      const pc=lab.getNode(devices.client.id),pool=node.dhcpPools[0],ports=node.interfaces;
      const renew=()=>lab.requestDhcpLease(pc);
      run('system-view');
      assertQuiet(monitor(lab,()=>{
        reject('ip pool HQ - 2');reject('ip pool HQ x');reject('ip pool');
        show('display current-configuration interface GE0/0/0',/dhcp select global/);
        show('display current-configuration int GE0/0/2',/interface GE0\/0\/2/);
        reject('display current-configuration interface GE0/0/0 extra');
        reject('display current-configuration interface GE0/0/99');
        show('display interface GE0/0/0',/192\.0\.2\.1/);
        show('display interface GigabitEthernet 0/0/2',/GE0\/0\/2/);
        reject('display interface GE0/0/ 0');reject('display interface GE0/0/2.1 0');
        show('display arp all',/ARP/);reject('display arp all x');reject('display arp bad');
        run('ip pool HQ-1');run('dns-list 192.0.2.1');
        reject('network 192.0.2.0 mask 33');reject('network 192.0.2.0 mask 255.0.255.0');reject('network 192.0.2.256 mask 24');
        for(const field of ['gateway-list','dns-list']){
          reject(field+' 0.0.0.0');reject(field+' 127.0.0.1');reject(field+' 224.0.0.1');reject(field+' 192.0.2.1 extra');
        }
        assert.equal(renew().ok,false);assert.equal(pc.dhcpLease??null,null);
        assert.equal(node.dhcpPools.length,1);assert.equal(node.dhcpPools[0],pool);
        assert.equal(node.interfaces,ports);assert.equal(node.rawConfig,original);
        assert.equal(pool.dns,'192.0.2.1');assert.equal(pool.network,'');
        run('quit');stable();
      }));
      run('ip pool HQ-2');run('network 192.0.2.0 mask 24');
      run('gateway-list 192.0.2.1');run('dns-list 192.0.2.254');
      assert.equal(renew().ip,'192.0.2.2');
      assert.equal(pc.gateway,'192.0.2.1');assert.equal(pc.dns,'192.0.2.254');
      assert.equal(lab.runPing(pc.id,node.id).result,'Success');
      const active=pc.dhcpLease;
      assertQuiet(monitor(lab,()=>{
        run('network 192.0.2.0 mask 255.255.255.0');run('gateway-list 192.0.2.1');run('dns-list 192.0.2.254');
        assert.equal(renew().unchanged,true);assert.equal(pc.dhcpLease,active);
      }));
      run('gateway-list 192.0.2.254');run('dns-list 192.0.2.1');
      assert.equal(renew().ip,'192.0.2.2');assert.notEqual(pc.dhcpLease,active);
      assert.equal(pc.gateway,'192.0.2.254');assert.equal(pc.dns,'192.0.2.1');
      run('int g0/0/0');run('shutdown');assert.equal(renew().ok,false);
      assert.equal(lab.runPing(pc.id,node.id).result,'Failed');
      run('undo shutdown');assert.equal(renew().unchanged,true);
      assert.equal(lab.runPing(pc.id,node.id).result,'Success');
      const text=await readDeviceZip(lab,node);
      assert.match(text,/ip pool HQ x\s+network 192\.0\.2\.0 mask 24\s+gateway-list 192\.0\.2\.1/);
      assert.equal(node.dhcpPools.length,2);assert.equal(node.dhcpPools[1].gateway,'192.0.2.254');
      assert.equal(node.dhcpPools[0].dns,'192.0.2.1');
      const next=createLab({cloud:!cloud});
      assert.ok(next.hydrate(copy(lab.serialize())));next.startSimulation();
      const reloaded=next.requestDhcpLease(next.getNode(pc.id));
      assert.equal(reloaded.poolName,'HQ-2');assert.equal(reloaded.gateway,'192.0.2.254');
    });
  }
}

for(const cloud of [false,true])for(const popup of [false,true]){
  test((cloud?'CF':'根版')+(popup?'浮窗':'底栏')+' QA155 | 办公席位从 Access 切 Hybrid，双端 Trunk 和标签回退',async()=>{
    const lab=createLab({cloud});
    lab.loadTemplate('empty');
    const [pc,sw,peer,server]=['client','switch','switch','server'].map(t=>lab.addDevice(t));
    lab.addLink(pc.id,sw.id);lab.addLink(sw.id,peer.id);lab.addLink(peer.id,server.id);
    Object.assign(pc.interfaces[0],{ip:'192.0.2.8',mask:'24'});
    Object.assign(server.interfaces[0],{ip:'192.0.2.254',mask:'24'});
    server.services.http.enabled=true;lab.startSimulation();
    const connected=()=>lab.simulateHttpRequest(lab.getNode(pc.id),'192.0.2.254',80,'/').includes('200 OK');
    for(const [box,uplink,desk] of [[sw,2,1],[peer,1,2]]){
      const {run}=terminal(lab,box.id,popup);
      run('system-view');run('stp mode mstp');run('vlan 24');
      run('int g0/0/'+uplink);run('port link-type trunk');run('port trunk allow-pass vlan 24');
      run('int g0/0/'+desk);run('port link-type access');run('port default vlan 24');
      run('description West-desk');run('return');
      assert.equal(box.interfaces[desk-1].desc,'West-desk');
    }
    assert.ok(connected());
    const {run,show,reject,node,stable}=checkpoint(lab,sw.id,popup);
    run('sys');run('int g0/0/1');
    assertQuiet(monitor(lab,()=>{
      reject('description');run('description West-desk');run('port link-type access');
      assert.equal(node.interfaces[0].desc,'West-desk');stable();
    }));
    run('description West - desk');run('port-security enable');run('port-security protect-action restrict');
    run('port link-type hybrid');run('port hybrid pvid vlan 24');run('port hybrid untagged vlan 24');
    assert.ok(connected());
    show('display this',/description West - desk/);
    assertQuiet(monitor(lab,()=>{
      run('description West - desk');run('port link-type hybrid');
      run('port-security enable');run('port-security protect-action restrict');
      show('display this',/port-security enable/);show('display this',/port-security protect-action restrict/);
      assert.ok(connected());
    }));
    run('int g0/0/2');run('undo port trunk allow-pass vlan 24');assert.ok(!connected());
    run('port trunk allow-pass vlan 24');assert.ok(connected());
    const text=await readDeviceZip(lab,node);
    assert.match(text,/description West - desk/);assert.ok(connected());
  });
}
