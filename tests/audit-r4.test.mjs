import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { buildLegacySparseArchive } from './fixtures.mjs';

const importJson = (lab, data) => lab.importProject({ target: { files: [new File([JSON.stringify(data)], 'probe.json')] } });
const copy = data => JSON.parse(JSON.stringify(data));

test('QA6 | 原生 v2 的接口列表损坏时禁止降级为通用拓扑；启动时保护原文', async () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    const archive = lab.serialize();
    const key = lab.EnspLab.Constants.STORAGE_KEY;
    lab.loadTemplate('empty');
    const id = lab.state.project.id;
    for (const value of [undefined, null, 'broken']) {
      const bad = copy(archive);
      bad.nodes[0].interfaces = value;
      await importJson(lab, bad);
      assert.equal(lab.state.project.id, id);
      assert.match(lab.document.lastToast, /nodes\[0\]\.interfaces/);
      const raw = JSON.stringify(bad);
      const recovery = createLab({ cloud, initialStorage: { [key]: raw } });
      recovery.addDevice('pc');
      recovery.clock.tick(800);
      assert.equal(recovery.state.corruptedSavedRaw === raw, true);
      assert.equal(recovery.localStorage.getItem(key) === raw, true);
    }
    await importJson(lab, buildLegacySparseArchive());
    assert.equal(lab.state.project.id, 'legacy-sparse');
  }
});

test('QA6 | 畸形接口、重复别名及服务记录在确认切换前拒绝，旧编辑和延迟保存保留', async () => {
  const cases = [
    ['name', data => { data.nodes[4].interfaces[0].name = 8; }],
    ['name', data => { data.nodes[4].interfaces[0].name = '  '; }],
    ['重复', data => data.nodes[4].interfaces.push({ name: ' g 0/0/0 ' })],
    ['natOutbound', data => { data.nodes[4].interfaces[0].natOutbound = [null]; }],
    ['ppp', data => { data.nodes[4].interfaces[0].ppp = 'bad'; }],
    ['trafficFilters', data => { data.nodes[4].interfaces[0].trafficFilters = 'bad'; }],
    ['rawConfig', data => { data.nodes[4].rawConfig = {}; }],
    ['ftp.files', data => { data.nodes[6].services.ftp.files = [null]; }],
    ['http', data => { data.nodes[6].services.http = 'bad'; }],
    ['dns.records', data => { data.nodes[6].services.dns.records = 'bad'; }]
  ];
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    const archive = lab.serialize();
    lab.loadTemplate('empty');
    lab.addDevice('pc');
    const before = lab.state.project.id;
    let prompts = 0;
    lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
    for (const [field, mutate] of cases) {
      const bad = copy(archive);
      mutate(bad);
      await importJson(lab, bad);
      assert.equal(prompts, 0, field);
      assert.equal(lab.state.project.id, before, field);
      assert.ok(lab.document.lastToast.includes(field), `${field}: ${lab.document.lastToast}`);
    }
    lab.clock.tick(850);
    const saved = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
    assert.deepEqual([saved.project.id, saved.nodes.length], [before, 1]);
  }
});

test('QA6 | 通用拓扑保留数字 0，设备 ID 优先于名字，允许唯一名称引用', async () => {
  for (const cloud of [false, true]) {
    for (const source of [0, '0', 'first', 'uplink']) {
      const lab = createLab({ cloud });
      const id = source === 'uplink' ? 'first' : source;
      const devices = [{ id, name: 'uplink', type: 'router' }, { id: 2, name: String(id), type: 'pc' }, { id: 3, type: 'switch' }];
      await importJson(lab, { devices, edges: [{ source, target: 3 }] });
      assert.equal(lab.state.nodes.length, 3, `source=${source}`);
      assert.equal(lab.state.links[0].a, lab.state.nodes[0].id);
      assert.equal(lab.state.links[0].b, lab.state.nodes[2].id);
    }
  }
});

