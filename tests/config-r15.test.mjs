import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { networkWindow } from './edges-r10.mjs';
import { cases, displayCases, poolReplay, prepare, probes } from './config-r15.mjs';

const port = node => node.interfaces[2];
const changed = {
  '81-1': ['vlan batch 10 30', node => node.vlans, ['10', '20', '30']],
  '81-2': ['port link-type trunk', node => [port(node).linkType, ...port(node).hybridTagged], ['trunk']],
  '81-2:trunk': ['port link-type access', node => [port(node).linkType, ...port(node).trunkAllow], ['access']],
  '81-2:access': ['port link-type hybrid', node => port(node).hybridUntagged, ['1']],
  '81-3': ['port trunk allow-pass vlan 30', node => port(node).trunkAllow, ['1', '10', '20', '30']],
  '81-3:trunkUndo': ['undo port trunk allow-pass vlan 10', node => port(node).trunkAllow, ['1', '20']],
  '81-3:tag': ['port hybrid untagged vlan 10', node => [port(node).hybridTagged, port(node).hybridUntagged], [['20'], ['1', '10']]],
  '81-3:untag': ['port hybrid tagged vlan 10', node => [port(node).hybridTagged, port(node).hybridUntagged], [['10'], ['1', '20']]],
  '81-3:hybridUndo': ['undo port hybrid vlan 20', node => port(node).hybridTagged, []],
  '81-4': ['undo mac-vlan mac-address 5489-9801-0001', node => node.macVlans.length, 0],
  '81-4:all': ['mac-vlan mac-address 5489-9801-0002', node => node.macVlans.length, 2],
  '81-5': ['mac-vlan mac-address 5489-9801-0001', node => node.macVlans.length, 1],
  '81-5:batch': ['vlan batch 10 20', node => node.vlans.map(String), ['10', '20']],
  '82-1': ['network 172.16.0.0', node => node.rip.networks, ['10.0.0.0', '172.16.0.0']],
  '82-1:silent': ['silent-interface GE0/0/0', node => node.rip.silentInterfaces, ['GE0/0/2', 'GE0/0/0']],
  '82-1:version': ['version 1', node => node.rip.version, '1'],
  '82-1:summary': ['undo summary', node => node.rip.undoSummary, true],
  '82-1:undo': ['undo network 10.0.0.0', node => node.rip.networks, []],
  '82-1:undoSilent': ['undo silent-interface GE0/0/2', node => node.rip.silentInterfaces, []],
  '82-2': ['rule 10 deny ip', node => node.acls[3100].rules.map(rule => rule.seq), [5, 10]],
  '82-2:filter': ['undo traffic-filter inbound', node => port(node).trafficFilters.inbound || '', ''],
  '82-2:undo': ['undo rule 5', node => node.acls[3100].rules.length, 0]
};

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });
  for (const key of Object.keys(cases)) {
    test(page + ' QA' + key + ' | 交替重发保留引用与重做，真改可撤回、恢复、保存和导出', async () => {
      const probe = probes[key](fresh());
      assert.equal(probe.verdict, 'PASS', probe.reason || JSON.stringify(probe.rows.at(-1)));
      for (const [i, row] of probe.rows.entries()) {
        assert.deepEqual(row, { ...quiet, replaced: 0, errors: 0, changed: 0, reached: points[i], lostHits: 0,
          vlanCount: row.vlanCount, retained: true, redoKept: true });
      }
      for (const popup of [true, false]) {
        const lab = fresh();
        const { node, run, repeat, ping } = prepare(lab, key);
        const [command, read, expected] = changed[key];
        const initial = copy(read(node));
        assert.notDeepEqual(initial, expected);
        const measure = startMeter(lab);
        assert.ok(run(repeat, popup));
        lab.clock.tick(700);
        assert.deepEqual(measure(), quiet);
        assert.ok(run(command, popup), command);
        lab.clock.tick(700);
        const { history, redo, edits, writes, network, runtime } = measure();
        assert.deepEqual([history, redo, edits, writes, network, runtime], [1, -1, 1, 1, 1, 0]);
        assert.deepEqual(copy(read(node)), expected);
        const saved = JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2'));
        assert.deepEqual(read(saved.nodes.find(item => item.id === node.id)), expected);
        lab.undoTopology();
        assert.deepEqual(copy(read(lab.getNode(node.id))), initial);
        lab.redoTopology();
        const restored = lab.getNode(node.id);
        assert.deepEqual(copy(read(restored)), expected);
        await readDeviceZip(lab, restored);
        assert.deepEqual(copy(read(restored)), expected);
        assert.ok(ping());
      }
    });
  }

  test(page + ' QA81-3 | 旧 v2 前导零成员，重发前后均应放行，真实撤销成员后断网', async () => {
    for (const key of ['81-3:legacy', '81-3:legacyTag', '81-3:legacyUntag']) {
      const probe = probes[key](fresh());
      assert.equal(probe.verdict, 'PASS', probe.reason);
      assert.deepEqual(probe.rows, points.map(n => ({ ...quiet, before: true, admitted: n, accepted: n,
        retained: true, redoKept: true })));
    }
    const lab = fresh();
    const [left, right, initial] = lab.startLab('lab-trunk-stick');
    port(initial).trunkAllow = ['010', '20'];
    lab.hydrate(copy(lab.serialize()));
    lab.startSimulation();
    const current = () => lab.getNode(initial.id);
    const reachable = () => lab.endpointReachabilityStatus(left.id, right.id, { countAcl: false }).ok;
    assert.ok(reachable());
    const iface = port(current());
    const engine = lab.EnspLab.Engine.L2;
    assert.equal(engine.switchIngressVlan(current(), iface, { tagged: true, vlan: '10' }), '10');
    assert.equal(engine.switchIngressVlan(current(), iface, { tagged: true, vlan: '11' }), null);
    assert.equal(engine.switchEgressFrame(iface, '11'), null);
    assert.ok(engine.listAllowsVlan(['010-020'], '10'));
    assert.ok(!engine.listAllowsVlan(['010-020'], '21'));
    assert.ok(!engine.listAllowsVlan(['010x', '0', '010-009'], '10'));
    lab.cli(current(), 'sys', 'interface ' + iface.name);
    const rows = monitor(lab, () => {
      assert.ok(lab.runCommand('port trunk allow-pass vlan 10').ok);
      assert.ok(reachable());
    });
    assert.deepEqual(rows, points.map(() => quiet));
    assert.ok(lab.runCommand('undo port trunk allow-pass vlan 10').ok);
    assert.ok(!reachable());
    assert.deepEqual(copy(port(current()).trunkAllow), ['20']);
    lab.undoTopology();
    assert.ok(reachable());
    assert.deepEqual(copy(port(current()).trunkAllow), ['010', '20']);
    lab.redoTopology();
    assert.ok(!reachable());
    lab.cli(current(), 'sys', 'interface ' + iface.name, 'port trunk allow-pass vlan 010');
    assert.ok(reachable());
    await readDeviceZip(lab, current());
    assert.ok(reachable());
  });

  test(page + ' QA81 | 旧 v2 未排序的成员、全放行和显式清空保留原有表示', async () => {
    const lab = fresh();
    const { node, run } = prepare(lab, '81-3');
    const iface = port(node);
    iface.trunkAllow = ['20', '10', '1'];
    const list = iface.trunkAllow;
    const rows = monitor(lab, i => assert.ok(run('port trunk allow-pass vlan 10 20', i % 2)), () => ({ kept: iface.trunkAllow === list }));
    assert.deepEqual(rows, points.map(() => ({ ...quiet, kept: true })));
    assert.ok(run('port trunk allow-pass vlan all'));
    assert.deepEqual(copy(iface.trunkAllow), ['*']);
    assert.ok(run('undo port trunk allow-pass vlan all'));
    assert.ok(iface.trunkAllowEmpty);
    const empty = iface.trunkAllow;
    const cleared = monitor(lab, i => assert.ok(run('undo port trunk allow-pass vlan all', i % 2)), () => ({ kept: iface.trunkAllow === empty }));
    assert.deepEqual(cleared, points.map(() => ({ ...quiet, kept: true })));
    await readDeviceZip(lab, node);
    assert.ok(port(node).trunkAllowEmpty);
    assert.equal(port(node).trunkAllow.length, 0);
  });

  test(page + ' QA81–82 | 拒绝错误输入保留原表，合法的整组清除仍生效', () => {
    for (const [key, invalid, remove, empty] of [
      ['81-4', 'undo mac-vlan mac-address invalid', 'undo mac-vlan mac-address all', node => node.macVlans],
      ['82-1', 'network 172.16.1.1', 'undo silent-interface all', node => node.rip.silentInterfaces],
      ['82-2:undo', 'undo rule abc', 'undo rule 5', node => node.acls[3100].rules]
    ]) {
      const lab = fresh();
      const { node, run, objects } = prepare(lab, key);
      const original = objects(node);
      const measure = startMeter(lab);
      assert.equal(run(invalid, true), false);
      assert.equal(run(invalid, false), false);
      lab.clock.tick(700);
      assert.deepEqual(measure(), quiet);
      assert.ok(objects(node).every((item, i) => item === original[i]));
      assert.equal(empty(node).length, 1);
      assert.ok(run(remove));
      assert.equal(empty(node).length, 0);
      const list = empty(node);
      const rows = monitor(lab, i => assert.ok(run(remove, i % 2)), () => ({ kept: empty(node) === list }));
      assert.deepEqual(rows, points.map(() => ({ ...quiet, kept: true })));
    }
  });

  test(page + ' QA82-3 | 错误 display 不借用其他表，双终端保留合法查询、简写和别名', () => {
    const lab = fresh();
    const probe = probes['82-3'](lab);
    assert.equal(probe.verdict, 'PASS', probe.reason);
    assert.deepEqual(probe.rows, points.map(valid => ({ ...quiet, wrong: displayCases.map(() => 0), valid, redoKept: true })));
    const router = lab.state.nodes[1], ui = networkWindow(lab, router);
    const measure = startMeter(lab);
    const popup = command => {
      const before = ui.output.textContent.length;
      ui.submit(command);
      return ui.output.textContent.slice(before).split('\n').slice(1).join('\n').trim();
    };
    for (const [invalid, standard, ...aliases] of displayCases) {
      const result = lab.runCommand(invalid);
      assert.equal(result.ok, false, invalid);
      assert.equal(result.warning, 'Unrecognized display command.', invalid);
      assert.equal(popup(invalid), result.warning, invalid);
      const expected = popup(standard);
      assert.ok(expected && expected !== result.warning, standard);
      for (const command of [standard, ...aliases]) {
        const response = lab.runCommand(command);
        assert.ok(response.ok, command);
        assert.equal(response.outputs[0].text.trim(), expected, command);
        assert.equal(popup(command), expected, command);
      }
    }
    assert.match(popup('disp ip route'), /192\.168\.1\.0\/24/);
    assert.match(popup('display ospf peer'), /OSPF Process/);
    assert.match(popup('display ospf routing'), /No OSPF route/);
    assert.match(popup('display interface GE0/0/0'), /192\.168\.1\.1/);
    lab.clock.tick(700);
    assert.deepEqual(measure(), quiet);
  });

  for (const key of Object.keys(probes).filter(key => key.startsWith('83-'))) {
    test(page + ' QA' + key + ' | 设备 ZIP 多次回读保留目标字段、不同大小写的另一池与注释', async () => {
      for (const newline of ['\n', '\r\n']) {
        const probe = await poolReplay(fresh(), key, newline);
        assert.equal(probe.verdict, 'PASS', probe.reason);
        assert.deepEqual(probe.rows, points.map(restored => ({ restored, wrongPools: 0, drift: 0 })));
      }
    });
  }

  test(page + ' QA83 | 缺名段不串写，合法池可配置、撤销、重读，终端实际获得正确 DNS', async () => {
    const lab = fresh();
    lab.loadTemplate('empty');
    const pc = lab.addDevice('pc', null, { running: true });
    const router = lab.addDevice('router', null, { running: true });
    lab.addLink(pc.id, router.id);
    lab.applyVrpConfig(router, ['dhcp enable', 'ip pool LAN', ' network 192.168.55.0 mask 24', ' dns-list 10.0.0.1',
      'IP   Pool LAN', ' dns-list 10.0.0.2', 'ip pool', ' dns-list 10.0.0.3', '#',
      'interface GE0/0/0', ' ip address 192.168.55.1 24', ' dhcp select global', '#', 'return'].join('\n'));
    // applyVrpConfig 是直接解析器。先用用户操作把这份输入记入历史，再验证下一条命令的撤销。
    lab.addAnnotationAt({ x: 300, y: 240 });
    lab.startSimulation();
    const dns = node => node.dhcpPools.map(item => item.dns);
    assert.deepEqual(copy(dns(router)), ['10.0.0.2']);
    lab.cli(router, 'sys', 'ip pool LAN');
    const rows = monitor(lab, () => assert.ok(lab.runCommand('dns-list 10.0.0.2').ok));
    assert.deepEqual(rows, points.map(() => quiet));
    assert.ok(lab.runCommand('dns-list 10.0.0.4').ok);
    lab.clock.tick(700);
    assert.deepEqual(copy(dns(router)), ['10.0.0.4']);
    lab.undoTopology();
    assert.deepEqual(copy(dns(lab.getNode(router.id))), ['10.0.0.2']);
    lab.redoTopology();
    const restored = lab.getNode(router.id);
    const text = await readDeviceZip(lab, restored);
    assert.match(text, /ip pool\s+dns-list 10\.0\.0\.3/);
    assert.deepEqual(copy(dns(restored)), ['10.0.0.4']);
    lab.startSimulation();
    const client = lab.getNode(pc.id);
    assert.ok(lab.requestDhcpLease(client).ok);
    assert.equal(client.dns, '10.0.0.4');
    assert.equal(client.interfaces[0].ip, '192.168.55.2');
  });
}
