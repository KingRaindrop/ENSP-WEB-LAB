import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { readDeviceZip } from './cascade-probes.mjs';

const modes = [false, true];
const copy = value => JSON.parse(JSON.stringify(value));
function terminal(lab, id, popup) {
  lab.handleNodeClick(id);
  const session = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: id });
  const output = { textContent: '' };
  return text => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, lab.getNode(id), session, text) : lab.runCommand(text);
}

test('QA21 | 连续提交同一编号的同义 ACL 规则，不应清零命中、增加历史、丢失重做或触发写盘', () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    const [pc, , , router, server] = lab.startLab('lab-acl');
    const run = terminal(lab, router.id, popup);
    lab.saveProject();
    assert.ok(run('sys').ok && run('sysname BRANCH').ok);
    lab.undoTopology();
    lab.clock.tick(800);
    assert.ok(run('sys').ok && run('acl 3000').ok);
    const ping = () => lab.runPing(pc.id, server.id).result;
    assert.equal(ping(), 'Success');
    const current = () => lab.getNode(router.id).acls['3000'].rules[0];
    const original = copy(current());
    assert.equal(original.matches, 1);
    const before = lab.EnspLab.lifecycleManager.editProbe();
    const history = lab.state.history.length;
    lab.storageStats.reset();
    for (let i = 0; i < 16; i++) {
      const text = i % 2 ? 'rule 5 PERMIT ip source 192.168.10.10 0 destination 10.10.10.10 0'
        : 'rule 5 permit dest 10.10.10.10 0.0.0.0 source 192.168.10.10 0';
      const result = run(text);
      assert.equal(result.ok, true);
      assert.equal(result.mutated, false);
    }
    lab.clock.tick(800);
    assert.deepEqual(copy(current()), original);
    assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true);
    assert.deepEqual([lab.state.history.length, lab.state.redoHistory.length, lab.storageStats.sets], [history, 1, 0]);
    assert.equal(run('rule 5 deny ip source 192.168.10.10 0 destination 10.10.10.10 0').mutated, true);
    assert.equal(current().matches, 0);
    assert.equal(ping(), 'Failed');
    assert.deepEqual([lab.state.history.length, lab.state.redoHistory.length], [history + 1, 0]);
  }
});

test('QA21 | 撤销不存在的 ACL 或静态路由，不应凭空写入协议字段或关闭原开关', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const router = lab.addDevice('router', null, { running: true });
    lab.cli(router, 'sys');
    const old = JSON.stringify(router);
    assert.equal(lab.runCommand('undo acl 3200').mutated, false);
    assert.equal(JSON.stringify(router) === old, true);
    const [, , , active] = lab.startLab('lab-acl');
    const run = terminal(lab, active.id, true);
    run('sys');
    assert.equal(active.protocols.Static, true);
    assert.equal(run('undo ip route-static 100.1.0.0 24').mutated, false);
    assert.equal(active.protocols.Static, true);
    assert.equal(run('undo acl 3000').mutated, true);
    assert.equal(active.interfaces[1].trafficFilters.outbound, undefined);
  }
});