test('QA6 | 仅有版本号、项目名称或画布尺寸的通用数据与 r3 相同，不冒充原生快照', async () => {
  const devices = [{ id: 'a', type: 'pc' }, { id: 'b', type: 'switch' }];
  const edges = [{ source: 'a', target: 'b' }];
  for (const fields of [{ devices, project: { name: 'demo' } }, { nodes: devices, stage: { width: 1800 } }, { nodes: devices, project: { name: 'demo' } }]) {
    const lab = createLab();
    await importJson(lab, { version: 2, ...fields, edges });
    assert.deepEqual([lab.state.nodes.length, lab.state.links.length], [2, 1]);
    assert.equal(lab.state.nodes[0].interfaces[0].name, 'Ethernet0/0/1');
  }
});

test('QA6 | 不可区分的名称引用或重复 ID 不能静默接到最后一台设备', async () => {
  const lab = createLab();
  const id = lab.state.project.id;
  for (const pair of [[{ id: 'R' }, { id: 'R' }], [{ id: 'A', name: 'R' }, { id: 'B', name: 'R' }]]) {
    await importJson(lab, { devices: [...pair, { id: 'S', type: 'switch' }], edges: [{ source: 'R', target: 'S' }] });
    assert.equal(lab.state.project.id, id);
    assert.match(lab.document.lastToast, /重复|同名|不唯一/);
  }
});

test('QA7 | 单台粘贴和全选退化为单选，连续新增后的启动、复制和删除只操作当前对象', () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const pc = lab.addDevice('pc');
    lab.copySelection();
    lab.pasteSelection();
    const clone = lab.state.nodes[1];
    assert.deepEqual(copy(lab.state.selected), { kind: 'node', id: clone.id });
    assert.equal(lab.state.multiSelected.length, 0);
    lab.selectAllDevices();
    const router = lab.addDevice('router');
    lab.startSimulation();
    assert.deepEqual(Array.from(lab.state.nodes, node => node.running), [false, false, true]);
    lab.copySelection();
    assert.deepEqual(Array.from(lab.state.clipboard.nodes, node => node.id), [router.id]);
    lab.deleteSelection();
    assert.deepEqual(Array.from(lab.state.nodes, node => node.id), [pc.id, clone.id]);
    lab.selectAllDevices();
    lab.deleteNode(clone.id);
    assert.equal(lab.state.selected?.id, pc.id);
    lab.selectAllDevices();
    assert.equal(lab.state.selected?.id, pc.id);
    assert.equal(lab.state.multiSelected.length, 0);
  }
});

test('QA7 | 设备多选后添加链路、标注、右键定位均清除旧选区，撤销时剩一台自动转为单选', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const a = lab.addDevice('pc'), b = lab.addDevice('router');
  lab.selectAllDevices();
  const link = lab.addLink(a.id, b.id);
  assert.equal(lab.state.selected.id, link.id);
  assert.equal(lab.state.multiSelected.length, 0);
  lab.selectAllDevices();
  lab.addAnnotationAt({ x: 100, y: 120 });
  assert.equal(lab.state.selected.kind, 'annotation');
  assert.equal(lab.state.multiSelected.length, 0);
  lab.handleNodeClick(a.id, { ctrlKey: true });
  lab.runContextAction('node', b.id, 'select');
  assert.deepEqual([lab.state.selected.id, lab.state.multiSelected.length, lab.state.multiAnnotations.length], [b.id, 0, 0]);
  lab.addDevice('pc');
  lab.handleNodeClick(a.id, { ctrlKey: true });
  lab.undoTopology();
  assert.equal(lab.state.selected?.id, a.id);
  assert.equal(lab.state.cliNodeId, a.id);
});

