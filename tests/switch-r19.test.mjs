import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {switched} from './network-r17.mjs';
import {probes} from './switch-r19.mjs';

function consoleAt(lab,node,popup) {
  lab.handleNodeClick(node.id);
  const target=()=>lab.getNode(node.id);
  const session=lab.EnspLab.CLI.createSession({projectId:lab.state.project.id,nodeId:node.id,terminalId:'edge19'});
  const output=lab.createMockElement(),window={querySelector:()=>output};
  const send=command=>popup?lab.runVrpWindowCommand(window,target(),session,command):lab.runCommand(command);
  function ok(command) {
    const outcome=send(command);
    assert.ok(outcome.ok&&!outcome.stale,command+' '+outcome.error);
    return outcome;
  }
  function check(command,pattern) {
    const outcome=ok(command);
    assert.equal(outcome.mutated,false,command);
    assert.match(outcome.outputs[0].text,pattern,command);
  }
  function reject(command) {
    const outcome=send(command);
    assert.ok(!outcome.ok&&!outcome.stale&&!outcome.mutated&&!outcome.viewChanged,command);
    assert.match(outcome.error,/Error/,command);
  }
  ok('system-view');
  return {node:target(),ok,check,reject};
}

function prepareRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:194,y:116});
  lab.undoTopology();
  lab.startSimulation();
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  return ()=>assert.equal(lab.state.redoHistory[0],redo);
}

