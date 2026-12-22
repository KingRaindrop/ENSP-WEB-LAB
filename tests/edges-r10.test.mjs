import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab, createMockElement } from './lab.mjs';
import { assertQuiet, copy, monitor, series, valuesAt } from './gates-r9.mjs';
import { addresslessCase, clearCase, counterCase, duplicateCase, folderCase, literalCase, networkWindow, processCase,
  noteCase, popupCase, resizeCase, restoreCase } from './edges-r10.mjs';

const modes = [false, true];

test('QA36 | 重复清零已空 ACL 无副作用；首次清零仅改变指定运行计数，正常流继续命中', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, source, dest, router, reset, hit } = counterCase(lab);
    assertQuiet(rows, { hits: 0 });
    lab.runPing(source.id, dest.id);
    assert.equal(hit(), 1);
    const rev = lab.EnspLab.appStore.revisions.runtimeRev;
    assert.equal(reset().runtimeChanged, true);
    assert.equal(lab.EnspLab.appStore.revisions.runtimeRev, rev + 1);
    assert.equal(hit(), 0);
    const ui = networkWindow(lab, router);
    assertQuiet(monitor(lab, () => ui.submit('reset acl counter 3000')));
    lab.runPing(source.id, dest.id);
    assert.equal(hit(), 1);
    ui.submit('reset acl counter 3000');
    assert.equal(hit(), 0);
    ui.win._cleanup();
  }
});

test('QA36 | 空服务目录清除不能顺带应用未确认表单或覆盖备注；确有目录时只清目标，支持撤销', () => {
  for (const cloud of modes) for (const key of ['http', 'ftp']) for (const draft of modes) {
    const lab = createLab({ cloud });
    const { rows, server, clear, win } = folderCase(lab, key, draft);
    assertQuiet(rows, { port: 80, notes: true });
    const other = key === 'ftp' ? 'http' : 'ftp';
    for (const name of [key, other]) Object.assign(server.services[name], { folderName: name, files: [{ name: `${name}.txt`, content: 'demo' }] });
    lab.commitProjectEdit({ network: true });
    lab.clock.tick(800);
    const before = lab.state.history.length;
    clear();
    assert.equal(server.services[key].files.length, 0);
    assert.equal(server.services[other].files.length, 1);
    assert.equal(server.services.http.port, 80);
    assert.equal(lab.state.history.length, before + 1);
    assertQuiet(monitor(lab, clear));
    if (draft) {
      assert.ok(lab.applyServerServices(win, server));
      assert.equal(server.services.http.port, 8099);
      lab.undoTopology();
    }
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services[key].files.length, 1);
  }
});

test('QA36 | 清空报文：空队列静默，有报文时清空一次，不删除 ACL 已有命中', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, clear } = clearCase(lab);
    assertQuiet(rows, { packets: 0 });
    const [pc, , , router, dest] = lab.startLab('lab-acl');
    lab.runPing(pc.id, dest.id);
    const before = lab.state.events.length;
    assert.equal(lab.state.packets.length, 1);
    clear();
    assert.equal(lab.state.packets.length, 0);
    assert.equal(lab.state.events.length, before + 1);
    assertQuiet(monitor(lab, clear));
    assert.equal(router.acls[3000].rules[0].matches, 1);
  }
});

test('QA37 | VRP 窗口 save 和只读命令回翻不引起历史写入；真实编辑、存储失败和重试仍有效', () => {
  for (const cloud of modes) for (const limit of modes) for (const command of ['save', 'display version']) {
    const lab = createLab({ cloud });
    const { rows, router, ui } = popupCase(lab, limit, command);
    assertQuiet(rows, { other: true, same: true });
    assert.deepEqual([...router.vrpHistory], command === 'save' ? ['save'] : ['save', command]);
    ui.input.emit('keydown', { key: 'ArrowUp' });
    assert.equal(ui.input.value, command);
    ui.submit('sys');
    ui.submit('sysname NEW_BRANCH');
    lab.storageStats.reset();
    lab.storageStats.setWriteHook(() => { throw Error('simulated failure'); });
    ui.submit('save');
    assert.match(ui.output.textContent, /Error: configuration save failed/);
    assert.equal(lab.storageStats.sets, 0);
    lab.storageStats.setWriteHook(null);
    ui.submit('save');
    assert.equal(lab.storageStats.sets, 2);
    assert.equal(lab.savedProjects()[0].data.nodes[1].name, 'NEW_BRANCH');
    assert.equal(JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY)).nodes[1].name, 'NEW_BRANCH');
    assertQuiet(monitor(lab, () => ui.submit('save')));
    lab.runPing('n1', 'n4');
    ui.submit('save');
    assert.equal(lab.savedProjects()[0].data.packets.length, 1);
    ui.win._cleanup();
  }
});

