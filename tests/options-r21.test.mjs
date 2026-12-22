import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from './lab.mjs';
import {monitor,assertQuiet,copy,points,startMeter} from './gates-r9.mjs';
import {checkpoint,terminal} from './terminal-session.mjs';
import {readDeviceZip} from './cascade-probes.mjs';
import {probes} from './options-r21.mjs';

for(const cloud of [false,true]) {
  const fresh=()=>createLab({cloud});
  const page=cloud?'CF':'根版';
  for(const [key,probe] of Object.entries(probes)) test(page+' QA'+key+' | 输入边界与累计增长',()=>{
    const {verdict,reason,rows}=probe(fresh());
    assert.equal(verdict,'PASS',reason);
    const once=['144-1','145-3','145-3:action'].includes(key);
    assert.deepEqual(rows.map(x=>[x.correct,x.history,x.writes]),points.map(n=>{
      const changes=key==='145:profile'?n:once?1:0;
      return [n,changes,changes];
    }));
  });
  for(const popup of [false,true]) {
    const side=page+(popup?' 浮窗':' 底栏');
    test(side+' QA144 | 分隔符、名称与范围，不吞描述和账号参数',async()=>{
      const lab=fresh(),[,r]=lab.startLab('lab-static');
      lab.cli(r,'sys','aaa','sysname HQ-1','vlan batch 11 to 13','ip pool Desk-1','int g0/0/2','description West - desk','return');
      const {node,run,show,reject,stable}=checkpoint(lab,r.id,popup);
      const iface=node.interfaces[2];
      const pool=node.dhcpPools[0];
      assert.equal(iface.desc,'West - desk');
      run('sys');
      assertQuiet(monitor(lab,()=>{
        reject('sysname HQ - 9');reject('ip pool Desk - 9');reject('interface Eth - Trunk0');
        run('sysname HQ-1');run('vlan batch 11 - 13');
        reject('vlan batch 11 - 4095');
        run('ip pool Desk-1');run('int g0/0/2');run('description West - desk');
        show('display this',/description West - desk/);
        run('aaa');reject('local-user Demo - QA privilege level 1');
        run('system-view');
        assert.equal(node.name,'HQ-1');assert.equal(node.dhcpPools.length,1);
        assert.equal(node.dhcpPools[0],pool);assert.equal(node.interfaces[2],iface);
        stable();
      }));
      run('int g0/0/2');
      assert.ok(run('description West-desk').mutated);
      lab.undoTopology();assert.equal(lab.getNode(r.id).interfaces[2].desc,'West - desk');
      lab.redoTopology();
      const live=lab.getNode(r.id);
      const cli=terminal(lab,r.id,popup);
      cli.run('sys');cli.run('int g0/0/2');cli.run('description Test - 01 - desk');
      cli.run('port link-type trunk');cli.run('port trunk allow-pass vlan 11 - 13');
      cli.run('aaa');cli.run('local-user Demo-QA privilege level 15');
      const exported=await readDeviceZip(lab,live);
      assert.match(exported,/description Test - 01 - desk/);
      assert.equal(live.interfaces[2].desc,'Test - 01 - desk');
      assert.equal(live.users[0].name,'Demo-QA');
      assert.ok(live.vlans.map(String).includes('12'));
    });

    test(side+' QA145 | 接入策略并存、错误选项和原文重放不覆盖相邻配置',async()=>{
      const lab=fresh(),[,r]=lab.startLab('lab-static');
      const original=['interface GE0/0/2',' port-security enable',' port-security max-mac-num 5',
        ' port-security protect-action restrict',' port-security profile Team',' port-security enable extra',
        ' port-security vendor-extension KeepMe',' port-security max-mac-num 1025','#','return'].join('\n');
      lab.applyVrpConfig(r,original);
      const {node,run,reject,show,stable}=checkpoint(lab,r.id,popup);
      const iface=node.interfaces[2],options=iface.portSecurityOptions;
      assert.equal(iface.portSecurity,'port-security profile Team');
      run('sys');run('int g0/0/2');
      assertQuiet(monitor(lab,()=>{
        for(const cmd of ['PORT-SECURITY ENABLE','port-sercurity protect-action RESTRICT',
          'port-security max-mac-num 005','PORT-SECURITY PROFILE Team'])assert.equal(run(cmd).mutated,false);
        for(const rest of ['enable x','protect-action','protect-action reset','max-mac-num 0','max-mac-num 1025',
          'max-mac-num 1.0','max-mac-num 0x10','mac-address','profile A B','profile','unknown'])reject('port-security '+rest);
        reject('port-sercurity enable x');
        show('display this',/port-security max-mac-num 5/);
        assert.equal(iface.portSecurityOptions,options);
        assert.equal(node.rawConfig,original);stable();
      }));
      const meter=startMeter(lab);
      assert.ok(run('port-security max-mac-num 1024').mutated);
      lab.clock.tick(700);
      assert.deepEqual([meter().history,meter().writes,meter().redo],[1,1,-1]);
      run('port-security protect-action shutdown');
      run('port-security mac-address sticky');
      run('port-security profile team');
      assert.equal(iface.status,'up');
      const saved=copy(lab.serialize());
      assert.ok(lab.hydrate(saved));lab.startSimulation();
      const live=lab.getNode(r.id);
      const text=await readDeviceZip(lab,live);
      for(const line of ['enable','max-mac-num 1024','protect-action shutdown','profile team','mac-address sticky',
        'enable extra','vendor-extension KeepMe','max-mac-num 1025']) {
        assert.equal(text.split(/\r?\n/).filter(x=>x.trim()==='port-security '+line).length,1,line);
      }
      assert.doesNotMatch(text,/port-security (?:max-mac-num 5|protect-action restrict|profile Team)\s*$/m);
      const cli=terminal(lab,r.id,popup);
      cli.run('sys');cli.run('int g0/0/2');
      assertQuiet(monitor(lab,()=>{
        for(const rest of ['enable','max-mac-num 1024','protect-action shutdown','profile team','mac-address sticky'])
          assert.equal(cli.run('port-security '+rest).mutated,false);
      }));
      assert.equal(cli.run('port-security max-mac-num 1').mutated,true);
      cli.show('display this',/max-mac-num 1\s/);
    });
  }
}
