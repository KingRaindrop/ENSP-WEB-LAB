import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { assertQuiet, bundleCase, copy, dnsCase, endpointCase, layoutCase, monitor, natCase, points,
  draftCase, powerCase, quiet, ripCase, saveCase, series, servicesCase, traceCase, valuesAt, zoomCase } from './gates-r9.mjs';
import { measureConfigCycles, measureReplays, measureRouteSearch, mutations } from './cascade-probes.mjs';

const modes = [false, true];
function checkEdit(lab, action, expected = 1) {
  const length = lab.state.history.length;
  lab.storageStats.reset();
  action();
  lab.clock.tick(800);
  assert.equal(lab.state.history.length - length, expected);
  assert.equal(lab.storageStats.sets, expected);
}

test('QA31 | 动态租约与无修改表单：同值保留租约及自定义备注，显式换 IP 才转为静态', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, pc, fields, apply } = endpointCase(lab);
    assertQuiet(rows, { lease: true, notes: true });
    fields.Mask = fields.Mask === '24' ? '255.255.255.0' : '24';
    fields.Mac = fields.Mac.toLowerCase().replaceAll('-', ':');
    assertQuiet(monitor(lab, apply, () => ({ lease: !!pc.dhcpLease })), { lease: true });
    fields.Ip = '192.168.55.80';
    checkEdit(lab, apply);
    assert.equal(pc.interfaces[0].ip, fields.Ip);
    assert.ok(!pc.dhcpLease && !lab.releaseDhcpLease(pc));
    lab.undoTopology();
    lab.clock.tick(800);
    const current = lab.getNode(pc.id);
    assert.equal(current.interfaces[0].ip, '');
    assert.ok(lab.requestDhcpLease(current).ok);
    const old = copy(current.dhcpLease);
    assert.equal(lab.releaseDhcpLease(current), true);
    assert.equal(old.ip, '192.168.55.2');
  }
});

test('QA31 | 服务面板默认值和同义输入不能制造修改，变更端口后只有新端口提供 HTTP', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, client, server, fields, apply } = servicesCase(lab);
    assertQuiet(rows, { notes: true, port: 80 });
    fields.HttpPort = '0080';
    assertQuiet(monitor(lab, apply));
    fields.HttpPort = '8088';
    checkEdit(lab, apply);
    const good = port => /200 OK/.test(lab.simulateHttpRequest(client, '10.10.10.10', port));
    assert.ok(good(8088) && !good(80));
    assertQuiet(monitor(lab, apply));
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services.http.port, 80);
  }
});

test('QA31 | 已处于目标电源状态不增加事件和网络修订，批量操作仍改变未达标设备', () => {
  for (const cloud of modes) for (const running of modes) {
    const lab = createLab({ cloud });
    const { rows, first, second } = powerCase(lab, running);
    assertQuiet(rows, { power: true });
    assertQuiet(monitor(lab, () => lab.setNodePower(first, running)));
    lab.setNodePower(second, !running);
    assert.equal(second.running, !running);
    const rev = lab.EnspLab.appStore.revisions.networkRev;
    if (running) lab.startSimulation(); else lab.pauseSimulation();
    assert.equal(lab.EnspLab.appStore.revisions.networkRev, rev + 1);
    assert.ok(lab.state.nodes.every(n => n.running === running));
    assert.equal(lab.state.running, running);
    assert.equal(lab.storageStats.sets, 0);
  }
});

test('QA32 | 相同配置合并不清空命中、选区、重做或重新创建对象；真正修改仍可撤销', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, apply, a, b, router, bundle } = bundleCase(lab);
    assertQuiet(rows, { hits: 1, sameNode: true, selected: true });
    bundle.configs[0].config = bundle.configs[0].config.replace('rule 5 permit', 'rule 5 deny');
    checkEdit(lab, apply);
    assert.equal(lab.runPing(a.id, b.id).result, 'Failed');
    lab.undoTopology();
    lab.handleNodeClick(router.id);
    const old = lab.getNode(router.id);
    assert.equal(lab.runPing(a.id, b.id).result, 'Success');
    bundle.configs[0].config = lab.buildConfig(old);
    assertQuiet(monitor(lab, apply, () => ({ same: lab.getNode(router.id) === old })), { same: true });
    assert.equal(lab.state.redoHistory.length, 1);
    lab.redoTopology();
    assert.equal(lab.runPing(a.id, b.id).result, 'Failed');
  }
});