test('QA37 | 标注重做撤销只更换编辑态，不丢 ACL 命中与 MAC/ARP 学习；手动清零、300 秒老化不得回滚', () => {
  for (const cloud of modes) for (const undo of modes) {
    const lab = createLab({ cloud });
    const { rows, router, live, metrics } = restoreCase(lab, undo);
    assert.deepEqual(rows, valuesAt(n => ({ sent: n, live: [n, 2, 1], redo: [n, 2, 1], writes: 0 })));
    lab.cli(live(router), 'sys', 'reset acl counter 3000');
    lab.redoTopology();
    lab.undoTopology();
    assert.deepEqual(metrics(), [0, 2, 1]);
    lab.clock.tick(301000);
    lab.redoTopology();
    lab.undoTopology();
    assert.deepEqual(metrics(), [0, 0, 0]);
  }
});

test('QA37 | 回翻不是编辑：VRP 查询与 PC 查询交错不写入；真实改动仍保留两端历史且能回翻', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [pc, router] = lab.startLab('lab-static');
    const vrp = networkWindow(lab, router);
    const win = createMockElement('div');
    win.dataset.endpointWindow = pc.id;
    const map = new Map();
    const control = selector => {
      if (!map.has(selector)) map.set(selector, createMockElement('input'));
      return map.get(selector);
    };
    win.querySelector = control;
    const form = control('[data-pc-form]'), input = control('input');
    form.querySelector = control;
    lab.bindEndpointWindow(win, pc);
    assert.ok(lab.saveProject().ok);
    const outputs = monitor(lab, () => {
      vrp.submit('display version');
      input.value = 'ipconfig';
      form.emit('submit');
      assert.ok(lab.saveProject().unchanged);
    });
    assertQuiet(outputs);
    assert.deepEqual([...pc.pcHistory], ['ipconfig']);
    assert.deepEqual([...router.vrpHistory], ['display version']);
    input.emit('keydown', { key: 'ArrowUp' });
    assert.equal(input.value, 'ipconfig');
    vrp.submit('sys');
    vrp.submit('sysname CHANGED');
    vrp.submit('save');
    const saved = lab.savedProjects()[0].data;
    assert.equal(saved.nodes[1].name, 'CHANGED');
    assert.deepEqual([...saved.nodes[0].pcHistory], ['ipconfig']);
    assert.equal(saved.nodes[1].vrpHistory.at(-1), 'save');
    win._cleanup();
    vrp.win._cleanup();
  }
});

test('QA37 | 32 次历史切换不延长学习项寿命，老化后重放同一路径才重新学习', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [pc, , sw, , dest] = lab.startLab('lab-acl');
    lab.addAnnotationAt({ x: 32, y: 64 });
    lab.undoTopology();
    const ping = () => lab.runPing(pc.id, dest.id).result;
    const tables = () => [lab.macTable(lab.getNode(sw.id)).length, lab.arpTable(lab.getNode(pc.id)).length];
    assert.equal(ping(), 'Success');
    const stamp = lab.state.seconds;
    const rows = series(() => {
      lab.clock.tick(9000);
      lab.redoTopology();
      lab.undoTopology();
    }, () => [lab.state.seconds - stamp, ...tables()]);
    assert.deepEqual(rows, valuesAt(n => [n * 9, 2, 1]));
    lab.clock.tick(13000);
    assert.deepEqual(tables(), [0, 0]);
    assert.equal(ping(), 'Success');
    assert.deepEqual(tables(), [2, 1]);
  }
});

