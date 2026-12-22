import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { createLab } from './lab.mjs';

test('QA1 | 主入口未就绪时增强模块仍报告原始异常，入口就绪后沿用日志与静默语义', async () => {
  const messages = [];
  const context = vm.createContext({ console: { error: (...args) => messages.push(args.join(' ')) } });
  context.window = context;
  vm.runInContext(readFileSync(new URL('../app-improvements.js', import.meta.url), 'utf8'), context);
  assert.equal(await context.safeAsync(async () => { throw Error('offline sample'); }, '导入'), null);
  assert.match(messages.join('\n'), /导入失败: offline sample/);
  const logs = [], prompts = [];
  context.log = (...args) => logs.push(args);
  context.toast = text => prompts.push(text);
  context.handleError(Error('silent'), '读取', true);
  context.handleError(Error('visible'), '写入');
  assert.deepEqual(logs, [['bad', 'ERROR', '读取失败: silent'], ['bad', 'ERROR', '写入失败: visible']]);
  assert.deepEqual(prompts, ['❌ 写入失败: visible']);
});

test('QA1 | 所有视图中的命令及别名经展开后仍回到原注册项', () => {
  for (const cloud of [false, true]) {
    const registry = createLab({ cloud }).EnspLab.CLI.Registry;
    const failures = [];
    for (const view of registry.ALL_VIEWS) {
      for (const entry of registry.getCommandsForView(view)) {
        for (const text of [entry.command, ...entry.aliases]) {
          const match = registry.matchCommand(registry.expandCliCommand(text), view);
          if (match.entry !== entry || match.illegalView) failures.push(`${view}: ${text}`);
        }
      }
    }
    assert.deepEqual(failures, []);
    assert.equal(registry.expandCliCommand('Dis int GE0/0/1'), 'display interface GE0/0/1');
    assert.equal(registry.expandCliCommand('dis int br'), 'display interface brief');
  }
});

test('QA1 | 接口缩写、空白与大小写不生成重复端口，逻辑接口不能接线', () => {
  const { Utils, Graph } = createLab().EnspLab;
  const node = { interfaces: [{ name: 'GE0/0/1' }, { name: 'Ethernet0/0/2' }] };
  for (const name of ['g 0/0/1', ' Gi 0/0/1', '  GigabitEthernet0/0/1 ', 'gig 0/0/1']) {
    assert.equal(Graph.findInterface(node, name), node.interfaces[0]);
    assert.equal(Graph.ensureInterface(node, name), node.interfaces[0]);
  }
  assert.equal(Graph.ensureInterface(node, ' eth 0/0/2'), node.interfaces[1]);
  assert.equal(node.interfaces.length, 2);
  for (const name of ['  ', ' Vlanif 10', ' GE0/0/1.100 ', ' Loopback0']) assert.equal(Utils.isPhysicalPort({ name }), false);
});

test('QA1 | 通用拓扑导入不能通过带空格的别名绕过端口占用校验', async () => {
  const lab = createLab();
  const before = lab.EnspLab.lifecycleManager.editProbe();
  const data = {
    devices: [{ id: 'R', type: 'router' }, { id: 'S1', type: 'switch' }, { id: 'S2', type: 'switch' }],
    edges: [{ source: 'R', target: 'S1', aPort: 'GE0/0/0' }, { source: 'R', target: 'S2', aPort: 'g 0/0/0' }]
  };
  await lab.importProject({ target: { files: [new File([JSON.stringify(data)], 'alias.json')] } });
  assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true);
  assert.match(lab.document.lastToast, /冲突|占用/);
});

test('QA2 | 延迟的云保存回执不能改写新模板、同 ID 重载或后续本地保存的基线', async () => {
  for (const change of ['template', 'same-id', 'local-save', 'edit']) {
    const lab = createLab({ cloud: true, cloudSync: true });
    const lifecycle = lab.EnspLab.lifecycleManager;
    let finish;
    lab.fetch = async (path, options) => options.method === 'POST'
      ? new Promise(resolve => { finish = () => resolve(Response.json({ ok: true })); })
      : Response.json({ projects: [] });
    lab.startLab('lab-static');
    const saving = lab.document.getElementById('cfSaveBtn').click();
    if (change === 'template') lab.loadTemplate('lab-ospf');
    else if (change === 'same-id') lab.hydrate(lab.serialize(), { savedToHistory: false });
    else {
      lab.addDevice('pc');
      if (change === 'local-save') assert.ok(lab.saveProject().ok);
    }
    const before = lifecycle.getUnsavedState();
    finish();
    await saving;
    const after = lifecycle.getUnsavedState();
    assert.equal(after.needsSwitchConfirm, before.needsSwitchConfirm, change);
    assert.equal(after.savedToHistory, before.savedToHistory, change);
    assert.equal(after.untouchedTemplate, before.untouchedTemplate, change);
  }
});

