import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { networkWindow } from './edges-r10.mjs';
import { prepare, probes, replay } from './config-r14.mjs';

const group = n => n.interfaces[1].vrrp;
const auth = n => n.userInterfaces[0].authenticationMode;
const changes = {
  '72-1': ['vrrp vrid 2 priority 90', group, { vrid: '2', priority: '90' }],
  '72-1:ip': ['vrrp vrid 01 virtual-ip 10.0.0.4', group, { vrid: '1', virtualIp: '10.0.0.4', priority: '120' }],
  '72-2': ['eth-trunk 0', n => n.interfaces[1].ethTrunk, '0'],
  '72-2:priority': ['vrrp vrid 01 priority 254', group, { vrid: '1', virtualIp: '10.0.0.3', priority: '254' }],
  '72-2:stp': ['stp priority 0', n => n.stp.priority, '0'],
  '73-1': ['authentication-mode password', auth, 'password'],
  '73-1:console': ['authentication-mode none', auth, 'none'],
  '73-1:aux': ['authentication-mode password', auth, 'password'],
  '73-1:single': ['authentication-mode none', auth, 'none'],
  '73-2': ['local-user Alice privilege level 0', n => n.users[0].privilege, '0'],
  '73-2:service': ['local-user Alice service-type SSH', n => n.users[0].serviceType, 'SSH'],
  '73-2:password': ['local-user Alice password CIPHER test', n => n.users[0].password, 'test']
};

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });

  for (const [key, [update, read, expected]] of Object.entries(changes)) {
    test(page + ' QA' + key + ' | 双终端等价重发无副作用；真改、自动保存、撤销重做和设备 ZIP', async () => {
      const probe = probes[key](fresh());
      assert.equal(probe.verdict, 'PASS', probe.reason);
      assert.deepEqual(probe.rows, points.map(reached => ({
        ...quiet, errors: 0, changed: 0, replaced: 0, changedText: 0, reached,
        lines: Number(key.startsWith('73-1')), retainedRedo: true
      })));
      for (const popup of [false, true]) {
        const lab = fresh();
        const { router, run, ping, alternate } = prepare(lab, key);
        const initial = copy(read(router));
        const meter = startMeter(lab);
        assert.ok(run(alternate, popup));
        lab.clock.tick(700);
        assert.deepEqual(meter(), quiet);
        assert.ok(run(update, popup));
        lab.clock.tick(700);
        const { history, redo, writes, edits, network, runtime } = meter();
        assert.deepEqual([history, redo, writes, edits, network, runtime], [1, -1, 1, 1, 1, 0]);
        assert.deepEqual(copy(read(router)), expected);
        const saved = JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2'));
        assert.deepEqual(read(saved.nodes.find(n => n.id === router.id)), expected);
        lab.undoTopology();
        assert.deepEqual(copy(read(lab.getNode(router.id))), initial);
        lab.redoTopology();
        const restored = lab.getNode(router.id);
        assert.deepEqual(copy(read(restored)), expected);
        await readDeviceZip(lab, restored);
        assert.deepEqual(copy(read(restored)), expected);
        assert.ok(ping());
      }
    });
  }

  for (const key of Object.keys(probes).filter(id => /^(72-[34]|73-3)(:|$)/.test(id))) {
    test(page + ' QA' + key + ' | 首次编辑后反复读写保留生效值、其他组、扩展和注释', async () => {
      for (const newline of ['\n', '\r\n']) {
        const probe = await replay(fresh(), key, newline);
        assert.equal(probe.verdict, 'PASS', probe.reason);
        assert.deepEqual(probe.rows, points.map(() => ({ mismatches: 0, lost: 0, drift: 0 })));
      }
    });
  }

  test(page + ' QA72 | 旧 v2 数字零无需重发即可导出，重发无修改，改成非零可恢复', async () => {
    const lab = fresh();
    const direct = probes['72-5'](fresh());
    assert.equal(direct.verdict, 'PASS', direct.reason);
    assertQuiet(direct.rows, { before: true, numeric: true, missing: 0 });
    const probe = probes['72-5:resend'](lab);
    assert.equal(probe.verdict, 'PASS', probe.reason);
    assertQuiet(probe.rows, { before: true, numeric: true, missing: 0 });
    const router = lab.state.nodes[1];
    const values = n => [n.stp.priority, n.users[0].privilege, n.interfaces[1].ethTrunk];
    const text = lab.buildConfig(router);
    for (const command of ['stp priority 0', 'local-user Alice privilege level 0', 'eth-trunk 0']) {
      assert.ok(text.includes(command));
    }
    assert.equal(text.match(/eth-trunk 0/g).length, 1);
    lab.cli(router, 'stp priority 4096', 'aaa', 'local-user Alice privilege level 5', 'quit', 'interface GE0/0/1', 'eth-trunk 1');
    assert.deepEqual(values(router), ['4096', '5', '1']);
    lab.undoTopology();
    assert.deepEqual(values(lab.getNode(router.id)), ['4096', '5', 0]);
    lab.redoTopology();
    const restored = lab.getNode(router.id);
    await readDeviceZip(lab, restored);
    assert.deepEqual(values(restored), ['4096', '5', '1']);
  });

  test(page + ' QA73 | 旧 v2 已有等价的双记录，双终端显示生效值并保留撤销、原文和 ZIP', async () => {
    const probe = probes['73-1:legacy'](fresh());
    assert.equal(probe.verdict, 'PASS', probe.reason);
    for (const [i, row] of probe.rows.entries()) {
      assert.deepEqual([row.wrong, row.restored, row.history, row.writes], [0, points[i], points[i], points[i]]);
    }
    for (const first of ['vty 00 04', 'vty 0 4']) {
      const lab = fresh();
      const [, router] = lab.startLab('lab-static');
      router.userInterfaces = [{ name: first, authenticationMode: 'aaa' }, { name: 'vty 0 4', authenticationMode: 'password' }];
      router.rawConfig = ['user-interface ' + first, ' authentication-mode aaa', '! keep', '#',
        'user-interface vty 0 4', ' authentication-mode password', '#', 'return'].join('\n');
      lab.hydrate(copy(lab.serialize()));
      lab.startSimulation();
      const live = lab.getNode(router.id);
      lab.cli(live, 'sys', 'user-interface vty 00 04');
      const current = () => lab.runCommand('display this').outputs.map(item => item.text).join('\n');
      assert.match(current(), /authentication-mode password/);
      const ui = networkWindow(lab, live);
      ui.submit('sys');
      ui.submit('user-interface vty 0 4');
      ui.submit('display this');
      assert.match(ui.output.textContent, /authentication-mode password/);
      assertQuiet(monitor(lab, () => lab.runCommand('authentication-mode password')));
      ui.submit('authentication-mode none');
      assert.match(current(), /authentication-mode none/);
      assert.deepEqual(copy(live.userInterfaces.map(ui => ui.authenticationMode)), ['aaa', 'none']);
      lab.undoTopology();
      assert.equal(lab.getNode(router.id).userInterfaces.at(-1).authenticationMode, 'password');
      lab.redoTopology();
      const restored = lab.getNode(router.id);
      assert.match(await readDeviceZip(lab, restored), /! keep/);
      assert.equal(restored.userInterfaces.at(-1).authenticationMode, 'none');
    }
  });

  test(page + ' QA72 | MAC 绑定零值、前导零、跨 VLAN 撤销及双终端真改', async () => {
    for (const key of ['72-6','72-7','72-8']) {
      const probe=await probes[key](fresh());
      assert.equal(probe.verdict,'PASS',probe.reason || key);
      if(key==='72-7') assertQuiet(probe.rows,{errors:0,same:true,sameText:true});
      if(key==='72-8') assert.equal(new Set(probe.rows.map(r=>r.length)).size,1);
    }
    const lab=fresh();
    lab.loadTemplate('empty');
    const sw=lab.addDevice('switch',null,{running:true});
    const bind='mac-vlan mac-address 5489-9801-0001';
    const raw=['sysname SW','vlan 10',' '+bind+' priority 00',' '+bind+' priority 8','#','! keep','return'].join('\r\n');
    lab.applyVrpConfig(sw,raw);
    lab.commitProjectEdit({network:true});
    lab.cli(sw,'sys','vlan 10');
    const ui=networkWindow(lab,sw);
    ui.submit('sys');
    ui.submit('vlan 10');
    assertQuiet(monitor(lab,i=>{
      if(i%2) ui.submit(bind+' priority 0');
      else assert.ok(lab.runCommand(bind+' priority 000').ok);
      assert.equal(lab.runCommand(bind+' priority 8').ok,false);
      assert.equal(lab.buildConfig(sw),raw);
    }));
    const meter=startMeter(lab);
    ui.submit(bind+' priority 7');
    lab.clock.tick(850);
    assert.equal(meter().writes,1);
    assert.equal(meter().history,1);
    assert.equal(sw.macVlans[0].priority,'7');
    lab.undoTopology();
    assert.equal(lab.getNode(sw.id).macVlans[0].priority,'00');
    lab.redoTopology();
    const current=lab.getNode(sw.id);
    const out=await readDeviceZip(lab,current);
    assert.ok(out.includes(bind+' priority 8') && out.includes('! keep'));
    assert.equal(current.macVlans[0].priority,'7');
    lab.cli(current,'sys','vlan 10',bind);
    assert.equal(current.macVlans[0].priority,'');
    lab.runCommand(bind+' priority 0');
    assert.equal(current.macVlans[0].priority,'0');
  });

  test(page + ' QA72 | 旧拼写、分行、换组和跨接口，保留未建模命令', async () => {
    const lab = fresh();
    const [, router] = lab.startLab('lab-static');
    const first = 'interface GE0/0/1';
    const second = 'interface GE0/0/0';
    const raw = [
      first, ' vrrp vrid 01 virtual-ip 10.0.0.3', ' vrrp vrid 1 priority 0120', ' eth-trunk 000',
      ' vrrp vrid 1', ' eth-trunk 1024', '#', second, ' vrrp vrid 1 priority 150', '#', first,
      ' vrrp vrid 2 priority 160', ' vrrp vrid 01 virtual-ip 10.0.0.3 priority 0120', '#',
      'stp priority 000', 'return'
    ].join('\r\n');
    lab.applyVrpConfig(router, raw);
    lab.cli(router, 'system-view', 'stp priority 0', first);
    assertQuiet(monitor(lab, () => {
      for (const cmd of ['vrrp vrid 1 priority 120', 'eth-trunk 0']) assert.ok(lab.runCommand(cmd).ok);
      for (const cmd of ['vrrp vrid 0 priority 120', 'vrrp vrid 1 priority 255', 'eth-trunk 1024']) {
        assert.equal(lab.runCommand(cmd).ok, false);
      }
      assert.equal(lab.buildConfig(router), raw);
    }));
    assert.ok(lab.runCommand('vrrp vrid 3 priority 1').ok);
    assert.ok(lab.runCommand('eth-trunk 1023').ok);
    const text = await readDeviceZip(lab, router);
    assert.deepEqual(copy(group(router)), { vrid: '3', priority: '1' });
    assert.equal(router.interfaces[0].vrrp.priority, '150');
    assert.equal(router.interfaces[1].ethTrunk, '1023');
    assert.equal(router.stp.priority, '000');
    for (const fragment of [' vrrp vrid 1', ' vrrp vrid 2 priority 160', ' eth-trunk 1024']) {
      assert.ok(text.includes(fragment + '\r\n'));
    }
    assert.doesNotMatch(text, /vrid 0?1 (?:virtual-ip|priority 0120)/);
  });

  test(page + ' QA73 | 旧 VTY 段名匹配会话与原文，正确区分不同范围和用户名', async () => {
    const lab = fresh();
    const [, router] = lab.startLab('lab-static');
    const raw = [
      'aaa', ' local-user Alice password SIMPLE Case', ' local-user Alice privilege level 00', '#',
      'user-interface VTY 00 04', ' authentication-mode aaa', 'user-interface vty 0 4',
      ' authentication-mode password', ' authentication-mode password extension', '#', 'return'
    ].join('\n');
    lab.applyVrpConfig(router, raw);
    assert.equal(router.userInterfaces.length, 1);
    lab.cli(router, 'system-view', 'aaa', 'local-user Alice privilege level 0', 'local-user Alice password simple Case');
    assert.equal(lab.buildConfig(router), raw);
    assert.ok(lab.runCommand('local-user alice password cipher case').ok);
    assert.ok(lab.runCommand('quit').ok);
    assert.ok(lab.runCommand('user-interface vty 0 4').ok);
    const display = lab.runCommand('display this');
    assert.ok(display.ok);
    assert.match(display.outputs.map(x => x.text).join('\n'), /authentication-mode password/);
    assert.ok(lab.runCommand('authentication-mode none').ok);
    assert.ok(lab.runCommand('user-interface vty 5 7').ok);
    assert.ok(lab.runCommand('authentication-mode aaa').ok);
    const text = await readDeviceZip(lab, router);
    assert.match(text, /authentication-mode password extension/);
    assert.equal((text.match(/authentication-mode none/g) || []).length, 1);
    assert.deepEqual(copy(router.userInterfaces.map(ui => ui.authenticationMode)), ['none', 'aaa']);
    assert.deepEqual(copy(router.users.map(u => [u.name, u.password]).sort()), [['Alice', 'Case'], ['alice', 'case']]);
  });
}