test('QA37 | 同序号不同 ACL、已删规则、已失效网卡不接收旧计数和表项，恢复后从新报文开始', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [src, , sw, router, dest] = lab.startLab('lab-acl');
    const ping = () => lab.runPing(src.id, dest.id).result;
    const hits = () => lab.getNode(router.id).acls[3000].rules[0]?.matches;
    assert.equal(ping(), 'Success');
    lab.cli(router, 'sys', 'acl 3000', 'rule 5 deny ip source 192.168.10.10 0 destination 10.10.10.10 0');
    const cycles = series(() => {
      assert.equal(ping(), 'Failed');
      lab.undoTopology();
      assert.equal(hits(), 0);
      assert.equal(ping(), 'Success');
      lab.redoTopology();
    }, hits);
    assert.deepEqual(cycles, valuesAt(() => 0));
    lab.undoTopology();
    assert.equal(ping(), 'Success');
    lab.cli(lab.getNode(router.id), 'sys', 'acl 3000', 'undo rule 5');
    lab.undoTopology();
    assert.equal(hits(), 0);
    lab.cli(lab.getNode(sw.id), 'sys', 'int g0/0/1', 'shutdown');
    lab.undoTopology();
    assert.equal(lab.arpTable(lab.getNode(src.id)).length, 0);
    assert.equal(ping(), 'Success');
    assert.equal(lab.arpTable(lab.getNode(src.id)).length, 1);
  }
});

test('QA38 | 目的设备无 IP 时根本不发 TTL 探测；有地址但断末链、恢复、未知远端 IP 仍走可达前缀', () => {
  for (const cloud of modes) for (const mode of ['missing', 'cut', 'healthy']) {
    const lab = createLab({ cloud });
    const { rows, pc, server, router } = addresslessCase(lab, mode);
    assert.deepEqual(rows, valuesAt(n => {
      const actual = mode === 'missing' ? 0 : n;
      return { gateways: actual, success: mode === 'healthy' ? n : 0, echo: actual, ttl: actual };
    }));
    if (mode !== 'missing') continue;
    const probe = lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(), pc.id, server.id);
    assert.equal(probe.status.failure.code, 'NO_IP');
    assert.equal(probe.status.aclHits.length, 0);
    assert.equal(probe.hops.length, 1);
    assert.ok(probe.hops[0].timeout);
    const unknown = lab.runTracert(pc.id, '198.51.100.42');
    assert.equal(unknown.hops[0].ip, '192.168.10.1');
    assert.equal(router.acls[3101].rules[0].matches, 1);
  }
});

test('QA38 | IPv4 字面量必须命中真实接口而非同名设备；名称、DNS、拒绝与允许均核对路径和计数', () => {
  for (const cloud of modes) for (const mode of ['collision', 'name', 'dns', 'permit']) {
    const lab = createLab({ cloud });
    const { rows, ip, alias, actual, client } = literalCase(lab, mode);
    const aliasOnly = mode === 'name';
    assert.deepEqual(rows, valuesAt(n => ({ aliasPage: aliasOnly ? n : 0, actualPage: mode === 'permit' ? n : 0,
      blocked: ['dns', 'collision'].includes(mode) ? n : 0, correct: aliasOnly ? 0 : n, a: aliasOnly ? n : 0, b: aliasOnly ? 0 : n })));
    const before = copy(actual.acls);
    assertQuiet(monitor(lab, () => assert.equal(lab.findEndpointTargetInfo(ip, client).node, actual)));
    assert.deepEqual(copy(actual.acls), before);
    alias.name = '192.0.2.99';
    assert.equal(lab.findEndpointTargetInfo(alias.name, client), null);
    assert.equal(lab.findEndpointTargetInfo('Actual', client).node, actual);
  }
});

