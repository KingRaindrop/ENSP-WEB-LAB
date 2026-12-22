import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createLab } from './lab.mjs';

function loadHeadlessCli() {
  const ctx = vm.createContext({
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Date,
    RegExp,
    JSON,
    Error,
    TypeError,
    RangeError,
    parseInt,
    parseFloat,
    isNaN,
    isFinite
  });
  ctx.globalThis = ctx;
  const files = [
    'src/core/constants.js',
    'src/core/utils.js',
    'src/topology/graph.js',
    'src/engine/l2.js',
    'src/engine/policy.js',
    'src/engine/routing.js',
    'src/engine/diagnostics.js',
    'src/services/services.js',
    'src/config/config.js',
    'src/cli/registry.js',
    'src/cli/executor.js'
  ];
  for (const file of files) {
    vm.runInContext(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ctx, { filename: file });
  }
  return ctx.EnspLab;
}

test('M3: EnspLab.Config 与 EnspLab.CLI 可在零 DOM 环境下独立加载并驱动注册表与执行器', () => {
  const api = loadHeadlessCli();
  assert.ok(Array.isArray(api.CLI.COMMAND_REGISTRY) && api.CLI.COMMAND_REGISTRY.length >= 25);
  assert.ok(api.CLI.getCommandsForView('interface').some((entry) => entry.id === 'interface.ip-address' && entry.command === 'ip address'));
  assert.ok(!api.CLI.getCommandsForView('user').some((entry) => entry.id === 'interface.ip-address'));

  const node = {
    id: 'node-1',
    name: 'R1',
    type: 'router',
    model: 'AR2220',
    running: true,
    protocols: api.Constants.defaultProtocols('router'),
    interfaces: [
      api.Utils.ensureInterfaceFields({ name: 'GE0/0/0', status: 'up' }),
      api.Utils.ensureInterfaceFields({ name: 'GE0/0/1', status: 'up' })
    ],
    routes: [],
    vlans: [],
    macVlans: [],
    acls: {},
    ospf: { process: '', routerId: '', areas: [], networks: [] },
    rip: api.Utils.defaultRipState(),
    natAddressGroups: [],
    dhcpPools: [],
    dhcpEnabled: false,
    aaaEnabled: false,
    users: [],
    userInterfaces: [],
    stp: { enabled: false, mode: '', priority: '', root: '' }
  };
  const snap = { nodes: [node], links: [], running: true, seconds: 42, networkRev: 1 };
  const session = api.CLI.createSession({ projectId: 'proj-headless', nodeId: 'node-1', terminalId: 'headless-1' });
  const ctx = { projectId: 'proj-headless', snapshot: snap, requireRunning: true };

  // 用户视图禁止写命令
  const denied = api.CLI.execute(ctx, session, 'sysname X');
  assert.equal(denied.ok, false);
  assert.equal(denied.mutated, false);
  assert.match(denied.error, /system-view/);

  // 正常视图流转、配置写入与查询
  assert.equal(api.CLI.execute(ctx, session, 'sys').nextView.mode, 'system');
  assert.equal(api.CLI.execute(ctx, session, 'int g0/0/0').nextView.iface, 'GE0/0/0');
  const setIp = api.CLI.execute(ctx, session, 'ip add 10.1.1.1 24');
  assert.equal(setIp.ok, true);
  assert.equal(setIp.mutated, true);
  assert.equal(node.interfaces[0].ip, '10.1.1.1');

  const dispThis = api.CLI.execute(ctx, session, 'dis this');
  assert.equal(dispThis.ok, true);
  assert.equal(dispThis.mutated, false);
  assert.match(dispThis.outputs[0].text, /ip address 10\.1\.1\.1 24/);

  // return 直接回到用户视图
  const ret = api.CLI.execute(ctx, session, 'return');
  assert.equal(ret.nextView.mode, 'user');
  assert.equal(ret.nextView.iface, null);
  assert.equal(api.CLI.vrpPrompt(node, session), '<R1>');
});

