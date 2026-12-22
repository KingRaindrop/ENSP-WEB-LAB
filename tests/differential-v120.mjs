// 离线三方对照；不执行 git、不联网、只使用内存存档。PowerShell 示例：
// $d = New-Item -Type Directory (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
// git archive --format=tar b2332a0 cf_ver/public | tar -xf - -C $d.FullName
// node tests/differential-v120.mjs (Join-Path $d.FullName 'cf_ver/public')
import assert from 'node:assert/strict';
import { verifiedRelease } from './release-assets.mjs';
import test from 'node:test';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { createLab } from './lab.mjs';

const versions = [
  { tag: 'b2332a0', legacy: true, readAsset: verifiedRelease(process.argv[2]) },
  { tag: 'root' },
  { tag: 'CF', cloud: true }
];
const AUTO = 'ensp-web-lab-autosave-v2';
const UI = 'ensp-web-lab-ui-v1';
const plain = (value) => JSON.parse(JSON.stringify(value));

// 每个模板给定独立的已知预期，不能仅靠新旧代码“恰巧一样”判断成功。
// [设备数, 链路数, [源下标, 目标下标, 期望结果], ...]
const scenarios = {
  campus: [7, 6, [0, 6, 'Success']],
  datacenter: [8, 9, [6, 7, 'Success'], [0, 7, 'Success']],
  wlan: [9, 8, [6, 8, 'Success'], [7, 8, 'Success']],
  'lab-ospf': [5, 4, [0, 1, 'Success']],
  'lab-acl': [5, 4, [0, 4, 'Success'], [1, 4, 'Failed']],
  'lab-trunk-stick': [4, 3, [0, 1, 'Success']],
  'lab-static': [4, 3, [0, 3, 'Success']],
  empty: [0, 0]
};

// 不同新建项目的 ID/时间戳及加载、启停事件不作内容比较；互读时单独检查项目身份。
// 新版把这三个可缺省的空字段显式化。非空值、其他字段以及端口顺序一律严格比较。
function content(snapshot) {
  const { project, events, ...data } = plain(snapshot);
  for (const node of data.nodes) {
    if (!('trunkPorts' in node)) node.trunkPorts = [];
    if (!('modeCommand' in node)) node.modeCommand = '';
    for (const iface of node.interfaces) if (!('trafficFilters' in iface)) iface.trafficFilters = {};
  }
  return { name: project.name, ...data };
}

function checkNetwork(lab, template, label) {
  const [count, links, ...pairs] = scenarios[template];
  const { nodes } = lab.state;
  assert.equal(nodes.length, count, `${label}: 设备数`);
  assert.equal(lab.state.links.length, links, `${label}: 链路数`);
  for (const [from, to, expected] of pairs) {
    const ping = lab.runPing(nodes[from].id, nodes[to].id);
    assert.equal(ping.result, expected, `${label}: ${nodes[from].name} → ${nodes[to].name}`);
  }
}

for (const template of ALL_TEMPLATES) {
  test(`${template}：三方模板、v2 存档六向互读、启动及 Ping`, () => {
    let baseline;
    for (const source of versions) {
      const lab = createLab(source);
      lab.startLab(template);
      lab.saveProject();
      const raw = lab.localStorage.getItem(AUTO);
      const saved = JSON.parse(raw);
      assert.equal(saved.version, 2);
      assert.ok(saved.project.id);
      if (source.legacy) baseline = content(saved);
      else assert.deepEqual(content(saved), baseline, `${source.tag}: 与旧版模板内容不同`);
      checkNetwork(lab, template, source.tag);

      for (const target of versions) {
        if (source === target) continue;
        const label = `${source.tag} → ${target.tag}`;
        const loaded = createLab({ ...target, initialStorage: { [AUTO]: raw } });
        assert.equal(loaded.state.project.id, saved.project.id, `${label}: 未恢复原项目`);
        loaded.startSimulation();
        assert.deepEqual(content(loaded.serialize()), baseline, `${label}: 跨版本读取后内容改变`);
        checkNetwork(loaded, template, label);
      }
    }
  });
}

