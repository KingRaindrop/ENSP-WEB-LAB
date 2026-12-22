import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab, createMockElement } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { measureRouteSearch, readDeviceZip } from './cascade-probes.mjs';

const modes = [false, true];
const copy = value => JSON.parse(JSON.stringify(value));
const importText = (lab, text, name = 'record.txt') => lab.importProject({ target: { files: [new File([text], name)] } });

test('QA26 | 未编辑直接应用：全模板设备均不应改变项目、历史、网络修订和自动存档', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    let count = 0;
    for (const template of ALL_TEMPLATES) {
      const nodes = lab.startLab(template);
      lab.clock.tick(800);
      const { editRev, networkRev } = lab.EnspLab.appStore.revisions;
      const before = lab.EnspLab.lifecycleManager.editProbe();
      const history = lab.state.history.length;
      lab.storageStats.reset();
      for (const node of nodes) {
        lab.handleNodeClick(node.id);
        assert.equal(lab.applyConfig(), true);
        count++;
      }
      lab.clock.tick(800);
      assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true, template);
      assert.deepEqual([lab.state.history.length, lab.storageStats.sets], [history, 0]);
      assert.deepEqual([lab.EnspLab.appStore.revisions.editRev, lab.EnspLab.appStore.revisions.networkRev], [editRev, networkRev]);
    }
    assert.equal(count, 42);
  }
});

test('QA26 | 未改动的配置不能清零 ACL 命中、破坏重做或将 DHCP 租约变成静态地址', () => {
  const lab = createLab();
  const [src, , , router, dest] = lab.startLab('lab-acl');
  lab.cli(router, 'sys', 'sysname TEMP');
  lab.undoTopology();
  lab.handleNodeClick(router.id);
  assert.equal(lab.runPing(src.id, dest.id).result, 'Success');
  for (let i = 0; i < 16; i++) lab.applyConfig();
  assert.equal(lab.getNode(router.id).acls['3000'].rules[0].matches, 1);
  assert.equal(lab.state.redoHistory.length, 1);
  lab.loadTemplate('empty');
  const client = lab.addDevice('pc', null, { running: true });
  const server = lab.addDevice('router', null, { running: true });
  lab.addLink(client.id, server.id);
  lab.cli(server, 'sys', 'dhcp enable', 'ip pool LAB', 'network 192.168.55.0 mask 24', 'quit',
    'int g0/0/0', 'ip address 192.168.55.1 24', 'dhcp select global');
  lab.startSimulation();
  assert.ok(lab.requestDhcpLease(client).ok);
  lab.handleNodeClick(client.id);
  lab.applyConfig();
  assert.equal(client.dhcpLease?.ip, '192.168.55.2');
  assert.equal(lab.releaseDhcpLease(client), true);
  assert.equal(client.interfaces[0].ip, '');
  lab.handleNodeClick(server.id);
  lab.document.getElementById('configEditor').value = 'sysname APPLIED';
  const before = lab.state.history.length;
  assert.ok(lab.applyConfig());
  assert.deepEqual([server.name, lab.state.history.length], ['APPLIED', before + 1]);
});

test('QA26 | 只读终端记录包含表格、提示行或接口视图时也不能清空配置或凭空创建 PC', async () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [, router] = lab.startLab('lab-static');
    const before = lab.EnspLab.lifecycleManager.editProbe();
    for (const lines of [
      ['Enter system view, return user view with Ctrl+Z.', '[AR_Left]display version', 'Huawei Versatile Routing Platform Software'],
      ['[AR_Left]display ip interface brief', 'Interface  IP Address/Mask  Physical  Protocol', 'GE0/0/0 192.168.1.1/24 up up'],
      ['[AR_Left]interface GE0/0/0', '[AR_Left-GE0/0/0]display this', '[AR_Left-GE0/0/0]quit'],
      ['[AR_Left]display version', ' PC1 192.168.1.1 255.255.255.0'],
      ['[AR_Left]display current-configuration', 'Error: no configuration available.']
    ]) {
      await importText(lab, ['<AR_Left>system-view', ...lines, '[AR_Left]quit'].join('\n'));
      assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true, lines.join(';'));
      assert.match(lab.document.lastToast, /没有可应用/);
    }
    const full = ['<AR_Left>system-view', '[AR_Left]display current-configuration', '#', 'sysname AR_Left', '#',
      'interface GE0/0/0', ' ip address 198.51.100.1 24', ' mtu 1400', '#', 'return'].join('\n');
    await importText(lab, full);
    assert.equal(lab.getNode(router.id).interfaces[0].ip, '198.51.100.1');
    assert.match(lab.buildConfig(lab.getNode(router.id)), /mtu 1400/);
  }
});

