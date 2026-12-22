import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { populated, probes, terminals } from './display-r16.mjs';

const fields = {
  '88-1': ['ipBrief', 'brief'], '88-2': ['device', 'topology'], '88-3': ['vlan', 'ports'],
  '88-1:control': ['ipBrief', 'brief', 'routes', 'acl', 'groups', 'bindings', 'topology', 'device'],
  '88-1:empty': ['acl', 'groups', 'bindings', 'rip'],
  '89-1': ['upper', 'number', 'lower'], '89-1:handler': ['lower', 'alias'],
  '89-2': ['absent', 'incomplete', 'trailing', 'existing'],
  '89-3': ['suffix', 'nested', 'peer', 'routing'], '89-4': ['selected', 'bottom', 'bare'],
  '89-4:legacy': ['implicit', 'explicit']
};

function active(lab) {
  const id = populated(lab).id;
  lab.addAnnotationAt({ x: 200, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
  lab.handleNodeClick(id);
  const node = lab.getNode(id);
  return { node, ...terminals(lab, node) };
}

for (const cloud of [false, true]) {
  const page = cloud ? 'CF' : '根目录';
  for (const [name, probe] of Object.entries(probes)) {
    test(page + ' QA' + name + ' | 查询输出六点累计，保留历史、重做、存储、运行设备和事件', () => {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason);
      assert.deepEqual(result.rows, points.map(n => ({
        ...quiet, ...Object.fromEntries(fields[name].map(key => [key, n])), kept: true, redoKept: true
      })));
    });
  }

  test(page + ' QA88 | 空拓扑和空接口给出明确回显，新增设备与真实接口后可查询、撤销和恢复', () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const { CLI } = lab.EnspLab;
    assertQuiet(monitor(lab, () => {
      for (const command of ['dis device', 'dis topology']) {
        const response = lab.runCommand(command);
        assert.equal(response.ok, true);
        assert.equal(response.outputs[0].text, 'Empty topology');
        const popup = CLI.executeCommand({ source: 'popup', snapshot: lab.currentComputeSnapshot() }, CLI.createSession(), command);
        assert.equal(popup.ok, true);
        assert.equal(popup.outputs[0].text, 'Empty topology');
      }
    }));
    const id = lab.addDevice('router', null, { running: true }).id;
    const saved = copy(lab.serialize());
    saved.nodes[0].interfaces = [];
    lab.hydrate(saved);
    lab.startSimulation();
    lab.handleNodeClick(id);
    const { bottom, popup } = terminals(lab, lab.getNode(id));
    assertQuiet(monitor(lab, () => {
      assert.match(bottom('display device').text, /interfaces:0/);
      for (const command of ['dis int', 'dis int br', 'dis ip int br']) {
        assert.equal(bottom(command).text, 'No interfaces.');
        assert.equal(popup(command), 'No interfaces.');
      }
      assert.equal(bottom('display interface LoopBack0').result.ok, false);
      assert.equal(lab.getNode(id).interfaces.length, 0);
    }));
    const measure = startMeter(lab);
    for (const command of ['sys', 'interface LoopBack0', 'ip address 192.0.2.1 24']) assert.equal(bottom(command).result.ok, true);
    lab.clock.tick(700);
    assert.ok(measure().writes > 0 && measure().history > 0);
    assert.match(popup('dis int br'), /LoopBack0\s+192\.0\.2\.1\s+up/);
    assert.match(bottom('display device').text, /interfaces:1/);
    lab.undoTopology();
    assert.ok(!lab.getNode(id).interfaces.some(iface => iface.ip === '192.0.2.1'));
    lab.redoTopology();
    assert.equal(lab.getNode(id).interfaces[0].ip, '192.0.2.1');
  });

  test(page + ' QA88-3 | 旧 v2 数字和文本 VLAN 与 trunk、hybrid 共同回显，查询不改类型', () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const id = lab.addDevice('router', null, { running: true }).id;
    const saved = copy(lab.serialize());
    const interfaces = saved.nodes[0].interfaces;
    interfaces[0].vlan = 10;
    interfaces[1].vlan = '20';
    Object.assign(interfaces[2], { linkType: 'trunk', pvid: 30, trunkVlans: [30, 31] });
    Object.assign(interfaces[3], { linkType: 'hybrid', pvid: 40, hybridUntagged: [40], hybridTagged: [41] });
    lab.hydrate(saved);
    lab.startSimulation();
    lab.handleNodeClick(id);
    const node = lab.getNode(id), original = copy(node.interfaces);
    const { bottom, popup } = terminals(lab, node);
    assertQuiet(monitor(lab, () => {
      const { result, text } = bottom('display vlan');
      assert.equal(result.ok, true);
      assert.match(text, /GE0\/0\/0\s+VLAN 10\s+access/);
      assert.match(text, /GE0\/0\/1\s+VLAN 20\s+access/);
      assert.match(text, /trunk\s+allow:/);
      assert.match(text, /hybrid\s+U:\[40\] T:\[41\]/);
      assert.equal(bottom('dis port vlan').text, text);
      assert.equal(popup('display port vlan'), text);
      assert.equal(popup('dis vlan'), text);
    }));
    assert.deepEqual(copy(node.interfaces), original);
    assert.equal(lab.serialize().nodes[0].interfaces[0].vlan, 10);
  });

  test(page + ' QA88、89 | 查询注册项及全部别名双端一致，错误目标不能借表或改变共享对象', () => {
    const lab = createLab({ cloud });
    const { node, bottom, popup } = active(lab);
    const rules = node.acls.Lab.rules, networks = node.rip.networks, groups = node.natAddressGroups;
    const port = node.interfaces[1], redo = lab.state.redoHistory[0];
    rules[0].matches = 7;
    const entries = lab.EnspLab.CLI.Registry.COMMANDS.filter(entry => entry.handler === 'display');
    assert.ok(entries.length >= 20);
    const valid = (command, expected) => {
      const { text, result } = bottom(command);
      assert.equal(result.ok, true, command);
      assert.equal(result.effect, 'readonly', command);
      assert.ok(text, command);
      if (expected !== undefined) assert.equal(text, expected, command);
      assert.equal(popup(command), text, command);
      return text;
    };
    const invalid = ['display acl NUMBER', 'dis acl NO_SUCH', 'display acl Lab tail', 'display acl 3100 extra',
      'display ospf 1 routing extra', 'dis ospf bogus', 'display ospf 65536 peer', 'display ospf 2 routing',
      'display rip nope', 'dis rip 1 extra', 'display rip 0', 'display rip 65536', 'display rip 2 route',
      'display rip route x', 'display ip interface brief x', 'dis int GE0/0/999',
      'display nat address-group 256', 'display nat outbound interface GE0/0/999', 'display topology x', 'display device x'];
    assertQuiet(monitor(lab, () => {
      for (const { command, aliases } of entries) {
        const expected = valid(command);
        for (const alias of aliases) valid(alias, expected);
      }
      assert.match(valid('DIS ACL NUMBER Lab'), /Advanced ACL Lab\s+rule 5 permit.*matches 7/);
      assert.match(valid('dis acl lab'), /Advanced ACL lab\s+rule 5 deny/);
      valid('dis rip 001 route', valid('display rip route'));
      valid('display rip 1', valid('display rip'));
      valid('dis ospf 1 routing', valid('display ospf routing'));
      valid('dis ospf 1 peer', valid('display ospf peer'));
      for (const command of invalid) {
        const { text, result } = bottom(command);
        assert.equal(result.ok, false, command);
        assert.equal(result.effect, 'readonly', command);
        assert.equal(result.error || result.warning, text, command);
        assert.equal(popup(command), text, command);
      }
      assert.equal(lab.state.redoHistory[0], redo);
      assert.equal(node.acls.Lab.rules, rules);
      assert.equal(rules[0].matches, 7);
      assert.equal(node.rip.networks, networks);
      assert.equal(node.natAddressGroups, groups);
      assert.equal(node.interfaces[1], port);
    }));
  });

  test(page + ' QA89-1 | 公开处理器兼容仅传比较值及命令缩写，保留大小写不同的两个 ACL', () => {
    const lab = createLab({ cloud });
    const { node } = active(lab), snapshot = lab.currentComputeSnapshot();
    const read = input => {
      const result = lab.EnspLab.CLI.HANDLERS.display({ session: {}, node, ...input });
      assert.equal(result.ok, true);
      assert.equal(result.effect, 'readonly');
      return result.outputs[0].text;
    };
    const lower = 'display acl lab';
    assertQuiet(monitor(lab, () => {
      const upper = read({ snapshot, command: 'DISPLAY ACL Lab', lowerCommand: lower });
      assert.match(upper, /Advanced ACL Lab\s+rule 5 permit/);
      assert.equal(read({ snap: snapshot, lower, cmd: 'dis acl Lab' }), upper);
      const exact = read({ snapshot, lowerCommand: lower });
      assert.match(exact, /Advanced ACL lab\s+rule 5 deny/);
      assert.equal(read({ snap: snapshot, lower }), exact);
    }));
  });

  test(page + ' QA89-4 | 停用链路和撤销联动接口、RIP、NAT、端到端可达性及存档', () => {
    const lab = createLab({ cloud });
    const { node, bottom, popup } = active(lab);
    const reachable = () => lab.endpointReachabilityStatus(lab.state.nodes[0].id, lab.state.nodes[3].id, { countAcl: false }).ok;
    const route = /192\.168\.2\.0\/24\s+1\s+10\.0\.0\.2/;
    assert.equal(reachable(), true);
    assert.match(popup('dis rip 1 route'), route);
    const measure = startMeter(lab);
    for (const command of ['sys', 'int g0/0/1', 'shutdown']) assert.equal(bottom(command).result.ok, true);
    lab.clock.tick(700);
    assert.equal(measure().history, 1);
    assert.ok(measure().writes > 0);
    assert.equal(reachable(), false);
    assert.match(bottom('dis int br').text, /GE0\/0\/1\s+10\.0\.0\.1\s+down/);
    assert.match(popup('display nat outbound'), /inactive: interface is down/);
    assert.equal(popup('display rip 1 route'), 'RIP Routing Table: empty');
    assert.doesNotMatch(bottom('display ip routing-table').text, /RIP Pre/);
    const saved = copy(lab.serialize());
    lab.undoTopology();
    assert.equal(reachable(), true);
    assert.match(lab.displayRipText(lab.getNode(node.id), 'display rip 1 route'), route);
    lab.redoTopology();
    assert.equal(reachable(), false);
    lab.hydrate(saved);
    lab.startSimulation();
    assert.equal(reachable(), false);
    const restored = lab.getNode(node.id);
    lab.cli(restored, 'sys', 'int g0/0/1', 'undo shutdown');
    assert.equal(reachable(), true);
    assert.match(lab.displayRipText(restored, 'display rip 1 route'), route);
  });
}