test('QA2 | 存储写入失败时保留上次保存时间，重试成功后再提交时间和基线', async () => {
  const key = 'ensp-web-lab-autosave-v2';
  for (const corrupt of [false, true]) {
    const lab = createLab({ initialStorage: corrupt ? { [key]: '{bad' } : null });
    const previous = '2020-02-04T11:13:00.000Z';
    lab.state.project.updatedAt = previous;
    lab.addDevice('pc');
    const attempt = () => corrupt ? lab.confirmReplaceCorruptBackup(true) : (lab.scheduleAutosave(true), lab.clock.tick(1));
    lab.storageStats.setWriteHook(() => { throw Object.assign(Error('full'), { name: 'QuotaExceededError' }); });
    await attempt();
    assert.equal(lab.state.project.updatedAt, previous);
    assert.equal(lab.rawStorage.get(key), corrupt ? '{bad' : undefined);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning, true);
    lab.storageStats.setWriteHook(null);
    await attempt();
    assert.notEqual(lab.state.project.updatedAt, previous);
    assert.equal(JSON.parse(lab.rawStorage.get(key)).project.updatedAt, lab.state.project.updatedAt);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning, false);
  }
});

test('QA2 | 重开同一历史项目时，保存、应用后保存、放弃和取消分别装载正确版本', async () => {
  for (const cloud of [false, true]) {
    for (const choice of ['save', 'apply-and-save', 'discard', 'cancel']) {
      const lab = createLab({ cloud });
      lab.loadTemplate('empty');
      assert.ok(lab.saveProject().ok);
      const node = lab.addDevice('router', null, { name: 'NewRouter' });
      if (choice === 'apply-and-save') {
        lab.handleNodeClick(node.id);
        lab.document.getElementById('configEditor').value = 'sysname DraftRouter';
      }
      lab.document.getElementById('projectSelect').value = lab.state.project.id;
      lab.EnspEnhancements.showProjectSwitchDialog = async () => choice;
      assert.equal(await lab.requestLoadSelectedProject(), choice !== 'cancel');
      lab.clock.tick(700);
      const name = choice === 'apply-and-save' ? 'DraftRouter' : choice === 'discard' ? undefined : 'NewRouter';
      assert.equal(lab.state.nodes[0]?.name, name, choice);
      assert.equal(lab.savedProjects()[0].data.nodes[0]?.name, choice === 'cancel' ? undefined : name);
      assert.equal(JSON.parse(lab.rawStorage.get(lab.EnspLab.Constants.STORAGE_KEY)).nodes[0]?.name, name);
      assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().savedToHistory, choice !== 'cancel');
    }
  }
});

test('QA2 | 另存副本不会自动应用、遗失或解除当前配置草稿的离开保护', async () => {
  const lab = createLab();
  const [, router] = lab.startLab('lab-static');
  lab.handleNodeClick(router.id);
  const editor = lab.document.getElementById('configEditor');
  editor.value = 'sysname UnsavedDraft';
  assert.ok(lab.saveProjectCopy().ok);
  assert.notEqual(lab.savedProjects()[0].data.nodes[1].name, 'UnsavedDraft');
  const unsaved = lab.EnspLab.lifecycleManager.getUnsavedState();
  assert.ok(unsaved.hasDraft && unsaved.needsUnloadWarning && unsaved.needsSwitchConfirm);
  lab.renderAll();
  let shows = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { shows++; return 'cancel'; };
  assert.equal(await lab.document.getElementById('resetBtn').click(), false);
  assert.equal(shows, 1);
  assert.equal(editor.value, 'sysname UnsavedDraft');
});

