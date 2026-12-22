import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';

test('工作区在无 DOM、定时器、浏览器存储的环境中构造八个独立模板，并通过注入的适配器提交', () => {
  const root = new URL('../', import.meta.url);
  const source = rel => readFileSync(new URL(rel, root), 'utf8');
  const context = vm.createContext({ structuredClone });
  for (const [, rel] of source('index.html').matchAll(/<script src="\.\/(src\/(?:core|topology|engine|services|config|cli|project|application)\/.+?)"/g)) {
    vm.runInContext(source(rel), context, { filename: rel });
  }
  const api = context.EnspLab;
  assert.equal(api.Constants.VERSION, JSON.parse(source('cf_ver/package.json')).version);
  const store = api.Store.createStore();
  const history = api.History.createHistoryManager(store);
  let scheduled = 0;
  const storage = { cancelPendingAutosave() {}, scheduleAutosave() { scheduled++; }, isCorruptBackupActive: () => false };
  const lifecycle = api.Lifecycle.createLifecycleManager(store, storage);
  const workspace = api.Application.createWorkspace({ store, history, lifecycle, storage });
  for (const name of ALL_TEMPLATES) {
    const prior = store.domains.project.nodes;
    const draft = api.Templates.buildTemplate(name, { id: name, name }, true);
    assert.equal(store.domains.project.nodes, prior);
    assert.equal(workspace.commitProjectCandidate(draft, { isTemplate: true, keepRunning: true }), true);
    assert.equal(store.domains.history.stack.length, 1);
    assert.equal(store.domains.project.meta.id, name);
    for (const node of draft.nodes) {
      const text = api.Config.buildStructuredConfig(node);
      assert.equal(typeof text, 'string');
    }
    assert.equal(workspace.commitProjectEdit(), false);
  }
  assert.equal(scheduled, ALL_TEMPLATES.length);
  assert.equal(store.revisions.editRev, ALL_TEMPLATES.length);
  // 在无 app.js 兼容门面的环境验证工具函数均显式引入。
  const draft = api.Templates.buildTemplate('lab-static', { id: 'standalone' }, true);
  assert.match(api.CLI.displayNatText(draft.nodes[1], 'display nat address-group 999'), /Error:/);
  const trace = api.Engine.Diagnostics.evaluateTracert({ ...draft, running: true }, 'n1', '203.0.113.99');
  assert.equal(trace.result, 'Failed');
});

