import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { readDeviceZip } from './cascade-probes.mjs';

const modes = [false, true];

function consoleFor(lab, node, popup) {
  lab.handleNodeClick(node.id);
  const session = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: node.id });
  const output = { textContent: '' };
  return command => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, lab.getNode(node.id), session, command) : lab.runCommand(command);
}

test('QA16 | 消解旧 VLAN 撤销时只重写受影响成员，不删除未建模命令或改写无关接口', async () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const sw = lab.addDevice('switch', null, { running: true });
    const newline = cloud ? '\r\n' : '\n';
    const untouched = ['interface GE0/0/3', ' port link-type dot1q-tunnel', ' mtu 1400', '#',
      'interface GE0/0/4', ' PORT HYBRID TAGGED VLAN 200', '#'].join(newline);
    const raw = ['#', 'sysname SW', '#', 'vlan batch 10 20 30', '#', 'interface GE0/0/1', ' port link-type trunk',
      ' port trunk allow-pass vlan 10 20 30', ' port trunk allow-pass vlan 4095', ' ! keep', '#',
      'undo vlan batch 10 20', '#', untouched, 'return'].join(newline);
    lab.applyVrpConfig(sw, raw);
    const run = consoleFor(lab, sw, popup);
    for (const command of ['sys', 'vlan batch 77', 'vlan batch 10', 'int g0/0/1', 'port trunk allow-pass vlan 10']) {
      assert.ok(run(command).ok, command);
      assert.ok(lab.buildConfig(sw).includes(untouched), `未编辑的接口发生变化：${command}`);
    }
    for (let i = 0; i < 3; i++) {
      const text = await readDeviceZip(lab, sw);
      assert.ok(text.includes(untouched));
      assert.ok(text.includes(' port trunk allow-pass vlan 4095'));
      assert.deepEqual([...sw.interfaces[0].trunkAllow], ['1', '10', '30']);
      assert.deepEqual([...sw.vlans].sort(), ['10', '30', '77']);
      assert.deepEqual([...sw.interfaces[3].hybridTagged], ['200']);
    }
  }
});

test('QA16 | 失效子视图拒绝旧对象写入，但允许首次显式重新选择目标；不能越过原来的视图限制', () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    for (const [command, expected] of [['acl 3011', 'acl'], ['acl number 3012', 'acl'], ['int g0/0/1', 'interface'],
      ['vlan 22', 'vlan'], ['rip 5', 'rip'], ['ip pool LAB', 'ip-pool'], ['rule 5 deny ip', null], ['undo rule 5', null]]) {
      const [, node] = lab.startLab('lab-static');
      const run = consoleFor(lab, node, popup);
      assert.ok(run('sys').ok && run('acl 3011').ok);
      lab.undoTopology();
      const before = lab.EnspLab.lifecycleManager.editProbe();
      assert.ok(run('display current-configuration').ok);
      const result = run(command);
      assert.equal(result.ok, !!expected, command);
      assert.equal(result.nextView.mode, expected || 'system');
      if (!expected) {
        assert.equal(result.stale, true);
        assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true);
        assert.equal(lab.state.redoHistory.length, 1);
      }
      if (command !== 'acl 3011') assert.equal(lab.getNode(node.id).acls['3011'], undefined);
    }
    const [, node] = lab.startLab('lab-static');
    const run = consoleFor(lab, node, popup);
    assert.ok(run('sys').ok && run('int LoopBack66').ok);
    lab.undoTopology();
    assert.equal(run('ospf 5').ok, false, '失效接口视图不能借回退越过原始权限');
    assert.equal(lab.state.redoHistory.length, 1);
    assert.equal(run('ospf 5').ok, true, '明确回到系统视图后可正常进入 OSPF');
  }
});

test('QA17 | 跨项目重用设备 ID 时不会恢复旧窗口；旧布局仍可恢复同类型窗口', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { STORAGE_KEY, UI_STATE_KEY } = lab.EnspLab.Constants;
    const manager = lab.EnspLab.windowManager;
    const before = lab.state.project.id;
    const element = lab.document.createElement('div');
    element.dataset.endpointWindow = 'n2';
    element.style.left = '203px';
    element.style.top = '175px';
    manager.trackWindow(element);
    lab.saveUiState();
    const layout = JSON.parse(lab.localStorage.getItem(UI_STATE_KEY));
    assert.equal(layout.openWindows.length, 1);
    const restored = [];
    const observer = lab.EnspLab.UI.Windows.createWindowManager({
      getProjectId: () => lab.state.project.id,
      getNode: id => lab.getNode(id),
      openEndpointWindow: id => restored.push(`endpoint:${id}`),
      openNetworkDeviceWindow: id => restored.push(`vrp:${id}`)
    });
    observer.restoreOpenWindows(layout.openWindows);
    assert.deepEqual(restored, ['endpoint:n2']);
    lab.loadTemplate('lab-static');
    lab.saveProject();
    lab.clock.tick(800);
    assert.notEqual(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).project.id, before);
    assert.equal(lab.getNode('n2').type, 'router');
    observer.restoreOpenWindows(layout.openWindows);
    lab.loadTemplate('campus');
    observer.restoreOpenWindows(layout.openWindows);
    assert.deepEqual(restored, ['endpoint:n2'], '同编号异类型、同编号同类型均不得跨项目串窗');
    observer.restoreOpenWindows([{ kind: 'endpoint', id: 'n1' }, { kind: 'vrp', id: 'n2' },
      { kind: 'unknown', id: 'n3' }, { kind: 'vrp', id: 'n3' }, { kind: 'vrp', id: 'n3' }]);
    assert.deepEqual(restored, ['endpoint:n2', 'endpoint:n1', 'vrp:n3']);
  }
});