for (const version of versions) {
  const { tag, legacy } = version;
  const fresh = (initialStorage) => createLab({ ...version, initialStorage });

  test(`[${tag}] 合法 CLI：STP、VLAN、端口、静态路由、查询和撤销`, () => {
    const lab = fresh();
    const nodes = lab.startLab('campus');
    const sw = nodes.find(n => n.name === 'Access_SW');
    const router = nodes.find(n => n.name === 'AR_Border');
    const output = () => lab.document.getElementById('terminal').children.at(-1).textContent;
    lab.cli(sw, 'sys', 'stp mode mstp', 'stp priority 4096', 'vlan 30', 'quit',
      'int g0/0/4', 'port link-type access', 'port default vlan 30', 'dis this');
    assert.equal(lab.state.cliMode, 'interface');
    assert.equal(sw.stp.mode, 'mstp');
    assert.equal(sw.stp.priority, '4096');
    assert.ok(sw.vlans.includes('30'));
    assert.equal(sw.interfaces.find(i => i.name === 'GE0/0/4').vlan, '30');
    assert.match(output(), /interface GE0\/0\/4\s+port link-type access\s+port default vlan 30/);
    lab.cli(router, 'system-view', 'interface g0/0/1', 'ip address 192.0.2.1 24', 'quit',
      'ip route-static 198.51.100.0 24 192.0.2.2', 'display ip routing-table');
    assert.equal(router.routes.length, 1);
    assert.match(output(), /192\.0\.2\.0\/24 Direct GE0\/0\/1/);
    assert.match(output(), /198\.51\.100\.0\/24 Static Pre 60 via 192\.0\.2\.2/);

    // 一份非模板原样的工程：不能靠恢复默认模板碰巧通过互读验证。
    lab.saveProject();
    const raw = lab.localStorage.getItem(AUTO);
    for (const target of versions) {
      if (version === target) continue;
      const loaded = createLab({ ...target, initialStorage: { [AUTO]: raw } });
      const peerSwitch = loaded.getNode(sw.id);
      const peerRouter = loaded.getNode(router.id);
      assert.equal(loaded.state.project.id, lab.state.project.id, `${tag} → ${target.tag}: CLI 工程`);
      assert.deepEqual(plain(peerSwitch.stp), plain(sw.stp));
      assert.equal(peerSwitch.interfaces.find(i => i.name === 'GE0/0/4').vlan, '30');
      assert.equal(peerRouter.interfaces.find(i => i.name === 'GE0/0/1').ip, '192.0.2.1');
      assert.deepEqual(plain(peerRouter.routes), plain(router.routes));
    }
    lab.runCommand('undo ip route-static 198.51.100.0 24 192.0.2.2');
    assert.equal(router.routes.length, 0);
    // 新增命令，不把旧版未支持的 return 误当成两版共有行为。
    lab.runCommand('return');
    assert.equal(lab.state.cliMode, legacy ? 'system' : 'user');
    if (legacy) assert.match(output(), /unknown command/);
  });

  test(`[${tag}] BUG-01 未手动保存的编辑：重置模板直接覆盖 → 询问并可取消`, async () => {
    const lab = fresh();
    const id = lab.state.project.id;
    lab.handleNodeClick(lab.state.nodes[0].id);
    lab.copySelection();
    lab.pasteSelection();
    lab.clock.tick(1000);
    assert.equal(JSON.parse(lab.localStorage.getItem(AUTO)).nodes.length, 8);
    let calls = 0;
    lab.EnspEnhancements.showProjectSwitchDialog = async () => { calls++; return 'cancel'; };
    await lab.document.getElementById('resetBtn').click();
    lab.clock.tick(1000);
    assert.equal(calls, legacy ? 0 : 1);
    assert.equal(lab.state.project.id === id, !legacy);
    const reload = fresh({ [AUTO]: lab.localStorage.getItem(AUTO) });
    assert.equal(reload.state.project.id, lab.state.project.id);
    assert.equal(reload.state.nodes.length, legacy ? 7 : 8);
  });

  test(`[${tag}] BUG-02 损坏的自动存档：默认模板覆盖 → 保留原文`, () => {
    const raw = '{"damaged":';
    const lab = fresh({ [AUTO]: raw });
    lab.clock.tick(1500);
    const after = lab.localStorage.getItem(AUTO);
    if (legacy) assert.equal(JSON.parse(after).nodes.length, 7);
    else {
      assert.equal(after, raw);
      assert.equal(lab.EnspLab.storageManager.isCorruptBackupActive(), true);
    }
  });

  test(`[${tag}] BUG-03 下拉框退格：误删链路 → 保持拓扑`, () => {
    const lab = fresh();
    const before = plain(lab.state.links);
    lab.handleLinkClick(before[0].id);
    lab.document.emit('keydown', { key: 'Backspace', target: lab.createMockElement('select') });
    assert.deepEqual(plain(lab.state.links), legacy ? before.slice(1) : before);
  });

  test(`[${tag}] BUG-04 非法 STP/ACL/VTY 命令：写入配置 → 拒绝且不变更`, () => {
    for (const [command, observe, oldValue] of [
      ['stp mode bogus', n => n.stp.mode, 'bogus'],
      ['stp priority 1000', n => n.stp.priority, '1000'],
      ['stp priority -1', n => n.stp.priority, '-1'],
      ['stp root leader', n => n.stp.root, 'leader'],
      ['acl 3000 trailing', n => n.acls['3000'].id, '3000'],
      ['user-interface vty 10 2', n => n.userInterfaces[0].name, 'vty 10 2']
    ]) {
      const lab = fresh();
      const sw = lab.startLab('campus').find(n => n.name === 'Access_SW');
      lab.cli(sw, 'sys');
      const before = plain(sw);
      const result = lab.runCommand(command);
      if (legacy) assert.equal(observe(sw), oldValue, command);
      else {
        assert.equal(result.ok, false, command);
        assert.equal(lab.state.cliMode, 'system', command);
        assert.deepEqual(plain(sw), before, command);
      }
    }
  });

  test(`[${tag}] BUG-05 复制手动 MAC：重复地址 → 新地址`, () => {
    const lab = fresh();
    const pc = lab.state.nodes[0];
    pc.mac = '00-11-22-33-44-55';
    lab.handleNodeClick(pc.id);
    lab.copySelection();
    lab.pasteSelection();
    const copy = lab.state.nodes.at(-1);
    assert.equal(copy.name, 'PC1_copy');
    assert.equal(lab.nodeMac(pc), '001122334455');
    assert.match(lab.nodeMac(copy), /^[0-9a-f]{12}$/i);
    assert.equal(lab.nodeMac(copy) === lab.nodeMac(pc), !!legacy);
  });

  test(`[${tag}] BUG-06 STA 无线口与 PC 铜缆：可通信 → 阻断`, () => {
    const lab = fresh();
    lab.loadTemplate('empty');
    const sta = lab.addDevice('pc', null, { model: 'STA' });
    const pc = lab.addDevice('pc', null, { model: 'PC' });
    assert.equal(sta.interfaces[0].name, 'WLAN0');
    Object.assign(sta.interfaces[0], { ip: '10.9.0.1', mask: '24' });
    Object.assign(pc.interfaces[0], { ip: '10.9.0.2', mask: '24' });
    const link = lab.addLink(sta.id, pc.id, { cable: 'Copper' });
    lab.clearSelection();
    lab.startSimulation();
    assert.equal(lab.linkDiagnostic(link).traffic, legacy ? 'up' : 'blocked');
    assert.equal(lab.runPing(sta.id, pc.id).result, legacy ? 'Success' : 'Failed');
  });

  test(`[${tag}] BUG-07 DNS 含末尾根域点：失败 → 正常解析`, () => {
    const lab = fresh();
    lab.loadTemplate('empty');
    const client = lab.addDevice('client');
    const server = lab.addDevice('server');
    const ip = '10.70.0.2';
    Object.assign(client.interfaces[0], { ip: '10.70.0.1', mask: '24' });
    client.dns = ip;
    Object.assign(server.interfaces[0], { ip, mask: '24' });
    Object.assign(lab.ensureServerServices(server).dns, { enabled: true, records: { 'www.lab.local': ip } });
    lab.addLink(client.id, server.id);
    lab.clearSelection();
    lab.startSimulation();
    assert.equal(lab.resolveDnsName('WWW.LAB.LOCAL', client), ip);
    assert.equal(lab.resolveDnsName('WWW.LAB.LOCAL.', client), legacy ? '' : ip);
  });

  test(`[${tag}] BUG-08 空窗口记录：初始化异常 → CLI 正常就绪`, () => {
    const boot = () => fresh({ [UI]: '{"openWindows":[null]}' });
    if (legacy) assert.throws(boot, /Cannot read properties of null .*'id'/);
    else {
      const lab = boot();
      assert.equal(lab.state.nodes.length, 7);
      assert.match(lab.document.getElementById('terminal').children[0].textContent, /eNSP Web Lab ready/);
    }
  });
}