test('QA27 | 同一设备撤销后以还原的配置为基线；删去草稿尾部注释不能无提示覆盖先前输入', async () => {
  for (const cloud of modes) for (const manualRaf of modes) for (const hide of modes) {
    const lab = createLab({ cloud, manualRaf });
    const [, left, right] = lab.startLab('lab-static');
    lab.saveProjectCopy();
    lab.cli(left, 'sys', 'sysname BRANCH');
    lab.clock.flushRaf();
    const editor = lab.document.getElementById('configEditor');
    const branch = editor.value;
    assert.match(branch, /sysname BRANCH/);
    editor.value += '\n! keep';
    if (hide) { lab.handleNodeClick(right.id); lab.clock.flushRaf(); }
    lab.undoTopology();
    if (hide) lab.handleNodeClick(left.id);
    lab.clock.flushRaf();
    assert.equal(lab.getNode(left.id).name, 'AR_Left');
    assert.equal(editor.value, branch + '\n! keep');
    editor.value = branch;
    const status = lab.EnspLab.lifecycleManager.getUnsavedState();
    assert.ok(status.hasDraft && status.needsUnloadWarning && status.needsSwitchConfirm);
    let asked = 0;
    lab.EnspEnhancements.showProjectSwitchDialog = async () => { asked++; return 'cancel'; };
    assert.equal(await lab.requestProjectSwitch(() => lab.loadTemplate('empty')), false);
    assert.equal(asked, 1);
    assert.equal(lab.state.redoHistory.length, 1);
    lab.redoTopology();
    lab.clock.flushRaf();
    assert.equal(lab.getNode(left.id).name, 'BRANCH');
    assert.equal(lab.EnspLab.lifecycleManager.hasUnappliedConfigDraft(), false);
  }
});

test('QA27 | 等待切换确认期间其他设备草稿增删或替换，旧的放弃决定失效；纯查看不误拦', async () => {
  for (const cloud of modes) for (const action of ['add', 'edit', 'remove', 'view']) {
    const lab = createLab({ cloud });
    const [, left, right] = lab.startLab('lab-static');
    const editor = lab.document.getElementById('configEditor');
    const select = node => lab.handleNodeClick(node.id);
    lab.saveProject();
    select(right);
    if (action !== 'add') editor.value = 'sysname B1';
    select(left);
    editor.value = 'sysname A1';
    let complete;
    lab.EnspEnhancements.showProjectSwitchDialog = () => new Promise(resolve => { complete = resolve; });
    const pending = lab.requestProjectSwitch(() => lab.loadTemplate('empty'));
    select(right);
    if (action === 'remove') editor.value = lab.buildConfig(right);
    if (action === 'edit' || action === 'add') editor.value = 'sysname B2';
    select(left);
    complete('discard');
    assert.equal(await pending, action === 'view');
    if (action === 'view') {
      assert.equal(lab.state.nodes.length, 0);
    } else {
      assert.equal(editor.value, 'sysname A1');
      select(right);
      assert.equal(editor.value, action === 'remove' ? lab.buildConfig(right) : 'sysname B2');
      assert.equal(lab.state.history.length, 1);
    }
  }
});

test('QA28 | 透明三层交换机不应把等价的静态路由前缀重复展开；故障、备路与首选均对照', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    for (const depth of [2, 4, 6, 8, 12, 16]) for (const outcome of ['no-route', 'both', 'second']) {
      const control = measureRouteSearch(lab, depth, outcome, 0, 'switch');
      for (const relay of ['l3switch', 'managed']) {
        const sample = measureRouteSearch(lab, depth, outcome, 0, relay);
        assert.deepEqual(sample.path, control.path);
        assert.equal(sample.physical, control.physical);
        assert.ok(sample.lookups <= control.lookups * 2, `${outcome}/${relay}/${depth}: ${sample.lookups} vs ${control.lookups}`);
      }
    }
  }
});