for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) test(page+' QA'+id+' | 六点核对转发、编辑和写入',()=>{
    const {verdict,rows}=probe(createLab({cloud}));
    assert.equal(verdict,'PASS');
    assert.equal(rows.length,points.length);
    rows.forEach((r,i)=>{
      const n=points[i];
      if(id==='116:control') {
        assert.deepEqual([r.lost,r.restored,r.writes,r.history,r.runtime],[n,n,2*n,2*n,2*n]);
      } else if(id.startsWith('117-2')) {
        assert.deepEqual([r.defaulted,r.leaked,r.runtime,r.history,r.writes],[n,0,n,0,0]);
      } else if(id.startsWith('118-3')) {
        assert.deepEqual([r.correct,r.count,r.edits,r.history,r.writes],[n,2,n,n,n]);
      } else for(const [key,value] of Object.entries(quiet)) assert.equal(r[key],value,key);
    });
  });

  for(const popup of [false,true]){
    const label=page+(popup?' 浮窗 ':' 底部 ');
    test(label+'QA116 | 单臂路由投产前核对 VLAN 预留、批量回滚、接口和动态表',async()=>{
      const lab=createLab({cloud});
      const [left,right,sw,router]=lab.startLab('lab-trunk-stick');
      lab.cli(sw,'sys','vlan batch 30 to 32','int g0/0/1','description Finance Desk','stp edged-port enable');
      const keep=prepareRedo(lab);
      const {node,ok,check,reject}=consoleAt(lab,sw,popup);
      const port=node.interfaces[0],vlans=node.vlans,stp=node.stp;
      const ping=()=>lab.runPing(left.id,right.id).result;
      assert.equal(ping(),'Success');
      const raw=lab.buildConfig(node);
      ok('vlan 10');
      check('display this',/vlan 10/);
      check('display device',/S5700.*interfaces:6/);
      check('display topology',/AR_Stick.*Running/);
      check('display interface brief',/GE0\/0\/3\s+unassigned\s+up/);
      check('display ip interface brief',/GE0\/0\/1\s+unassigned\s+up/);
      check('display interface GE0/0/3',/GE0\/0\/3 current state : UP/);
      check('display port vlan',/GE0\/0\/3.*trunk.*10 20/);
      check('display vlan',/GE0\/0\/1.*VLAN 10/);
      check('display current-configuration',/description Finance Desk/);
      check('display mac-address',/VLAN 10 /);
      check('display mac-vlan',/empty/);
      check('display version',/S5700/);
      assertQuiet(monitor(lab,()=>{
        for(const command of ['vlan 0','vlan 4095','vlan batch 30 to 29','vlan batch 33 4095',
          'undo vlan 1','undo vlan 10','undo vlan batch 30 20','undo vlan batch 30 4094']) reject(command);
        ok('vlan batch 10 20 30 to 32');
        ok('int g0/0/5');
        ok('port default vlan 1');
        ok('int g0/0/1');
        reject('description');
        reject('stp edged-port enable extra');
        ok('description Finance Desk');
        ok('stp edged enable');
        ok('int g0/0/3');
        ok('port link-type trunk');
        ok('port trunk pvid vlan 1');
        reject('undo port trunk allow-pass vlan 10 4095');
        reject('port link-type tunnel');
        reject('undo port link-type trunk');
        ok('vlan 10');
        assert.equal(node.vlans,vlans);
        assert.equal(node.stp,stp);
        assert.equal(port.desc,'Finance Desk');
        assert.equal(port.stpEdged,true);
        assert.equal(lab.buildConfig(node),raw);
        keep();
      }));
      assert.equal(ping(),'Success');
      assert.ok(ok('undo vlan batch 31 32').mutated);
      assert.ok(ok('undo vlan 30').mutated);
      assert.deepEqual(copy(node.vlans),['10','20']);
      ok('int g0/0/1');
      check('display this',/description Finance Desk/);
      ok('port default vlan 1');
      assert.equal(ping(),'Failed');
      ok('port default vlan 10');
      assert.equal(ping(),'Success');
      const config=await readDeviceZip(lab,node);
      assert.match(config,/description Finance Desk/);
      assert.ok(node.interfaces[0].stpEdged);
      assert.equal(ping(),'Success');
      const implicit=copy(node);
      const uplink=implicit.interfaces[2];
      const members=uplink.trunkAllow=[];
      uplink.pvid='';
      const before=JSON.stringify(implicit);
      lab.EnspLab.Config.setInterfaceLinkType(implicit,uplink,'trunk');
      assert.equal(uplink.trunkAllow,members);
      assert.equal(JSON.stringify(implicit),before);
      const routerCli=consoleAt(lab,router,popup);
      routerCli.ok('int g0/0/0.10');
      routerCli.reject('arp broadcast enable 10');
      routerCli.ok('arp broadcast enable');
      routerCli.check('display this',/dot1q termination vid 10[\s\S]*arp broadcast enable/);
      routerCli.check('display ip routing-table',/192\.168\.20\.0\/24.*Direct/);
      routerCli.ok('undo dot1q termination vid');
      assert.equal(ping(),'Failed');
      routerCli.ok('dot1q termination vid 10');
      assert.equal(ping(),'Success');
    });
    for(const type of ['trunk','hybrid']) test(label+'QA117 | '+type+' 切换后无隐含 Access 配置，显式恢复和 ZIP 一致',async()=>{
      const lab=createLab({cloud});
      const [left,right,sw]=lab.startLab('lab-trunk-stick');
      lab.cli(sw,'sys','int g0/0/1','port link-type '+type);
      const keep=prepareRedo(lab);
      const {ok,check,reject,node}=consoleAt(lab,sw,popup);
      const ping=()=>lab.runPing(left.id,right.id).result;
      const port=node.interfaces[0],members=type==='trunk'?port.trunkAllow:port.hybridUntagged;
      assert.equal(ping(),'Failed');
      ok('int g0/0/1');
      check('display this',new RegExp('port link-type '+type));
      assertQuiet(monitor(lab,()=>{
        reject('port default vlan 10');
        reject('undo port default vlan');
        ok('port '+type+' pvid vlan 1');
        assert.equal(type==='trunk'?port.trunkAllow:port.hybridUntagged,members);
        keep();
      }));
      const read=startMeter(lab);
      ok('undo port link-type');
      lab.clock.tick(700);
      assert.equal(read().writes,1);
      assert.equal(ping(),'Failed');
      check('display port vlan',/GE0\/0\/1\s+VLAN 1\s+access/);
      ok('port default vlan 10');
      assert.equal(ping(),'Success');
      lab.undoTopology();
      assert.equal(ping(),'Failed');
      lab.redoTopology();
      assert.equal(ping(),'Success');
      const restored=lab.getNode(node.id);
      await readDeviceZip(lab,restored);
      assert.equal(ping(),'Success');
      const imported=copy(restored);
      lab.applyVrpConfig(imported,'interface GE0/0/1\n port link-type '+type+'\n port default vlan 20\n#\nreturn');
      assert.equal(imported.interfaces[0].linkType,type);
      assert.equal(imported.interfaces[0].vlan,'');
      assert.match(lab.buildConfig(imported),/port default vlan 20/);
    });
    test(label+'QA117 | 访客隔离、去标签回包、按源归类和上联故障可逆',()=>{
      const lab=createLab({cloud});
      const {client,first,server,other}=switched(lab);
      const {ok,check,reject}=consoleAt(lab,first,popup);
      const services=()=>[server,other].map(dest=>/200 OK/.test(lab.simulateHttpRequest(client,dest.interfaces[0].ip,80,'/')));
      assert.deepEqual(services(),[true,false]);
      ok('vlan 10');
      check('display mac-vlan mac-address all',/5489-9801-0001\s+10\s+3/);
      check('display mac-address',/5489-9801-0001.*VLAN 10/);
      ok('int g0/0/1');
      reject('undo mac-vlan enable 10');
      reject('undo port hybrid vlan 10 to 2');
      assert.deepEqual(services(),[true,false]);
      ok('undo port hybrid vlan 10');
      assert.deepEqual(services(),[false,false]);
      ok('port hybrid untagged vlan 10');
      assert.deepEqual(services(),[true,false]);
      ok('undo mac-vlan enable');
      assert.deepEqual(services(),[false,true]);
      ok('mac-vlan enable');
      assert.deepEqual(services(),[true,false]);
      ok('int g0/0/2');
      ok('undo port trunk allow-pass vlan 10');
      assert.deepEqual(services(),[false,false]);
      ok('port trunk allow-pass vlan 10');
      assert.deepEqual(services(),[true,false]);
    });
    test(label+'QA118 | 串口认证字段区分关键字与用户名，故障配置不改业务和原文，修改后设备回读唯一',async()=>{
      const lab=createLab({cloud});
      const [left,router,,right]=lab.startLab('lab-static');
      const initial=lab.buildConfig(router);
      lab.applyVrpConfig(router,initial.replace(/return\s*$/,'')+
        '\n#\ninterface Serial0/0/0\n link-protocol ppp\n ppp authentication-mode chap\n ppp chap user SiteA\n ppp mp Mp-group 0/0/0\n ppp chap user\n! preserve\n#\nreturn');
      const keep=prepareRedo(lab);
      const {node,ok,check,reject}=consoleAt(lab,router,popup);
      const serial=target=>target.interfaces.find(p=>p.name==='Serial0/0/0');
      const fields=serial(node).ppp;
      assert.deepEqual(copy(fields),['ppp authentication-mode chap','ppp chap user SiteA','ppp mp Mp-group 0/0/0']);
      const path=()=>lab.runPing(left.id,right.id).result;
      assert.equal(path(),'Success');
      ok('interface Serial0/0/0');
      check('display this',/link-protocol ppp[\s\S]*ppp chap user SiteA/);
      check('display interface brief',/Serial0\/0\/0/);
      check('display current-configuration',/! preserve/);
      const raw=lab.buildConfig(node);
      assertQuiet(monitor(lab,()=>{
        for(const c of ['link-protocol ppp chap','ppp','ppp authentication-mode','ppp authentication-mode invalid',
          'ppp chap user','ppp chap password cipher','ppp pap local-user Guest password simple','ppp pap local-user']) reject(c);
        ok('link-protocol ppp');
        ok('PPP AUTHENTICATION-MODE CHAP');
        ok('PPP CHAP USER SiteA');
        assert.equal(serial(node).ppp,fields);
        assert.equal(lab.buildConfig(node),raw);
        keep();
      }));
      assert.equal(path(),'Success');
      ok('ppp chap user sitea');
      ok('ppp authentication-mode pap');
      ok('ppp pap local-user SiteB password simple LabOnly');
      const read=startMeter(lab);
      ok('PPP PAP LOCAL-USER SiteB PASSWORD SIMPLE LabOnly');
      lab.clock.tick(700);
      assert.deepEqual(read(),quiet);
      ok('ppp pap local-user SiteC password simple LabOnly');
      lab.undoTopology();
      assert.match(serial(lab.getNode(router.id)).ppp.join('\n'),/local-user SiteB/);
      lab.redoTopology();
      const restored=lab.getNode(router.id);
      const text=await readDeviceZip(lab,restored);
      assert.match(text,/! preserve/);
      assert.match(text,/ppp chap user\r?\n/);
      assert.doesNotMatch(text,/SiteA|SiteB|authentication-mode chap/);
      assert.deepEqual(copy(serial(restored).ppp).sort(),['ppp authentication-mode pap','ppp chap user sitea',
        'ppp mp Mp-group 0/0/0','ppp pap local-user SiteC password simple LabOnly'].sort());
      assert.equal(path(),'Success');
    });
  }
}
