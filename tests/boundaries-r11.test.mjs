import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab, createMockElement } from './lab.mjs';
import { points, monitor, startMeter, quiet, assertQuiet, valuesAt, copy } from './gates-r9.mjs';
import { networkWindow } from './edges-r10.mjs';
import { readDeviceZip } from './cascade-probes.mjs';
import { maskCase, changeAddress, boundsCase, folderPickCase, changedFolderCase, nicCase, renewCase, ripCase, sourceCase,
  ttlCase, macCase, vlanCase, importText, queryCase, partialCase, clientCase, restoredSaveCase, lateBackupCase } from './boundaries-r11.mjs';

const modes = [false, true];
function pendingRedo(lab) {
  lab.addAnnotationAt({ x: 160, y: 240 });
  lab.undoTopology();
  lab.clock.tick(850);
  assert.equal(lab.state.redoHistory.length, 1);
  return lab.state.redoHistory[0];
}

test('QA41 | 属性栏掩码等价改写与 IP 空白不接管租约；非法掩码拒绝、真实地址只提交一次', () => {
  for (const cloud of modes) for (const ipOnly of modes) {
    const lab = createLab({ cloud });
    const { rows, pc } = maskCase(lab, ipOnly);
    assertQuiet(rows, { lease: true, mask: '255.255.255.0', ip: '192.168.55.2' });
    const redo = pendingRedo(lab), live = lab.getNode(pc.id);
    const read = startMeter(lab);
    for (const value of ['24', '255.0.255.0', '33']) {
      assert.equal(changeAddress(lab, live, 'nodeMask', value), '255.255.255.0');
      lab.clock.tick(700);
      assert.deepEqual(read(), quiet);
    }
    assert.equal(lab.state.redoHistory[0], redo);
    assert.equal(live.dhcpLease.ip, '192.168.55.2');
    changeAddress(lab, live, ipOnly ? 'nodeIp' : 'nodeMask', ipOnly ? '192.168.55.42' : '25');
    lab.clock.tick(700);
    assert.equal(live.dhcpLease, undefined);
    assert.equal(live.interfaces[0][ipOnly ? 'ip' : 'mask'], ipOnly ? '192.168.55.42' : '25');
    assert.deepEqual([read().history, read().redo, read().writes, read().network], [1,-1,1,1]);
    assert.equal(lab.releaseDhcpLease(live), false);
  }
});

test('QA41 | 收缩画布约束标注、保留内部小数；单次撤销和重做同时恢复画布及标注', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    assert.deepEqual(boundsCase(lab).rows, valuesAt(n => ({ outside: 0, kept: n, restored: n, x: 790, y: 510 })));
    lab.loadTemplate('empty');
    lab.resizeStage(1800, 1100);
    lab.addAnnotationAt({ x: 1510.45, y: 802.64 });
    const original = copy(lab.state.annotations);
    const read = startMeter(lab);
    lab.resizeStage(900, 600);
    lab.clock.tick(700);
    assert.deepEqual([read().writes, read().history, read().network], [1,1,0]);
    assertQuiet(monitor(lab, () => lab.resizeStage(900, 600)));
    lab.undoTopology();
    assert.deepEqual(copy(lab.state.annotations), original);
    assert.equal(lab.state.stage.width, 1800);
    lab.redoTopology();
    assert.deepEqual(copy(lab.state.annotations), [{ ...original[0], x: 790, y: 510 }]);
  }
});

test('QA41 | 旧档越界标注原样应用静默；只改文字或单轴不能偷偷重写另一轴', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const data = lab.serialize();
  data.annotations = [{ id: 't1', text: 'legacy', x: 3000.5, y: 1899.25 }];
  lab.hydrate(data);
  const note = lab.getAnnotation('t1');
  const apply = (text = note.text, x = note.x) => {
    const original = lab.document.getElementById;
    const button = createMockElement('button');
    for (const [k,v] of Object.entries({ Text: text, X: x, Y: note.y })) original(`annotation${k}`).value = String(v);
    lab.document.getElementById = id => id === 'applyAnnotation' ? button : original(id);
    try { lab.bindAnnotationInspector(note); } finally { lab.document.getElementById = original; }
    button.click();
  };
  assertQuiet(monitor(lab, () => apply()));
  apply('renamed');
  assert.deepEqual([note.text, note.x, note.y], ['renamed', 3000.5, 1899.25]);
  apply('renamed', 200.1);
  assert.deepEqual([note.x, note.y], [200.1, 1899.25]);
});