test('M3: 底部 CLI 与弹窗 VRP Console 对同一命令序列产生完全等价的配置、视图、错误与输出', () => {
  const commands = [
    'sysname ShouldFailInUserView',
    'sys',
    'sysname AR_Unified',
    'int g0/0/0',
    'ip add 192.168.10.1 24',
    'description Uplink_To_Core',
    'ip address 192.168.10.0 24', // 非法接口地址
    'q',
    'acl 3000',
    'rule 5 permit tcp source 192.168.10.0 0.0.0.255 destination any destination-port eq 80',
    'rule 10 deny ip source any destination any',
    'q',
    'nat address-group 2 203.0.113.10 203.0.113.15',
    'int g0/0/1',
    'ip address 203.0.113.1 24',
    'traffic-filter outbound acl 3000',
    'nat outbound 3000 address-group 2',
    'q',
    'ip route-static 172.16.0.0 255.255.0.0 203.0.113.2 preference 80',
    'ospf 1 router-id 1.1.1.1',
    'area 0',
    'network 192.168.10.0 0.0.0.255',
    'q',
    'q',
    'rip 1',
    'version 2',
    'undo summary',
    'network 192.168.10.0',
    'q',
    'dhcp enable',
    'ip pool LAN10',
    'network 192.168.10.0 mask 255.255.255.0',
    'gateway-list 192.168.10.1',
    'dns-list 114.114.114.114',
    'q',
    'display current-configuration',
    'display acl 3000',
    'display nat',
    'display ip routing-table',
    'display nonexistent-thing',
    'undo ip route-static 172.16.0.0 24 203.0.113.2',
    'return'
  ];

  // 入口 A：底部 CLI
  const labA = createLab();
  labA.loadTemplate('empty');
  const rA = labA.addDevice('router', { x: 200, y: 200 }, { name: 'R1' });
  labA.startSimulation();
  labA.state.selected = { kind: 'node', id: rA.id };
  const resultsA = commands.map((cmd) => {
    const res = labA.runCommand(cmd);
    return {
      ok: res.ok,
      mutated: res.mutated,
      error: res.error,
      warning: res.warning,
      nextView: res.nextView,
      prompt: labA.promptText(),
      outputs: res.outputs.map((o) => ({ text: o.text, level: o.level }))
    };
  });

  // 入口 B：弹窗 VRP Console
  const labB = createLab();
  labB.loadTemplate('empty');
  const rB = labB.addDevice('router', { x: 200, y: 200 }, { name: 'R1' });
  labB.startSimulation();
  const winOut = { textContent: '', scrollTop: 0, scrollHeight: 0 };
  const win = { querySelector: () => winOut };
  const popupSession = labB.EnspLab.CLI.createSession({ projectId: labB.state.project.id, nodeId: rB.id, terminalId: 'popup-1' });
  const resultsB = commands.map((cmd) => {
    const res = labB.runVrpWindowCommand(win, rB, popupSession, cmd);
    return {
      ok: res.ok,
      mutated: res.mutated,
      error: res.error,
      warning: res.warning,
      nextView: res.nextView,
      prompt: labB.vrpPrompt(rB, popupSession),
      outputs: res.outputs.map((o) => ({ text: o.text, level: o.level }))
    };
  });

  assert.deepEqual(JSON.parse(JSON.stringify(resultsA)), JSON.parse(JSON.stringify(resultsB)));
  assert.equal(labA.buildConfig(rA), labB.buildConfig(rB));
});

test('M3: 两个终端在同一台设备上交替输入保持独立视图，且共享设备配置', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', { x: 300, y: 200 }, { name: 'SW1' });
  lab.startSimulation();
  lab.state.selected = { kind: 'node', id: sw.id };

  const winOut = { textContent: '', scrollTop: 0, scrollHeight: 0 };
  const win = { querySelector: () => winOut };
  const popupSession = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: sw.id, terminalId: 'popup-sw' });

  // 底部进入 GE0/0/1 接口视图
  lab.runCommand('sys');
  lab.runCommand('int g0/0/1');
  assert.equal(lab.promptText(), '[SW1-GE0/0/1]');

  // 弹窗进入 vlan 20 视图
  lab.runVrpWindowCommand(win, sw, popupSession, 'sys');
  lab.runVrpWindowCommand(win, sw, popupSession, 'vlan 20');
  assert.equal(lab.vrpPrompt(sw, popupSession), '[SW1-vlan20]');
  // 底部视图未被污染
  assert.equal(lab.promptText(), '[SW1-GE0/0/1]');

  // 底部在 GE0/0/1 下写配置
  lab.runCommand('port link-type hybrid');
  lab.runCommand('mac-vlan enable');
  // 弹窗在 vlan 20 下绑定 MAC-VLAN
  const bindRes = lab.runVrpWindowCommand(win, sw, popupSession, 'mac-vlan mac-address 5489-9801-0001');
  assert.equal(bindRes.ok, true);

  // 两端视图仍严格独立，但共享设备配置互相可见
  assert.equal(lab.promptText(), '[SW1-GE0/0/1]');
  assert.equal(lab.vrpPrompt(sw, popupSession), '[SW1-vlan20]');
  const bottomMacVlan = lab.runCommand('display mac-vlan');
  assert.match(bottomMacVlan.outputs[0].text, /5489-9801-0001\s+20/);
  const popupIf = lab.runVrpWindowCommand(win, sw, popupSession, 'display interface GE0/0/1');
  assert.match(popupIf.outputs[0].text, /MAC-VLAN : enabled/);
});