test('QA2 | DHCP 运行态不污染编辑历史；无关撤销/重做保留租约，释放后不复活动态地址', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const pc = lab.addDevice('pc', null, { running: true });
    const router = lab.addDevice('router', null, { running: true });
    lab.addLink(pc.id, router.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
    lab.cli(router, 'sys', 'dhcp enable', 'ip pool LAN', 'network 192.168.50.0 mask 255.255.255.0',
      'dns-list 192.168.50.53', 'quit', 'int g0/0/0', 'ip address 192.168.50.1 24', 'dhcp select global');
    lab.startSimulation();
    lab.saveProject();
    const output = { textContent: '' };
    const current = () => lab.getNode(pc.id);
    const run = command => lab.runEndpointCommand({ querySelector: () => output }, current(), command);
    const historySize = lab.state.history.length;
    const networkRev = lab.EnspLab.appStore.revisions.networkRev;
    run('ipconfig /renew');
    assert.equal(current().dhcpLease.ip, '192.168.50.2');
    assert.equal(lab.state.history.length, historySize);
    assert.ok(lab.EnspLab.appStore.revisions.networkRev > networkRev);
    assert.equal(lab.EnspLab.lifecycleManager.getUnsavedState().hasUnsavedProjectEdits, false);
    assert.equal(lab.serialize().nodes[0].dhcpLease.ip, '192.168.50.2');
    const clone = lab.EnspLab.Devices.cloneDevice(current(), 'n20', lab.state.nodes, lab.state.stage, false);
    assert.equal(clone.interfaces[0].ip, '');
    lab.addDevice('pc');
    for (const restore of [lab.undoTopology, lab.redoTopology]) {
      restore();
      assert.equal(current().dhcpLease?.ip, '192.168.50.2');
      assert.equal(current().interfaces[0].ip, '192.168.50.2');
      assert.equal(current().dns, '192.168.50.53');
    }
    run('ipconfig /release');
    assert.match(output.textContent, /DHCP lease released/);
    lab.undoTopology();
    lab.redoTopology();
    assert.ok(!current().dhcpLease);
    assert.equal(current().interfaces[0].ip, '');
    assert.equal(current().gateway, '');
    assert.equal(current().dns, '');
  }
});

test('QA3 | 返回网关缺失或回程 ACL 拒绝时，Tracert 终点应当超时而不是多出一跳', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    for (const failure of ['none', 'gateway', 'acl']) {
      const [source, , right, target] = lab.startLab('lab-static');
      if (failure === 'gateway') target.gateway = '';
      if (failure === 'acl') lab.cli(right, 'sys', 'acl 3020',
        'rule 5 deny icmp source 192.168.2.10 0 destination 192.168.1.10 0', 'quit', 'int g0/0/1', 'traffic-filter inbound acl 3020');
      const trace = lab.runTracert(source.id, target.id);
      assert.equal(trace.result, lab.runPing(source.id, target.id).result);
      assert.deepEqual(Array.from(trace.hops, hop => hop.timeout ? '*' : hop.ip),
        ['192.168.1.1', '10.0.0.2', failure === 'none' ? '192.168.2.10' : '*']);
      if (failure !== 'none') {
        assert.equal(trace.result, 'Failed');
        assert.match(trace.hops[2].reason, failure === 'gateway' ? /网关/ : /ACL 3020/);
        assert.doesNotMatch(lab.formatPcTracert(trace, target), /4\s+\*\s+\*\s+\*/);
      }
    }
  }
});

test('QA3 | DNS 的末点、大小写和历史记录兼容，只命中显式地址记录', () => {
  const lab = createLab();
  const [client, , , , server] = lab.startLab('lab-acl');
  client.dns = '10.10.10.10';
  const { dns } = lab.ensureServerServices(server);
  dns.enabled = true;
  dns.records = lab.parseDnsRecords('Web.Lab. 10.10.10.10');
  assert.deepEqual({ ...dns.records }, { 'web.lab': '10.10.10.10' });
  for (const records of [dns.records, { 'WeB.Lab.': '10.10.10.10' }]) {
    dns.records = records;
    for (const host of ['web.lab', 'WEB.LAB.']) assert.equal(lab.resolveDnsName(host, client), '10.10.10.10');
    for (const host of ['constructor', '__proto__', 'absent']) assert.equal(lab.resolveDnsName(host, client), '');
  }
  lab.EnspLab.Config.applyServerConfigLine(server, 'dns static Portal.Lab. 10.10.10.10');
  assert.equal(server.services.dns.records['portal.lab'], '10.10.10.10');
  assert.equal(lab.resolveDnsName('portal.lab', client), '10.10.10.10');
});

