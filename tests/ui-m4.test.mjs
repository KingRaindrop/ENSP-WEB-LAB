import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab, createMockElement } from './lab.mjs';

function snapshotDom(lab) {
  const devLayer = lab.document.getElementById('deviceLayer');
  const linkLayer = lab.document.getElementById('linkLayer');
  const devices = devLayer.children.map((el) => ({
    id: el.dataset.id,
    className: el.className.replace(/\s+/g, ' ').trim(),
    left: el.style.left,
    top: el.style.top,
    running: el.dataset.running,
    name: el.dataset.name
  }));
  const links = linkLayer.children.map((el) => ({
    tag: el.tagName,
    cls: (el.getAttribute('class') || '').replace(/\s+/g, ' ').trim(),
    x1: el.getAttribute('x1'),
    y1: el.getAttribute('y1'),
    x2: el.getAttribute('x2'),
    y2: el.getAttribute('y2'),
    x: el.getAttribute('x'),
    y: el.getAttribute('y'),
    cx: el.getAttribute('cx'),
    cy: el.getAttribute('cy'),
    text: el.textContent
  }));
  return {
    devices,
    links,
    config: lab.document.getElementById('configEditor').value,
    packets: lab.document.getElementById('packetRows').innerHTML,
    events: lab.document.getElementById('eventLog').innerHTML
  };
}

test('M4: 一次模板加载仅执行一次事务提交、生成一条历史基线、触发一次全量渲染', () => {
  const lab = createLab();
  lab.EnspLab.uiRenderer.resetStats();
  const revBefore = lab.EnspLab.appStore.revisions.projectRev;

  lab.loadTemplate('campus');

  assert.equal(lab.EnspLab.appStore.revisions.projectRev, revBefore + 1);
  assert.equal(lab.state.history.length, 1);
  assert.equal(lab.EnspLab.uiRenderer.stats.fullRenderCount, 1);
  assert.equal(lab.EnspLab.uiRenderer.stats.partialFlushCount, 0);
});

test('M4: manualRaf 模式下多次局部调度在单帧 rAF 内合并，纯选中不重建报文/事件/IP列表', () => {
  const lab = createLab({ manualRaf: true });
  lab.loadTemplate('campus');
  lab.clock.flushRaf();
  lab.EnspLab.uiRenderer.resetStats();
  lab.storageStats.reset();

  const [n0, n1, n2] = lab.state.nodes;
  lab.handleNodeClick(n0.id);
  lab.handleNodeClick(n1.id);
  lab.handleNodeClick(n2.id);

  assert.equal(lab.clock.activeRafs(), 1, '同帧内多次局部调度应合并为单个 rAF');
  assert.equal(lab.EnspLab.uiRenderer.stats.partialFlushCount, 0);

  lab.clock.flushRaf();

  const st = lab.EnspLab.uiRenderer.stats;
  assert.equal(st.partialFlushCount, 1);
  assert.equal(st.fullRenderCount, 0);
  assert.equal(st.domainCounts.packets, 0);
  assert.equal(st.domainCounts.events, 0);
  assert.equal(st.domainCounts.labs, 0);
  assert.equal(st.domainCounts.protocols, 0);
  assert.equal(st.domainCounts.ipList, 0);
  assert.equal(lab.storageStats.sets, 0);
});