test('QA28 | 丢包位置决定可命中的 ACL：去程、回显和中间跳必须按实际可达前缀计数', () => {
  for (const cloud of modes) for (const method of ['runPing', 'runTracert']) {
    const lab = createLab({ cloud });
    const [allowed, denied, , router, dest] = lab.startLab('lab-acl');
    lab.cli(router, 'sys', 'acl 3001', 'rule 5 permit icmp icmp-type time-exceeded', 'rule 10 permit icmp icmp-type echo-reply',
      'quit', 'int g0/0/0', 'traffic-filter outbound acl 3001');
    const counters = () => Array.from([3000, 3001], id => Array.from(router.acls[id].rules, r => r.matches)).flat();
    const probe = node => lab[method](node.id, dest.id);
    const trace = method === 'runTracert';
    for (const index of [2, 3, -1, 2]) {
      const before = counters();
      lab.state.links.forEach((link, i) => { link.loss = i === index ? 100 : 0; });
      const snap = lab.currentComputeSnapshot();
      const dry = lab.EnspLab.Engine.Diagnostics.evaluateTracert(snap, allowed.id, dest.id);
      assert.equal(dry.result, index === -1 ? 'Success' : 'Failed');
      assert.deepEqual(counters(), before);
      for (let i = 0; i < 16; i++) {
        const yes = probe(allowed), no = probe(denied);
        assert.equal(yes.result, index === -1 ? 'Success' : 'Failed');
        assert.equal(no.result, 'Failed');
        assert.match(no.reason, index === 2 ? /100%/ : /ACL 3000/);
        if (index >= 0) assert.match(yes.reason, /100%/);
        if (trace) assert.equal(!!yes.hops[0].timeout, index === 2);
      }
      const delta = counters().map((value, i) => value - before[i]);
      assert.deepEqual(delta, index === 2 ? [0, 0, 0, 0] : [16, 16, trace ? 32 : 0, index === -1 ? 16 : 0]);
    }
  }
});

test('QA29 | DNS 全量替换不累计旧解析；显式停用不被保留的记录反向打开', () => {
  for (const cloud of modes) for (const enabled of modes) {
    const lab = createLab({ cloud });
    const [client, , , , server] = lab.startLab('lab-acl');
    client.type = 'client'; // 内置模板源是 PC，HTTP 正对照必须用支持 HttpClient 的终端。
    server.services.dns = { enabled, records: { 'old.lab': '10.10.10.10' } };
    const input = lab.buildConfig(server);
    const http = host => {
      const output = { textContent: '' };
      lab.runEndpointCommand({ querySelector: () => output }, client, `http ${host}/`);
      return output.textContent;
    };
    for (let i = 1; i <= 16; i++) {
      const host = `x${i}.lab`;
      lab.applyVrpConfig(server, input.replace('old.lab', host));
      assert.deepEqual(Object.keys(server.services.dns.records), [host]);
      assert.equal(server.services.dns.enabled, enabled);
      assert.equal(server.protocols.DNS, enabled);
      const xml = lab.buildPcXml(server);
      assert.equal((xml.match(/<Record /g) || []).length, 1);
      assert.ok(xml.includes(`host="${host}"`));
      assert.doesNotMatch(http('old.lab'), /200 OK/);
      assert.equal(/200 OK/.test(http(host)), enabled);
      assert.match(http('10.10.10.10'), /200 OK/);
    }
    lab.applyVrpConfig(server, input.replace(/^dns static .*$/m, ''));
    assert.deepEqual(Object.keys(server.services.dns.records), []);
    lab.EnspLab.Config.applyServerConfigLine(server, 'dns static alpha.lab 192.0.2.1');
    lab.EnspLab.Config.applyServerConfigLine(server, 'dns static beta.lab 192.0.2.2');
    assert.equal(Object.keys(server.services.dns.records).length, 2, '逐条指令仍应追加');
  }
});

test('QA29 | MAC 分类后绑定必须位于历史撤销之后，16 次设备 ZIP 读回不掉线、不新增条目', async () => {
  for (const cloud of modes) for (const popup of modes) for (const kind of ['all', 'same', 'other']) {
    const lab = createLab({ cloud });
    const [pc, dest, sw] = lab.startLab('lab-trunk-stick');
    const mac = lab.formatVrpMac(lab.nodeMac(pc));
    const id = kind === 'same' ? mac : kind === 'all' ? 'all' : '5489-9801-0002';
    const prev = `vlan 10\n mac-vlan mac-address ${mac}\n undo mac-vlan mac-address ${id}\n ! keep\n#\nvlan 10`;
    const text = lab.buildConfig(sw).replace(/^vlan 10$/m, prev);
    lab.applyVrpConfig(sw, cloud ? text.replaceAll('\n', '\r\n') : text);
    lab.cli(sw, 'sys', 'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable');
    const ping = () => lab.runPing(pc.id, dest.id).result;
    assert.equal(ping(), kind === 'other' ? 'Success' : 'Failed');
    const session = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: sw.id });
    const output = { textContent: '' };
    const run = cmd => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, sw, session, cmd) : lab.runCommand(cmd);
    assert.ok(run('sys').ok && run('vlan 10').ok);
    let length;
    for (let i = 0; i < 16; i++) {
      assert.ok(run(`mac-vlan mac-address ${mac} priority 3`).ok);
      assert.equal(ping(), 'Success');
      const raw = await readDeviceZip(lab, sw);
      assert.match(raw, /! keep/);
      assert.equal(raw.length, length ??= raw.length);
      assert.equal(sw.macVlans.length, 1);
      assert.equal(sw.macVlans[0].priority, '3');
      assert.equal(ping(), 'Success');
    }
  }
});