test('QA17 | CLI 启用原有 OSPF 进程应只记一次编辑，撤销分支与刷新结果跟随实际转发', () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    const [source, dest, router] = lab.startLab('lab-ospf');
    const probe = context => context.runPing(source.id, dest.id).result;
    assert.equal(probe(lab), 'Success');
    lab.toggleProtocol(router, 'OSPF');
    assert.ok(lab.saveProjectCopy().ok);
    const run = consoleFor(lab, router, popup);
    assert.ok(run('sys').ok && run('sysname BRANCH').ok);
    lab.undoTopology();
    lab.clock.tick(800);
    assert.equal(probe(lab), 'Failed');
    assert.equal(lab.state.redoHistory.length, 1);
    lab.storageStats.reset();
    const { editRev, networkRev } = lab.EnspLab.appStore.revisions;
    const history = lab.state.history.length;
    const result = run('ospf 1');
    assert.equal(probe(lab), 'Success');
    assert.deepEqual([result.ok, result.mutated, result.effect], [true, true, 'project']);
    assert.equal(lab.state.redoHistory.length, 0);
    assert.equal(run('ospf 1').mutated, false, '重复进入不新增历史');
    assert.equal(lab.state.history.length, history + 1);
    assert.equal(lab.EnspLab.appStore.revisions.editRev, editRev + 1);
    assert.equal(lab.EnspLab.appStore.revisions.networkRev, networkRev + 1);
    lab.redoTopology();
    assert.equal(probe(lab), 'Success');
    lab.clock.tick(800);
    assert.equal(lab.storageStats.byKey[lab.EnspLab.Constants.STORAGE_KEY], 1);
    const restored = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
    restored.startSimulation();
    assert.equal(probe(restored), 'Success');
    lab.undoTopology();
    assert.equal(probe(lab), 'Failed');
    lab.redoTopology();
    assert.equal(probe(lab), 'Success');
  }
});

test('QA18 | 只拒绝 ICMP 超时消息：终点和 Ping 仍成功，中间跳在断路及恢复后仍不应答', () => {
  for (const cloud of modes) for (const type of ['time-exceeded', '11']) {
    const lab = createLab({ cloud });
    const [a, left, right, b] = lab.startLab('lab-static');
    const diagnose = () => lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(), a.id, b.id);
    const hops = trace => Array.from(trace.hops, hop => hop.timeout ? '*' : hop.ip);
    const visible = ['192.168.1.1', '10.0.0.2', '192.168.2.10'];
    assert.deepEqual(hops(diagnose()), visible);
    lab.cli(left, 'sys', 'acl 3001', `rule 5 deny icmp source 10.0.0.2 0 icmp-type ${type}`,
      'quit', 'int g0/0/0', 'traffic-filter outbound acl 3001');
    const matches = () => left.acls['3001'].rules[0].matches;
    const trace = diagnose();
    assert.equal(matches(), 0, '只读诊断不能计数');
    assert.equal(trace.result, 'Success');
    assert.deepEqual(hops(trace), [visible[0], '*', visible[2]]);
    assert.match(trace.hops[1].reason, /ACL 3001/);
    assert.equal(lab.runPing(a.id, b.id).result, 'Success');
    assert.equal(matches(), 0);
    for (let i = 0; i < 4; i++) {
      lab.cli(right, 'sys', 'int g0/0/1', 'shutdown');
      const down = diagnose();
      assert.equal(down.result, 'Failed');
      assert.equal(down.hops[1].timeout, true);
      assert.match(down.hops[1].reason, /ACL 3001/);
      lab.cli(right, 'undo shutdown');
      const restored = lab.runTracert(a.id, b.id);
      assert.equal(restored.result, 'Success');
      assert.deepEqual(hops(restored), [visible[0], '*', visible[2]]);
      assert.match(lab.formatPcTracert(restored, b), /2\s+\*\s+\*\s+\*.*ACL 3001/);
      assert.match(lab.formatVrpTracert(restored, b), /2\s+\*\s+\*\s+\*.*ACL 3001/);
      assert.equal(matches(), i + 1, '一次实际探测只应用一次该跳命中');
    }
    lab.cli(left, 'sys', 'int g0/0/0', 'undo traffic-filter outbound');
    assert.deepEqual(hops(diagnose()), visible);
  }
});