test('QA42 | 重选相同 HTTP/FTP 文件夹不提交端口、改备注或换文件；不同内容、撤销及显式应用仍生效', async () => {
  for (const cloud of modes) for (const key of ['http','ftp']) {
    const lab = createLab({ cloud });
    const { rows, pick, win, server, port } = await folderPickCase(lab, key);
    assertQuiet(rows, { same: true, port: 80, notes: true, draft: '8099' });
    const read = startMeter(lab);
    await pick(null);
    lab.clock.tick(700);
    assert.deepEqual(read(), quiet);
    port.value = '0';
    await pick('AB'); // 同文件名、同大小、同时间戳，只有内容变化
    lab.clock.tick(700);
    assert.equal(server.services[key].files[0].content, 'AB');
    if (key === 'http') assert.equal(server.services.http.index, 'AB');
    assert.deepEqual([read().history, read().writes, server.services.http.port, port.value], [1,1,80,'0']);
    assert.equal(lab.applyServerServices(win, server), false);
    port.value = '8099';
    assert.ok(lab.applyServerServices(win, server));
    assert.equal(server.services.http.port, 8099);
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services.http.port, 80);
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services[key].files[0].content, 'OK');
  }
});

test('QA42 | 设备已有原文时真实换目录不能写进过期对象：逐次核对活动服务、自动存档和 HTTP 原文', async () => {
  for (const cloud of modes) for (const key of ['http','ftp']) {
    const lab = createLab({ cloud });
    const { rows, server } = await changedFolderCase(lab, key);
    assert.deepEqual(rows, valuesAt(n => ({ history: n, redo: 0, writes: n, events: n, edits: n, network: n,
      runtime: 0, unchanged: false, served: n, persisted: n, text: server.services[key].enabled ? n : 0 })));
    const files = server.services[key].files;
    lab.buildStructuredConfig(server);
    assert.equal(server.services[key].files, files);
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services[key].files[0].content, 'body-31');
    lab.redoTopology();
    assert.equal(lab.getNode(server.id).services[key].files[0].content, 'body-32');
  }
});

test('QA42 | 首个地址从二口切回一口不串用掩码；切回原网卡可取回草稿，同口换 IP 仍可应用', () => {
  for (const cloud of modes) for (const mode of ['switch', 'different', 'same']) {
    const lab = createLab({ cloud });
    const { rows, server, input, field, editor, original } = nicCase(lab, mode);
    assert.deepEqual(rows, valuesAt(n => {
      const count = mode === 'same' ? n : 0;
      return { shown: n, oldMask: count, wrong: 0, retained: count, writes: count, edits: count };
    }));
    if (mode === 'same') continue;
    editor.value = original;
    lab.applyConfig();
    assert.deepEqual([input('Ip').value, input('Mask').value], ['192.168.2.1','16']);
    field('[data-apply-pc]').click();
    assert.equal(server.interfaces[1].mask, '16');
    assert.equal(server.interfaces[0].ip, '');
  }
});

test('QA42 | 网卡切换到下一帧前点应用不能串写；刷新后明确修改只写目标口', () => {
  const lab = createLab({ manualRaf: true });
  const { server, input, field, editor, original } = nicCase(lab);
  input('Mask').value = '25';
  editor.value = original;
  assert.ok(lab.applyConfig());
  const before = lab.state.history.length;
  field('[data-apply-pc]').click();
  assert.equal(lab.state.history.length, before);
  assert.equal(server.interfaces[1].mask, '24');
  lab.clock.flushRaf();
  input('Mask').value = '26';
  field('[data-apply-pc]').click();
  assert.equal(server.interfaces[1].mask, '26');
  assert.equal(server.interfaces[0].ip, '');
});