test('QA3 | HTTP 目录中存在多个同名文件时优先按路径查找首页与资源', () => {
  const lab = createLab();
  const [client, , , , server] = lab.startLab('lab-acl');
  const files = ['blog/index.html', 'index.html', 'blog/notes.txt', 'notes.txt'].map(path => ({ path, content: path, size: path.length }));
  for (const order of [files, [...files].reverse()]) {
    lab.ensureServerServices(server).http.files = order;
    const get = path => lab.simulateHttpRequest(client, '10.10.10.10', 80, path);
    for (const path of ['/', '/index.html?x=1', '/blog/index.html', '/notes.txt', '/blog/notes.txt']) {
      assert.equal(get(path).split('\n').at(-1), path.split('?')[0].slice(1) || 'index.html');
    }
    assert.match(get('/unavailable.txt'), /404 Not Found/);
  }
});

function openConsole(cloud, popup, type, text) {
  const lab = createLab({ cloud });
  const node = lab.startLab('campus').find(item => item.type === type);
  lab.applyVrpConfig(node, `#\nsysname QA\n#\n${text}\n#\n! keep unknown\nreturn`);
  lab.handleNodeClick(node.id);
  const session = lab.EnspLab.CLI.createSession({ nodeId: node.id, projectId: lab.state.project.id });
  const output = { textContent: '' };
  const run = command => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, node, session, command) : lab.runCommand(command);
  const execute = (...commands) => {
    for (const command of commands) assert.equal(run(command).ok, true, command);
  };
  const readBack = async () => {
    const zip = lab.buildEnspExportPlan({ nodes: [node], links: [] }).deviceFiles[0].content;
    const text = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    assert.equal(text, lab.buildConfig(node));
    assert.match(text, /! keep unknown/);
    const restored = structuredClone(node);
    lab.applyVrpConfig(restored, text);
    return restored;
  };
  return { lab, node, run, execute, readBack };
}

const consoles = [[false, false], [false, true], [true, false], [true, true]];

test('QA4 | 新增和删除规则后导出实包，无编号 ACL 的顺序与首条匹配保持一致', async () => {
  for (const [cloud, popup] of consoles) {
    const { lab, node, execute, readBack } = openConsole(cloud, popup, 'router',
      'acl number 2000\n rule deny source 10.0.0.0 0.255.255.255\n description LAB\n#\nacl 2001\n rule 10 deny ip\n rule permit ip');
    execute('sys', 'acl 2000', 'rule 10 permit source any');
    const decide = subject => lab.EnspLab.Engine.Policy.evaluateAcl(subject, '2000', '10.0.0.1', '192.168.1.1');
    assert.equal(decide(node), 'deny');
    const restored = await readBack();
    assert.equal(decide(restored), 'deny');
    assert.deepEqual(Array.from(restored.acls['2000'].rules, rule => rule.seq), [5, 10]);
    execute('quit', 'acl 2001', 'undo rule 10');
    assert.deepEqual(Array.from((await readBack()).acls['2001'].rules, rule => rule.seq), [15]);
    assert.match(lab.buildConfig(node), /description LAB/);
  }
});

test('QA4 | 批量 VLAN 在单项删除、范围删除和删空后均不会随重读恢复', async () => {
  for (const [cloud, popup] of consoles) {
    const { node, execute, readBack } = openConsole(cloud, popup, 'switch',
      'vlan batch 10 20\nVLAN BATCH 30 to 40\n#\nvlan 50\n description special');
    execute('sys', 'undo vlan 10', 'undo vlan batch 32 to 38');
    const expected = ['20', '30', '31', '39', '40', '50'];
    assert.deepEqual([...node.vlans], expected);
    assert.deepEqual([...(await readBack()).vlans], expected);
    execute('undo vlan batch 20 30 31 39 40');
    const restored = await readBack();
    assert.deepEqual([...restored.vlans], ['50']);
    assert.doesNotMatch(restored.rawConfig, /vlan batch/i);
    assert.match(restored.rawConfig, /description special/);
  }
});