test('QA29 | 跨 VLAN 替换同一 MAC 后再删除，早先 VLAN 的旧绑定不能复活', async () => {
  const lab = createLab();
  const [, , sw] = lab.startLab('lab-trunk-stick');
  const mac = '5489-9801-0001';
  lab.applyVrpConfig(sw, `vlan 10\n mac-vlan mac-address ${mac}\n ! preserve\n#\nvlan 20\n mac-vlan mac-address ${mac}\n mac-vlan mac-address 5489-9801-0002\n#\nreturn`);
  assert.equal(sw.macVlans[0].vlan, '20');
  lab.cli(sw, 'sys', 'vlan 20', `undo mac-vlan mac-address ${mac}`);
  const raw = await readDeviceZip(lab, sw);
  assert.match(raw, /! preserve/);
  assert.deepEqual(Array.from(sw.macVlans, item => item.mac), ['5489-9801-0002']);
});

test('QA30 | 服务面板与原配置保持一致，反复修改后重读不能回滚端口、状态和域名', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [, , , , server] = lab.startLab('lab-acl');
    lab.applyVrpConfig(server, lab.buildConfig(server).replace('return', '! preserve\nreturn'));
    const values = { HttpEnabled: true, FtpEnabled: true, DnsEnabled: true, FtpPort: '2121', HttpRoot: 'www',
      FtpRoot: 'files', FtpUser: 'lab', FtpPassword: 'example', HttpIndex: 'TEST' };
    const form = { querySelector(selector) {
      const field = selector.match(/^#srv(\w+)-/)[1];
      return { checked: values[field], value: values[field] };
    } };
    for (let i = 0; i < 16; i++) {
      values.HttpPort = String(8080 + i);
      values.DnsEnabled = i % 2 === 0;
      values.DnsRecords = `site${i}.lab 10.10.10.10`;
      assert.ok(lab.applyServerServices(form, server));
      const text = lab.buildConfig(server);
      assert.match(text, /! preserve/);
      assert.equal((text.match(/^dns static /gm) || []).length, 1);
      lab.applyVrpConfig(server, text);
      assert.equal(server.services.http.port, 8080 + i);
      assert.equal(server.services.ftp.port, 2121);
      assert.equal(server.services.ftp.user, 'lab');
      assert.equal(server.services.dns.enabled, values.DnsEnabled);
      assert.deepEqual(Object.keys(server.services.dns.records), [`site${i}.lab`]);
    }
  }
});

test('QA30 | 同对象配置变更也要刷新终端窗口；保留未改字段的本地输入，不准回写旧端口和地址', () => {
  for (const cloud of modes) {
    const lab = createLab({ cloud });
    const [, , , , server] = lab.startLab('lab-acl');
    const win = createMockElement();
    win.dataset.endpointWindow = server.id;
    const controls = new Map();
    const field = selector => {
      if (!controls.has(selector)) controls.set(selector, createMockElement('input'));
      return controls.get(selector);
    };
    win.querySelector = field;
    field('[data-pc-form]').querySelector = field;
    const port = field('#srvHttpPort-n5'), ip = field('#pcIp-n5'), user = field('#srvFtpUser-n5');
    ip.value = '10.10.10.10';
    field('#pcMask-n5').value = '24';
    field('#pcGateway-n5').value = '10.10.10.1';
    field('#srvHttpEnabled-n5').checked = true;
    field('#srvFtpPort-n5').value = '21';
    port.value = '80';
    lab.bindEndpointWindow(win, server);
    lab.handleNodeClick(server.id);
    user.value = 'unsubmitted';
    const editor = lab.document.getElementById('configEditor');
    editor.value = editor.value.replace('http server enable port 80', 'http server enable port 8088').replace('10.10.10.10', '10.10.10.15');
    assert.ok(lab.applyConfig());
    for (let i = 0; i < 16; i++) win._refreshEndpoint(server);
    assert.deepEqual([String(port.value), ip.value, user.value], ['8088', '10.10.10.15', 'unsubmitted']);
    field('[data-apply-services]').click();
    field('[data-apply-pc]').click();
    assert.deepEqual([server.services.http.port, server.interfaces[0].ip], [8088, '10.10.10.15']);
    assert.match(lab.buildConfig(server), /http server enable port 8088/);
    win._cleanup();
  }
});