test('QA42 | DHCP 按钮和命令等值续租不重绑、不刷新草稿；断链拒绝，分配变化与释放照常', () => {
  for (const cloud of modes) for (const button of modes) {
    const lab = createLab({ cloud });
    const { rows, pc, router, renew, input, win } = renewCase(lab, button);
    assertQuiet(rows, { same: true, ip: '192.168.55.2', draft: true });
    const lease = pc.dhcpLease;
    lab.state.links[0].status = 'down';
    assert.equal(lab.requestDhcpLease(pc).ok, false);
    assertQuiet(monitor(lab, renew));
    assert.equal(pc.dhcpLease, lease);
    lab.state.links[0].status = 'up';
    router.dhcpPools[0].dns = '192.168.55.53';
    const read = startMeter(lab);
    renew();
    assert.notEqual(pc.dhcpLease, lease);
    assert.equal(input('Dns').value, '192.168.55.53');
    assert.deepEqual([read().history,read().runtime,read().network,read().writes], [0,1,1,0]);
    lab.runEndpointCommand(win, pc, 'ipconfig /release');
    assert.equal(pc.interfaces[0].ip, '');
    assertQuiet(monitor(lab, () => lab.runEndpointCommand(win, pc, 'ipconfig /release')));
    renew();
    assert.equal(pc.interfaces[0].ip, '192.168.55.2');
  }
});

test('QA43 | RIP 同前缀：物理断线、本端关口、另一端关口等价，备路也坏才断，恢复直连优先', () => {
  for (const cloud of modes) for (const fault of ['link','peer','local','up']) {
    const lab = createLab({ cloud });
    const { rows, a, sw, main, backup, ping, table } = ripCase(lab, fault);
    assert.deepEqual(rows, valuesAt(n => ({ direct: fault === 'up' ? n : 0, rip: fault === 'up' ? 0 : n, sent: n, via: fault === 'up' ? 0 : n })));
    assertQuiet(monitor(lab, table));
    backup.status = 'down';
    if (fault !== 'up') {
      assert.equal(ping().result, 'Failed');
      assert.doesNotMatch(table(), /192\.168\.2\.0\/24 (Direct|RIP)/);
    }
    main.status = backup.status = a.interfaces[1].status = sw.interfaces[0].status = 'up';
    assert.match(table(), /192\.168\.2\.0\/24 Direct/);
    assert.doesNotMatch(table(), /192\.168\.2\.0\/24 RIP/);
    assert.equal(ping().result, 'Success');
    assert.match(lab.EnspLab.CLI.inferRoutes(a).join('\n'), /Direct/);
  }
});

test('QA43 | 路由器出接口选源不依赖远端在线；仍尊重强制源、无地址保护和真实回程故障', () => {
  for (const cloud of modes) for (const mode of ['off','cut','unknown','forced','healthy']) {
    const lab = createLab({ cloud });
    const { rows, a, b, pc, send } = sourceCase(lab, mode);
    assert.deepEqual(rows, valuesAt(n => ({ source: n, first: n, success: mode === 'healthy' ? n : 0, hits: n })));
    if (mode !== 'off') continue;
    const forced = send({ sourceIp: '192.168.1.1' });
    assert.equal(forced.sourceIp, '192.168.1.1');
    assert.ok(forced.hops[0].timeout);
    assert.equal(b.acls[3100].rules[0].matches, 32);
    lab.cli(a, 'tracert 192.168.2.10');
    assert.equal(lab.state.packets[0].hops[0].ip, '10.0.0.2');
    pc.running = true;
    assert.equal(send().result, 'Success');
    pc.interfaces[0].ip = '';
    assert.ok(!send().hops.some(h => !h.timeout));
    assert.equal(b.acls[3100].rules[0].matches, 34);
  }
});

test('QA43 | 回显 TTL 只按回程的三层转发数扣减；交换中继与设备名不干扰，失败时不显示虚假 TTL', () => {
  for (const cloud of modes) for (const routed of modes) {
    const lab = createLab({ cloud });
    const { rows } = ttlCase(lab, routed);
    assert.deepEqual(rows, valuesAt(depth => ({ depth, ok: true, ttl: routed ? 255 - depth : 128 })));
    const [a, relay] = lab.state.nodes, b = lab.state.nodes.at(-1);
    relay.name = 'x -> y -> z';
    const packet = lab.runPing(a.id, b.id);
    const expected = routed ? 223 : 128;
    assert.equal(packet.replyTtl, expected);
    assert.match(lab.formatVrpPing(packet, b), new RegExp('ttl=' + expected));
    assert.match(lab.formatPcPing(packet, b), new RegExp('TTL=' + expected));
    lab.state.links[0].status = 'down';
    const failed = lab.runPing(a.id, b.id);
    assert.equal(failed.result, 'Failed');
    assert.doesNotMatch(lab.formatPcPing(failed, b) + lab.formatVrpPing(failed, b), /ttl=/i);
  }
});