test('QA7 | 撤销或重做保留运行状态后，删除再撤销不会把正在运行的设备关机或让停机设备复活', () => {
  for (const cloud of [false, true]) {
    for (const redo of [false, true]) {
      for (const running of [false, true]) {
        const lab = createLab({ cloud });
        lab.loadTemplate('empty');
        const { id } = lab.addDevice('pc', null, { running: !running });
        lab.addDevice('router', null, { running: false });
        if (redo) lab.undoTopology();
        lab.handleNodeClick(id);
        if (running) lab.startSimulation(); else lab.pauseSimulation();
        if (redo) lab.redoTopology(); else lab.undoTopology();
        assert.equal(lab.getNode(id).running, running);
        lab.deleteNode(id);
        lab.undoTopology();
        assert.equal(lab.getNode(id).running, running);
        assert.equal(lab.state.running, running);
        const seconds = lab.state.seconds;
        lab.clock.tick(1100);
        assert.equal(lab.state.seconds - seconds, running ? 1 : 0);
      }
    }
  }
});

function wirelessLab(cloud) {
  const lab = createLab({ cloud });
  lab.loadTemplate('empty');
  const laptop = lab.addDevice('pc', null, { model: 'Laptop', running: true });
  const ap = lab.addDevice('ap', null, { running: true });
  const router = lab.addDevice('router', null, { running: true });
  const server = lab.addDevice('server', null, { running: true });
  lab.addLink(laptop.id, ap.id, { aPort: 'WLAN0', bPort: 'WLAN-Radio0', cable: 'Wireless' });
  lab.addLink(ap.id, router.id, { aPort: 'GE0/0/0', bPort: 'GE0/0/0' });
  lab.addLink(router.id, server.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });
  lab.cli(router, 'sys', 'dhcp enable', 'ip pool WLAN', 'network 192.168.10.0 mask 255.255.255.252',
    'gateway-list 192.168.10.2', 'dns-list 172.20.0.2', 'quit', 'int g0/0/0', 'ip address 192.168.10.2 30',
    'dhcp select global', 'quit', 'int g0/0/1', 'ip address 172.20.0.1 24');
  lab.applyInterfaceInput(server, server.interfaces[0], '172.20.0.2', '24');
  server.gateway = '172.20.0.1';
  server.services.dns = { enabled: true, records: { 'site.lab': '172.20.0.2' } };
  server.services.http.enabled = true;
  lab.applyInterfaceInput(laptop, laptop.interfaces[0], '10.0.1.4', '24');
  lab.startSimulation();
  const lease = lab.requestDhcpLease(laptop);
  assert.equal(lease.ifaceName, 'WLAN0');
  return { lab, laptop, router, server, lease };
}

test('QA8 | 双网卡终端按直连网段或网关选取源地址，显式源优先，DNS 和 HTTP 与诊断一致', () => {
  for (const cloud of [false, true]) {
    const { lab, laptop, router, server, lease } = wirelessLab(cloud);
    for (const target of [router, server]) {
      assert.equal(lab.runPing(laptop.id, target.id, { sourceIp: lease.ip }).result, 'Success');
      assert.equal(lab.runPing(laptop.id, target.id, { sourceIp: '10.0.1.4' }).result, 'Failed');
      for (const probe of [lab.runPing, lab.runTracert]) {
        const packet = probe(laptop.id, target.id);
        assert.deepEqual([packet.sourceIp, packet.result], [lease.ip, 'Success']);
      }
    }
    assert.equal(lab.resolveDnsName('site.lab', laptop), '172.20.0.2');
    assert.match(lab.simulateHttpRequest(laptop, 'site.lab'), /200 OK/);
    laptop.gateway = '';
    assert.equal(lab.runPing(laptop.id, router.id).result, 'Success');
    assert.equal(lab.runPing(laptop.id, server.id).result, 'Failed');
    assert.equal(lab.resolveDnsName('site.lab', laptop), '');
  }
});