test('QA21 | undo rip 必须核对进程号，错误目标不清空在用路由，文本重读与 CLI 保持一致', async () => {
  for (const cloud of modes) for (const popup of modes) {
    const lab = createLab({ cloud });
    const [pc, left, right, dest] = lab.startLab('lab-static');
    for (const [router, index] of [[left, 1], [right, 2]]) {
      lab.cli(router, 'sys', `undo ip route-static 192.168.${3 - index}.0 24`, 'rip 1', 'version 2', 'network 10.0.0.0', `network 192.168.${index}.0`);
    }
    const ping = () => lab.runPing(pc.id, dest.id).result;
    assert.equal(ping(), 'Success');
    const run = terminal(lab, left.id, popup);
    run('sys');
    const history = lab.state.history.length;
    for (const id of ['2', '0', '65536']) {
      assert.equal(run(`undo rip ${id}`).ok, false);
      assert.equal(left.rip.process, '1');
      assert.equal(ping(), 'Success');
      assert.equal(lab.state.history.length, history);
    }
    const text = lab.buildConfig(left).replace(/return$/, 'undo rip 2\n! keep\nreturn');
    lab.applyVrpConfig(left, text);
    assert.equal(ping(), 'Success');
    assert.ok(run('rip 1').ok && run('undo network 10.0.0.0').ok);
    const saved = await readDeviceZip(lab, left);
    assert.match(saved, /! keep/);
    assert.equal(left.rip.process, '1');
    assert.equal(ping(), 'Failed');
    assert.ok(run('network 10.0.0.0').ok);
    await readDeviceZip(lab, left);
    assert.equal(ping(), 'Success');
    assert.ok(run('undo rip 1').ok);
    assert.equal(ping(), 'Failed');
  }
});

test('QA22 | 历史与自动保存分别记账，第二次写入失败后撤销不能把唯一的旧副本误认为已保存', async () => {
  for (const cloud of modes) for (const failed of ['none', 'history', 'auto']) {
    const lab = createLab({ cloud });
    const [, router] = lab.startLab('lab-static');
    const { PROJECTS_KEY, STORAGE_KEY } = lab.EnspLab.Constants;
    const status = () => lab.EnspLab.lifecycleManager.getUnsavedState();
    lab.cli(router, 'sys', 'sysname KEEP');
    assert.ok(lab.saveProject().ok);
    lab.cli(router, 'sys', 'sysname BIGGER_SECOND');
    const blocked = failed === 'auto' ? STORAGE_KEY : failed === 'history' ? PROJECTS_KEY : '';
    lab.storageStats.setWriteHook(key => {
      if (key === blocked) throw Object.assign(Error('synthetic full'), { name: 'QuotaExceededError' });
    });
    const result = lab.saveProject();
    lab.storageStats.setWriteHook(null);
    assert.equal(result.ok, failed === 'none');
    assert.equal(result.partial, failed === 'auto');
    assert.equal(status().savedToHistory, failed !== 'history');
    assert.equal(status().autosaveMatches, failed === 'none');
    lab.undoTopology();
    assert.equal(lab.getNode(router.id).name, 'KEEP');
    assert.equal(status().savedToHistory, failed === 'history');
    assert.equal(status().needsSwitchConfirm, failed !== 'history');
    if (failed !== 'history') {
      let count = 0;
      lab.EnspEnhancements.showProjectSwitchDialog = async () => { count++; return 'cancel'; };
      assert.equal(await lab.requestProjectSwitch(() => lab.loadTemplate('empty')), false);
      assert.equal(count, 1);
      lab.clock.tick(800);
      const restored = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
      assert.equal(restored.getNode(router.id).name, 'KEEP');
      assert.equal(restored.savedProjects()[0].data.nodes[1].name, 'BIGGER_SECOND');
      assert.equal(restored.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);
    }
  }
});

test('QA22 | 另存副本的配额降级不能挤掉原项目，容量不足时保留原列表和活动身份', () => {
  for (const cloud of modes) for (const limit of [1, 2]) {
    const lab = createLab({ cloud });
    const { PROJECTS_KEY, STORAGE_KEY } = lab.EnspLab.Constants;
    lab.saveProject();
    const id = lab.state.project.id;
    const original = lab.savedProjects()[0];
    const raw = JSON.stringify([{ ...original, id: 'other' }, original]);
    lab.localStorage.setItem(PROJECTS_KEY, raw);
    lab.storageStats.setWriteHook((key, value) => {
      if (key === STORAGE_KEY || (key === PROJECTS_KEY && JSON.parse(value).length > limit)) {
        throw Object.assign(Error('synthetic full'), { name: 'QuotaExceededError' });
      }
    });
    const result = lab.saveProjectCopy();
    assert.equal(result.ok, false);
    assert.equal(result.partial, limit === 2);
    assert.equal(lab.state.project.id, id);
    assert.ok(lab.savedProjects().some(item => item.id === id));
    if (limit === 1) assert.equal(lab.localStorage.getItem(PROJECTS_KEY) === raw, true);
    else assert.ok(lab.savedProjects().some(item => item.id === result.copyId));
  }
});