test('QA43 | 应答者决定初始 TTL，含非对称回程、无 DOM 命令执行和故障恢复', () => {
  const lab = createLab();
  const [left, first, last, right] = lab.startLab('lab-static');
  assert.equal(lab.runPing(left.id, first.id).replyTtl, 255);
  assert.equal(lab.runPing(first.id, left.id).replyTtl, 128);
  const relay = lab.addDevice('router', null, { running: true });
  for (const [node, i, ip] of [[first,2,'10.3.0.1'], [relay,0,'10.3.0.2'], [last,2,'10.4.0.1'], [relay,1,'10.4.0.2']]) {
    Object.assign(node.interfaces[i], { ip, mask: '30' });
  }
  for (const [node, i] of [[first,0],[last,1]]) lab.addLink(node.id, relay.id, { aPort: node.interfaces[2].name, bPort: relay.interfaces[i].name });
  last.routes[0].nextHop = '10.4.0.2';
  relay.routes.push({ dest: '192.168.1.0', mask: '24', nextHop: '10.3.0.1' });
  const packet = lab.runPing(left.id, right.id);
  assert.equal(packet.result, 'Success');
  assert.equal(packet.pathIds.includes(relay.id), false);
  assert.equal(packet.replyTtl, 125);
  const cli = lab.EnspLab.CLI, session = cli.createSession({ nodeId: left.id, projectId: lab.state.project.id });
  const result = cli.executeCommand({ snapshot: lab.currentComputeSnapshot(), selectedNodeId: left.id,
    projectId: lab.state.project.id, getNode: lab.getNode, source: 'headless' }, session, 'ping 192.168.2.10');
  assert.match(result.outputs[0].text, /TTL=125/);
  last.routes[0].nextHop = '10.0.0.1';
  assert.equal(lab.runPing(left.id, right.id).replyTtl, 126);
});

test('QA44 | MAC-VLAN 重复绑定不改变顺序或截断重做；改优先级、跨 VLAN 和真实删除经 ZIP 生效', async () => {
  for (const cloud of modes) for (const alternate of modes) {
    const lab = createLab({ cloud });
    const { rows, sw, binding, other } = macCase(lab, alternate);
    assertQuiet(rows, { count: 2, sameText: true, first: '3' });
    const redo = pendingRedo(lab), live = lab.getNode(sw.id), ui = networkWindow(lab, live);
    ui.submit('sys');
    ui.submit('vlan 10');
    assertQuiet(monitor(lab, i => ui.submit(i % 2 ? binding.replace('5489-9801-0001','54:89:98:01:00:01') : other)));
    assert.equal(lab.state.redoHistory[0], redo);
    ui.submit(binding.replace('priority 3', 'priority 6'));
    assert.equal(lab.state.redoHistory.length, 0);
    assert.match(await readDeviceZip(lab, live), /5489-9801-0001 priority 6/);
    ui.submit('quit');
    ui.submit('vlan 20');
    ui.submit(binding);
    await readDeviceZip(lab, live);
    assert.equal(live.macVlans.find(b => b.mac.endsWith('0001')).vlan, '20');
    ui.submit('undo mac-vlan mac-address 5489-9801-0001');
    await readDeviceZip(lab, live);
    assert.deepEqual(Array.from(live.macVlans, b => b.mac), ['5489-9801-0002']);
    ui.win._cleanup();
  }
});

test('QA44 | 补零 VLAN 与规范段头共用一个身份，删除后不复活，重新创建有效，保留其他 VLAN 原文', async () => {
  for (const cloud of modes) for (const id of ['010','10','10\n#\nvlan 010']) {
    const lab = createLab({ cloud });
    const { rows, sw, reload } = await vlanCase(lab, id, cloud ? '\r\n' : '\n');
    assert.deepEqual(rows, valuesAt(n => ({ removed: n, alive: 0, mac: 0, kept: n, length: rows[0].length, bytes: n * rows[0].length })));
    assert.ok(lab.runCommand('vlan 10').ok);
    const text = await reload();
    assert.equal(sw.vlans.filter(v => v === '10').length, 1);
    assert.ok(sw.vlans.includes('20'));
    assert.equal(sw.macVlans.length, 0);
    assert.match(text, /! keep/);
    if (cloud) assert.equal(text.includes('\r\n'), true);
  }
});