test('QA18 | 多跳独立验证：第一跳不响应时仍可看后续两跳，拒绝终点回显时不伪造到达', () => {
  const lab = createLab();
  const [a, left, , b] = lab.startLab('lab-static');
  lab.cli(left, 'sys', 'acl 3002', 'rule 5 deny icmp source 192.168.1.1 0 icmp-type time-exceeded',
    'quit', 'int g0/0/0', 'traffic-filter outbound acl 3002');
  const probe = () => lab.runTracert(a.id, b.id);
  const visible = trace => Array.from(trace.hops, hop => hop.timeout ? '*' : hop.ip);
  const first = probe();
  assert.equal(first.result, 'Success');
  assert.deepEqual(visible(first), ['*', '10.0.0.2', '192.168.2.10']);
  lab.cli(left, 'sys', 'acl 3002', 'rule 10 deny icmp source 192.168.2.10 0 icmp-type echo-reply');
  const blocked = probe();
  assert.equal(blocked.result, 'Failed');
  assert.deepEqual(visible(blocked), ['*', '10.0.0.2', '*']);
  assert.match(blocked.hops.at(-1).reason, /ACL 3002/);
});

test('QA19 | 文本中的 undo rule 与 CLI 顺序一致，撤销放行后拒绝生效，再修改同序号不会被旧命令覆盖', async () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    const [allowed, blocked, , router, server] = lab.startLab('lab-acl');
    const connectivity = () => [allowed, blocked].map(source => lab.runPing(source.id, server.id).result);
    const raw = lab.buildConfig(router).replace('acl number 3000', '$&\n rule 1 permit ip\n undo rule 1\n ! keep');
    lab.applyVrpConfig(router, raw);
    assert.equal(lab.buildConfig(router), raw);
    assert.deepEqual(connectivity(), ['Success', 'Failed']);
    const run = consoleFor(lab, router, popup);
    assert.ok(run('sys').ok && run('acl number 3000').ok);
    for (const [cmd, expected] of [['rule 1 permit ip', 'Success'], ['undo rule 1', 'Failed']]) {
      assert.ok(run(cmd).ok);
      for (let round = 0; round < 3; round++) {
        const text = await readDeviceZip(lab, router);
        assert.match(text, /! keep/);
        assert.deepEqual(connectivity(), ['Success', expected]);
      }
    }
    lab.applyVrpConfig(router, raw.replace('undo rule 1', 'undo rule 1 extra'));
    assert.equal(router.acls['3000'].rules[0].seq, 1, '拒绝含多余参数的撤销');
  }
});

test('QA19 | 解绑或整表撤销后重新绑定不会被旧 undo 抵消，不会复活旧 ACL 规则', async () => {
  for (const cloud of modes) for (const full of modes) {
    const lab = createLab({ cloud });
    const [allowed, blocked, , router, server] = lab.startLab('lab-acl');
    const config = lab.buildConfig(router);
    const raw = full ? config.replace(/return$/, 'undo acl number 3000\n#\nreturn')
      : config.replace('traffic-filter outbound acl 3000', '$&\n undo traffic-filter outbound');
    lab.applyVrpConfig(router, raw);
    const ping = source => lab.runPing(source.id, server.id).result;
    assert.equal(router.interfaces[1].trafficFilters.outbound, undefined);
    assert.equal(Boolean(router.acls['3000']), !full);
    assert.equal(ping(blocked), 'Success');
    if (full) lab.cli(router, 'sys', 'acl 3000', 'rule 8 deny ip source 192.168.10.10 0', 'quit');
    lab.cli(router, 'sys', 'int g0/0/1', 'traffic-filter outbound acl 3000');
    for (let round = 0; round < 3; round++) {
      await readDeviceZip(lab, router);
      assert.equal(router.interfaces[1].trafficFilters.outbound, '3000');
      assert.deepEqual(Array.from(router.acls['3000'].rules, rule => rule.seq), full ? [8] : [5, 10]);
      assert.deepEqual([ping(allowed), ping(blocked)], full ? ['Failed', 'Success'] : ['Success', 'Failed']);
    }
  }
});

test('QA20 | 属性栏多次重绘后，任意外部窗口的接口按钮都不能积累绑定或改动选中设备', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [pc, left, right, dest] = lab.startLab('lab-static');
    const foreign = lab.document.createElement('button');
    foreign.dataset.port = '0';
    const query = lab.document.querySelectorAll;
    lab.document.querySelectorAll = selector => selector === '[data-port]' ? [foreign] : query(selector);
    for (let i = 0; i < 16; i++) lab.handleNodeClick(i % 2 ? pc.id : right.id);
    const history = lab.state.history.length;
    const count = foreign.listenerCount('click');
    foreign.click();
    assert.deepEqual([count, lab.state.history.length - history], [0, 0]);
    assert.deepEqual([pc, left, right].map(node => node.interfaces[0].status), ['up', 'up', 'up']);
    assert.equal(lab.runPing(pc.id, dest.id).result, 'Success');
  }
});