test('QA4 | 接口 IP、OSPF、DHCP、ARP 的新命令不会在工程重读时被原 undo 抵消', async () => {
  for (const [cloud, popup] of consoles) {
    const { node, execute, readBack } = openConsole(cloud, popup, 'router',
      'interface GE0/0/0\n undo ip address\n undo ospf cost\n undo ospf enable\n undo dhcp select global\n undo arp broadcast enable\n mtu 1400');
    execute('sys', 'int g0/0/0', 'ip address 192.168.30.1 24', 'ospf cost 99', 'ospf enable 1 area 0', 'dhcp select global', 'arp broadcast enable');
    for (const subject of [node, await readBack()]) {
      const port = subject.interfaces[0];
      assert.deepEqual([port.ip, port.mask, port.ospfCost, port.ospf?.area, port.dhcpSelect, port.arpBroadcast],
        ['192.168.30.1', '24', 99, '0', 'global', true]);
      assert.match(subject.rawConfig, /mtu 1400/);
    }
  }
});

test('QA4 | 不完整、越界或含未知条件的 ACL 不得被静默放宽，也不得改动配置、历史和存档', () => {
  const invalid = ['permit tcp destination-port eq', 'deny tcp destination-port range 443',
    'deny tcp destination-port range 100 10', 'permit ip garbage', 'permit icmp icmp-type',
    'deny udp source-port gt abc', 'permit tcp destination-port eq 70000', 'permit whatever',
    'permit udp source 10.1.1.3 0 source any', 'permit tcp destination-port eq 80 dest-port eq 90'];
  for (const [cloud, popup] of consoles) {
    const { lab, node, execute, run } = openConsole(cloud, popup, 'router', 'acl 3000\n rule 5 deny ip');
    execute('sys', 'acl 3000', 'rule 10 permit tcp destination-port range 80 90');
    lab.clock.tick(900);
    lab.storageStats.reset();
    const before = JSON.stringify(node);
    const historySize = lab.state.history.length;
    for (const body of invalid) {
      const result = run(`rule 5 ${body}`);
      assert.equal(result.ok, false, body);
      assert.equal(result.mutated, false, body);
      assert.equal(JSON.stringify(node), before, body);
    }
    lab.clock.tick(900);
    assert.equal(lab.state.history.length, historySize);
    assert.equal(lab.storageStats.sets, 0);
    const raw = 'acl 3001\n rule 5 permit tcp destination-port eq\n rule 10 deny ip';
    lab.applyVrpConfig(node, raw);
    assert.equal(lab.buildConfig(node), raw);
    assert.deepEqual(Array.from(node.acls['3001'].rules, rule => rule.seq), [10]);
  }
});

test('QA5 | 快速替换加载与进度遮罩时只回收旧层，过期异步结束不关掉新层', async () => {
  const lab = createLab();
  const ui = lab.EnspEnhancements;
  const overlays = kind => lab.document.body.children.filter(element => element.className === `${kind.toLowerCase()}-overlay`);
  for (const kind of ['Loading', 'Progress']) {
    ui[`show${kind}`]('one');
    ui[`show${kind}`]('two');
    lab.clock.tick(250);
    assert.equal(overlays(kind).length, 1);
    assert.match(overlays(kind)[0].innerHTML, /two/);
    ui[`hide${kind}`]();
    lab.clock.tick(250);
    assert.equal(overlays(kind).length, 0);
  }
  let finish;
  const first = ui.withLoading(() => new Promise(resolve => { finish = resolve; }), 'first');
  ui.showLoading('second');
  finish();
  await first;
  lab.clock.tick(250);
  assert.equal(overlays('Loading').length, 1);
  assert.match(overlays('Loading')[0].innerHTML, /second/);
});

test('QA5 | 非法 HTTP/FTP 端口不能经面板或文本写入，合法端口边界可用', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    const server = lab.state.nodes.find(node => node.type === 'server');
    const panel = { querySelector: selector => lab.document.getElementById(selector.slice(1)) };
    const input = key => panel.querySelector(`#srv${key}Port-${server.id}`);
    const parse = line => lab.EnspLab.Config.applyServerConfigLine(server, line);
    const before = JSON.stringify(server);
    const count = lab.state.history.length;
    for (const key of ['Http', 'Ftp']) {
      input('Http').value = '80';
      input('Ftp').value = '21';
      for (const invalid of ['0', '-1', '1.5', '70000', 'abc', '']) {
        input(key).value = invalid;
        assert.equal(lab.applyServerServices(panel, server), false);
        parse(`${key} server enable port ${invalid}`);
        assert.equal(JSON.stringify(server), before);
        assert.equal(lab.state.history.length, count);
      }
    }
    parse('http server enable port 65535 root web');
    parse('ftp server enable port 1 root files');
    assert.equal(server.services.http.port, 65535);
    assert.equal(server.services.ftp.port, 1);
  }
});