test('QA32 | 重复保存零写入，临界配额不挤掉旧项目；新编辑、运行变化、自动存档缺失和失败重试仍可保存', () => {
  for (const cloud of modes) for (const limited of modes) {
    const lab = createLab({ cloud });
    assertQuiet(saveCase(lab, limited).rows, { other: true, same: true });
    const { PROJECTS_KEY, STORAGE_KEY } = lab.EnspLab.Constants;
    const saved = () => lab.savedProjects().find(item => item.id === lab.state.project.id).data;
    lab.startSimulation();
    assert.equal(lab.runPing('n1', 'n4').result, 'Success');
    assert.ok(lab.saveProject().ok);
    assert.equal(saved().packets.length, 1);
    assert.equal(lab.storageStats.byKey[PROJECTS_KEY], 1);
    assertQuiet(monitor(lab, () => lab.saveProject()));
    lab.localStorage.removeItem(STORAGE_KEY);
    lab.storageStats.reset();
    assert.ok(lab.saveProject().ok);
    assert.equal(lab.storageStats.byKey[STORAGE_KEY], 1);
    assert.equal(lab.storageStats.byKey[PROJECTS_KEY] || 0, 0);
    lab.addDevice('router');
    lab.storageStats.setWriteHook(key => { if (key === STORAGE_KEY) throw Error('auto failed'); });
    assert.equal(lab.saveProject().partial, true);
    assert.equal(saved().nodes.length, 5);
    lab.storageStats.setWriteHook(null);
    lab.storageStats.reset();
    assert.equal(lab.saveProject().ok, true);
    assert.equal(lab.storageStats.sets, 1);
    assert.equal(JSON.parse(lab.localStorage.getItem(STORAGE_KEY)).nodes.length, 5);
    lab.localStorage.removeItem(PROJECTS_KEY);
    assert.ok(lab.saveProject().ok);
    assert.equal(saved().nodes.length, 5);
    lab.localStorage.setItem(PROJECTS_KEY, '{bad');
    assert.equal(lab.saveProject().ok, false);
    assert.equal(lab.localStorage.getItem(PROJECTS_KEY), '{bad');
  }
});

test('QA32 | 事件快照容量前后：保存回执不能挤掉业务事件再触发写盘；新业务事件仍能保存', () => {
  for (const cloud of modes) for (const count of [119, 120, 121, 240]) {
    const lab = createLab({ cloud });
    lab.loadTemplate('campus');
    lab.state.events = Array.from({ length: count }, (_, i) => ({ source: 'LAB', message: `test ${i}` }));
    assert.ok(lab.saveProject().ok);
    assertQuiet(monitor(lab, () => lab.saveProject()));
    lab.log('info', 'LAB', 'new event');
    assert.ok(lab.saveProject().ok);
    assert.equal(lab.savedProjects()[0].data.events[0].message, 'new event');
    assert.equal(lab.storageStats.sets, 2);
  }
});

test('QA32 | 撤销后可见与隐藏草稿一致消解；仍有差异时必须保持离开警告、保护原文', async () => {
  for (const cloud of modes) for (const manualRaf of modes) for (const hide of modes) for (const extra of ['', '\n! keep']) {
    const result = await draftCase(createLab({ cloud, manualRaf }), hide, extra);
    assert.ok(result);
    assert.deepEqual(result.rows, valuesAt(n => ({ count: extra ? n : 0, warning: Boolean(extra), history: 1, redo: 1, writes: 0 })));
    assert.equal(result.displayed, !extra);
    assert.equal(result.retained, !!extra);
  }
});

test('QA33 | 末端断路或停机时上游 ACL 仍生效，首段全丢时不命中；正常与恢复均只计算一次', () => {
  for (const cloud of modes) for (const action of ['permit', 'deny']) {
    const lab = createLab({ cloud });
    for (const fault of ['down', 'off', 'loss', 'before', 'up']) {
      const { rows, source, router, dest } = traceCase(lab, action, fault);
      const received = fault !== 'before', first = action === 'permit' && received;
      assert.deepEqual(rows, valuesAt(n => ({ echo: received ? n : 0, ttl: first ? n : 0, acl: received && !first, arrived: first && fault === 'up', first })), `${fault}/${action}`);
      const original = copy(router.acls);
      const diagnosis = lab.EnspLab.Engine.Diagnostics;
      assertQuiet(monitor(lab, () => diagnosis.evaluateTracert(lab.currentComputeSnapshot(), source.id, dest.id)));
      assert.deepEqual(copy(router.acls), original);
      lab.state.links.forEach(link => { link.status = 'up'; link.loss = 0; });
      lab.setNodePower(dest, true);
      const trace = lab.runTracert(source.id, dest.id);
      assert.equal(trace.result, action === 'permit' ? 'Success' : 'Failed');
      assert.equal(router.acls[3100].rules[0].matches, original[3100].rules[0].matches + 1);
    }
  }
});

