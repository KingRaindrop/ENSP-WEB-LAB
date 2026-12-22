import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { cycles, measureConfigCycles, measureReplays, measureRouteSearch, measureVlanReplay, mutations, readDeviceZip } from './cascade-probes.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
const modes = [false, true];

function legacyExperiment(lab) {
  const [pc, router, , dest] = lab.startLab('lab-static');
  lab.runTracert(pc.id, dest.id);
  const data = lab.serialize();
  const oldId = 'Old router';
  const replace = id => id === router.id ? oldId : id;
  data.nodes[1].id = oldId;
  for (const link of data.links) for (const side of ['a', 'b']) link[side] = replace(link[side]);
  data.packets[0].pathIds = data.packets[0].pathIds.map(replace);
  data.packets[0].hops[0].nodeId = oldId;
  const { name, ip, mask } = pc.interfaces[0];
  data.nodes[0].dhcpLease = { serverId: oldId, pool: 'LAN', ifaceName: name, ip, mask, gateway: pc.gateway, dns: '' };
  return data;
}

test('QA11 | 旧 ID 同步迁移链路、路径、逐跳记录与 DHCP，重读和无关撤销不会丢失租约', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const source = legacyExperiment(lab);
    const baseline = JSON.stringify(source);
    lab.hydrate(source);
    assert.equal(JSON.stringify(source) === baseline, true, '不能修改输入对象');
    const id = lab.state.nodes[1].id;
    assert.notEqual(id, 'Old router');
    for (let i = 0; i < 3; i++) {
      const [packet] = lab.state.packets;
      assert.deepEqual([lab.state.links[0].b, packet.pathIds[1], packet.hops[0].nodeId, lab.state.nodes[0].dhcpLease?.serverId], [id, id, id, id]);
      lab.addDevice('pc');
      lab.undoTopology();
      assert.equal(lab.state.nodes[0].interfaces[0].ip, '192.168.1.10');
      assert.equal(lab.state.nodes[0].dhcpLease?.serverId, id);
      lab.hydrate(lab.serialize());
    }
  }
});

test('QA11 | 原生端点必须来自原始设备集合，不能碰巧指向刚迁移的编号或重名设备', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const data = legacyExperiment(lab);
    const before = lab.state.nodes;
    const history = lab.state.history.length;
    for (const kind of ['missing', 'duplicate', 'blank']) {
      const bad = copy(data);
      if (kind === 'missing') bad.links[0].b = 'n5';
      if (kind === 'duplicate') bad.nodes.push({ ...bad.nodes[1], name: 'Other' });
      if (kind === 'blank') { delete bad.nodes[0].id; delete bad.links[0].a; }
      assert.throws(() => lab.hydrate(bad), /重复|引用|端点/, kind);
      assert.equal(lab.state.nodes === before, true);
      assert.equal(lab.state.history.length, history);
    }
  }
});

test('QA11 | 同 ID 多份历史不可按第一份加载或被保存、删除操作合并；其他有效历史可读', async () => {
  const lab = createLab();
  const key = lab.EnspLab.Constants.PROJECTS_KEY;
  lab.saveProject();
  const [first] = lab.savedProjects();
  const raw = JSON.stringify([first, { ...first, name: 'conflict', data: { ...first.data, nodes: [] } }, { ...first, id: 'unique' }]);
  lab.localStorage.setItem(key, raw);
  const id = lab.state.project.id;
  lab.document.getElementById('projectSelect').value = id;
  assert.deepEqual(Array.from(lab.savedProjects(), item => item.id), ['unique']);
  assert.ok(!await lab.requestLoadSelectedProject());
  lab.deleteSelectedProject();
  assert.equal(lab.localStorage.getItem(key) === raw, true);
  lab.addDevice('pc');
  assert.equal(lab.saveProject().ok, false);
  assert.equal(lab.saveProjectCopy().ok, false);
  assert.equal(lab.state.project.id, id);
  assert.equal(lab.localStorage.getItem(key) === raw, true);
});

