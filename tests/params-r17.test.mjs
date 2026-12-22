import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { invalid, probes, replay, sessions, sources, withMask } from './params-r17.mjs';

const positive = {
  '96-1': ['interface GigabitEthernet 0/0/2.10', 'description subinterface'],
  '96-1:port': ['interface GE 0/0/2', 'description physical'],
  '96-1:type': ['int g0/0/2', 'description alias'],
  '96-1:vlan': ['port default vlan 4094'],
  '96-1:ip': ['ip address 192.0.2.255 31'],
  '96-1:mask': ['ip address 192.0.2.2 255.255.255.255'],
  '97-3': ['undo network 10.0.0.0'],
  '97-3:class': ['network 223.255.255.0'],
  '97-3:iface': ['undo silent-interface g0/0/2'],
  '97-3:route': ['ip route-static 192.0.3.0 24 192.0.2.3 preference 255'],
  '97-3:area': ['area 4294967295']
};

for (const cloud of [false, true]) {
  const page = cloud ? 'cf' : 'root';
  const fresh = () => createLab({ cloud });
  for (const key of Object.keys(invalid)) {
    test(page + ' QA' + key + ' | 非法参数不改变两套视图、共享对象和历史，合法边界可提交与恢复', async () => {
      const probe = probes[key](fresh());
      assert.equal(probe.verdict, 'PASS', probe.reason);
      assert.deepEqual(probe.rows, points.map(() => ({ ...quiet, accepted: 0, changed: 0, redoKept: true, sameLists: true })));
      for (const popup of [false, true]) {
        const lab = fresh();
        const { node, run, command } = sessions(lab, key);
        const text = lab.buildConfig(node), prompt = lab.promptText(), original = copy(node);
        const measure = startMeter(lab);
        assert.equal(run(command, popup), false);
        lab.clock.tick(700);
        assert.deepEqual(measure(), quiet);
        assert.equal(lab.promptText(), prompt);
        // 终端上下键可回忆已输入的命令，不计入项目历史。
        const { vrpHistory, ...after } = copy(node);
        const { vrpHistory: prior, ...before } = original;
        assert.deepEqual(after, before);
        for (const line of positive[key]) assert.ok(run(line, popup), line);
        lab.clock.tick(700);
        const { history, redo, writes, edits, network, runtime } = measure();
        assert.deepEqual([history, redo, writes, edits, network, runtime], [1, -1, 1, 1, 1, 0]);
        const next = lab.buildConfig(node);
        assert.notEqual(next, text);
        if (key === '96-1') {
          assert.equal(node.interfaces.find(item => item.name === 'GE0/0/2.10').desc, 'subinterface');
          assert.equal(node.interfaces[2].desc, '');
        }
        lab.undoTopology();
        assert.equal(lab.buildConfig(lab.getNode(node.id)), text);
        lab.redoTopology();
        const restored = lab.getNode(node.id);
        assert.equal(lab.buildConfig(restored), next);
        await readDeviceZip(lab, restored);
        assert.equal(lab.buildConfig(restored), next);
      }
    });
  }

  for (const key of Object.keys(sources)) {
    test(page + ' QA' + key + ' | 原文跨段修改后反复读取设备 ZIP，保留注释和未建模行', async () => {
      for (const newline of ['\n', '\r\n']) {
        const result = await replay(fresh(), key, newline);
        assert.equal(result.verdict, 'PASS', result.reason);
        assert.deepEqual(result.rows, points.map(() => ({ expected: true, wrong: 0, lost: 0, drift: 0 })));
      }
    });
  }

  test(page + ' QA96-2 | 旧 v2 数值零接口掩码不回退 /24，空掩码保持缺省，修正为 /31 后可用', async () => {
    for (const key of ['96-2', '96-2:text']) assert.equal(probes[key](fresh()).verdict, 'PASS');
    const lab = fresh();
    const { node } = withMask(lab, 'interface', 0);
    const { isActiveIpInterface, maskToPrefix } = lab.EnspLab.Utils;
    assert.equal(maskToPrefix(''), 24);
    assert.equal(maskToPrefix(null), 24);
    assert.equal(isActiveIpInterface(node.interfaces[2]), false);
    assert.equal(isActiveIpInterface({ ip: '192.0.2.5', mask: '' }), true);
    const saved = copy(lab.serialize());
    assert.equal(String(saved.nodes.find(item => item.id === node.id).interfaces[2].mask), '0');
    lab.cli(node, 'sys', 'int g0/0/2');
    assert.equal(lab.runCommand('ip address 192.0.2.5 0').ok, false);
    assert.equal(lab.runCommand('ip address 192.0.2.5 31').ok, true);
    await readDeviceZip(lab, node);
    assert.equal(isActiveIpInterface(node.interfaces[2]), true);
    assert.equal(node.interfaces[2].mask, '31');
  });

  test(page + ' QA97-1 | 数值零默认路由、字符串及点分掩码同义，合法撤销与重新配置改变真实连通性', async () => {
    for (const key of ['97-1', '97-1:text']) assert.equal(probes[key](fresh()).verdict, 'PASS');
    const lab = fresh();
    const { node, ping } = withMask(lab, 'route', 0);
    const { networkOf, maskToPrefix, sameSubnet } = lab.EnspLab.Utils;
    assert.equal(maskToPrefix(0), 0);
    assert.equal(networkOf('203.0.113.3', 0), '0.0.0.0/0');
    assert.equal(sameSubnet('10.0.0.1', 0, '203.0.113.5'), true);
    assert.equal(lab.EnspLab.Engine.Routing.routeMatchesIp({ dest: '0.0.0.0', mask: '' }, '203.0.113.5'), false);
    assert.equal(ping(), true);
    lab.cli(node, 'sys');
    const route = node.routes[0];
    const rows = monitor(lab, i => {
      const mask = i % 2 ? '0' : '0.0.0.0';
      assert.ok(lab.runCommand('ip route-static 0.0.0.0 ' + mask + ' 10.0.0.2').ok);
    }, () => ({ same: node.routes[0] === route, count: node.routes.length, reachable: ping() }));
    assert.deepEqual(rows, points.map(() => ({ ...quiet, same: true, count: 1, reachable: true })));
    assert.ok(lab.runCommand('undo ip route-static 0.0.0.0 0').ok);
    assert.equal(node.routes.length, 0);
    assert.equal(ping(), false);
    assert.ok(lab.runCommand('ip route-static 0.0.0.0 0 10.0.0.2 preference 1').ok);
    assert.ok(ping());
    await readDeviceZip(lab, node);
    assert.equal(node.routes[0].preference, 1);
    assert.ok(ping());
  });

  test(page + ' QA97-2 | 有效 RIP 进程可重新进入，非法段头不能把子命令写给上一进程', async () => {
    const lab = fresh();
    const [, node] = lab.startLab('lab-static');
    lab.applyVrpConfig(node, ['rip 65535', ' network 10.0.0.0', 'rip 0', ' network 172.16.0.0',
      'rip 65535', ' version 2', ' network 192.0.2.0', '#', 'return'].join('\n'));
    const expected = ['10.0.0.0', '192.0.2.0'];
    assert.deepEqual(copy(node.rip.networks), expected);
    lab.cli(node, 'sys', 'rip 1', 'version 1');
    const text = await readDeviceZip(lab, node);
    assert.match(text, /^rip 0$/m);
    assert.match(text, /^ network 172\.16\.0\.0$/m);
    assert.deepEqual(copy(node.rip.networks), expected);
    assert.equal(node.rip.process, '1');
    assert.equal(node.rip.version, '1');
  });

  test(page + ' QA98 | 接口、静态路由、STP 与 VRRP 组合，撤销重做和 ZIP 保留真实停机端口', async () => {
    const lab = fresh();
    const [, node] = lab.startLab('lab-static');
    const route = 'ip route-static 192.0.3.0 24 192.0.2.3';
    lab.applyVrpConfig(node, ['interface GE0/0/2', ' ip address 192.0.2.2 24', ' vrrp vrid 1 priority 110',
      route, ' shutdown', 'interface GE0/0/1', ' shutdown', '#', 'stp priority 4096', '#', 'return'].join('\n'));
    lab.cli(node, 'sys', 'stp priority 8192', 'int g0/0/2', 'vrrp vrid 1 priority 120', 'quit');
    assert.ok(lab.runCommand('undo ' + route).ok);
    lab.clock.tick(700);
    lab.undoTopology();
    assert.equal(lab.getNode(node.id).routes.length, 1);
    lab.redoTopology();
    const current = lab.getNode(node.id);
    await readDeviceZip(lab, current);
    assert.equal(current.routes.length, 0);
    assert.equal(current.interfaces[2].status, 'up');
    assert.equal(current.interfaces[1].status, 'down');
    assert.equal(current.interfaces[2].vrrp.priority, '120');
    assert.equal(current.stp.priority, '8192');
  });
}