test('M3: 设备删除或项目替换（含同 nodeId 碰撞）后，旧会话被隔离且不能修改新节点', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  lab.startSimulation();
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');
  const origProjectId = lab.state.project.id;
  const origNodeId = r1.id;

  const winOut = { textContent: '', scrollTop: 0, scrollHeight: 0 };
  const win = { querySelector: () => winOut };
  const staleSession = lab.EnspLab.CLI.createSession({ projectId: origProjectId, nodeId: origNodeId, terminalId: 'stale-1' });
  lab.runVrpWindowCommand(win, r1, staleSession, 'sys');
  assert.equal(staleSession.mode, 'system');

  // 场景 A：删除目标设备后，旧会话绝不能修改孤立对象或产生提交
  const revBeforeDelete = lab.EnspLab.appStore.revisions.projectRev;
  lab.deleteNode(origNodeId);
  const revAfterDelete = lab.EnspLab.appStore.revisions.projectRev;
  assert.ok(revAfterDelete > revBeforeDelete);
  const afterDelRes = lab.runVrpWindowCommand(win, r1, staleSession, 'sysname GhostName');
  assert.equal(afterDelRes.ok, false);
  assert.equal(afterDelRes.stale, true);
  assert.equal(afterDelRes.mutated, false);
  assert.equal(r1.name, 'AR_Left');
  assert.equal(lab.EnspLab.appStore.revisions.projectRev, revAfterDelete);

  // 场景 B：切换到全新项目（新项目节点 ID 再次从 node-1 起编号，发生同 ID 碰撞）
  lab.loadTemplate('campus');
  lab.startSimulation();
  const newNodeSameId = lab.getNode(origNodeId);
  assert.ok(newNodeSameId, '新项目应存在同 ID 节点以构造碰撞场景');
  assert.notEqual(lab.state.project.id, origProjectId);
  const newNameBefore = newNodeSameId.name;
  const revAfterSwitch = lab.EnspLab.appStore.revisions.projectRev;

  const hijacked = lab.runVrpWindowCommand(win, r1, staleSession, 'sysname HijackedNewProject');
  assert.equal(hijacked.ok, false);
  assert.equal(hijacked.stale, true);
  assert.equal(hijacked.mutated, false);
  assert.equal(newNodeSameId.name, newNameBefore);
  assert.equal(lab.EnspLab.appStore.revisions.projectRev, revAfterSwitch);
});

test('M3: 配置 parse -> build -> parse 严格幂等、原文未识别行保留、删除字段不复活、只读查询零副作用', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const r = lab.addDevice('router', { x: 200, y: 200 }, { name: 'R_RT' });
  lab.startSimulation();

  const rawText = [
    '#',
    'sysname R_RT',
    'custom-vendor-banner login "KEEP-THIS-UNRECOGNIZED-LINE"',
    '#',
    'interface GE0/0/0',
    ' description KeepMe',
    ' ip address 10.10.1.1 24',
    ' undo shutdown',
    '#',
    'acl number 3000',
    ' rule 5 permit tcp source 10.10.1.0 0.0.0.255 destination any destination-port eq 443',
    '#',
    'ip route-static 10.20.0.0 255.255.0.0 10.10.1.2 preference 70',
    '#',
    'return'
  ].join('\n');

  r.rawConfig = rawText;
  lab.parseConfig(r, rawText);

  // 只读查询不应新增任何接口、地址池、用户接口或历史记录
  lab.state.selected = { kind: 'node', id: r.id };
  const ifaceCountBefore = r.interfaces.length;
  const poolCountBefore = r.dhcpPools.length;
  const uiCountBefore = r.userInterfaces.length;
  const histBefore = lab.state.history.length;
  const fakePoolSession = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: r.id, mode: 'ip-pool' });
  fakePoolSession.pool = 'NON_EXISTENT_POOL';
  const dispPool = lab.EnspLab.CLI.displayThisText(r, fakePoolSession);
  assert.match(dispPool, /ip pool NON_EXISTENT_POOL/);
  const fakeUiSession = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: r.id, mode: 'user-interface' });
  fakeUiSession.userInterface = 'vty 9 9';
  lab.EnspLab.CLI.displayThisText(r, fakeUiSession);
  lab.runCommand('display interface GE0/0/99');
  lab.runCommand('display rip');
  lab.runCommand('display mac-vlan');
  assert.equal(r.interfaces.length, ifaceCountBefore);
  assert.equal(r.dhcpPools.length, poolCountBefore);
  assert.equal(r.userInterfaces.length, uiCountBefore);
  assert.equal(lab.state.history.length, histBefore);

  // 通过 CLI 删除静态路由后，原文未识别行应保留且已删路由不复活
  lab.runCommand('sys');
  lab.runCommand('undo ip route-static 10.20.0.0 16 10.10.1.2');
  const afterUndo = lab.buildConfig(r);
  assert.match(afterUndo, /custom-vendor-banner login "KEEP-THIS-UNRECOGNIZED-LINE"/);
  assert.doesNotMatch(afterUndo, /ip route-static 10\.20\.0\.0/);

  // 结构化 parse -> build -> parse 严格幂等
  delete r.rawConfig;
  const built1 = lab.buildConfig(r);
  lab.parseConfig(r, built1);
  const built2 = lab.buildConfig(r);
  assert.equal(built2, built1);
});
