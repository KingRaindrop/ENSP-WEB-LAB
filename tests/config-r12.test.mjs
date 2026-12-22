import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, endpointCase, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { probes, routeLab, routeProbe, terminals } from './config-r12.mjs';

function assertNoEdits(probe) {
  assert.equal(probe.verdict, 'PASS', probe.reason);
  assert.equal(probe.rows.length, points.length);
  for (const row of probe.rows) for (const channel of Object.values(row)) {
    for (const [key, expected] of Object.entries(quiet)) assert.equal(channel[key], expected, key);
    assert.equal(channel.retainedRedo, true);
  }
}

function assertOneEdit(read) {
  const { history, redo, writes, edits, network, runtime } = read();
  assert.deepEqual([history, redo, writes, edits, network, runtime], [1, -1, 1, 1, 1, 0]);
}

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });

  test(`${page} QA52-1 | 双终端区域号与精确反掩码等价，未编辑不改重做、原文或绑定`, () => {
    assertNoEdits(probes['52-1'](fresh()));
    const implicit = probes['52-1:implicit'](fresh());
    assert.equal(implicit.verdict, 'PASS', implicit.reason);
    assert.deepEqual(implicit.rows, points.map(n => ({ zero: n, up: n, explicitZero: n, explicitUp: n })));
    const lab = fresh();
    const { router, run, ui } = terminals(lab, 'process');
    const read = startMeter(lab);
    for (const popup of [false, true]) {
      assert.ok(run('area 0.0.0.1', popup));
      assert.ok(!run('area 0.0.0.999', popup));
      assert.ok(!run('network 192.168.1.1 0.0.0.256', popup));
      lab.clock.tick(700);
      assert.deepEqual(read(), quiet);
    }
    // 原文换成同一区域的另一种写法后，两份旧会话依然能查、能写，而且不能造出重复条目。
    lab.applyVrpConfig(router, lab.buildConfig(router).replace('\n area 1', '\n area 0.0.0.1'));
    const expected = /network 192\.168\.1\.1 0\.0\.0\.0/;
    ui.submit('display this');
    assert.match(ui.output.textContent, expected);
    assert.match(lab.runCommand('display this').outputs[0].text, expected);
    assertQuiet(monitor(lab, i => assert.ok(run('network 192.168.1.1 0', i % 2 === 1))));
    assert.ok(run('area 2', true));
    assert.ok(run('network 192.168.1.1 0', true));
    assert.ok(run('network 192.168.1.1 0.0.0.255', true));
    assert.deepEqual(copy(router.ospf.areas), ['0.0.0.1', '2']);
    assert.deepEqual(copy(router.ospf.networks.map(rule => rule.area)), ['0.0.0.1', '2', '2']);
  });

  test(`${page} QA52-1 | 真实换区/进程、恢复已暂停协议与再次等效启用`, async () => {
    for (const popup of [false, true]) {
      const lab = fresh();
      const { router, run, iface } = terminals(lab, 'binding');
      const read = startMeter(lab);
      assert.ok(run('ospf enable 1 area 0.0.0.2', popup));
      lab.clock.tick(700);
      assertOneEdit(read);
      assert.equal(iface.ospf.area, '0.0.0.2');
      assert.ok(run('ospf enable 2 area 2', popup));
      assert.equal(iface.ospf.process, '2');
      router.protocols.OSPF = false;
      const binding = iface.ospf;
      assert.match(lab.buildConfig(router), /ospf-paused/);
      assert.ok(run('ospf enable 2 area 0.0.0.2', popup));
      assert.ok(router.protocols.OSPF);
      assert.equal(iface.ospf, binding);
      assertQuiet(monitor(lab, () => assert.ok(run('ospf enable 2 area 0.0.0.2', popup))));
      assert.match(await readDeviceZip(lab, router), /ospf enable 2 area 2/);
      assert.equal(router.interfaces[0].ospf.process, '2');
    }
  });

  test(`${page} QA52-2 | 仅等价显式掩码静默，错误/缺失拒绝，改前缀可落盘、撤销、重做和重读设备`, async () => {
    assertNoEdits(probes['52-2'](fresh()));
    for (const kind of ['address', 'pool']) for (const popup of [false, true]) {
      const lab = fresh();
      const { router, run } = terminals(lab, kind);
      const target = node => kind === 'address' ? node.interfaces[0] : node.dhcpPools[0];
      const command = kind === 'address' ? 'ip address 192.168.1.1' : 'network 192.168.1.0';
      const read = startMeter(lab);
      for (const suffix of ['', ' 255.0.255.0', ' 33', ' 24 extra', ' 255.255.255.0']) {
        assert.equal(run(command + suffix, popup), suffix === ' 255.255.255.0');
        lab.clock.tick(700);
        assert.deepEqual(read(), quiet);
      }
      assert.ok(run(`${command} 25`, popup));
      lab.clock.tick(700);
      assertOneEdit(read);
      const saved = JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2'));
      assert.equal(target(saved.nodes.find(node => node.id === router.id)).mask, '25');
      lab.undoTopology();
      assert.equal(target(lab.getNode(router.id)).mask, '24');
      lab.redoTopology();
      const restored = lab.getNode(router.id);
      assert.equal(target(restored).mask, '25');
      await readDeviceZip(lab, restored);
      assert.equal(target(restored).mask, '25');
      assert.ok(lab.buildConfig(restored).includes('! keep'));
    }
  });

  test(`${page} QA52-2 | 手工接管同 IP 的真实租约，改地址、补空掩码不被吞`, () => {
    const lab = fresh();
    const { pc } = endpointCase(lab);
    const { ip, ifaceName } = pc.dhcpLease;
    lab.cli(pc, 'system-view', `interface ${ifaceName}`);
    assert.equal(lab.runCommand(`ip address ${ip}`).ok, false);
    assert.ok(pc.dhcpLease);
    assert.equal(lab.runCommand(`ip address ${ip} 24`).mutated, true);
    assert.equal(pc.dhcpLease, undefined);
    assert.equal(lab.releaseDhcpLease(pc), false);
    assert.equal(pc.interfaces[0].ip, ip);
    assertQuiet(monitor(lab, () => assert.equal(lab.runCommand(`ip address ${ip} 255.255.255.0`).mutated, false)));
    assert.equal(lab.runCommand('ip address 192.168.55.42 255.255.255.0').mutated, true);
    assert.equal(pc.interfaces[0].ip, '192.168.55.42');
    pc.interfaces[0].mask = '';
    assert.equal(lab.runCommand('ip address 192.168.55.42 24').mutated, true);
    assert.equal(pc.interfaces[0].mask, '24');
  });

  test(`${page} QA53-1 | 交错、无重叠、已断路三组均维持真实宣告顺序和双向通断`, async () => {
    for (const mode of ['overlap', 'disjoint', 'blocked']) {
      const probe = await routeProbe(fresh(), mode, mode === 'disjoint' ? '\r\n' : '\n');
      assert.equal(probe.verdict, 'PASS', probe.reason);
      assert.deepEqual(probe.rows.map(row => row.ordered), points);
      assert.deepEqual(probe.rows.map(row => row.restored), points.map(n => mode === 'blocked' ? 0 : n));
      assert.equal(new Set(probe.rows.map(row => row.length)).size, 1);
    }
  });

  test(`${page} QA53-1 | 原文与结构化设备工程均保留空区域、重复入口、CRLF、暂停及恢复`, async () => {
    for (const generated of [false, true]) {
      const lab = fresh();
      const { router, original, edit, ping } = routeLab(lab, 'overlap', '\r\n');
      lab.applyVrpConfig(router, original.replace('ospf 1', 'ospf 1\r\n area 9').replace('! keep', '! keep\r\n#\r\nospf 1'));
      if (generated) router.rawConfig = '';
      edit();
      assert.ok(ping());
      const expected = copy(router.ospf);
      assert.deepEqual(expected.areas, ['9', '1', '0']);
      const raw = lab.buildConfig(router);
      if (!generated) {
        assert.match(raw, /! keep\r\n/);
        assert.doesNotMatch(raw, /(?<!\r)\n/);
      }
      assert.equal(await readDeviceZip(lab, router), raw);
      assert.deepEqual(copy(router.ospf), expected);
      assert.ok(ping());
      router.protocols.OSPF = false;
      assert.match(await readDeviceZip(lab, router), /ospf-paused/);
      assert.equal(ping(), false);
      lab.cli(router, 'system-view', 'ospf 1');
      assert.equal(await readDeviceZip(lab, router), raw);
      assert.deepEqual(copy(router.ospf), expected);
      assert.ok(ping());
    }
  });
}