test('QA11 | 已导入原文的设备复制和右键克隆，导出再读不恢复旧主机名或被清空的地址', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [, router] = lab.startLab('lab-static');
    const raw = lab.buildConfig(router).replace('interface GE0/0/0', 'interface GE0/0/0\n description LAN\n mtu 1500');
    lab.applyVrpConfig(router, raw);
    lab.handleNodeClick(router.id);
    lab.copySelection();
    lab.pasteSelection();
    lab.duplicateDevice(router.id);
    const clones = lab.state.nodes.slice(-2);
    const plan = lab.buildEnspExportPlan({ nodes: clones, links: [] });
    const names = new Set([router.name]);
    for (const [index, clone] of clones.entries()) {
      const config = await lab.readZipEntryText(plan.deviceFiles[index].content, 'vrpcfg.cfg');
      assert.match(config, /mtu 1500/);
      const restored = copy(clone);
      lab.applyVrpConfig(restored, config);
      assert.equal(restored.name, clone.name);
      assert.deepEqual([restored.interfaces[0].ip, restored.interfaces[0].desc], index ? ['', ''] : ['192.168.1.1', 'LAN']);
      names.add(restored.name);
    }
    assert.equal(names.size, 3);
    assert.equal(lab.buildConfig(router), raw);
  }
});

test('QA12 | 鼠标按住时撤销，旧设备、标注和组合预览不得写入恢复后的对象或截断重做', () => {
  for (const kind of ['node', 'annotation', 'group']) {
    const lab = createLab();
    lab.loadTemplate('empty');
    const pc = lab.addDevice('pc', { x: 150, y: 150 });
    lab.addAnnotationAt({ x: 180, y: 210 });
    const note = lab.state.annotations[0];
    lab.addDevice('router', { x: 400, y: 180 });
    if (kind === 'group') lab.selectAllDevices();
    const start = { button: 0, clientX: 150, clientY: 150, stopPropagation() {} };
    const move = { clientX: 233, clientY: 190 };
    if (kind === 'annotation') { lab.startAnnotationDrag(start, note.id); lab.onAnnotationDrag(move); }
    else { lab.startDrag(start, pc.id); lab.onDragMove(move); }
    assert.ok(lab.EnspLab.canvasController.isDragging());
    lab.undoTopology();
    assert.equal(lab.state.redoHistory.length, 1);
    lab.stopDrag();
    lab.stopAnnotationDrag();
    assert.deepEqual([lab.getNode(pc.id).x, lab.getAnnotation(note.id).x, lab.state.redoHistory.length], [150, 180, 1], kind);
    lab.redoTopology();
    assert.equal(lab.state.nodes.length, 2);
    lab.clock.tick(800);
    const saved = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
    assert.deepEqual([saved.nodes.length, saved.nodes[0].x, saved.annotations[0].x], [2, 150, 180]);
  }
});

const subviews = [
  ['acl 3011', 'rule 5 deny ip'], ['ip pool LOST', 'gateway-list 10.0.0.1'],
  ['user-interface vty 0 4', 'authentication-mode aaa'], ['vlan 100', 'mac-vlan mac-address 5445-0011-2233'],
  ['rip 1', 'version 2'], ['ospf 5', 'area 0'], ['interface LoopBack66', 'shutdown']
];

test('QA12 | 两个终端的过期子视图不得重新创建撤销的对象；有效子视图仍可正常修改', () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    for (const [setup, mutation] of subviews) {
      const [, router] = lab.startLab('lab-static');
      lab.handleNodeClick(router.id);
      const session = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: router.id });
      const output = { textContent: '' };
      const run = text => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, lab.getNode(router.id), session, text) : lab.runCommand(text);
      assert.ok(run('sys').ok && run(setup).ok, setup);
      lab.undoTopology();
      const before = lab.EnspLab.lifecycleManager.editProbe();
      const rev = lab.EnspLab.appStore.revisions.editRev;
      assert.ok(run('display current-configuration').ok);
      const result = run(mutation);
      assert.equal(result.ok, false, setup);
      assert.equal(result.mutated, false);
      assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true);
      assert.equal(lab.EnspLab.appStore.revisions.editRev, rev);
      assert.equal(lab.state.redoHistory.length, 1);
      lab.redoTopology();
      assert.ok(run('sys').ok && run(setup).ok && run(mutation).ok, `重进入：${setup}`);
      // area 会进入新建的子视图；退回仍存在的 OSPF 进程，才能作为有效目标对照。
      if (setup === 'ospf 5') assert.ok(run('quit').ok);
      lab.undoTopology();
      assert.ok(run(mutation).ok, `仍存在的对象：${setup}`);
    }
  }
});