test('QA22 | 草稿跟随设备而不是选区，换设备、复制粘贴、撤销和另存后仍可取回；不得串写', async () => {
  for (const cloud of modes) for (const manualRaf of modes) {
    const lab = createLab({ cloud, manualRaf });
    const [, left, right] = lab.startLab('lab-static');
    const select = id => { lab.handleNodeClick(id); lab.clock.flushRaf(); };
    const editor = lab.document.getElementById('configEditor');
    const state = () => lab.EnspLab.lifecycleManager.getUnsavedState();
    select(left.id);
    lab.saveProject();
    editor.value = 'sysname LEFT_DRAFT';
    select(right.id);
    assert.match(editor.value, /sysname AR_Right/);
    assert.ok(state().hasDraft && state().needsUnloadWarning && state().needsSwitchConfirm);
    assert.ok(!JSON.stringify(lab.serialize()).includes('LEFT_DRAFT'));
    editor.value = 'sysname RIGHT_DRAFT';
    lab.copySelection();
    lab.pasteSelection();
    lab.clock.flushRaf();
    assert.doesNotMatch(editor.value, /_DRAFT/);
    lab.undoTopology();
    select(left.id);
    assert.equal(editor.value, 'sysname LEFT_DRAFT');
    assert.ok(lab.saveProjectCopy().ok);
    assert.ok(!JSON.stringify(lab.savedProjects()).includes('_DRAFT'));
    lab.EnspEnhancements.showProjectSwitchDialog = async () => 'apply-and-save';
    assert.equal(await lab.requestProjectSwitch(() => lab.loadTemplate('empty')), false, '不能代替未查看的其他设备应用草稿');
    assert.equal(lab.getNode(left.id).name, 'AR_Left');
    assert.ok(lab.applyConfig());
    assert.equal(lab.getNode(left.id).name, 'LEFT_DRAFT');
    assert.equal(lab.getNode(right.id).name, 'AR_Right');
    lab.EnspEnhancements.showProjectSwitchDialog = async () => 'review-drafts';
    assert.equal(await lab.requestProjectSwitch(() => lab.loadTemplate('empty')), false);
    lab.clock.flushRaf();
    assert.equal(lab.state.selected.id, right.id);
    assert.equal(editor.value, 'sysname RIGHT_DRAFT');
    lab.EnspEnhancements.showConfirmDialog = async () => true;
    await lab.document.getElementById('discardConfigDraft').click();
    assert.match(editor.value, /sysname AR_Right/);
    assert.equal(state().hasDraft, false);
    assert.equal(lab.getNode(right.id).name, 'AR_Right');
  }
});

test('QA22 | 过期草稿确认、删除草稿所属设备、撤销到设备不存在、同 ID 跨项目都不能误写', async () => {
  const lab = createLab({ manualRaf: true });
  lab.loadTemplate('empty');
  const first = lab.addDevice('router', null, { name: 'First' });
  lab.clock.flushRaf();
  const editor = lab.document.getElementById('configEditor');
  editor.value = 'sysname UNSAVED';
  const history = lab.state.history.length;
  lab.undoTopology();
  assert.equal(lab.state.history.length, history);
  assert.equal(lab.deleteNode(first.id), false);
  assert.ok(lab.getNode(first.id));
  let respond;
  lab.EnspEnhancements.showConfirmDialog = () => new Promise(resolve => { respond = resolve; });
  const pending = lab.document.getElementById('discardConfigDraft').click();
  editor.value = 'sysname NEWER';
  respond(true);
  await pending;
  assert.equal(editor.value, 'sysname NEWER');
  const second = lab.addDevice('router', null, { name: 'Second' });
  assert.equal(lab.applyConfig(), false, '新选区尚未完成渲染时不能把旧草稿给另一设备');
  assert.equal(second.name, 'Second');
  lab.clock.flushRaf();
  lab.EnspEnhancements.showProjectSwitchDialog = async () => 'discard';
  assert.equal(await lab.requestProjectSwitch(() => lab.loadTemplate('campus')), true);
  lab.handleNodeClick(first.id);
  lab.clock.flushRaf();
  assert.doesNotMatch(editor.value, /NEWER|UNSAVED/);
  assert.equal(lab.EnspLab.lifecycleManager.hasUnappliedConfigDraft(), false);
});