test('QA44 | 导入查询、帮助回显、视图缩写不能清掉地址、路由、命中或重做；完整配置回显仍可导入', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, r, ping } = await queryCase(lab);
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, lost: 0, stopped: 0, refused: n })));
    const redo = pendingRedo(lab);
    const read = startMeter(lab);
    const commands = ['disp ip int br','inter GE0/0/0','ret','?','help','q','clear','reset acl counter'];
    const prefix = `<${r.name}>system-view\n[${r.name}]`;
    for (let i = 1; i <= points.at(-1); i++) {
      const command = commands[(i - 1) % commands.length];
      await importText(lab, prefix + command + (['help','?', 'disp ip int br'].includes(command) ? '\nPC1 192.168.1.1 255.255.255.0' : ''));
      lab.clock.tick(700);
      assert.match(lab.document.lastToast, /没有可应用/);
      if (points.includes(i)) {
        assert.deepEqual(read(), quiet);
        assert.equal(lab.state.redoHistory[0], redo);
        assert.ok(ping());
      }
    }
    await importText(lab, prefix + `disp cu\n#\nsysname ${r.name}\ninterface GE0/0/0\n ip address 198.51.100.1 24\n#\nreturn`);
    assert.equal(lab.getNode(r.id).interfaces[0].ip, '198.51.100.1');
    assert.equal(ping(), false);
    lab.undoTopology();
    assert.ok(ping());
    await importText(lab, prefix + `inter g0/0/0\n[${r.name}-GE0/0/0]ip add 192.0.2.1 24`);
    assert.equal(lab.getNode(r.id).interfaces[0].ip, '192.0.2.1');
  }
});

test('QA45 | 另存第二步失败重试不再创建或淘汰历史，容量恢复只补一次自动存档，后续主动另存仍是独立副本', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, first, id } = partialCase(lab);
    assert.ok(first.partial && first.projectsWritten && first.copyId === id);
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, failed: n, count: 3, sameCopy: true, active: true, other: true, source: true })));
    const { STORAGE_KEY, PROJECTS_KEY } = lab.EnspLab.Constants;
    const history = lab.localStorage.getItem(PROJECTS_KEY);
    const saved = lab.saveProjectCopy();
    assert.ok(saved.ok && saved.historyCurrent && !saved.projectsWritten && saved.autosaveWritten);
    assert.equal(lab.state.project.id, id);
    assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).project.id, id);
    assert.equal(lab.localStorage.getItem(PROJECTS_KEY), history);
    assert.equal(lab.storageStats.sets, 1);
    assertQuiet(monitor(lab, () => lab.saveProject()));
    assert.ok(lab.saveProjectCopy().ok);
    assert.notEqual(lab.state.project.id, id);
    assert.equal(lab.savedProjects().length, 4);
  }
});

test('QA45 | 改内容、发包、更名、删除或外部改写副本后不得误认成旧重试；同 ID 重载也不复用', () => {
  for (const change of ['edit','runtime','name','delete','external','reload']) {
    const lab = createLab();
    const { id } = partialCase(lab);
    const { PROJECTS_KEY } = lab.EnspLab.Constants;
    if (change === 'edit') lab.addDevice('router');
    if (change === 'runtime') { lab.startSimulation(); lab.runPing('n1','n4'); }
    if (change === 'name') lab.document.getElementById('projectNameInput').value = 'independent';
    if (change === 'delete') lab.localStorage.setItem(PROJECTS_KEY, JSON.stringify(lab.savedProjects().filter(p => p.id !== id)));
    if (change === 'external') {
      const history = lab.savedProjects();
      history[0].data.nodes[0].name = 'external';
      lab.localStorage.setItem(PROJECTS_KEY, JSON.stringify(history));
    }
    if (change === 'reload') lab.hydrate(lab.serialize());
    const saved = lab.saveProjectCopy();
    assert.ok(saved.ok && saved.projectsWritten && saved.copyId !== id, change);
    const old = lab.savedProjects().find(p => p.id === id);
    assert.equal(Boolean(old), change !== 'delete');
    if (change === 'external') assert.equal(old.data.nodes[0].name, 'external');
    if (change === 'edit') assert.equal(lab.savedProjects()[0].data.nodes.length, 5);
    if (change === 'runtime') assert.equal(lab.savedProjects()[0].data.packets.length, 1);
  }
});