test('QA12 | 读取教程记录期间新增设备草稿，取消、放弃、先应用和迟到确认不得串写', async () => {
  for (const choice of ['cancel', 'discard', 'apply-and-save', 'stale']) {
    const lab = createLab();
    const [, router] = lab.startLab('lab-static');
    lab.handleNodeClick(router.id);
    lab.saveProject();
    const draft = lab.document.getElementById('configEditor');
    const text = '<R1>system-view\n[R1]interface GE0/0/0\n[R1-GE0/0/0]ip address 10.77.1.1 24\n[R1-GE0/0/0]quit';
    let release, prompts = 0;
    const file = { name: 'records.txt', arrayBuffer: () => new Promise(resolve => { release = () => resolve(new TextEncoder().encode(text).buffer); }) };
    lab.EnspEnhancements.showProjectSwitchDialog = async () => {
      prompts++;
      if (choice === 'stale') { draft.value = 'sysname NEW_DRAFT'; return 'discard'; }
      return choice;
    };
    const reading = lab.importProject({ target: { files: [file] } });
    draft.value = 'sysname DRAFT_ONLY';
    release();
    await reading;
    const cancelled = ['cancel', 'stale'].includes(choice);
    assert.equal(prompts, 1, choice);
    assert.equal(lab.EnspLab.lifecycleManager.hasUnappliedConfigDraft(), cancelled);
    assert.equal(lab.state.nodes.some(node => node.name === 'R1'), !cancelled);
    if (cancelled) {
      assert.equal(lab.state.selected.id, router.id);
      assert.equal(draft.value, choice === 'stale' ? 'sysname NEW_DRAFT' : 'sysname DRAFT_ONLY');
    }
    assert.equal(lab.savedProjects()[0].data.nodes[1].name === 'DRAFT_ONLY', choice === 'apply-and-save');
  }
});

function campusFault(cloud, fault, inspectDuringFault) {
  const lab = createLab({ cloud });
  const [pc, , sw, core, , , server] = lab.startLab('campus');
  const link = lab.state.links[0];
  const ping = () => lab.runPing(pc.id, server.id).result;
  const rows = () => [lab.arpTable(pc).length, lab.macTable(sw).length, lab.arpTable(core).length, lab.arpTable(server).length];
  const change = broken => {
    if (fault === 'power') return lab.setNodePower(sw, !broken);
    if (fault === 'remove') return broken ? lab.deleteLink(link.id) : lab.addLink(pc.id, sw.id, link);
    if (fault === 'link') link.status = broken ? 'down' : 'up';
    if (fault === 'vlan') sw.interfaces[0].vlan = broken ? '99' : '10';
    if (fault === 'address') lab.applyInterfaceInput(pc, pc.interfaces[0], broken ? '192.168.50.10' : '192.168.10.10', '24');
    lab.commitProjectEdit({ network: true });
  };
  assert.equal(ping(), 'Success');
  const before = rows();
  change(true);
  const during = inspectDuringFault ? rows() : null;
  assert.equal(ping(), 'Failed');
  change(false);
  const after = rows();
  assert.equal(ping(), 'Success');
  const relearned = rows();
  return { before, during, after, relearned };
}

test('QA13 | 断开、删线、换 VLAN、换网段或停机：查表次数不得改变恢复结果，未受影响的邻居保留', () => {
  for (const cloud of modes) for (const fault of ['link', 'remove', 'vlan', 'address', 'power']) {
    const queried = campusFault(cloud, fault, true);
    const untouched = campusFault(cloud, fault, false);
    assert.deepEqual(queried.before, [1, 2, 2, 1]);
    assert.deepEqual(untouched.after, queried.after, `不查看与查看应等价：${fault}`);
    const macCount = fault === 'power' ? 0 : fault === 'address' ? 2 : 1;
    assert.deepEqual(queried.during, [0, macCount, 1, 1], `故障中：${fault}`);
    assert.deepEqual(queried.after, queried.during, `恢复后未发包不能复活旧条目：${fault}`);
    assert.deepEqual(queried.relearned, queried.before, `恢复后应能重新学习：${fault}`);
  }
});

test('QA13 | 查表只过滤不删除；无关编辑、只读评估、重复查询不改表项、历史、修订或存档', () => {
  const lab = createLab();
  const [pc, , sw, , , , server] = lab.startLab('campus');
  lab.runPing(pc.id, server.id);
  const snapshot = lab.currentComputeSnapshot();
  const mac = snapshot.learnedTables.get(sw).mac;
  assert.equal(mac.size, 2);
  const future = { ...snapshot, seconds: snapshot.seconds + 300 };
  assert.equal(lab.EnspLab.Engine.L2.macTable(future, sw).length, 0);
  assert.equal(mac.size, 2, '只读试算未来时间不应清空当前学习表');
  lab.addDevice('pc');
  lab.clock.tick(800);
  const rev = { ...lab.EnspLab.appStore.revisions };
  const history = lab.state.history.length;
  lab.storageStats.reset();
  for (let i = 0; i < 16; i++) {
    assert.equal(lab.macTable(sw).length, 2);
    assert.equal(lab.arpTable(pc).length, 1);
    assert.equal(lab.EnspLab.Engine.Diagnostics.evaluateFlow(lab.currentComputeSnapshot(), pc.id, server.id).ok, true);
  }
  assert.deepEqual({ ...lab.EnspLab.appStore.revisions }, rev);
  assert.equal(lab.state.history.length, history);
  lab.clock.tick(900);
  assert.equal(lab.storageStats.sets, 0);
});