test('QA33 | DNS 自动选取可达网卡，手工指定不可达地址不能被绕过；无损/断链/恢复对照', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const mode of ['auto', 'bad', 'good', 'off', 'loss']) {
      const { rows, client, server } = dnsCase(lab, mode);
      const up = mode !== 'loss', resolved = up && mode !== 'bad';
      assert.deepEqual(rows, valuesAt(n => ({ dns: resolved ? n : 0, web: resolved ? n : 0, ip: up ? n : 0 })), mode);
      client.dns = '';
      lab.state.links[0].loss = 0;
      server.interfaces[0].status = 'up';
      assert.equal(lab.resolveDnsName('web.lab', client), '192.168.1.2');
    }
  }
});

test('QA33 | DNS 候选只读不学习；只给实际请求记账，拒绝 DNS 不能绕过，直连 HTTP 不受影响', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { client, server } = dnsCase(lab);
    lab.cli(server, 'sys', 'acl 3100', 'rule 5 permit udp destination-port eq dns', 'quit', 'int e0/0/2', 'traffic-filter inbound acl 3100');
    const snapshot = lab.currentComputeSnapshot();
    for (const node of [client, server]) snapshot.learnedTables.delete(node);
    const observe = () => [server.acls[3100].rules[0].matches, lab.arpTable(client).length];
    const dry = series(() => assert.equal(lab.EnspLab.Services.resolveDnsName(snapshot, 'web.lab', client, { countAcl: false }), '192.168.1.2'), observe);
    assert.deepEqual(dry, valuesAt(() => [0, 0]));
    const real = series(() => assert.equal(lab.resolveDnsName('web.lab', client), '192.168.1.2'), observe);
    assert.deepEqual(real, valuesAt(n => [n, 1]));
    lab.cli(server, 'sys', 'acl 3100', 'rule 5 deny udp destination-port eq dns');
    const blocked = series(() => {
      assert.equal(lab.resolveDnsName('web.lab', client), '');
      assert.match(lab.simulateHttpRequest(client, '192.168.1.2'), /200 OK/);
    }, observe);
    assert.deepEqual(blocked, valuesAt(n => [n, 1]));
  }
});

test('QA34 | 六点配置增长：VLAN、ACL、RIP、静态路由和未编辑对照；历史条数与实际编辑对应', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const kind of Object.keys(mutations)) {
      const rows = await measureConfigCycles(lab, kind, cloud ? '\r\n' : '\n', points);
      assert.deepEqual(rows.map(row => row.i), points);
      assert.deepEqual(rows.map(row => row.history), valuesAt(n => kind === 'control' ? 1 : 2 * n + 1));
      assert.ok(rows.every(row => row.same && row.length === rows[0].length && row.extraJson === 0), kind);
    }
  }
});

test('QA34 | NAT 全局地址池有无段分隔符均可撤销、读回、重加；CLI 重放不改变已保存的表', async () => {
  for (const cloud of modes) for (const separated of modes) {
    const lab = createLab({ cloud });
    const { rows, parsed, router, add } = await natCase(lab, separated, cloud ? '\r\n' : '\n');
    assert.ok(parsed);
    assert.deepEqual(rows, valuesAt(n => ({ removed: n, revived: 0, length: rows[0].length, kept: true })));
    assert.equal(router.interfaces[0].ip, '203.0.113.1');
    assert.ok(lab.runCommand(add).mutated);
    assert.equal(router.natAddressGroups.length, 1);
    assertQuiet(monitor(lab, () => assert.equal(lab.runCommand(add).mutated, false)));
    assert.match(lab.buildConfig(router), /nat address-group 3 /);
  }
});

test('QA34 | RIP 切换到被旧撤销指向的进程仍可通，其他进程不变，真实删除仍断路', async () => {
  for (const cloud of modes) for (const next of [2, 3]) {
    const lab = createLab({ cloud });
    const { rows, router, ping } = await ripCase(lab, next, cloud ? '\r\n' : '\n');
    assert.deepEqual(rows, valuesAt(n => ({ initial: n, before: n, after: n, length: rows[0].length, kept: true })));
    assert.equal(router.rip.version, '2');
    assert.equal(router.rip.networks.length, 2);
    if (next === 3) assert.match(lab.buildConfig(router), /undo rip 2/);
    assertQuiet(monitor(lab, () => assert.equal(lab.runCommand(`rip ${next}`).mutated, false)));
    assert.equal(lab.runCommand(`undo rip ${next}`).mutated, true);
    assert.equal(ping(), false);
  }
});

