import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import {
  NON_EMPTY_TEMPLATES,
  buildDirectPrimaryRipBackupLab,
  buildLegacySparseArchive,
  buildCorruptedPayloads
} from './fixtures.mjs';

function projectSignature(lab) {
  const s = lab.state;
  return {
    projectId: s.project.id,
    projectName: s.project.name,
    running: s.running,
    powered: s.nodes.map((n) => [n.id, n.name, n.running]),
    links: s.links.map((l) => [l.id, l.a, l.b, l.aPort, l.bPort, l.status]),
    annotations: s.annotations.map((a) => [a.id, a.text]),
    historyLen: s.history.length
  };
}

// ================= F01 · 异常导入与原子恢复 =================

test('F01: 截断 JSON、错误字段类型、断悬链路与损坏 ZIP 导入失败后不污染当前项目与存档', async () => {
  const lab = createLab();
  lab.startLab('campus');
  lab.saveProject();
  lab.renderAll();
  lab.clock.flushTimeouts();
  const beforeSig = projectSignature(lab);
  const storageKey = Object.keys(lab.storageStats.byKey).find((k) => lab.localStorage.getItem(k)?.startsWith('{"version":2'));
  assert.ok(storageKey, '应存在自动保存键');
  const beforeRaw = lab.localStorage.getItem(storageKey);
  lab.storageStats.reset();

  const corrupted = buildCorruptedPayloads(lab.serialize());

  // 1) 截断 JSON（明确 .json 扩展名不得降级为文本边列表）
  await lab.importProject({ target: { files: [new File([corrupted.truncatedJsonText], 'broken.json')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);
  assert.match(lab.document.lastToast || '', /导入失败/);

  // 2) 字段类型非法（routes 为对象而非数组）
  await lab.importProject({ target: { files: [new File([corrupted.badRoutesJson], 'bad-routes.json')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);
  assert.doesNotThrow(() => lab.renderAll());

  // 3) protocols 为字符串而非对象
  await lab.importProject({ target: { files: [new File([corrupted.badProtocolsJson], 'bad-proto.json')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);

  // 4) 链路端点指向不存在的节点
  await lab.importProject({ target: { files: [new File([corrupted.danglingLinkJson], 'dangling.json')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);

  // 5) 损坏 XML（.xml / .topo 不得降级为文本拓扑）
  await lab.importProject({ target: { files: [new File([corrupted.badXmlText], 'broken.topo')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);

  // 6) 损坏 ZIP
  await lab.importProject({ target: { files: [new File([corrupted.badZipBytes], 'broken.zip')] } });
  assert.deepEqual(projectSignature(lab), beforeSig);

  // 推进防抖计时后，不应写入错误存档，原存储内容保持不变
  lab.clock.tick(1500);
  assert.equal(lab.localStorage.getItem(storageKey), beforeRaw);
});

test('F01: 异步导入竞争（先开始加载 A，中途切至 B，A 晚到后不得覆盖 B）', async () => {
  const lab = createLab();
  lab.startLab('campus');
  const snapshotA = lab.serialize();
  snapshotA.project.name = 'ProjectA.lab';
  snapshotA.project.id = 'project-a';

  let releaseFileA;
  const slowFileA = {
    name: 'slow-a.json',
    arrayBuffer: () => new Promise((resolve) => {
      releaseFileA = () => resolve(new TextEncoder().encode(JSON.stringify(snapshotA)).buffer);
    })
  };

  const pendingImport = lab.importProject({ target: { files: [slowFileA] } });
  // 用户中途切到模板 B
  lab.loadTemplate('lab-static');
  const idB = lab.state.project.id;
  const nameB = lab.state.project.name;
  const countB = lab.state.nodes.length;

  // 慢文件 A 返回
  releaseFileA();
  await pendingImport;

  assert.equal(lab.state.project.id, idB);
  assert.equal(lab.state.project.name, nameB);
  assert.equal(lab.state.nodes.length, countB);
});

test('F01: 启动时本地存档损坏应保留原始数据，不被默认 campus 模板自动覆盖', () => {
  const probe = createLab();
  probe.saveProject();
  const storageKey = Object.keys(probe.storageStats.byKey).find((k) => {
    const v = probe.localStorage.getItem(k);
    return v && v.startsWith('{"version":2');
  });
  assert.ok(storageKey);

  const corruptRaw = '{"version":2,"project":{"name":"user-work"},"nodes":[';
  const lab = createLab({ initialStorage: { [storageKey]: corruptRaw } });
  // 回退默认模板仍可正常显示
  assert.ok(lab.state.nodes.length > 0);
  // 推进自动保存定时后，原始损坏存档仍未被默认模板覆盖
  lab.clock.tick(2000);
  assert.equal(lab.localStorage.getItem(storageKey), corruptRaw);
  assert.equal(lab.state.corruptedSavedRaw, corruptRaw);
});

test('F01: 合法旧版稀疏 ID 存档、通用 JSON 拓扑、空项目与全模板往返仍正常，且 serialize 不泄露实时引用', () => {
  const lab = createLab();
  const legacy = buildLegacySparseArchive();
  lab.hydrate(legacy);
  assert.equal(lab.state.project.name, 'LegacySparse.lab');
  assert.equal(lab.state.nodes[0].type, 'client');
  assert.equal(lab.state.nodes[0].id, 'n12');
  assert.equal(lab.state.links.length, 1);

  // serialize() 不返回实时引用
  const snap = lab.serialize();
  lab.state.nodes[0].name = 'MutatedLive';
  assert.equal(snap.nodes[0].name, 'ClientLegacy');
  snap.nodes[0].name = 'MutatedSnap';
  assert.equal(lab.state.nodes[0].name, 'MutatedLive');

  // 通用 JSON 拓扑导入仍正常
  const genericJson = JSON.stringify({
    name: 'GenericTopo',
    devices: [
      { id: 'r1', name: 'R1', type: 'router', ip: '10.0.0.1/24' },
      { id: 'p1', name: 'PC1', type: 'pc', ip: '10.0.0.2/24' }
    ],
    links: [{ source: 'r1', target: 'p1' }]
  });
  const parsed = lab.parseImportedTopology(genericJson, 'generic.json');
  assert.equal(parsed.mode, 'topology');
  lab.applyImportedTopology(parsed, 'generic.json');
  assert.equal(lab.state.nodes.length, 2);
  assert.equal(lab.state.links.length, 1);

  // 合法空项目
  lab.loadTemplate('empty');
  const emptySnap = lab.serialize();
  lab.hydrate(emptySnap);
  assert.equal(lab.state.nodes.length, 0);

  // 7 个非空模板 JSON 往返
  for (const name of NON_EMPTY_TEMPLATES) {
    lab.loadTemplate(name);
    const s = lab.serialize();
    lab.hydrate(s);
    assert.equal(lab.state.nodes.length, s.nodes.length, `模板 ${name} 节点数一致`);
    assert.equal(lab.state.links.length, s.links.length, `模板 ${name} 链路数一致`);
  }
});

// ================= F02 · 删除主链路后静态路由与 RIP 备路切换 =================

test('F02: 直连主路 Up → Down → 删除 → 重接，正反向下一跳与路径切换均正确', () => {
  const lab = createLab();
  const { pc1, ar1, ar2, ar3, pc2, mainLink } = buildDirectPrimaryRipBackupLab(lab);

  // 1) Up：主路直达
  assert.deepEqual([...lab.bestRouteNextHops(ar1, '192.168.2.10')], ['10.0.0.2']);
  assert.deepEqual([...lab.bestRouteNextHops(ar2, '192.168.1.10')], ['10.0.0.1']);
  let fwd = lab.runPing(pc1.id, pc2.id);
  let rev = lab.runPing(pc2.id, pc1.id);
  assert.equal(fwd.result, 'Success');
  assert.equal(rev.result, 'Success');
  assert.equal(fwd.pathIds.includes(ar3.id), false);
  assert.equal(rev.pathIds.includes(ar3.id), false);

  // 2) Down：切换至 RIP 备路（经 AR3）
  mainLink.status = 'down';
  assert.deepEqual([...lab.bestRouteNextHops(ar1, '192.168.2.10')], ['10.0.1.2']);
  assert.deepEqual([...lab.bestRouteNextHops(ar2, '192.168.1.10')], ['10.0.2.2']);
  fwd = lab.runPing(pc1.id, pc2.id);
  rev = lab.runPing(pc2.id, pc1.id);
  assert.equal(fwd.result, 'Success');
  assert.equal(rev.result, 'Success');
  assert.equal(fwd.pathIds.includes(ar3.id), true);
  assert.equal(rev.pathIds.includes(ar3.id), true);

  // 3) 删除主链路：失效静态路由必须被排除，继续走 RIP 备路
  lab.deleteLink(mainLink.id);
  assert.deepEqual([...lab.bestRouteNextHops(ar1, '192.168.2.10')], ['10.0.1.2']);
  assert.deepEqual([...lab.bestRouteNextHops(ar2, '192.168.1.10')], ['10.0.2.2']);
  fwd = lab.runPing(pc1.id, pc2.id);
  rev = lab.runPing(pc2.id, pc1.id);
  assert.equal(fwd.result, 'Success');
  assert.equal(rev.result, 'Success');
  assert.equal(fwd.pathIds.includes(ar3.id), true);
  assert.equal(rev.pathIds.includes(ar3.id), true);

  // 4) 重接主链路：静态路由（Pre 60）恢复胜出 RIP（Pre 100），切回主路
  const rewired = lab.addLink(ar1.id, ar2.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  assert.ok(rewired);
  assert.deepEqual([...lab.bestRouteNextHops(ar1, '192.168.2.10')], ['10.0.0.2']);
  assert.deepEqual([...lab.bestRouteNextHops(ar2, '192.168.1.10')], ['10.0.0.1']);
  fwd = lab.runPing(pc1.id, pc2.id);
  rev = lab.runPing(pc2.id, pc1.id);
  assert.equal(fwd.result, 'Success');
  assert.equal(rev.result, 'Success');
  assert.equal(fwd.pathIds.includes(ar3.id), false);
  assert.equal(rev.pathIds.includes(ar3.id), false);
});

test('F02: 直接删除 Up 主路、无备路报错以及孤立单机教学展示保持兼容', () => {
  // 直接删除 Up 主路（不先经过 Down）
  const lab = createLab();
  const { pc1, ar1, ar3, pc2, mainLink, links } = buildDirectPrimaryRipBackupLab(lab);
  lab.deleteLink(mainLink.id);
  const viaBackup = lab.runPing(pc1.id, pc2.id);
  assert.equal(viaBackup.result, 'Success');
  assert.equal(viaBackup.pathIds.includes(ar3.id), true);

  // 删掉备路后无可用路由，给出合理失败原因
  lab.deleteLink(links.lBackup1.id);
  const failed = lab.runPing(pc1.id, pc2.id);
  assert.equal(failed.result, 'Failed');
  assert.ok(failed.reason.length > 0);

  // 孤立单机教学路由器保留配置态候选展示
  const soloLab = createLab();
  soloLab.loadTemplate('empty');
  const r = soloLab.addDevice('router', null, { running: true });
  soloLab.cli(r, 'sys', 'int g0/0/0', 'ip address 10.0.0.1 24', 'quit', 'ip route-static 192.0.2.0 24 10.0.0.2');
  assert.deepEqual([...soloLab.bestRouteNextHops(r, '192.0.2.5')], ['10.0.0.2']);
  assert.deepEqual([...soloLab.bestRouteNextHops(r, '192.0.2.5', null, { forwarding: true })], []);
});

// ================= F03 · 撤销/重做保留设备运行状态 =================

test('F03: 撤销与重做保留在线设备运行态、混合开关机状态及删除后恢复的电源状态', () => {
  const lab = createLab();
  lab.startLab('lab-static');
  assert.equal(lab.state.nodes.length, 4);
  assert.equal(lab.state.nodes.filter((n) => n.running).length, 4);
  const intervalsBefore = lab.clock.activeIntervals();

  // 新增设备（5 台运行）→ 撤销（回 4 台仍运行）→ 重做（回 5 台仍运行）
  const added = lab.addDevice('pc');
  assert.equal(lab.state.nodes.length, 5);
  assert.equal(lab.state.nodes.filter((n) => n.running).length, 5);
  lab.undoTopology();
  assert.equal(lab.state.nodes.length, 4);
  assert.equal(lab.state.running, true);
  assert.equal(lab.state.nodes.filter((n) => n.running).length, 4);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Running');
  lab.redoTopology();
  assert.equal(lab.state.nodes.length, 5);
  assert.equal(lab.state.running, true);
  assert.equal(lab.state.nodes.filter((n) => n.running).length, 5);
  assert.equal(lab.clock.activeIntervals(), intervalsBefore, '撤销重做不应产生重复计时器');

  // 混合开关机状态：关停两台设备后改名再撤销，各自电源状态保持不变
  lab.setNodePower(lab.state.nodes[0], false);
  lab.setNodePower(lab.state.nodes[1], false);
  const powerSnapshot = new Map(lab.state.nodes.map((n) => [n.id, n.running]));
  const targetId = lab.state.nodes[2].id;
  const oldName = lab.state.nodes[2].name;
  lab.state.nodes[2].name = 'Edited_Node';
  lab.commitProjectEdit({ network: false });
  lab.undoTopology();
  assert.equal(lab.getNode(targetId).name, oldName);
  for (const n of lab.state.nodes) {
    assert.equal(n.running, powerSnapshot.get(n.id), `设备 ${n.id} 电源状态应保留`);
  }

  // 删除一台运行设备后撤销，应恢复其删前运行状态
  const delNode = lab.state.nodes.find((n) => n.running);
  lab.deleteNode(delNode.id);
  assert.equal(lab.getNode(delNode.id), undefined);
  lab.undoTopology();
  assert.equal(lab.getNode(delNode.id)?.running, true);

  // 正常打开历史项目（非撤销）仍然默认暂停
  const snap = lab.serialize();
  lab.hydrate(snap);
  assert.equal(lab.state.running, false);
  assert.equal(lab.state.nodes.every((n) => !n.running), true);

  // 恢复异常时不移动历史游标且清理 historyRestoring 标志
  lab.addDevice('pc');
  const histLen = lab.state.history.length;
  lab.state.history[histLen - 2] = '{corrupted-json';
  lab.undoTopology();
  assert.equal(lab.state.history.length, histLen, '撤销异常不应弹出历史游标');
  assert.equal(lab.state.redoHistory.length, 0);
  assert.equal(lab.state.historyRestoring, false, 'historyRestoring 必须在 finally 中重置');
});

// ================= F04 · 项目历史隔离、模板批量基线与噪声过滤 =================

test('F04: 切换模板/项目隔离撤销栈、模板加载仅记 1 条基线且选择/时钟/保存不产生垃圾历史', () => {
  const lab = createLab();
  lab.startLab('lab-static');
  assert.equal(lab.state.history.length, 1, '加载模板应只产生 1 条完整基线');
  assert.equal(lab.state.redoHistory.length, 0);
  const idA = lab.state.project.id;

  lab.addDevice('pc');
  assert.equal(lab.state.history.length, 2);
  lab.undoTopology();
  assert.equal(lab.state.redoHistory.length, 1);

  // 纯 UI 选中、仿真走时、Ping、自动保存不得写入编辑历史或清空 redo 栈
  const firstId = lab.state.nodes[0].id;
  lab.handleNodeClick(firstId);
  lab.clock.tick(3000);
  lab.runPing(lab.state.nodes[0].id, lab.state.nodes[3].id);
  lab.saveProject();
  lab.renderAll();
  assert.equal(lab.state.history.length, 1);
  assert.equal(lab.state.redoHistory.length, 1, '查询/保存/点击不得清空重做栈');

  // 加载新模板 campus：新基线 1 条，撤销无法退回旧项目
  lab.loadTemplate('campus');
  const idB = lab.state.project.id;
  assert.notEqual(idB, idA);
  assert.equal(lab.state.history.length, 1, 'campus 模板加载应只有 1 条完整基线');
  assert.equal(lab.state.redoHistory.length, 0);
  lab.undoTopology();
  assert.equal(lab.state.project.id, idB, '跨项目撤销不得退回上一项目');
  assert.equal(lab.state.nodes.length, 7);

  // 另存为新项目重置历史基线
  lab.addDevice('pc');
  assert.equal(lab.state.history.length, 2);
  lab.document.getElementById('projectNameInput').value = 'CopyProject.lab';
  lab.saveProjectCopy();
  assert.equal(lab.state.history.length, 1);
  assert.equal(lab.state.redoHistory.length, 0);

  // 历史上限 80 独立于历史项目上限 24
  lab.loadTemplate('empty');
  const r = lab.addDevice('router');
  for (let i = 1; i <= 90; i += 1) {
    r.name = `AR_${i}`;
    lab.commitProjectEdit({ network: false });
  }
  assert.equal(lab.state.history.length, 80);
});

// ================= F05 · 删除最后一台运行设备同步全局运行态 =================

test('F05: 单删、批删与空模板切换均从剩余设备同步全局运行态和计时器', async () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const pc = lab.addDevice('pc');
  lab.startSimulation();
  assert.equal(lab.state.running, true);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Running');

  // 删除唯一运行设备 → 全局变为 Stopped，计时器停止，新增设备默认关机
  lab.deleteNode(pc.id);
  assert.equal(lab.state.running, false);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Stopped');
  const sec = lab.state.seconds;
  lab.clock.tick(3000);
  assert.equal(lab.state.seconds, sec, '停止后仿真时钟不应继续增长');
  const r = lab.addDevice('router');
  assert.equal(r.running, false, '已停机状态下新增设备不应误启动');

  // 混合电源：1 运行 + 1 停机，删掉运行的那台 → 全局 Stopped
  const p2 = lab.addDevice('pc');
  lab.setNodePower(r, true);
  assert.equal(lab.state.running, true);
  lab.deleteNode(r.id);
  assert.equal(lab.state.running, false);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Stopped');
  assert.equal(p2.running, false);

  // 批量删除所有运行设备 → 全局 Stopped
  lab.window.EnspEnhancements.confirmBatchDelete = async () => true;
  lab.setNodePower(p2, true);
  const p3 = lab.addDevice('pc', null, { running: true });
  lab.state.multiSelected = [p2.id, p3.id];
  await lab.bulkDelete();
  assert.equal(lab.state.nodes.length, 0);
  assert.equal(lab.state.running, false);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Stopped');

  // 运行中加载空模板 → 全局 Stopped
  const p4 = lab.addDevice('pc');
  lab.startSimulation();
  assert.equal(lab.state.running, true);
  lab.loadTemplate('empty');
  assert.equal(lab.state.running, false);
  assert.equal(lab.document.getElementById('stateBadge').textContent, 'Stopped');
});

// ================= F06 · 补全、提交与历史方向键冲突 =================

test('F06: 底部 CLI 与弹窗 VRP Console 补全不重开、空输入 Tab 不回填旧值且方向键优先级一致', () => {
  const lab = createLab();
  lab.startLab('lab-static');
  const r1 = lab.state.nodes.find((n) => n.type === 'router');
  lab.handleNodeClick(r1.id);

  // --- 1) 底部 CLI ---
  const cliInput = lab.document.getElementById('cliInput');
  const getBox = (input) => input.parentElement.children.find((c) => c.className === 'cli-suggestions');

  // 先提交一条历史命令
  cliInput.value = 'display version';
  lab.submitCli({ preventDefault() {} });
  assert.equal(cliInput.value, '');

  // 输入 dis → 候选框打开 → Tab 选中后立即关闭，不再重开
  cliInput.value = 'dis';
  cliInput.emit('input');
  const box = getBox(cliInput);
  assert.ok(box, '底部 CLI 应生成候选框');
  assert.equal(box.style.display, 'block');

  // 有候选时按 ArrowUp 应选择候选而非翻出历史命令
  cliInput.emit('keydown', { key: 'ArrowUp' });
  assert.equal(cliInput.value, 'dis', '有候选时方向键不应先改写为历史命令');

  // Tab 补全后隐藏候选框且不触发递归重开
  cliInput.emit('keydown', { key: 'Tab' });
  assert.notEqual(cliInput.value, 'dis');
  assert.equal(box.style.display, 'none', 'Tab 补全后候选框必须保持隐藏');

  // 提交命令后空输入按 Tab 不应回填旧候选
  lab.submitCli({ preventDefault() {} });
  assert.equal(cliInput.value, '');
  cliInput.emit('keydown', { key: 'Tab' });
  assert.equal(cliInput.value, '', '空输入按 Tab 不应回填旧候选');

  // 无候选时按 ArrowUp 正常遍历命令历史
  cliInput.emit('keydown', { key: 'ArrowUp' });
  assert.ok(cliInput.value.length > 0, '无候选时 ArrowUp 应翻出历史命令');

  // IME 组合输入期间（isComposing: true）不得拦截按键
  cliInput.value = 'dis';
  cliInput.emit('input');
  assert.equal(box.style.display, 'block');
  const imeEv = { key: 'Enter', isComposing: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  cliInput.dispatchEvent({ type: 'keydown', ...imeEv });
  assert.equal(cliInput.value, 'dis');

  // --- 2) 弹窗 VRP Console ---
  const win = lab.createMockElement('div');
  const form = lab.createMockElement('form');
  const promptEl = lab.createMockElement('span');
  const typedEl = lab.createMockElement('span');
  const inputEl = lab.createMockElement('input');
  const parentWrap = lab.createMockElement('div');
  parentWrap.appendChild(inputEl);
  const outEl = lab.createMockElement('div');
  const titlebar = lab.createMockElement('div');
  const closeBtn = lab.createMockElement('button');
  form.querySelector = (sel) => sel === '.console-prompt' ? promptEl : sel === '[data-console-typed]' ? typedEl : inputEl;
  win.querySelector = (sel) => {
    if (sel === '[data-vrp-form]') return form;
    if (sel === '[data-vrp-output]') return outEl;
    if (sel === '.window-titlebar') return titlebar;
    if (sel === '[data-close-window]') return closeBtn;
    return null;
  };
  win.querySelectorAll = () => [];
  lab.bindNetworkDeviceWindow(win, r1);

  inputEl.value = 'dis';
  inputEl.emit('input');
  const popBox = getBox(inputEl);
  assert.ok(popBox);
  assert.equal(popBox.style.display, 'block');

  inputEl.emit('keydown', { key: 'Tab' });
  assert.equal(popBox.style.display, 'none', '弹窗 Tab 补全后候选框必须隐藏');
  assert.equal(typedEl.textContent, inputEl.value, '弹窗 Tab 补全后回显区应同步刷新');

  form.emit('submit');
  assert.equal(inputEl.value, '');
  inputEl.emit('keydown', { key: 'Tab' });
  assert.equal(inputEl.value, '', '弹窗提交后空输入 Tab 不应回填旧候选');

  // 关闭窗口后卸载监听并销毁候选框
  closeBtn.emit('click');
  assert.equal(inputEl.listenerCount('keydown'), 0, '关闭窗口应清理 keydown 监听');
});