test('QA14 | 循环增删和只读对照：VLAN、ACL、RIP、静态路由的原文和设备 JSON 都不得逐轮变长', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const kind of Object.keys(mutations)) {
      const samples = await measureConfigCycles(lab, kind, cloud ? '\r\n' : '\n');
      assert.deepEqual(samples.map(item => item.i), cycles);
      assert.deepEqual(samples.map(item => item.extraJson), [0, 0, 0, 0, 0], kind);
      assert.ok(samples.every(item => item.same), kind);
      assert.equal(samples.at(-1).history, kind === 'control' ? 1 : 33);
    }
  }
});

test('QA14 | 旧撤销在接口段前后结果相同：双入口、两终端、反复压缩回读均保留两个 trunk', async () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    for (const order of ['before', 'after']) {
      assert.deepEqual(await measureVlanReplay(lab, order, 3, popup), { initial: false, before: 3, after: 3, missing: 0 }, order);
    }
  }
});

test('QA14 | 清理旧批量撤销不能让其他端口的已删成员、MAC 绑定或无关段复活', async () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  const raw = ['#', 'sysname SW', '#', 'vlan batch 10 20 30', '#', 'vlan 20', ' mac-vlan mac-address 5489-9801-0099', '#',
    'interface GE0/0/1', ' port link-type trunk', ' port trunk allow-pass vlan 10 20 30', ' mtu 1400', '#',
    'interface GE0/0/2', ' port link-type hybrid', ' port hybrid tagged vlan 10 20 30', '#',
    'undo vlan batch 10 20', '#', '! preserved', 'return'].join('\r\n');
  lab.applyVrpConfig(sw, raw);
  assert.deepEqual([...sw.vlans], ['30']);
  assert.equal(lab.buildConfig(sw), raw);
  lab.cli(sw, 'sys', 'vlan batch 10', 'int g0/0/1', 'port trunk allow-pass vlan 10');
  for (let i = 0; i < 3; i++) {
    const text = await readDeviceZip(lab, sw);
    assert.match(text, / mtu 1400\r\n/);
    assert.match(text, /! preserved/);
    assert.deepEqual([...sw.vlans].sort(), ['10', '30']);
    assert.deepEqual([...sw.interfaces[0].trunkAllow], ['1', '10', '30']);
    assert.deepEqual([...sw.interfaces[1].hybridTagged], ['30']);
    assert.equal(sw.macVlans.length, 0);
  }
});

test('QA15 | 逐层汇合的等价路由不能按路径数重复展开，物理可达不等于有路由，单支通路不得误剪', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const depth of cycles) {
      for (const outcome of ['no-route', 'second', 'both']) {
        const result = measureRouteSearch(lab, depth, outcome);
        assert.equal(result.physical, depth + 3);
        assert.equal(result.path.length, outcome === 'no-route' ? 0 : depth + 3);
        if (outcome === 'second') assert.equal(result.path.at(-3), `b${depth - 1}`);
        if (outcome === 'both') assert.equal(result.path.at(-3), `a${depth - 1}`);
        assert.ok(result.lookups < 20 * result.nodes, `层数 ${depth}：${result.lookups} 次查找，${result.nodes} 个节点`);
      }
    }
  }
});

test('QA15 | 回放同一路径只留一个计时器；部分重叠的旧回调不能提前结束新动画', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const measured = measureReplays(lab);
    assert.deepEqual(measured.counts, [1, 1, 1, 1, 1]);
    assert.deepEqual(measured.recent, measured.expected);
    assert.deepEqual(measured.remaining, []);
    assert.equal(measured.pending, 0);
    const history = lab.state.history.length;
    lab.storageStats.reset();
    for (let i = 0; i < 64; i++) lab.flashLinks(['l1', 'l1', 'l2']);
    assert.equal(lab.clock.activeTimeouts(), 1);
    assert.equal(lab.state.history.length, history);
    assert.equal(lab.storageStats.sets, 0);
    lab.loadTemplate('empty');
    lab.clock.tick(2000);
    assert.equal(lab.clock.activeTimeouts(), 0);
  }
});
