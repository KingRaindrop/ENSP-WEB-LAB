import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

const STORAGE_KEY = 'ensp-web-lab-autosave-v2';
const PROJECTS_KEY = 'ensp-web-lab-projects-v2';

for (const cloud of [false, true]) {
  const tag = cloud ? 'CF副本' : '根目录';

  test(`A1 [${tag}]: 手动保存 A 后新增设备并等待自动保存，切换模板必须先询问（取消/保存并继续/不保存继续/保存失败拦截）`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const saveRes = lab.saveProject();
    assert.equal(saveRes.ok, true);
    const idA = lab.state.project.id;

    // 1) 新增 1 台路由器并等待 700ms 自动保存，历史项目中的 A 仍为 0 台
    lab.addDevice('router', { x: 200, y: 200 }, { name: 'R_Unsaved' });
    lab.clock.tick(700);
    assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).nodes.length, 1);
    assert.equal(lab.savedProjects().find((p) => p.id === idA).data.nodes.length, 0);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);

    // 2) 选择「取消」：留在项目 A，历史与自动存档均不变
    let dialogCalls = 0;
    lab.window.EnspEnhancements.showProjectSwitchDialog = async () => {
      dialogCalls += 1;
      return 'cancel';
    };
    await lab.document.getElementById('resetBtn').emit('click');
    lab.clock.tick(700);
    assert.equal(dialogCalls, 1);
    assert.equal(lab.state.project.id, idA);
    assert.equal(lab.state.nodes.length, 1);
    assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).project.id, idA);

    // 3) 选择「保存并继续」但写入失败：不得假装已保存，不得切离项目 A
    lab.storageStats.setWriteHook(() => { throw new Error('disk full'); });
    lab.window.EnspEnhancements.showProjectSwitchDialog = async () => 'save';
    await lab.document.getElementById('resetBtn').emit('click');
    assert.equal(lab.state.project.id, idA);
    assert.equal(lab.state.nodes.length, 1);
    lab.storageStats.setWriteHook(null);

    // 4) 选择「保存并继续」且保存成功：历史项目中 A 更新为 1 台，随后切到新模板 B
    await lab.document.getElementById('resetBtn').emit('click');
    lab.clock.tick(700);
    assert.notEqual(lab.state.project.id, idA);
    const savedA = lab.savedProjects().find((p) => p.id === idA);
    assert.equal(savedA.data.nodes.length, 1);
    assert.equal(savedA.data.nodes[0].name, 'R_Unsaved');

    // 5) 撤销回基线与仅查看接口不触发未保存提示；重命名与未应用草稿触发未保存提示
    lab.loadTemplate('lab-static');
    lab.saveProject();
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false);

    // C3 关联：切已有接口不触发未保存
    lab.startSimulation();
    const r = lab.state.nodes.find((n) => n.type === 'router');
    lab.handleNodeClick(r.id);
    lab.runCommand('sys');
    lab.runCommand('int g0/0/0');
    const swRes = lab.runCommand('int g0/0/1');
    assert.equal(swRes.mutated, false);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false);

    // 编辑后撤销回基线 -> clean
    lab.addDevice('pc', { x: 100, y: 100 });
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);
    lab.undoTopology();
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false);

    // 重命名 -> dirty
    const nameInput = lab.document.getElementById('projectNameInput');
    nameInput.value = 'RenamedLab.lab';
    lab.renderInspector();
    lab.document.getElementById('projectNameInput').value = 'RenamedLab.lab';
    lab.document.getElementById('projectNameInput').emit('change', { target: { value: 'RenamedLab.lab' } });
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);
    lab.saveProject();
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false);

    // 未应用配置草稿 -> hasDraft=true，不得声称直接 save 已保存草稿
    const editor = lab.document.getElementById('configEditor');
    editor.value = `${editor.value}\n# uncommitted-draft-line`;
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().hasDraft, true);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);
    lab.window.EnspEnhancements.showProjectSwitchDialog = async () => 'discard';
    const beforeId = lab.state.project.id;
    await lab.document.getElementById('resetBtn').emit('click');
    assert.notEqual(lab.state.project.id, beforeId);
  });

  test(`A2 [${tag}]: 损坏存档在后续新增设备、等待防抖、手动保存与下载后仍持续受保护，仅显式确认且写入成功才解除`, async () => {
    const corruptRaw = '{"version":2,"project":{"name":"broken-student-lab"},"nodes":[';
    const lab = createLab({ cloud, initialStorage: { [STORAGE_KEY]: corruptRaw } });

    // 启动即进入保护态并显示持久横幅
    assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), true);
    assert.equal(lab.state.corruptedSavedRaw, corruptRaw);
    assert.ok(lab.document.getElementById('corruptBackupBanner') || lab.document.body.children.some((c) => c.id === 'corruptBackupBanner'));
    lab.clock.tick(2000);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY), corruptRaw);

    // 后续编辑 + 防抖 700ms，不得覆盖原始损坏存档！
    lab.addDevice('pc', { x: 240, y: 240 }, { name: 'TempPC' });
    lab.clock.tick(1500);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY), corruptRaw, '后续编辑后的自动保存绝对不能覆盖损坏原文');
    assert.equal(lab.state.corruptedSavedRaw, corruptRaw);

    // 手动保存写入历史项目列表，但仍不覆盖 STORAGE_KEY 损坏原文
    const saveRes = lab.saveProject();
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.projectsWritten, true);
    assert.equal(saveRes.autosaveWritten, false);
    assert.equal(saveRes.corruptProtected, true);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY), corruptRaw);
    assert.ok(lab.savedProjects().some((p) => p.id === lab.state.project.id));

    // 下载原始存档导出完全未解析的原字符串，且不自动解除保护
    const downloaded = lab.downloadCorruptBackup();
    assert.equal(downloaded, corruptRaw);
    assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), true);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY), corruptRaw);

    // 显式确认替换时若写盘失败，仍保持保护
    lab.storageStats.setWriteHook((key) => {
      if (key === STORAGE_KEY) throw new Error('quota failed');
    });
    const failReplace = await lab.confirmReplaceCorruptBackup(true);
    assert.equal(failReplace.ok, false);
    assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), true);
    assert.equal(lab.localStorage.getItem(STORAGE_KEY), corruptRaw);

    // 写盘恢复正常并显式确认后，解除保护并恢复自动保存
    lab.storageStats.setWriteHook(null);
    const okReplace = await lab.confirmReplaceCorruptBackup(true);
    assert.equal(okReplace.ok, true);
    assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), false);
    assert.equal(lab.state.corruptedSavedRaw, '');
    assert.ok(lab.localStorage.getItem(STORAGE_KEY).startsWith('{"version":2'));
  });

  test(`A3 [${tag}]: 异步导入读取期间用户继续编辑当前项目，迟到的导入结果被拒绝且不覆盖新设备`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('campus');
    lab.saveProject();
    const incomingSnap = lab.serialize();
    incomingSnap.project.id = 'incoming-late-project';
    incomingSnap.project.name = 'IncomingLate.lab';

    let releaseFile;
    const slowFile = {
      name: 'incoming.json',
      arrayBuffer: () => new Promise((resolve) => {
        releaseFile = () => resolve(new TextEncoder().encode(JSON.stringify(incomingSnap)).buffer);
      })
    };

    const pending = lab.importProject({ target: { files: [slowFile] } });
    // 读取期间用户在当前项目新增设备
    lab.addDevice('router', { x: 180, y: 180 }, { name: 'AfterStartRouter' });
    const idBefore = lab.state.project.id;

    releaseFile();
    await pending;

    assert.equal(lab.state.project.id, idBefore);
    assert.ok(lab.state.nodes.some((n) => n.name === 'AfterStartRouter'));

    // 反例对照：若读取期间仅做只读查询/选中/Ping，不应误取消导入
    lab.saveProject();
    let releaseClean;
    const cleanFile = {
      name: 'clean-incoming.json',
      arrayBuffer: () => new Promise((resolve) => {
        releaseClean = () => resolve(new TextEncoder().encode(JSON.stringify(incomingSnap)).buffer);
      })
    };
    const pendingClean = lab.importProject({ target: { files: [cleanFile] } });
    lab.handleNodeClick(lab.state.nodes[0].id);
    releaseClean();
    await pendingClean;
    assert.equal(lab.state.project.id, 'incoming-late-project');
  });

  test(`A4 [${tag}]: 另存为新项目在首次或二次写盘失败时，保留原项目 ID、名称与撤销历史栈`, () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    lab.addDevice('router', { x: 200, y: 200 }, { name: 'R1' });
    const origId = lab.state.project.id;
    const origName = lab.state.project.name;
    const histBefore = lab.state.history.length;
    assert.equal(histBefore, 2);

    // 1) 首次写盘（PROJECTS_KEY）失败
    lab.storageStats.setWriteHook(() => { throw new Error('simulated write error'); });
    const res1 = lab.saveProjectCopy();
    assert.equal(res1.ok, false);
    assert.equal(lab.state.project.id, origId);
    assert.equal(lab.state.project.name, origName);
    assert.equal(lab.state.history.length, histBefore);

    // 2) 二次写盘（STORAGE_KEY 配额满）部分失败：保留副本在 PROJECTS_KEY，但不切走当前身份与历史
    lab.storageStats.setWriteHook((key) => {
      if (key === STORAGE_KEY) {
        const err = new Error('quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
    });
    const res2 = lab.saveProjectCopy();
    assert.equal(res2.ok, false);
    assert.equal(res2.partial, true);
    assert.equal(res2.projectsWritten, true);
    assert.equal(res2.autosaveWritten, false);
    assert.equal(lab.state.project.id, origId);
    assert.equal(lab.state.history.length, histBefore);
    assert.ok(lab.savedProjects().some((p) => p.id === res2.copyId), '已写入历史项目的副本不应被删除');

    // 3) 恢复正常后另存成功，才切换 ID 并重置单条基线
    lab.storageStats.setWriteHook(null);
    const res3 = lab.saveProjectCopy();
    assert.equal(res3.ok, true);
    assert.notEqual(lab.state.project.id, origId);
    assert.equal(lab.state.history.length, 1);
  });

  test(`A5 [${tag}]: 通用 JSON 拓扑存在缺失端点、自环、重复链路、端口占用或容量不足时严格拒绝且不污染当前项目`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('lab-static');
    lab.saveProject();
    const origId = lab.state.project.id;
    const origNodes = lab.state.nodes.length;
    const origLinks = lab.state.links.length;

    const badCases = [
      {
        name: 'missing-peer.json',
        payload: { devices: [{ id: 'PC1', type: 'pc' }, { id: 'PC2', type: 'pc' }], edges: [{ source: 'PC1', target: 'missing' }] },
        expect: /missing-peer\.json.*links\[0\].*不存在/
      },
      {
        name: 'self-loop.json',
        payload: { devices: [{ id: 'R1', type: 'router' }], edges: [{ source: 'R1', target: 'R1' }] },
        expect: /self-loop\.json.*links\[0\].*自环/
      },
      {
        name: 'dup-link.json',
        payload: {
          devices: [{ id: 'R1', type: 'router' }, { id: 'R2', type: 'router' }],
          edges: [{ source: 'R1', target: 'R2' }, { source: 'R2', target: 'R1' }]
        },
        expect: /dup-link\.json.*links\[1\].*重复/
      },
      {
        name: 'port-conflict.json',
        payload: {
          devices: [{ id: 'R1', type: 'router' }, { id: 'R2', type: 'router' }, { id: 'R3', type: 'router' }],
          edges: [
            { source: 'R1', target: 'R2', aPort: 'GE0/0/0', bPort: 'GE0/0/0' },
            { source: 'R1', target: 'R3', aPort: 'GE0/0/0', bPort: 'GE0/0/0' }
          ]
        },
        expect: /port-conflict\.json.*links\[1\].*端口冲突/
      },
      {
        name: 'no-free-port.json',
        payload: {
          devices: [{ id: 'PC1', type: 'pc' }, { id: 'SW1', type: 'switch' }, { id: 'SW2', type: 'switch' }],
          edges: [{ source: 'PC1', target: 'SW1' }, { source: 'PC1', target: 'SW2' }]
        },
        expect: /no-free-port\.json.*links\[1\].*端口容量不足/
      }
    ];

    for (const item of badCases) {
      await lab.importProject({ target: { files: [new File([JSON.stringify(item.payload)], item.name)] } });
      assert.equal(lab.state.project.id, origId, `${item.name} 失败后不得替换当前项目`);
      assert.equal(lab.state.nodes.length, origNodes);
      assert.equal(lab.state.links.length, origLinks);
      assert.match(lab.document.lastToast, item.expect);
    }
  });
}