test('QA8 | 修改有线静态地址不解除无线租约；手工接管无线口后释放不能清除静态地址', () => {
  for (const cloud of [false, true]) {
    const { lab, laptop, lease } = wirelessLab(cloud);
    lab.handleNodeClick(laptop.id);
    // 模拟 DOM 按 ID 复用输入框；直接调用属性栏的设址函数，避免旧设备的模拟监听器也被触发。
    assert.ok(lab.applyInterfaceInput(laptop, laptop.interfaces[0], '10.0.1.5', '24'));
    lab.commitProjectEdit({ network: true });
    assert.equal(laptop.dhcpLease?.ip, lease.ip);
    const output = { textContent: '' };
    const release = () => lab.runEndpointCommand({ querySelector: () => output }, laptop, 'ipconfig /release');
    release();
    assert.match(output.textContent, /DHCP lease released/);
    assert.deepEqual(Array.from(laptop.interfaces, iface => iface.ip), ['10.0.1.5', '']);
    assert.deepEqual([laptop.gateway, laptop.dns], ['', '']);
    assert.ok(lab.requestDhcpLease(laptop).ok);
    lab.applyInterfaceInput(laptop, laptop.interfaces[1], lease.ip, '30');
    release();
    assert.match(output.textContent, /No DHCP lease to release/);
    assert.equal(laptop.interfaces[1].ip, lease.ip);
  }
});

function routeLab(cloud, popup) {
  const lab = createLab({ cloud });
  const [source, left, right, dest] = lab.startLab('lab-static');
  lab.handleNodeClick(left.id);
  const output = { textContent: '' };
  const session = lab.EnspLab.CLI.createSession({ nodeId: left.id, projectId: lab.state.project.id });
  const command = (...lines) => {
    for (const line of lines) {
      const result = popup ? lab.runVrpWindowCommand({ querySelector: () => output }, left, session, line) : lab.runCommand(line);
      assert.equal(result.ok, true, `${line}: ${result.error}`);
    }
  };
  const ping = () => lab.runPing(source.id, dest.id).result;
  const roundTrip = async expected => {
    assert.equal(ping(), expected, '导出前的实际转发');
    const original = copy([left.routes, left.rip]);
    for (let i = 0; i < 2; i++) {
      const plan = lab.buildEnspExportPlan({ nodes: [left], links: [] });
      const text = await lab.readZipEntryText(plan.deviceFiles[0].content, 'vrpcfg.cfg');
      assert.equal(text, lab.buildConfig(left));
      assert.match(text, /! preserve this line/);
      lab.applyVrpConfig(left, text);
      assert.equal(ping(), expected, `第 ${i + 1} 次实包回读`);
      assert.deepEqual(copy([left.routes, left.rip]), original);
    }
  };
  return { lab, left, right, command, ping, roundTrip };
}

const terminals = [[false, false], [false, true], [true, false], [true, true]];

test('QA9 | 静态路由重配：前缀级和单下一跳的旧 undo 不再抵消用户修改，保留并行备路', async () => {
  for (const [cloud, popup] of terminals) {
    const { lab, left, command, ping, roundTrip } = routeLab(cloud, popup);
    const raw = lab.buildConfig(left).replace(/return$/, [
      'undo ip route-static 192.168.2.0 24', 'ip route-static 192.168.2.0 24 10.0.0.3 preference 180',
      'undo ip route-static 192.168.2.0 255.255.255.0 10.0.0.2', '! preserve this line', 'return'
    ].join('\n'));
    lab.applyVrpConfig(left, raw);
    assert.equal(ping(), 'Failed');
    command('sys', 'ip route-static 192.168.2.0 24 10.0.0.2 preference 100');
    assert.equal(left.routes.length, 2);
    await roundTrip('Success');
    command('undo ip route-static 192.168.2.0 24 10.0.0.2');
    assert.equal(left.routes[0].nextHop, '10.0.0.3');
    await roundTrip('Failed');
    command('ip route-static 192.168.2.0 24 10.0.0.2');
    await roundTrip('Success');
  }
});