test('M4: 连续拖拽使用预览坐标、Esc 取消恢复原位且 0 提交，放手后仅记 1 条历史且不失效路由缓存', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');
  const origX = r1.x;
  const origY = r1.y;
  const el = lab.EnspLab.uiRenderer.getDeviceElement(r1.id);
  assert.ok(el, '设备 DOM 应已注册到渲染器索引');

  const histBefore = lab.state.history.length;
  const projRevBefore = lab.EnspLab.appStore.revisions.projectRev;
  const netRevBefore = lab.EnspLab.appStore.revisions.networkRev;
  lab.EnspLab.uiRenderer.resetStats();

  // 1) 拖拽 20 步后按 Esc 取消
  lab.startDrag({ button: 0, clientX: origX + 10, clientY: origY + 10, currentTarget: el }, r1.id);
  for (let i = 1; i <= 20; i += 1) {
    lab.onDragMove({ clientX: origX + 10 + i * 5, clientY: origY + 10 + i * 3 });
  }
  assert.equal(lab.EnspLab.canvasController.isDragging(), true);
  // 预览阶段不改模型真实坐标，不产生历史与项目提交
  assert.equal(r1.x, origX);
  assert.equal(r1.y, origY);
  assert.equal(el.style.left, `${origX + 100}px`);
  assert.equal(el.style.top, `${origY + 60}px`);
  assert.equal(lab.state.history.length, histBefore);
  assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRevBefore);
  assert.ok(lab.EnspLab.uiRenderer.stats.adjacentLinkUpdates >= 20, '拖拽预览应局部更新相邻连线');

  // Esc 取消恢复原坐标
  lab.handleGlobalHotkeys({ key: 'Escape', target: { tagName: 'DIV' }, preventDefault() {} });
  assert.equal(lab.EnspLab.canvasController.isDragging(), false);
  assert.equal(el.style.left, `${origX}px`);
  assert.equal(el.style.top, `${origY}px`);
  assert.equal(r1.x, origX);
  assert.equal(r1.y, origY);
  assert.equal(lab.state.history.length, histBefore);
  assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRevBefore);

  // 2) 再次拖拽 25 步后放手，仅产生 1 次提交与 1 条历史，且 networkRev 不变
  lab.startDrag({ button: 0, clientX: origX + 10, clientY: origY + 10, currentTarget: el }, r1.id);
  for (let i = 1; i <= 25; i += 1) {
    lab.onDragMove({ clientX: origX + 10 + i * 4, clientY: origY + 10 + i * 2 });
  }
  lab.stopDrag();

  assert.equal(r1.x, origX + 100);
  assert.equal(r1.y, origY + 50);
  assert.equal(lab.state.history.length, histBefore + 1);
  assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRevBefore + 1);
  assert.equal(lab.EnspLab.appStore.revisions.networkRev, netRevBefore, '纯拖动坐标不应失效网络路由缓存');
});

test('M4: 局部刷新结果与强制完整刷新在设备、链路、配置、报文与事件上严格等价', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  const pc1 = lab.state.nodes.find((n) => n.name === 'PC_Left');
  const pc2 = lab.state.nodes.find((n) => n.name === 'PC_Right');
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');

  // 连续执行局部刷新路径：开机、选中、拖动、Ping + 链路闪动
  lab.startSimulation();
  lab.handleNodeClick(r1.id);
  const el = lab.EnspLab.uiRenderer.getDeviceElement(r1.id);
  lab.startDrag({ button: 0, clientX: r1.x, clientY: r1.y, currentTarget: el }, r1.id);
  lab.onDragMove({ clientX: r1.x + 60, clientY: r1.y + 40 });
  lab.stopDrag();
  lab.runPing(pc1.id, pc2.id);

  const afterPartial = snapshotDom(lab);
  lab.renderAll();
  const afterFull = snapshotDom(lab);

  assert.deepEqual(afterPartial, afterFull);
});

test('M4: 运行态局部刷新保留 #configEditor 焦点与未提交草稿文本', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  lab.startSimulation();
  const pc1 = lab.state.nodes.find((n) => n.name === 'PC_Left');
  const pc2 = lab.state.nodes.find((n) => n.name === 'PC_Right');
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');

  lab.handleNodeClick(r1.id);
  const editor = lab.document.getElementById('configEditor');
  editor.focus();
  editor.value = '# user uncommitted draft\nsysname AR_Draft';
  editor.setSelectionRange(10, 18);

  // 触发运行态 Ping 与局部 config 刷新（非强制全量）
  lab.runPing(pc1.id, pc2.id);
  lab.EnspLab.uiRenderer.schedule(['config', 'packets', 'meters'], { immediate: true });

  assert.equal(editor.value, '# user uncommitted draft\nsysname AR_Draft');
  assert.equal(lab.document.activeElement, editor);

  // 切换节点后，应刷新为新设备配置
  lab.handleNodeClick(pc1.id);
  assert.match(editor.value, /sysname PC_Left/);
});