test('QA45 | 相同内容撤销后重新保存不能受 running 键位置影响；真实关机和随后恢复都能保存', () => {
  for (const cloud of modes) for (const restore of modes) {
    const lab = createLab({ cloud });
    const { rows } = restoredSaveCase(lab, restore);
    assertQuiet(rows, { reordered: restore, power: true });
    const pc = lab.state.nodes[0];
    for (const power of [false, true]) {
      lab.setNodePower(pc, power);
      assert.ok(lab.saveProject().projectsWritten);
      assert.equal(lab.savedProjects()[0].data.nodes[0].running, power);
      assertQuiet(monitor(lab, () => lab.saveProject()));
    }
    if (restore) {
      lab.redoTopology();
      assert.equal(lab.state.annotations.length, 1);
      assert.equal(lab.state.nodes[0].running, true);
    }
  }
});

test('QA45 | HttpClient 与控制台正常 GET 不产生项目草稿、切换警告或重复保存；真实编辑带回请求偏好', async () => {
  for (const cloud of modes) for (const mode of ['panel','console']) {
    const lab = createLab({ cloud });
    const { rows, client, window } = clientCase(lab, mode);
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, ok: n, warned: 0 })));
    const redo = pendingRedo(lab), live = lab.getNode(client.id);
    assertQuiet(monitor(lab, () => {
      lab.runClientHttpGet(window, live);
      assert.ok(lab.saveProject().unchanged);
    }));
    let prompts = 0;
    lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'cancel'; };
    await lab.requestProjectSwitch(() => false);
    assert.equal(prompts, 0);
    assert.equal(lab.state.redoHistory[0], redo);
    changeAddress(lab, live, 'nodeIp', '10.1.1.3');
    assert.equal(lab.state.redoHistory.length, 0);
    await lab.requestProjectSwitch(() => false);
    assert.equal(prompts, 1);
    assert.ok(lab.saveProject().projectsWritten);
    const saved = lab.savedProjects()[0].data.nodes[0];
    assert.deepEqual([saved.clientHost,saved.clientPort,saved.clientUrl,saved.interfaces[0].ip], ['www.lab.local',80,'/','10.1.1.3']);
  }
});

test('QA45 | 防抖期间外部写入截断/结构损坏的存档不可覆盖；合法存档仍会更新，确认后恢复写入', async () => {
  for (const cloud of modes) for (const mode of ['broken','nested','valid']) {
    const lab = createLab({ cloud });
    const { rows, key, raw } = lateBackupCase(lab, mode);
    const valid = mode === 'valid';
    for (const [index, n] of points.entries()) {
      const row = rows[index];
      assert.deepEqual([row.history, row.edits, row.retained, row.overwritten, row.writes, row.protected],
        [n, n, n, valid ? n : 0, valid ? n : 0, !valid]);
    }
    if (valid) {
      assert.equal(JSON.parse(lab.localStorage.getItem(key)).annotations.length, 32);
      continue;
    }
    assert.equal(lab.downloadCorruptBackup(), raw);
    assert.ok(lab.saveProject().corruptProtected);
    assert.equal(lab.localStorage.getItem(key), raw);
    assert.equal(lab.savedProjects()[0].data.annotations.length, 32);
    assertQuiet(monitor(lab, () => lab.saveProject()));
    assert.ok((await lab.confirmReplaceCorruptBackup(true)).ok);
    assert.equal(JSON.parse(lab.localStorage.getItem(key)).annotations.length, 32);
    lab.addAnnotationAt({ x: 55, y: 65 });
    lab.clock.tick(700);
    assert.equal(JSON.parse(lab.localStorage.getItem(key)).annotations.length, 33);
  }
});

test('QA45 | 手动保存先发现外部损坏也只写历史，确认前外部又改写时不覆盖其他页面的新内容', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    lab.startLab('lab-static');
    const key = lab.EnspLab.Constants.STORAGE_KEY;
    lab.saveProject();
    const valid = lab.localStorage.getItem(key);
    lab.rawStorage.set(key, '{bad');
    lab.storageStats.reset();
    const result = lab.saveProject();
    assert.ok(result.ok && result.corruptProtected && result.historyCurrent && !result.projectsWritten);
    assert.equal(lab.storageStats.sets, 0);
    lab.rawStorage.set(key, valid);
    const stale = await lab.confirmReplaceCorruptBackup(true);
    assert.equal(stale.ok, false);
    assert.equal(lab.localStorage.getItem(key), valid);
    assert.equal(lab.state.corruptedSavedRaw, '{bad');
    assert.equal(lab.storageStats.sets, 0);
  }
});