test('QA23 | 同一网段多次断链、停机、VLAN 隔离和恢复，不绕行默认网关，不产生虚假 ACL 命中', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [source, local, sw, gateway, remote] = lab.startLab('lab-acl');
    const originalVlan = sw.interfaces[1].vlan;
    lab.cli(gateway, 'sys', 'acl 3001', 'rule 5 permit icmp icmp-type time-exceeded', 'quit', 'int g0/0/0', 'traffic-filter outbound acl 3001');
    const matches = () => gateway.acls[3001].rules[0].matches;
    const trace = target => lab.runTracert(source.id, target);
    const visible = result => Array.from(result.hops, hop => hop.timeout ? '*' : hop.ip);
    const check = isUp => {
      const before = matches();
      const localTrace = trace(local.id);
      assert.deepEqual(visible(localTrace), [isUp ? '192.168.10.20' : '*']);
      assert.equal(localTrace.result, isUp ? 'Success' : 'Failed');
      assert.equal(lab.runPing(source.id, local.id).result, localTrace.result);
      assert.equal(matches(), before);
      const remoteTrace = trace(remote.id);
      assert.deepEqual(visible(remoteTrace), ['192.168.10.1', '10.10.10.10']);
      assert.equal(matches(), before + 1, '跨网段控制组必须仍经过网关');
    };
    check(true);
    for (let i = 0; i < 4; i++) {
      lab.cli(sw, 'sys', 'int g0/0/2', 'shutdown');
      check(false);
      lab.cli(sw, 'undo shutdown');
      check(true);
      lab.setNodePower(local, false);
      check(false);
      lab.setNodePower(local, true);
      check(true);
      lab.cli(sw, 'sys', 'int g0/0/2', 'port default vlan 230');
      check(false);
      lab.cli(sw, `port default vlan ${originalVlan}`);
      check(true);
    }
  }
});

test('QA23 | 同网段未知地址、远端未知地址和已存在但停机的目标有不同诊断', () => {
  const lab = createLab();
  const [source, local] = lab.startLab('lab-acl');
  const trace = id => lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(), source.id, id);
  const nearby = trace('192.168.10.88');
  assert.equal(nearby.status.failure.code, 'DEST_UNKNOWN');
  assert.equal(nearby.hops.length, 1);
  assert.equal(nearby.hops[0].timeout, true);
  assert.match(nearby.reason, /192\.168\.10\.88/);
  const distant = trace('198.51.100.33');
  assert.equal(distant.hops[0].ip, '192.168.10.1');
  assert.equal(distant.result, 'Failed');
  lab.setNodePower(local, false);
  assert.equal(trace(local.id).status.failure.code, 'DEST_DOWN');
});

