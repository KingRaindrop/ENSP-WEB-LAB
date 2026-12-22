import assert from 'node:assert/strict';
import test from 'node:test';
import {createLab} from './lab.mjs';
import {assertQuiet,copy,monitor,points,quiet,startMeter} from './gates-r9.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {probes} from './depth-r16.mjs';

function connected(cloud,source,setup=[]) {
  const lab=createLab({cloud});
  const [left,initial,,right]=lab.startLab('lab-static');
  lab.cli(initial,'sys',...setup);
  lab.saveProjectCopy();
  lab.addAnnotationAt({x:220,y:110});
  lab.undoTopology();
  lab.startSimulation();
  const current=()=>lab.getNode(initial.id);
  const path=()=>lab.endpointReachabilityStatus(left.id,right.id,{countAcl:false}).ok;
  assert.ok(path());
  lab.handleNodeClick(initial.id);
  const session=source==='bottom'?lab.EnspLab.appStore.domains.bottomSession:lab.EnspLab.CLI.createSession({
    projectId:lab.state.project.id,nodeId:initial.id,terminalId:'v16'
  });
  const out=lab.createMockElement(),win={querySelector:()=>out};
  const send=command=>source==='bottom'?lab.runCommand(command):lab.runVrpWindowCommand(win,current(),session,command);
  const ok=command=>{const response=send(command);assert.ok(response.ok&&!response.stale,command+' '+response.error);return response;};
  const redo=lab.state.redoHistory[0];
  assert.ok(redo);
  const same=()=>{
    assert.equal(lab.state.redoHistory[0],redo);
    assert.ok(path()&&current().running);
  };
  ok('system-view');
  return {lab,current,ok,send,same,session};
}
for(const cloud of [false,true]) {
  const page=cloud?'CF':'根版';
  for(const [id,probe] of Object.entries(probes)) {
    test('QA'+id+' '+page+' | 六点重放，逐项检查状态与输出',()=>{
      const {rows,verdict}=probe(createLab({cloud}));
      assert.equal(verdict,'PASS');
      assert.equal(rows.length,points.length);
      rows.forEach((row,i)=>{
        const n=points[i];
        if(id.startsWith('94-1')) {
          assert.equal(row.correct,n);
          assert.equal(row.wrong,0);
          const changes=n+Number(id.includes('viaAcl'));
          assert.deepEqual([row.edits,row.history,row.writes,row.runtime],[changes,changes,n,0]);
        } else {
          const expected={...quiet,runtime:id.startsWith('93-1')&&!id.endsWith(':handler')?n:0};
          for (const [k,v] of Object.entries(expected)) assert.equal(row[k],v,k);
        }
      });
    });
  }
  for(const source of ['bottom','popup']) {
    const label=page+' '+source+' ';
    test(label+'QA92 | 端口安全保留不同参数，端口、STP、BPDU、WLAN 同值不写，配置跨 ZIP 保持',async()=>{
      const {lab,current,ok,send,same}=connected(cloud,source,['stp enable','bpdu enable','wlan','int g0/0/2','port-security enable']);
      const node=current(), port=node.interfaces[2], stp=node.stp;
      assert.ok(node.bpduEnabled&&node.protocols.STP&&node.protocols.WLAN&&stp.enabled);
      const raw=lab.buildConfig(node);
      assertQuiet(monitor(lab,()=>{
        for(const c of ['STP ENABLE','BPDU ENABLE','WLAN','int g0/0/2','PORT-SECURITY ENABLE','port-sercurity enable']) assert.equal(ok(c).mutated,false);
        for (const c of ['port-securityX enable','port-security','port-sercurityX bad','port-sercurity']) assert.equal(send(c).ok,false);
        assert.equal(port.portSecurity,'port-security enable');
        assert.equal(node.stp,stp);
        assert.equal(node.interfaces[2],port);
        ok('quit');
        for(const c of ['wlan false','stp enable extra','bpdu enable extra']) assert.equal(send(c).ok,false);
        assert.equal(lab.buildConfig(node),raw);
        same();
      }));
      ok('int g0/0/2');
      const read=startMeter(lab);
      assert.equal(ok('port-security profile Team').mutated,true);
      lab.clock.tick(710);
      assert.equal(read().edits,1);
      assert.equal(read().writes,1);
      assert.equal(ok('port-security profile team').mutated,true);
      lab.undoTopology();
      assert.equal(current().interfaces[2].portSecurity,'port-security profile Team');
      lab.redoTopology();
      const recovered=current();
      await readDeviceZip(lab,recovered);
      assert.equal(recovered.interfaces[2].portSecurity,'port-security profile team');
      assert.ok(recovered.protocols.STP&&recovered.protocols.WLAN&&recovered.bpduEnabled);
      const imported=copy(recovered);
      lab.applyVrpConfig(imported,'interface GE0/0/2\n port-security enable\n port-sercurityExtra bad\n#\nwlanLike no\nreturn');
      assert.equal(imported.interfaces[2].portSecurity,'port-security enable');
      assert.equal(imported.protocols.WLAN,false);
      assert.match(lab.buildConfig(imported),/wlanLike no/);
    });

    test(label+'QA93 | 具名 ACL 计数隔离，拒绝错名与重复限定，真实清零只更改运行态',async()=>{
      const {lab,current,ok,send,same}=connected(cloud,source,['acl Lab','rule permit tcp destination-port eq www','acl lab','rule deny ip']);
      const node=current(), tables=node.acls, a=tables.Lab.rules[0], b=tables.lab.rules[0];
      assert.equal(a.destinationPort,'80');
      assert.equal(a.seq,5);
      a.matches=9;b.matches=7;
      const meter=startMeter(lab);
      assert.equal(ok('reset acl counter acl number Lab').runtimeChanged,true);
      lab.clock.tick(700);
      assert.deepEqual(meter(),{...quiet,runtime:1});
      assert.deepEqual([a.matches,b.matches],[0,7]);
      assertQuiet(monitor(lab,()=>{
        assert.equal(ok('reset acl counter number Lab').runtimeChanged,false);
        for(const c of ['Missing','number','Lab extra','acl number number lab','acl number','bad!']) {
          const result=send('reset acl counter '+c);
          assert.ok(!result.ok&&result.error&&!result.runtimeChanged&&!result.stale,c);
        }
        assert.equal(tables,node.acls);
        assert.equal(tables.Lab.rules[0],a);
        assert.equal(tables.lab.rules[0],b);
        assert.deepEqual([a.matches,b.matches],[0,7]);
        assert.match(ok('display acl Lab').outputs[0].text,/permit tcp/);
        same();
      }));
      a.matches=6;
      const legacy=lab.EnspLab.CLI.HANDLERS.resetAclCounter;
      assert.ok(legacy({node,session:{},lower:'reset acl counter lab',cmd:'reset acl counter Lab'}).runtimeChanged);
      assert.deepEqual([a.matches,b.matches],[0,7]);
      assert.ok(ok('reset acl counter').runtimeChanged);
      assert.deepEqual([a.matches,b.matches],[0,0]);
      assert.equal(ok('reset acl counter').runtimeChanged,false);
      same();
      ok('acl Lab');
      assert.ok(ok('rule permit icmp').mutated);
      assert.equal(send('rule permit tcp destination-port eq').ok,false);
      assert.deepEqual(copy(node.acls.Lab.rules.map(r=>r.seq)),[5,10]);
      lab.undoTopology();
      assert.equal(current().acls.Lab.rules.length,1);
      lab.redoTopology();
      await readDeviceZip(lab,current());
      assert.deepEqual(copy(current().acls.Lab.rules.map(r=>r.protocol)),['tcp','icmp']);
      assert.equal(current().acls.lab.rules[0].action,'deny');
    });

    test(label+'QA94 | 跨视图重新进入 OSPF 清除旧区域，明确区域仍生效，可撤销重做与设备重载',async()=>{
      const {lab,current,ok,same,session}=connected(cloud,source,['ospf 1','area 7','acl 3100']);
      assertQuiet(monitor(lab,()=>{
        assert.equal(ok('sys').viewChanged,false);
        assert.equal(ok('ospf 1').viewChanged,true);
        ok('area 7');
        assert.equal(ok('quit').nextView.ospf,'1');
        assert.equal(session.area,null);
        ok('area 7');
        ok('acl 3100');
        assert.equal(session.ospf,null);
        assert.equal(session.area,null);
        ok('ospf 1');
        assert.equal(session.acl,null);
        assert.equal(ok('return').viewChanged,true);
        assert.equal(ok('ret').viewChanged,false);
        assert.equal(ok('q').viewChanged,false);
        assert.equal(ok('sys').viewChanged,true);
        same();
      }));
      ok('ospf 1');ok('area 7');
      ok('network 10.7.0.0 0.0.255.255');
      ok('ospf 1');
      ok('network 10.8.0.0 0.0.255.255');
      const areas=()=>copy(current().ospf.networks.map(v=>v.area));
      assert.deepEqual(areas(),['7','0']);
      lab.undoTopology();
      assert.deepEqual(areas(),['7']);
      lab.redoTopology();
      await readDeviceZip(lab,current());
      assert.deepEqual(areas().sort(),['0','7']);
    });

    test(label+'QA95 | NAT 帮助与补全按视图过滤，保持有效语法与清屏行为',()=>{
      const {lab,ok,send,same}=connected(cloud,source);
      const check=(view,group,binding)=>{
        const lines=ok('?').outputs.map(item=>item.text).join(' | ').split(' | ');
        const available=lab.EnspLab.CLI.Registry.getAutocompleteCommands(view);
        for(const [prefix,legal] of [['nat address-group',group],['nat outbound',binding]]) {
          assert.equal(lines.some(s=>s.startsWith(prefix+' ')),legal);
          assert.equal(available.includes(prefix),legal);
        }
        assert.ok(lines.some(s=>s.startsWith('display nat ')));
      };
      assertQuiet(monitor(lab,()=>{
        check('system',true,false);
        assert.equal(send('nat outbound 3000').ok,false);
        ok('int g0/0/2');
        check('interface',false,true);
        assert.equal(send('nat address-group 1 203.0.113.1 203.0.113.2').ok,false);
        ok('ret');
        check('user',false,false);
        assert.equal(ok('clear').action,'clear');
        ok('sys');same();
      }));
    });
  }
}