test('F04.5: beforeunload 仅在存在丢失风险时触发，且未应用草稿选择「应用并保存后继续」先应用再切换', async () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  lab.saveProject();

  // 刚保存完 -> 不触发 beforeunload
  const evClean = { type: 'beforeunload', defaultPrevented: false, returnValue: undefined, preventDefault() { this.defaultPrevented = true; } };
  lab.dispatchEvent(evClean);
  assert.equal(evClean.defaultPrevented, false);

  // 编辑但未等 650ms 自动保存 -> 触发 beforeunload
  lab.addDevice('pc', { x: 100, y: 100 }, { name: 'PendingPC' });
  const evDirty = { type: 'beforeunload', defaultPrevented: false, returnValue: undefined, preventDefault() { this.defaultPrevented = true; } };
  lab.dispatchEvent(evDirty);
  assert.equal(evDirty.defaultPrevented, true);
  assert.equal(evDirty.returnValue, '');

  // 等待 700ms 自动保存后，虽然无 beforeunload 丢失风险，但仍未写入历史项目，切换需确认
  lab.clock.tick(700);
  assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning, false);
  assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);

  // 选中路由器并在 #configEditor 输入未应用草稿，选择 apply-and-save
  const r = lab.state.nodes.find((n) => n.name === 'AR_Left');
  lab.handleNodeClick(r.id);
  const idA = lab.state.project.id;
  const editor = lab.document.getElementById('configEditor');
  editor.value = editor.value.replace('sysname AR_Left', 'sysname AR_DraftApplied');
  assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().hasDraft, true);

  // 先验证若强行返回 save（非 apply-and-save），lifecycleManager 拒绝假装保存草稿
  lab.window.EnspEnhancements.showProjectSwitchDialog = async () => 'save';
  await lab.document.getElementById('resetBtn').emit('click');
  assert.equal(lab.state.project.id, idA, '存在未应用草稿时直接 save 不得允许切走');

  // 选择 apply-and-save：先应用草稿、再保存历史、最后切换到新模板
  lab.window.EnspEnhancements.showProjectSwitchDialog = async () => 'apply-and-save';
  await lab.document.getElementById('resetBtn').emit('click');
  assert.notEqual(lab.state.project.id, idA);
  const savedA = lab.savedProjects().find((p) => p.id === idA);
  assert.ok(savedA.data.nodes.some((n) => n.name === 'AR_DraftApplied'), '应用草稿后保存的历史项目应包含修改后的主机名');
});