test('QA24 | 教程记录按完整设备名分组：连字符、大小写和子视图不能串写前缀相同的设备', async () => {
  for (const cloud of modes) for (const name of ['R-A', 'R_A', 'Branch-Campus-1', 'R-PC1']) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const other = lab.addDevice('router', null, { name: name.split('-')[0] === name ? 'R' : name.split('-')[0] });
    const target = lab.addDevice('router', null, { name });
    lab.applyVrpConfig(other, `sysname ${other.name}\ninterface GE0/0/0\n ip address 198.51.100.3 24`);
    lab.resetHistoryBaseline();
    const input = [`<${name}>system-view`, `[${name}]interface GE0/0/0`,
      `[${name.toLowerCase()}-GigabitEthernet0/0/0]ip address 10.0.0.1 255.255.255.0`, `[${name}-GE0/0/0]quit`,
      `[${name}]acl number 3000`, `[${name}-acl-adv-3000]rule 5 deny icmp`, `[${name}-acl-adv-3000]quit`,
      'PC2 IP: 10.0.0.2 255.255.255.0 10.0.0.1'].join('\n');
    const bundle = lab.parseVrpTranscriptBundle(input, 'records.txt');
    assert.deepEqual(Array.from(bundle.configs, item => item.name), [name]);
    assert.deepEqual(Array.from(bundle.endpoints, item => item.name), ['PC2']);
    assert.ok(lab.applyConfigBundle(bundle));
    assert.equal(lab.state.nodes.length, 3);
    assert.equal(lab.getNode(other.id).interfaces[0].ip, '198.51.100.3');
    assert.equal(lab.getNode(target.id).interfaces[0].ip, '10.0.0.1');
    assert.equal(lab.getNode(target.id).acls['3000'].rules[0].action, 'deny');
    assert.equal(lab.state.history.length, 2);
    const text = await readDeviceZip(lab, lab.getNode(target.id));
    assert.doesNotMatch(text, /PC2 IP:/);
    assert.equal(lab.getNode(target.id).interfaces[0].ip, '10.0.0.1');
    lab.undoTopology();
    assert.equal(lab.state.nodes.length, 2);
    assert.equal(lab.getNode(other.id).interfaces[0].ip, '198.51.100.3');
  }
});

test('QA24 | 重名或设备类别不匹配时整批停止；仅进入视图和查询不能清空已有地址', async () => {
  for (const cloud of modes) for (const scenario of ['ambiguous', 'endpoint', 'view-only']) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const router = lab.addDevice('router', null, { name: 'R1' });
    lab.applyVrpConfig(router, 'sysname R1\ninterface GE0/0/0\n ip address 192.0.2.1 24');
    if (scenario === 'ambiguous') lab.addDevice('router', null, { name: 'r1' });
    if (scenario === 'endpoint') lab.addDevice('router', null, { name: 'PC1' });
    lab.resetHistoryBaseline();
    const before = lab.EnspLab.lifecycleManager.editProbe();
    const input = scenario === 'view-only' ? '<R1>system-view\n[R1]display version\n[R1]quit'
      : '<R1>system-view\n[R1]interface GE0/0/0\n[R1-GE0/0/0]ip address 10.0.0.1 24' + (scenario === 'endpoint' ? '\nPC1 IP: 10.0.0.2 255.255.255.0' : '');
    await lab.importProject({ target: { files: [new File([input], 'sample.txt')] } });
    assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true, scenario);
    assert.equal(lab.state.history.length, 1);
    assert.match(lab.document.lastToast, /不唯一|类型|没有可应用/);
  }
});

