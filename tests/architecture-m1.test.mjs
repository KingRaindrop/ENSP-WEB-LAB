import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

test('M1: 纯渲染、选中和窗口缩放触发 0 次项目序列化、0 条编辑历史与 0 次项目写盘', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    lab.startLab('campus');
    lab.clock.flushTimeouts();
    lab.storageStats.reset();

    let serializeCalls = 0;
    const origCreatePersistence = lab.EnspLab.Snapshot.createPersistenceSnapshot;
    const origCreateEdit = lab.EnspLab.Snapshot.createEditSnapshot;
    lab.EnspLab.Snapshot.createPersistenceSnapshot = (...args) => {
      serializeCalls += 1;
      return origCreatePersistence(...args);
    };
    lab.EnspLab.Snapshot.createEditSnapshot = (...args) => {
      serializeCalls += 1;
      return origCreateEdit(...args);
    };

    const histBefore = lab.state.history.length;
    const firstId = lab.state.nodes[0].id;
    const secondId = lab.state.nodes[1].id;
    lab.handleNodeClick(firstId);
    lab.handleNodeClick(secondId);
    lab.clearSelection();
    lab.renderAll();
    lab.window.dispatchEvent('resize');
    lab.clock.tick(2000);

    assert.equal(serializeCalls, 0, `cloud=${cloud} 纯 UI/渲染不得触发项目快照序列化`);
    assert.equal(lab.state.history.length, histBefore, `cloud=${cloud} 纯 UI/渲染不得新增历史`);
    assert.equal(lab.storageStats.sets, 0, `cloud=${cloud} 纯 UI/渲染不得写项目存储`);
  }
});

test('M1: 自动保存按项目 ID 与修订号门控，切换项目后旧防抖定时不得写入新项目', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  lab.clock.flushTimeouts();
  const storageKey = lab.EnspLab.Constants.STORAGE_KEY;

  // 编辑项目 A，此时 650ms 自动保存定时器尚未触发
  const idA = lab.state.project.id;
  lab.addDevice('pc', null, { name: 'Pending_A' });
  // 300ms 后切换到项目 B（但跳过新项目的立即写盘，验证 A 的过期定时器是否被取消/拒绝）
  lab.clock.tick(300);
  lab.loadTemplate('empty');
  const idB = lab.state.project.id;
  assert.notEqual(idA, idB);
  // 推进 400ms（原 A 定时器到期点），再推进 400ms（B 定时器到期点）
  lab.clock.tick(1000);
  const saved = JSON.parse(lab.localStorage.getItem(storageKey));
  assert.equal(saved.project.id, idB, '最终自动保存必须是当前项目 B，而非过期项目 A');
  assert.equal(saved.nodes.length, 0);
});

test('M1: saveProject 二次写盘部分失败（历史成功、自动保存配额满）应准确提示部分保存而不报已全部保存', () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  const { STORAGE_KEY, PROJECTS_KEY } = lab.EnspLab.Constants;
  lab.storageStats.setWriteHook((key) => {
    if (key === STORAGE_KEY) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
  });
  lab.saveProject();
  assert.match(lab.document.lastToast || '', /部分保存/);
  assert.match(lab.document.lastToast || '', /下载/);
  assert.equal(lab.savedProjects().some((p) => p.id === lab.state.project.id), true, '历史列表写入应已保留');
  assert.ok(lab.storageStats.byKey[PROJECTS_KEY] >= 1);
});

test('M1: 拓扑邻接表在链路数组长度不变但端点被原地改写时自动失效', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const r1 = lab.addDevice('router');
  const r2 = lab.addDevice('router');
  const r3 = lab.addDevice('router');
  const link = lab.addLink(r1.id, r2.id);
  assert.equal(lab.linkBetween(r1.id, r2.id)?.id, link.id);
  assert.equal(lab.linkBetween(r1.id, r3.id), null);

  // 数组引用和长度完全不变，仅改写端点 b
  link.b = r3.id;
  assert.equal(lab.linkBetween(r1.id, r2.id), null, '旧端点邻接关系必须立即失效');
  assert.equal(lab.linkBetween(r1.id, r3.id)?.id, link.id, '新端点邻接关系必须立即可查');
});

test('M1: EnspLab.Store 分域状态与 legacyState 单源同步，两套入口均可独立启动', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    assert.ok(lab.EnspLab.appStore);
    const { project, runtime, ui } = lab.EnspLab.appStore.domains;
    assert.strictEqual(lab.state.nodes, project.nodes);
    assert.strictEqual(lab.state.links, project.links);
    assert.strictEqual(lab.state.running, runtime.running);
    assert.strictEqual(lab.state.selected, ui.selected);
    lab.startLab('lab-static');
    assert.equal(runtime.running, true);
    assert.equal(lab.state.running, true);
  }
});