test('QA39 | 同一进程分段或连续配置，修改 router-id 后两条网络宣告都要随 ZIP 保留', async () => {
  for (const cloud of modes) for (const split of modes) {
    const lab = createLab({ cloud });
    const { rows, router, ping, reload } = await processCase(lab, split, cloud);
    assert.deepEqual(rows, valuesAt(n => ({ initial: n, before: n, after: n, identity: n, networks: 2, kept: true, length: rows[0].length })));
    const repeated = () => lab.runCommand('ospf 1 router-id 1.1.1.1');
    assertQuiet(monitor(lab, repeated));
    assert.ok(lab.runCommand('ospf 1 router-id 2.2.2.2').mutated);
    await reload();
    assert.equal(router.ospf.routerId, '2.2.2.2');
    assert.equal(router.ospf.networks.length, 2);
    assert.equal(ping(), 1);
    lab.toggleProtocol(router, 'OSPF');
    await reload();
    assert.equal(ping(), 0);
    lab.toggleProtocol(router, 'OSPF');
    assert.equal(ping(), 1);
  }
});

test('QA39 | RIP 进程换号后每段 network 仍有段头，真实删除进程后才能断路', async () => {
  for (const cloud of modes) for (const split of modes) {
    const lab = createLab({ cloud });
    const { rows, router, ping, reload } = await processCase(lab, split, cloud, 'rip');
    assert.deepEqual(rows, valuesAt(n => ({ initial: n, before: n, after: n, identity: n, networks: 2, kept: true, length: rows[0].length })));
    assertQuiet(monitor(lab, () => lab.runCommand('rip 5')));
    assert.ok(lab.runCommand('undo rip 5').mutated);
    await reload();
    assert.equal(router.rip.process, '');
    assert.equal(ping(), 0);
  }
});

test('QA39 | PPP 与聚合成员重复提交不膨胀，新增不同项后读回仍保留；两个终端均测试', async () => {
  for (const cloud of modes) for (const popup of modes) for (const kind of ['ppp', 'trunk']) {
    const lab = createLab({ cloud });
    const { rows, items, other, run, reload, view, command, router } = duplicateCase(lab, kind, popup);
    assertQuiet(rows, { count: 1, raw: 0 });
    assertQuiet(monitor(lab, () => run(kind === 'ppp' ? 'PPP AUTHENTICATION-MODE CHAP' : 'trunkport GE0/0/1')));
    const history = lab.state.history.length;
    run(other);
    assert.equal(items().length, 2);
    assert.equal(lab.state.history.length, history + 1);
    const text = await reload();
    assert.match(text, /! keep/);
    assert.equal(items().length, 2);
    lab.undoTopology();
    lab.cli(lab.getNode(router.id), 'sys', view);
    assertQuiet(monitor(lab, () => lab.runCommand(command)));
    assert.equal(lab.state.redoHistory.length, 1);
    lab.redoTopology();
    assert.ok(lab.buildConfig(lab.getNode(router.id)).includes(other));
  }
});

test('QA40 | 应用相同画布尺寸不触发日志或覆盖坐标；实际缩放仍约束设备并可撤销', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, stage } = resizeCase(lab);
    assertQuiet(rows, { sameStage: true });
    const before = lab.state.history.length;
    lab.resizeStage(900, 600);
    assert.equal(lab.state.history.length, before + 1);
    assert.ok(lab.state.nodes.every(node => node.x <= lab.maxNodeX() && node.y <= lab.maxNodeY()));
    assertQuiet(monitor(lab, () => lab.resizeStage(850, 550)));
    lab.undoTopology();
    assert.deepEqual(copy(lab.state.stage), copy(stage));
  }
});

test('QA40 | 只点应用不应舍入标注，改文字不能移动它；有效小数坐标可修改并撤销', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, note, initial, apply } = noteCase(lab);
    assertQuiet(rows, { position: initial });
    const before = lab.state.history.length;
    apply({ text: 'new' });
    assert.equal(note.text, 'new');
    assert.deepEqual([note.x, note.y], initial);
    apply({ X: 333.25 });
    assert.deepEqual([note.x, note.y], [333.25, initial[1]]);
    assert.equal(lab.state.history.length, before + 2);
    lab.undoTopology();
    assert.equal(lab.getAnnotation(note.id).x, initial[0]);
  }
});