test('QA24 | 关闭 OSPF 不删除配置；多次 ZIP 回读仍保持关闭，主动重启后才恢复原路由', async () => {
  for (const cloud of modes) for (const imported of modes) {
    const lab = createLab({ cloud });
    const [a, b, , router] = lab.startLab('lab-ospf');
    const ping = () => lab.runPing(a.id, b.id).result;
    if (imported) lab.applyVrpConfig(router, lab.buildConfig(router).replace('return', '! keep raw\nreturn').replaceAll('\n', '\r\n'));
    const original = lab.buildConfig(router);
    const ospf = copy(router.ospf);
    assert.equal(ping(), 'Success');
    lab.toggleProtocol(router, 'OSPF');
    assert.equal(ping(), 'Failed');
    const paused = lab.buildConfig(router);
    assert.doesNotMatch(paused, /^\s*ospf\s+\d+/im, '关闭时不应导出仍可执行的进程段');
    for (let i = 0; i < 4; i++) {
      assert.equal(await readDeviceZip(lab, router), paused);
      assert.equal(router.protocols.OSPF, false);
      assert.deepEqual(copy(router.ospf), ospf);
      assert.equal(ping(), 'Failed');
    }
    lab.cli(router, 'sys', 'ospf 1');
    assert.equal(lab.buildConfig(router), original);
    await readDeviceZip(lab, router);
    assert.equal(ping(), 'Success');
    lab.toggleProtocol(router, 'OSPF');
    await readDeviceZip(lab, router);
    lab.toggleProtocol(router, 'OSPF');
    assert.equal(ping(), 'Success');
    assert.equal(lab.buildConfig(router), original);
  }
});

test('QA24 | 仅面板启用、仅接口启用和无配置对照的 OSPF 状态保持稳定，不误改其他文本', async () => {
  const lab = createLab();
  for (const mode of ['auto', 'interface', 'unused']) {
    const [, router] = lab.startLab('lab-static');
    if (mode === 'interface') lab.cli(router, 'sys', 'int g0/0/0', 'ospf enable 2 area 0');
    if (mode !== 'unused') lab.toggleProtocol(router, 'OSPF');
    const expected = lab.buildConfig(router);
    for (let i = 0; i < 4; i++) {
      assert.equal(await readDeviceZip(lab, router), expected);
      assert.equal(router.protocols.OSPF, mode === 'auto');
      assert.equal(router.interfaces[0].ospf?.process, mode === 'interface' ? '2' : undefined);
      assert.equal(router.routes.length, 1);
    }
  }
  const tutorial = lab.parseImportedTopology('[SW-Core]vlan 10\n[SW-Core-vlan10]mac-vlan mac-address 5489-9801-0099', 'vlan.txt');
  assert.equal(tutorial.mode, 'config-bundle');
  assert.deepEqual(Array.from(tutorial.configs, item => item.name), ['SW-Core']);
});

test('QA25 | 真实按下、松开、点击顺序支持 Ctrl/Meta 设备与标注混选，不重置原选区或产生历史', () => {
  for (const cloud of modes) for (const key of ['ctrlKey', 'metaKey']) {
    const lab = createLab({ cloud });
    const [a, b, c] = lab.state.nodes;
    lab.addAnnotationAt({ x: 610, y: 240 });
    const note = lab.state.annotations[0];
    const count = lab.state.history.length;
    lab.clock.tick(800);
    lab.storageStats.reset();
    const click = (item, modified, annotation = false) => {
      const event = { button: 0, clientX: item.x, clientY: item.y, [key]: modified, stopPropagation() {} };
      if (annotation) {
        lab.startAnnotationDrag(event, item.id);
        lab.stopAnnotationDrag();
        lab.handleAnnotationClick(item.id, event);
      } else {
        lab.startDrag(event, item.id);
        lab.stopDrag();
        lab.handleNodeClick(item.id, event);
      }
    };
    click(a, false);
    for (let i = 0; i < 16; i++) {
      click(b, true);
      assert.deepEqual([...lab.state.multiSelected], [a.id, b.id]);
      click(note, true, true);
      click(c, true);
      assert.deepEqual([...lab.state.multiSelected], [a.id, b.id, c.id]);
      assert.deepEqual([...lab.state.multiAnnotations], [note.id]);
      click(c, true);
      click(note, true, true);
      click(b, true);
      assert.deepEqual(copy(lab.state.selected), { kind: 'node', id: a.id });
    }
    lab.clock.tick(800);
    assert.equal(lab.state.history.length, count);
    assert.equal(lab.storageStats.sets, 0);
  }
});
