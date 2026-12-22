import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { commands, prepare, probes, rawCases, repeatUndo, replay } from './undo-r16.mjs';

const readPort = (node, name) => node.interfaces.find(item => item.name === name);
const savedNode = (lab, id) => JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2')).nodes.find(node => node.id === id);
const stable = { errors: 0, changed: 0, replaced: 0 };

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });
  for (const [field, [name, set, undo, read, enabled, disabled]] of Object.entries(commands)) {
    test(page + ' ' + undo + ' | 空撤销、错误参数、真正删除与重发，双终端保存、撤销重做、设备 ZIP', async () => {
      const empty = fresh();
      assertQuiet(repeatUndo(empty, prepare(empty, field)), { ...stable, redoKept: true });
      for (const popup of [false, true]) {
        const lab = fresh();
        const { node, iface, run } = prepare(lab, field, true);
        const before = copy(iface), redo = lab.state.redoHistory[0];
        const measure = startMeter(lab);
        assert.equal(run(undo + ' extra', popup), false);
        lab.clock.tick(700);
        assert.deepEqual(measure(), quiet);
        assert.deepEqual(copy(iface), before);
        assert.equal(lab.state.redoHistory[0], redo);
        assert.ok(run(undo, popup));
        lab.clock.tick(700);
        assert.equal(read(iface), disabled);
        const { history, redo: delta, writes, edits, network, runtime } = measure();
        assert.deepEqual([history, delta, writes, edits, network, runtime], [1, -1, 1, 1, 1, 0]);
        assert.equal(read(readPort(savedNode(lab, node.id), name)), disabled);
        assertQuiet(repeatUndo(lab, { node, iface, run, undo, read, disabled }), { ...stable, redoKept: null });
        lab.undoTopology();
        assert.equal(read(readPort(lab.getNode(node.id), name)), enabled);
        lab.redoTopology();
        const live = lab.getNode(node.id);
        assert.equal(read(readPort(live, name)), disabled);
        await readDeviceZip(lab, live);
        assert.equal(read(readPort(live, name)), disabled);
        lab.cli(live, 'system-view', 'interface ' + name, set);
        await readDeviceZip(lab, live);
        assert.equal(read(readPort(live, name)), enabled);
      }
    });

    test(page + ' ' + undo + ' | 轮流配置和撤销，六点写入与历史只计真实修改', () => {
      const lab = fresh();
      const { node, iface, run } = prepare(lab, field);
      const rows = monitor(lab, i => {
        assert.ok(run(set, i % 2));
        assert.equal(read(iface), enabled);
        lab.clock.tick(700);
        assert.ok(run(undo, !(i % 2)));
        assert.equal(read(iface), disabled);
      }, () => ({ size: lab.buildConfig(node).length }));
      for (const [index, row] of rows.entries()) {
        const n = points[index] * 2;
        assert.deepEqual([row.history, row.writes, row.edits, row.network, row.runtime, row.redo, row.size],
          [n, n, n, n, 0, -1, rows[0].size]);
      }
    });
  }

  for (const key of Object.keys(rawCases)) {
    test(page + ' QA' + key + ' | 撤销后保留未建模原文、全局开关、其他端口与两种换行', async () => {
      for (const newline of ['\n', '\r\n']) {
        const result = await replay(fresh(), key, newline);
        assert.equal(result.verdict, 'PASS', result.reason);
        assert.deepEqual(result.rows, points.map(() => ({ missing: 0, revived: 0, lostGlobal: 0, drift: 0 })));
      }
    });
  }

  test(page + ' QA86 | OSPF 接口优先级高于区域宣告，撤销后回退到宣告和原始代价', () => {
    const lab = fresh();
    const [left, right, router] = lab.startLab('lab-ospf');
    const ping = () => lab.endpointReachabilityStatus(left.id, right.id, { countAcl: false }).ok;
    const routes = () => lab.runCommand('display ospf routing').outputs[0].text;
    lab.cli(router, 'sys', 'int g0/0/1');
    const original = routes();
    assert.ok(ping());
    assert.match(original, /192\.168\.30\.0\/24 OSPF Pre 10 Cost 3 /);
    assert.ok(lab.runCommand('ospf enable 1 area 2').ok);
    assert.equal(ping(), false);
    assert.ok(lab.runCommand('undo ospf enable').ok);
    assert.ok(ping());
    assert.equal(routes(), original);
    assert.ok(lab.runCommand('ospf cost 35').ok);
    assert.match(routes(), /192\.168\.30\.0\/24 OSPF Pre 10 Cost 37 /);
    assert.ok(lab.runCommand('undo ospf cost').ok);
    assert.equal(routes(), original);
    assert.ok(lab.runCommand('undo ip address').ok);
    assert.equal(ping(), false);
    lab.undoTopology();
    assert.ok(ping());
  });

  test(page + ' QA86-2 | 全局启用仍需有效端口，重读后重新选择才能分配地址', async () => {
    const lab = fresh();
    lab.loadTemplate('empty');
    const pc = lab.addDevice('pc', null, { running: true });
    const router = lab.addDevice('router', null, { running: true });
    lab.addLink(pc.id, router.id);
    lab.applyVrpConfig(router, ['ip pool Lab', ' network 192.168.55.0 mask 24', '#', 'interface GE0/0/0',
      ' ip address 192.168.55.1 24', ' dhcp select global', '#', 'return'].join('\n'));
    lab.startSimulation();
    assert.equal(router.dhcpEnabled, true);
    lab.cli(router, 'sys', 'int g0/0/0', 'undo dhcp select global');
    const text = await readDeviceZip(lab, router);
    assert.equal(text.match(/^dhcp enable$/gm)?.length, 1);
    assert.doesNotMatch(text, /dhcp select global/);
    assert.equal(router.dhcpEnabled, true);
    assert.equal(lab.requestDhcpLease(pc).ok, false);
    lab.cli(router, 'sys', 'int g0/0/0', 'dhcp select global');
    assert.ok(lab.requestDhcpLease(pc).ok);
    assert.equal(pc.interfaces[0].ip, '192.168.55.2');
    const restored = await readDeviceZip(lab, router);
    assert.equal(restored.match(/^dhcp enable$/gm)?.length, 1);
    assert.equal(router.interfaces[0].dhcpSelect, 'global');
  });

  test(page + ' QA87-1 | 隐含默认 VLAN 和未用交换端口均不补写，真实切换仍能恢复', () => {
    const result = probes['87-1'](fresh());
    assert.equal(result.verdict, 'PASS', result.reason);
    assertQuiet(result.rows, { ...stable, redoKept: true });
    const lab = fresh();
    const [, , sw] = lab.startLab('lab-trunk-stick');
    lab.cli(sw, 'sys', 'int g0/0/5');
    const iface = sw.interfaces[4];
    assert.equal(iface.vlan, '');
    const rows = monitor(lab, () => assert.ok(lab.runCommand('undo port default vlan').ok), () => ({ vlan: iface.vlan }));
    assertQuiet(rows, { vlan: '' });
    assert.ok(lab.runCommand('port default vlan 20').ok);
    assert.equal(iface.vlan, '20');
    assert.ok(lab.runCommand('undo port default vlan').ok);
    assert.equal(iface.vlan, '1');
  });

  test(page + ' QA87-1 | 旧 v2 隐含的 trunk 和 hybrid PVID 不补写，真改及回读仍可用', async () => {
    for (const kind of ['trunk', 'hybrid']) {
      const lab = fresh();
      const ready = prepare(lab, 'vlan', false, kind);
      const { iface, node, run, set, undo } = ready;
      assertQuiet(repeatUndo(lab, ready), { ...stable, redoKept: true });
      assert.equal(iface.pvid, '');
      assert.ok(run(set, true));
      assert.equal(iface.pvid, '10');
      assert.ok(run(undo, false));
      assert.equal(iface.pvid, '1');
      lab.undoTopology();
      assert.equal(lab.getNode(node.id).interfaces[2].pvid, '10');
      lab.redoTopology();
      const restored = lab.getNode(node.id);
      await readDeviceZip(lab, restored);
      assert.equal(restored.interfaces[2].pvid, '1');
      assert.equal(restored.interfaces[2].linkType, kind);
    }
  });

  test(page + ' QA87 | 接入口与子接口分别撤销后断开原路径，恢复配置重建连通', () => {
    const lab = fresh();
    const [left, right, sw, router] = lab.startLab('lab-trunk-stick');
    const ping = () => lab.endpointReachabilityStatus(left.id, right.id, { countAcl: false }).ok;
    assert.ok(ping());
    lab.cli(sw, 'sys', 'int g0/0/1', 'undo port default vlan');
    assert.equal(ping(), false);
    assert.ok(lab.runCommand('port default vlan 10').ok);
    assert.ok(ping());
    lab.cli(router, 'sys', 'int g0/0/0.10', 'arp broadcast enable', 'undo dot1q termination vid');
    assert.equal(ping(), false);
    const iface = readPort(router, 'GE0/0/0.10');
    assert.equal(iface.arpBroadcast, true);
    assert.ok(lab.runCommand('dot1q termination vid 10').ok);
    assert.ok(ping());
    assert.ok(lab.runCommand('undo arp broadcast enable').ok);
    assert.equal(iface.arpBroadcast, false);
    assert.equal(iface.dot1q, '10');
  });
}