test('QA35 | 六点动画重放：仅有一个待处理计时器，结束后归零且不改写历史', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const replay = measureReplays(lab, points);
    assert.deepEqual(replay.counts, valuesAt(() => 1));
    assert.deepEqual(replay.recent, replay.expected);
    assert.deepEqual(replay.remaining, []);
    assert.equal(replay.pending, 0);
    assert.equal(lab.state.history.length, 1);
    assertQuiet(monitor(lab, () => lab.flashLinks(['l1', 'l2'])));
  }
});

test('QA35 | 未改布局不重复写入；滚动、变焦、重试与外部清空后仍保存实际状态', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    assertQuiet(layoutCase(lab).rows);
    const key = lab.EnspLab.Constants.UI_STATE_KEY;
    const data = () => JSON.parse(lab.localStorage.getItem(key));
    const viewport = lab.document.getElementById('stageViewport');
    viewport.scrollTop = 52;
    lab.saveUiState();
    assert.equal(data().stageScrollTop, 52);
    const changed = series(i => { viewport.scrollLeft = i; lab.saveUiState(); lab.saveUiState(); }, () => lab.storageStats.sets);
    assert.deepEqual(changed, points.map(n => n + 1));
    lab.storageStats.setWriteHook(() => { throw Error('test fault'); });
    lab.setZoom(1.25);
    assert.notEqual(data().zoom, 1.25);
    lab.storageStats.setWriteHook(null);
    lab.saveUiState();
    assert.equal(data().zoom, 1.25);
    lab.localStorage.removeItem(key);
    lab.saveUiState();
    assert.equal(data().zoom, 1.25);
  }
});

test('QA35 | 每次实际变焦只保存最终位置，不暴露新倍率加旧坐标，重复同倍率完全静默', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const { rows, viewport } = zoomCase(lab);
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, writes: n, final: true })));
    assert.deepEqual([lab.state.zoom, viewport.scrollLeft, viewport.scrollTop], [1, 100, 50]);
    assertQuiet(monitor(lab, () => lab.zoomAtViewportPoint(1, 90, 60)));
  }
});

test('QA33 | 三层透明中继在 1/2/4/8/16/32 层仍与普通中继同阶，备用路径不被合并掉', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const state of ['no-route', 'both', 'second']) {
      for (const depth of points) {
        const control = measureRouteSearch(lab, depth, state, 0, 'switch');
        for (const relay of ['l3switch', 'managed']) {
          const actual = measureRouteSearch(lab, depth, state, 0, relay);
          assert.deepEqual(actual.path, control.path);
          assert.equal(actual.physical, control.physical);
          assert.ok(actual.lookups <= control.lookups * 2, `depth=${depth}: ${actual.lookups}/${control.lookups}`);
          assert.equal(actual.path.length === 0, state === 'no-route');
          if (state === 'second') assert.equal(actual.path.at(-3), `b${depth - 1}`);
        }
      }
    }
  }
});

test('QA33 | 多跳断路时不能对每段前缀重复记首跳；纯诊断不得产生学习或命中', () => {
  for (const cloud of modes) for (const dynamic of modes) {
    const lab = createLab({ cloud });
    const nodes = lab.startLab(dynamic ? 'lab-ospf' : 'lab-static');
    const [a, b, first, middle] = dynamic ? nodes : [nodes[0], nodes[3], nodes[1], nodes[2]];
    for (const node of [first, middle]) {
      lab.cli(node, 'sys', 'acl 3130', 'rule 5 permit icmp icmp-type echo', 'quit', 'int g0/0/0', 'traffic-filter inbound acl 3130');
    }
    const flow = () => lab.EnspLab.Engine.Diagnostics.evaluateTracert(lab.currentComputeSnapshot(), a.id, b.id);
    const count = node => node.acls[3130].rules[0].matches;
    lab.state.links.at(-1).status = 'down';
    const hits = series(() => {
      const before = [count(first), count(middle)];
      flow();
      assert.deepEqual([count(first), count(middle)], before);
      assert.equal(lab.runTracert(a.id, b.id).result, 'Failed');
    }, () => [count(first), count(middle)]);
    // 静态路径仍能走到第二跳；OSPF 会撤销末端宣告，故障时只到第一跳。
    assert.deepEqual(hits, valuesAt(n => [n, dynamic ? 0 : n]));
    lab.state.links.at(-1).status = 'up';
    const restored = series(() => { assert.equal(lab.runTracert(a.id, b.id).result, 'Success'); }, () => [count(first), count(middle)]);
    assert.deepEqual(restored, valuesAt(n => [32 + n, dynamic ? n : 32 + n]));
  }
});