test('M4: 重复开关窗口彻底解绑监听无重复执行，切换项目立即取消旧链路动画与延迟回显回调', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  lab.startSimulation();
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');
  const pc1 = lab.state.nodes.find((n) => n.name === 'PC_Left');
  const pc2 = lab.state.nodes.find((n) => n.name === 'PC_Right');

  // 1) canvasController.attach() 幂等，不重复绑定 document/window 监听
  const docMoveBefore = lab.document.listenerCount('mousemove');
  const docKeyBefore = lab.document.listenerCount('keydown');
  lab.EnspLab.canvasController.attach();
  lab.EnspLab.canvasController.attach();
  assert.equal(lab.document.listenerCount('mousemove'), docMoveBefore);
  assert.equal(lab.document.listenerCount('keydown'), docKeyBefore);

  // 2) 重复打开并关闭同一设备 VRP 窗口 5 次，验证监听器归零且无重复命令执行
  function makeVrpWin() {
    const win = createMockElement('div');
    win.dataset.vrpWindow = r1.id;
    const form = createMockElement('form');
    const input = createMockElement('input');
    const typed = createMockElement('span');
    const prompt = createMockElement('span');
    const out = createMockElement('div');
    const titlebar = createMockElement('div');
    const closeBtn = createMockElement('button');
    form.querySelector = (s) => (s === 'input' ? input : s === '[data-console-typed]' ? typed : (s === '[data-vrp-prompt]' || s === '.console-prompt') ? prompt : null);
    win.querySelector = (s) => {
      if (s === '[data-vrp-form]') return form;
      if (s === '[data-vrp-output]') return out;
      if (s === '.window-titlebar') return titlebar;
      if (s === '[data-close-window]') return closeBtn;
      return null;
    };
    win.querySelectorAll = () => [];
    return { win, form, input, out, closeBtn };
  }

  for (let i = 0; i < 5; i += 1) {
    const { win, form, input, out, closeBtn } = makeVrpWin();
    lab.bindNetworkDeviceWindow(win, r1);
    assert.equal(lab.EnspLab.windowManager.activeWindowCount(), 1);
    input.value = 'display version';
    form.emit('submit');
    const occurrences = (out.textContent.match(/Huawei Versatile Routing Platform Software/g) || []).length;
    assert.equal(occurrences, 1, '每次提交只能执行一次命令');
    closeBtn.emit('click');
    assert.equal(input.listenerCount('keydown'), 0, '关窗后必须解绑 keydown 监听');
    assert.equal(lab.EnspLab.windowManager.activeWindowCount(), 0);
  }

  // 3) 触发闪动链路与 PC 分步 Ping 延迟回显后立即切换项目，推进时钟 5 秒，旧回调不得再执行
  const pcOut = createMockElement('div');
  const pcWin = createMockElement('div');
  pcWin.dataset.endpointWindow = pc1.id;
  lab.EnspLab.windowManager.trackWindow(pcWin, () => {});
  const pkt = lab.runPing(pc1.id, pc2.id);
  lab.playPcPing(pcOut, pkt, pc2, pc2.name, pcWin);
  const outAtSwitch = pcOut.textContent;
  assert.ok(lab.clock.activeTimeouts() > 0, '切换前应存在活跃的链路闪动与回显定时器');

  lab.loadTemplate('empty');
  lab.clock.tick(5000);
  assert.equal(pcOut.textContent, outAtSwitch, '切换项目后旧 PC Ping 延迟回显必须被取消');
});