test('QA9 | RIP 静默接口长短名、撤销全部、重加网络和版本反复导出后仍一致', async () => {
  for (const [cloud, popup] of terminals) {
    const { lab, left, right, command, ping, roundTrip } = routeLab(cloud, popup);
    for (const [router, index] of [[left, 1], [right, 2]]) {
      const lines = ['rip 1', ' version 2', ` network 192.168.${index}.0`, ' network 10.0.0.0'];
      if (router === left) lines.push(' undo version', ' undo network 10.0.0.0', ' silent-interface GigabitEthernet0/0/1', ' timers rip 30 180 120');
      const raw = lab.buildConfig(router).replace(/^ip route-static .*$/gm, '').replace(/return$/, [...lines, '#', '! preserve this line', 'return'].join('\n'));
      lab.applyVrpConfig(router, raw);
    }
    assert.equal(ping(), 'Failed');
    command('sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'undo silent-interface all');
    await roundTrip('Success');
    command('silent-interface g0/0/1');
    await roundTrip('Failed');
    command('undo silent-interface GigabitEthernet0/0/1');
    await roundTrip('Success');
    assert.match(lab.buildConfig(left), /timers rip 30 180 120/);
  }
});

test('QA9 | RIP 旧进程被撤销后重建，不继承已作废的网络或静默条件', async () => {
  for (const [cloud, popup] of terminals) {
    const { lab, left, command, roundTrip } = routeLab(cloud, popup);
    const raw = lab.buildConfig(left).replace(/return$/, 'rip 1\n version 1\n network 10.0.0.0\n silent-interface all\n#\nundo rip 1\n! preserve this line\nreturn');
    lab.applyVrpConfig(left, raw);
    command('sys', 'rip 2', 'version 2', 'network 192.168.1.0');
    assert.deepEqual([...left.rip.networks], ['192.168.1.0']);
    assert.deepEqual([...left.rip.silentInterfaces], []);
    await roundTrip('Success');
  }
});

test('QA10 | 属性栏按钮按住期间只延后局部重绘，松开、取消和失焦后恢复；替换项目不受阻', () => {
  const lab = createLab({ manualRaf: true });
  const body = lab.document.getElementById('inspectorBody');
  const renderer = lab.EnspLab.uiRenderer;
  const hold = () => {
    const button = lab.document.createElement('button');
    button.closest = selector => selector === 'button' ? button : null;
    body.appendChild(button);
    body.emit('pointerdown', { button: 0, pointerId: 1, target: button });
    renderer.schedule(['inspector', 'devices']);
    lab.clock.flushRaf();
    assert.equal(button.parentElement === body, true, '按下与松开之间不得将按钮从 DOM 移除');
    return button;
  };
  for (const event of ['pointerup', 'pointercancel', 'blur']) {
    const button = hold();
    if (event === 'blur') lab.dispatchEvent({ type: 'blur' });
    else lab.document.emit(event, { pointerId: 1 });
    lab.clock.flushRaf();
    assert.equal(button.parentElement, null);
    assert.equal(renderer.hasPendingFrame(), false);
  }
  const old = hold();
  lab.loadTemplate('empty');
  assert.equal(old.parentElement, null);
  assert.equal(lab.state.nodes.length, 0);
});

test('QA10 | 无端口存档设备仍可查看和删除，不生成幽灵管理地址', async () => {
  for (const cloud of [false, true]) {
    const lab = createLab({ cloud });
    const data = lab.serialize();
    const [pc] = data.nodes;
    pc.interfaces = [];
    data.links = data.links.filter(link => link.a !== pc.id && link.b !== pc.id);
    await importJson(lab, data);
    assert.doesNotThrow(() => lab.handleNodeClick(pc.id));
    const html = lab.document.getElementById('inspectorBody').innerHTML;
    for (const key of ['nodeIp', 'nodeMask']) assert.match(html, new RegExp(`id="${key}"[^>]*disabled`));
    assert.equal(lab.getNode(pc.id).interfaces.length, 0);
    lab.deleteSelection();
    assert.equal(lab.getNode(pc.id), undefined);
  }
});