for (const cloud of [false, true]) {
  const suite = cloud ? 'CF' : 'root';
  const fresh = (initialStorage) => createLab({ cloud, initialStorage });

  test(`${suite} 克隆和粘贴共享身份规则，默认 MAC 被占用时也不冲突`, () => {
    const lab = fresh();
    const pc = lab.state.nodes[0];
    pc.enspId = 'source-only';
    pc.dhcpLease = { ip: '10.1.1.2' };
    pc.mac = lab.fakeMac(`n${lab.state.counters.node}`);
    lab.runContextAction('node', pc.id, 'duplicate');
    lab.duplicateDevice(pc.id);
    lab.state.nodes[1].mac = lab.fakeMac(`n${lab.state.counters.node}`);
    lab.handleNodeClick(pc.id);
    lab.copySelection();
    lab.pasteSelection();
    const copies = lab.state.nodes.slice(-3);
    assert.equal(new Set(copies.map(n => n.name)).size, 3);
    assert.equal(new Set(lab.state.nodes.map(lab.nodeMac)).size, lab.state.nodes.length);
    for (const copy of copies) {
      assert.ok(!copy.enspId && !copy.dhcpLease);
      assert.equal(copy.systemMac, copy.mac);
    }
    assert.equal(copies[0].interfaces[0].ip, '');
    assert.equal(copies.at(-1).interfaces[0].ip, pc.interfaces[0].ip);
    assert.equal(pc.enspId, 'source-only');
  });

  test(`${suite} 过期批量删除和保存确认不得作用于同 ID 的新项目`, async () => {
    const lab = fresh();
    let answer;
    const dialog = () => new Promise(resolve => { answer = resolve; });
    lab.EnspEnhancements.confirmBatchDelete = dialog;
    lab.state.multiSelected = ['n1', 'n2'];
    const pending = lab.bulkDelete();
    lab.loadTemplate('lab-static');
    answer(true);
    await pending;
    assert.equal(lab.state.nodes.length, 4);
    assert.equal(lab.state.history.length, 1);
    lab.addDevice('pc');
    lab.EnspEnhancements.showProjectSwitchDialog = dialog;
    const switching = lab.requestProjectSwitch(() => lab.loadTemplate('campus'));
    lab.loadTemplate('wlan');
    answer('save');
    assert.equal(await switching, false);
    assert.equal(lab.savedProjects().length, 0);
    assert.equal(lab.state.nodes.length, 9);
  });

  test(`${suite} 历史列表损坏不能阻碍启动、覆盖原文或误判自动存档损坏`, () => {
    const src = fresh();
    src.saveProject();
    const { PROJECTS_KEY, STORAGE_KEY } = src.EnspLab.Constants;
    const raw = src.localStorage.getItem(STORAGE_KEY);
    for (const broken of ['[null]', '{}', '[{"id":"bad"}]', '{', '']) {
      const lab = fresh({ [PROJECTS_KEY]: broken, [STORAGE_KEY]: raw });
      assert.equal(lab.state.project.id, src.state.project.id);
      assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), false);
      assert.equal(lab.saveProject().ok, false);
      assert.equal(lab.localStorage.getItem(PROJECTS_KEY), broken);
      assert.match(lab.document.lastToast, /历史/);
    }
  });

  test(`${suite} 新建、删除与模板事务：无效操作无副作用，有效操作单次通知`, () => {
    const lab = fresh();
    const store = lab.EnspLab.appStore;
    const changes = [];
    store.subscribe(change => changes.push(change.kind));
    lab.clock.tick(1000);
    lab.storageStats.reset();
    const before = lab.state.project.id;
    const revision = { ...store.revisions };
    lab.commitProjectEdit();
    lab.deleteNode('missing');
    lab.deleteLink('missing');
    assert.equal(lab.loadTemplate('missing'), false);
    assert.equal(lab.state.project.id, before);
    lab.clock.tick(1000);
    assert.deepEqual({ ...store.revisions }, revision);
    assert.equal(lab.storageStats.sets, 0);
    assert.deepEqual(changes, []);
    lab.loadTemplate('empty');
    assert.deepEqual(changes, ['project-replace']);
    assert.equal(store.revisions.networkRev, revision.networkRev + 1);
    const n1 = lab.addDevice('pc');
    const n2 = lab.addDevice('pc');
    const link = lab.addLink(n1.id, n2.id, { latency: 0 });
    assert.equal(link.latency, 0);
    lab.selectAllDevices();
    lab.copySelection();
    changes.length = 0;
    const history = lab.state.history.length;
    lab.pasteSelection();
    assert.equal(lab.state.history.length, history + 1);
    assert.deepEqual(changes, ['project']);
    assert.equal(lab.state.links.length, 2);
    lab.undoTopology();
    assert.equal(lab.state.nodes.length, 2);
    assert.equal(lab.state.links.length, 1);
  });

  test(`${suite} 真实弹窗的类名、输入法合成与下拉菜单都隔离画布按键`, () => {
    const lab = fresh();
    const keys = lab.EnspLab.canvasController.handleGlobalHotkeys;
    const pc = lab.state.nodes[0];
    lab.handleNodeClick(pc.id);
    for (const name of ['confirm-dialog-overlay', 'link-dialog', 'shortcuts-panel-overlay']) {
      const el = lab.document.createElement('div');
      el.className = name;
      lab.document.body.appendChild(el);
      keys({ key: 'Delete', target: el, preventDefault() {} });
      assert.equal(lab.state.selected?.id, pc.id, name);
      el.remove();
    }
    keys({ key: 'Delete', isComposing: true, preventDefault() {} });
    assert.equal(lab.state.nodes.length, 7);
    lab.handleLinkClick(lab.state.links[0].id);
    keys({ key: 'Backspace', target: { tagName: 'SELECT' }, preventDefault() {} });
    assert.equal(lab.state.links.length, 6);
  });

  test(`${suite} 损坏的子记录和重复物理端口在替换前拒绝，旧项目的待保存任务仍有效`, () => {
    const lab = fresh();
    const id = lab.state.project.id;
    lab.addDevice('pc');
    const before = lab.state.nodes;
    const revision = { ...lab.EnspLab.appStore.revisions };
    for (const field of ['routes', 'natAddressGroups', 'users', 'userInterfaces', 'dhcpPools']) {
      const bad = lab.serialize();
      bad.project.id = 'invalid';
      bad.nodes[0][field] = [null];
      assert.throws(() => lab.hydrate(bad), new RegExp(field));
    }
    const conflict = lab.serialize();
    conflict.links[1].bPort = 'GigabitEthernet0/0/1';
    assert.throws(() => lab.hydrate(conflict), /占用|冲突/);
    assert.equal(lab.state.nodes, before);
    assert.deepEqual({ ...lab.EnspLab.appStore.revisions }, revision);
    lab.clock.tick(900);
    const saved = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
    assert.equal(saved.nodes.length, 8);
    assert.equal(saved.project.id, id);
  });

  test(`${suite} 终端 save 在配额不足时不报成功；电源操作只提交一次`, () => {
    const lab = fresh();
    const sw = lab.state.nodes[2];
    lab.handleNodeClick(sw.id);
    const rev = lab.EnspLab.appStore.revisions;
    const before = rev.networkRev;
    lab.document.getElementById('nodePower').click();
    assert.equal(rev.networkRev, before + 1);
    const output = { textContent: '' };
    const session = lab.EnspLab.CLI.createSession({ nodeId: sw.id, projectId: lab.state.project.id });
    const popup = () => lab.runVrpWindowCommand({ querySelector: () => output }, sw, session, 'save');
    lab.storageStats.setWriteHook(() => { throw new Error('quota'); });
    assert.equal(lab.runCommand('save').ok, false);
    assert.equal(popup().ok, false);
    assert.doesNotMatch(output.textContent, /configuration saved/i);
    assert.match(output.textContent, /Error:/);
    lab.storageStats.setWriteHook(null);
    assert.equal(popup().ok, true);
    assert.match(output.textContent, /configuration saved/i);
  });

  test(`${suite} 非法批量粘贴不残留节点、消耗 ID 或产生半份历史`, () => {
    const lab = fresh();
    lab.selectAllDevices();
    lab.copySelection();
    lab.state.clipboard.links.at(-1).a = 'absent';
    const before = JSON.stringify(lab.serialize());
    const rev = lab.EnspLab.appStore.revisions.editRev;
    assert.equal(lab.pasteSelection(), false);
    assert.equal(JSON.stringify(lab.serialize()), before);
    assert.equal(lab.EnspLab.appStore.revisions.editRev, rev);
    assert.equal(lab.state.history.length, 1);
  });
}
