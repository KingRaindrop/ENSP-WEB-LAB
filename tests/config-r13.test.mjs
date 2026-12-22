import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { natReplay, prepare, probes } from './config-r13.mjs';

function expectNoChange(probe) {
  assert.equal(probe.verdict, 'PASS', probe.reason);
  assert.deepEqual(probe.rows, points.map(reached => ({
    ...quiet, errors: 0, changedText: 0, replaced: 0, rebound: 0, reached, running: true, retainedRedo: true
  })));
}

function expectEdit(lab, read, id) {
  lab.clock.tick(700);
  const { history, redo, writes, edits, network, runtime } = read();
  assert.deepEqual([history, redo, writes, edits, network, runtime], [1, -1, 1, 1, 1, 0]);
  return JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2')).nodes.find(node => node.id === id);
}

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });

  test(`${page} QA62-1 | 原样重发模板静态路由不补写默认优先级；改优先级仍落盘、可撤销重做`, async () => {
    expectNoChange(probes['62-1'](fresh()));
    for (const popup of [true, false]) {
      const lab = fresh();
      const { router, run, ping } = prepare(lab, 'static');
      const command = 'ip route-static 192.168.2.0 24 10.0.0.2';
      const read = startMeter(lab);
      assert.equal(run(command + ' preference 0', popup), false);
      assert.ok(run(command + ' preference 60', popup));
      lab.clock.tick(700);
      assert.deepEqual(read(), quiet);
      assert.ok(run(command + ' preference 90', popup));
      assert.equal(expectEdit(lab, read, router.id).routes[0].preference, 90);
      lab.undoTopology();
      assert.equal(lab.getNode(router.id).routes[0].preference, undefined);
      lab.redoTopology();
      const restored = lab.getNode(router.id);
      assert.equal(restored.routes[0].preference, 90);
      assert.match(await readDeviceZip(lab, restored), /preference 90/);
      assert.equal(restored.routes[0].preference, 90);
      assert.ok(ping());
    }
  });

  test(`${page} QA62-1 | 旧式掩码和显式默认值等价；旁支、撤销条件与真实中断恢复`, async () => {
    const lab = fresh();
    const { router, run, ping } = prepare(lab, 'static');
    const route = router.routes[0];
    route.preference = '60';
    route.mask = '24';
    const command = 'ip route-static 192.168.2.0 255.255.255.0 10.0.0.2';
    assertQuiet(monitor(lab, i => {
      assert.ok(run(command, i % 2 === 1));
      assert.equal(router.routes[0], route);
    }));
    assert.ok(run('ip route-static 192.168.2.0 24 10.0.0.9 preference 90'));
    assert.equal(router.routes.length, 2);
    assert.ok(run('undo ' + command + ' preference 90'));
    assert.equal(router.routes.length, 2);
    assert.ok(ping());
    assert.ok(run('undo ' + command + ' preference 60'));
    await readDeviceZip(lab, router);
    assert.equal(router.routes.length, 1);
    assert.equal(ping(), false);
    assert.ok(run(command));
    await readDeviceZip(lab, router);
    assert.equal(router.routes.length, 2);
    assert.ok(ping());
  });

  test(`${page} QA62-1 | 数据中心原有的主备与默认路由不补写协议标记，真实编辑仍更新`, () => {
    for (const index of [0, 1, 2, 3]) {
      const lab = fresh();
      const target = lab.startLab('datacenter')[index];
      lab.saveProjectCopy();
      lab.addAnnotationAt({ x: 200, y: 180 });
      lab.undoTopology();
      const node = lab.getNode(target.id);
      const original = [...node.routes], flag = node.protocols.Static;
      const redo = lab.state.redoHistory[0];
      assert.ok(redo && node.running && original.length && !flag);
      lab.cli(node, 'system-view');
      const command = route => `ip route-static ${route.dest} ${route.mask} ${route.nextHop}`;
      assertQuiet(monitor(lab, i => {
        const route = original[i % original.length];
        assert.equal(lab.runCommand(command(route)).ok, true);
        assert.equal(node.routes[i % original.length], route);
        assert.equal(node.protocols.Static, flag);
        assert.equal(lab.state.redoHistory[0], redo);
      }));
      const read = startMeter(lab);
      assert.ok(lab.runCommand(command(original[0]) + ' preference 59').mutated);
      const saved = expectEdit(lab, read, node.id);
      assert.equal(saved.protocols.Static, true);
      assert.equal(saved.routes[0].preference, 59);
      assert.equal(saved.routes.length, original.length);
    }
  });

  test(`${page} QA62-2 | 同号 RIP 保留原拼写和双终端视图；改号仍使旧视图失效`, async () => {
    expectNoChange(probes['62-2'](fresh()));
    const lab = fresh();
    const { router, run, ping } = prepare(lab, 'rip');
    const original = lab.buildConfig(router);
    const { networks, silentInterfaces } = router.rip;
    const read = startMeter(lab);
    assert.ok(run('rip 1'));
    assert.ok(run('rip 001', true));
    for (const invalid of ['rip 0', 'rip 65536', 'undo rip 02']) assert.equal(run(invalid), false);
    lab.clock.tick(700);
    assert.deepEqual(read(), quiet);
    assert.equal(router.rip.networks, networks);
    assert.equal(router.rip.silentInterfaces, silentInterfaces);
    assert.equal(lab.buildConfig(router), original);
    assert.ok(run('rip 2', true));
    assert.equal(expectEdit(lab, read, router.id).rip.process, '2');
    assert.equal(run('undo network 10.0.0.0'), false);
    assert.ok(run('rip 02'));
    assert.ok(run('undo network 10.0.0.0'));
    await readDeviceZip(lab, router);
    assert.equal(ping(), false);
    assert.ok(run('network 10.0.0.0', true));
    assert.match(await readDeviceZip(lab, router), /! keep/);
    assert.equal(router.rip.process, '2');
    assert.ok(ping());
  });

  test(`${page} QA62-2 | 原文先写 01，重读更换拼写后会话可继续编辑；真正停用、恢复与删除有效`, async () => {
    const lab = fresh();
    const { router, run, ping } = prepare(lab, 'rip');
    const original = lab.buildConfig(router);
    lab.applyVrpConfig(router, original.replace('rip 1', 'rip 01'));
    assertQuiet(monitor(lab, i => assert.ok(run('rip 1', i % 2 === 1))));
    assert.equal(router.rip.process, '01');
    lab.applyVrpConfig(router, original);
    assert.ok(run('silent-interface GE0/0/1'));
    assert.equal(ping(), false);
    assert.ok(run('undo silent-interface GE0/0/1', true));
    assert.ok(ping());
    router.protocols.RIP = false;
    assert.equal(ping(), false);
    assert.ok(run('rip 01'));
    assert.ok(ping());
    assert.ok(run('undo rip 001'));
    await readDeviceZip(lab, router);
    assert.equal(router.rip.process, '');
    assert.equal(ping(), false);
  });

  test(`${page} QA63-1 | 复用已释放区间、首次配置新范围、撤销失效及无分隔符段边界`, async () => {
    for (const mode of ['reuse', 'fresh', 'unbind']) {
      const probe = await natReplay(fresh(), mode, cloud ? '\r\n' : '\n');
      assert.equal(probe.verdict, 'PASS', probe.reason);
      assert.deepEqual(probe.rows.map(row => row.restored), points);
      assert.equal(new Set(probe.rows.map(row => row.length)).size, 1);
    }
    const boundary = await probes['63-1:boundary'](fresh());
    assert.equal(boundary.verdict, 'PASS', boundary.reason);
    assert.deepEqual(boundary.rows.map(row => row.restored), points);
  });

  test(`${page} QA63-1 | 真实工程保留未识别行与有效 shutdown；清除绑定后可真正删除地址池`, async () => {
    const lab = fresh();
    const [, router] = lab.startLab('lab-static');
    const extension = 'nat address-group 3 203.0.113.20 203.0.113.22 vendor-extension';
    const raw = ['sysname R', 'nat address-group 2 203.0.113.10 203.0.113.12', extension, 'interface GE0/0/1',
      ' shutdown', ' nat outbound 3000 address-group 3', 'nat address-group 3 203.0.113.20 203.0.113.22',
      '! keep', 'undo nat address-group 2', '#', 'return'].join('\r\n');
    lab.applyVrpConfig(router, raw);
    lab.cli(router, 'sys', 'nat address-group 3 203.0.113.10 203.0.113.12');
    const groups = copy(router.natAddressGroups);
    const restored = await readDeviceZip(lab, router);
    assert.ok(restored.includes(extension));
    assert.match(restored, /! keep\r\n/);
    assert.doesNotMatch(restored, /(?<!\r)\n/);
    assert.equal(router.interfaces[1].status, 'down');
    assert.deepEqual(copy(router.natAddressGroups), groups);
    assert.equal(lab.runCommand('undo nat address-group 3').ok, false);
    lab.cli(router, 'sys', 'interface GE0/0/1', 'undo nat outbound 3000', 'quit', 'undo nat address-group 3');
    await readDeviceZip(lab, router);
    assert.equal(router.natAddressGroups.length, 0);
    assert.equal(router.interfaces[1].natOutbound.length, 0);
    assert.equal(router.protocols.NAT, false);
  });

  test(`${page} QA63-2 | 等价池和绑定不换对象；重叠拒绝、换范围落盘，改绑及 Easy IP 可恢复`, async () => {
    expectNoChange(probes['63-2'](fresh()));
    const lab = fresh();
    const { router, run, ui } = prepare(lab, 'nat');
    const read = startMeter(lab);
    assert.equal(run('nat address-group 3 203.0.113.12 203.0.113.16'), false);
    assert.equal(run('nat outbound 3000 address-group 3', true), false);
    assert.ok(run('nat outbound 3000 address-group 2', true));
    assert.match(ui.output.textContent, /inactive.*ACL 3000/);
    lab.clock.tick(700);
    assert.deepEqual(read(), quiet);
    assert.ok(run('nat address-group 2 203.0.113.13 203.0.113.16'));
    assert.equal(expectEdit(lab, read, router.id).natAddressGroups[0].start, '203.0.113.13');
    assert.ok(run('nat address-group 3 203.0.113.20 203.0.113.22'));
    assert.ok(run('nat outbound 3000 address-group 3', true));
    const binding = () => router.interfaces[1].natOutbound[0];
    await readDeviceZip(lab, router);
    assert.equal(binding().group, '3');
    assert.ok(run('nat outbound 3000', true));
    await readDeviceZip(lab, router);
    const easy = binding();
    assert.equal(easy.group, '');
    assertQuiet(monitor(lab, () => {
      assert.ok(run('nat outbound 3000', true));
      assert.equal(binding(), easy);
    }));
  });
}
