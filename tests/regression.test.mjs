import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createLab } from './lab.mjs';
import worker from '../cf_ver/src/worker.js';

const snapshot = (x) => JSON.parse(JSON.stringify(x));
const ping = (lab, source, dest) => lab.runPing(source.id, dest.id);

test('园区网通过 VLANIF 转发，关闭对应三层接口后停止连通', () => {
  const lab = createLab();
  const [a, b, , core, , , server] = lab.startLab('campus');
  assert.equal(ping(lab, a, b).result, 'Success');
  assert.equal(ping(lab, a, server).result, 'Success');
  lab.findExistingInterface(core, 'Vlanif100').status = 'down';
  assert.equal(ping(lab, a, server).result, 'Failed');
});

test('单臂路由双向经过路由器；少放行一个 VLAN、关闭子接口或路由器均不通', () => {
  const lab = createLab();
  const [a, b, sw, router] = lab.startLab('lab-trunk-stick');
  const path = ping(lab, a, b);
  assert.equal(path.result, 'Success');
  assert.deepEqual(snapshot(path.pathIds), [a.id, sw.id, router.id, sw.id, b.id]);
  assert.equal(ping(lab, b, a).result, 'Success');
  sw.interfaces[2].trunkAllow = ['10'];
  assert.equal(ping(lab, a, b).result, 'Failed');
  sw.interfaces[2].trunkAllow = ['*'];
  const sub = lab.findExistingInterface(router, 'GE0/0/0.20');
  sub.status = 'down';
  assert.equal(ping(lab, a, b).result, 'Failed');
  sub.status = 'up';
  assert.equal(ping(lab, a, b).result, 'Success');
  lab.setNodePower(router, false);
  assert.equal(ping(lab, a, b).result, 'Failed');
});

test('同网段终端也必须在二层路径上使用相同 VLAN，空 trunk 只放行 VLAN 1', () => {
  const lab = createLab();
  const [a, b, sw, router] = lab.startLab('lab-trunk-stick');
  b.interfaces[0].ip = '192.168.10.20';
  assert.equal(ping(lab, a, b).result, 'Failed');
  lab.deleteLink(lab.linkBetween(sw.id, b.id).id);
  lab.deleteNode(router.id);
  const sw2 = lab.addDevice('switch');
  lab.addLink(sw.id, sw2.id, { aPort: 'GE0/0/3' });
  lab.addLink(sw2.id, b.id);
  Object.assign(sw2.interfaces[0], { linkType: 'trunk', trunkAllow: [] });
  sw2.interfaces[1].vlan = '10';
  sw.interfaces[2].trunkAllow = [];
  assert.equal(ping(lab, a, b).result, 'Failed');
  sw.interfaces[2].trunkAllow = ['10', '20'];
  sw2.interfaces[0].trunkAllow = ['20'];
  assert.equal(ping(lab, a, b).result, 'Failed');
  sw2.interfaces[0].trunkAllow = ['10'];
  assert.equal(ping(lab, a, b).result, 'Success');
});

test('静态路由检查真实网关、精确下一跳与回程路由', () => {
  const lab = createLab();
  const [a, r1, r2, b] = lab.startLab('lab-static');
  assert.equal(ping(lab, a, b).result, 'Success');
  assert.equal(ping(lab, b, a).result, 'Success');
  a.gateway = '192.168.1.254';
  assert.match(ping(lab, a, b).reason, /网关/);
  a.gateway = '192.168.1.1';
  for (const nextHop of ['10.0.0.3', '10.0.0.1', '0.0.0.0', '']) {
    r1.routes[0].nextHop = nextHop;
    assert.equal(ping(lab, a, b).result, 'Failed');
  }
  r1.routes[0].nextHop = '10.0.0.2';
  r2.routes = [];
  assert.match(ping(lab, a, b).reason, /返回路径/);
});

test('OSPF 模板可达，关闭中间 OSPF 后不可达', () => {
  const lab = createLab();
  const [a, b, , r2] = lab.startLab('lab-ospf');
  assert.equal(ping(lab, a, b).result, 'Success');
  r2.protocols.OSPF = false;
  assert.equal(ping(lab, a, b).result, 'Failed');
});

test('缺 IP、广播地址、非法掩码和 Console 线不能形成业务通路', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const a = lab.addDevice('pc'), b = lab.addDevice('pc');
  const link = lab.addLink(a.id, b.id);
  lab.startSimulation();
  assert.equal(ping(lab, a, b).result, 'Failed');
  a.interfaces[0].ip = '192.168.1.1';
  for (const ip of ['', '0.0.0.0', '192.168.1.255', '192.168.1.300']) {
    b.interfaces[0].ip = ip;
    assert.equal(ping(lab, a, b).result, 'Failed');
  }
  b.interfaces[0].ip = '192.168.1.2';
  b.interfaces[0].mask = '255.0.255.0';
  assert.equal(ping(lab, a, b).result, 'Failed');
  b.interfaces[0].mask = '255.255.255.0';
  assert.equal(ping(lab, a, b).result, 'Success');
  link.cable = 'Console';
  assert.equal(ping(lab, a, b).result, 'Failed');
});

test('ACL 实验端口唯一，接口别名也不能重复占用', () => {
  const lab = createLab();
  const [a, b, sw, , server] = lab.startLab('lab-acl');
  assert.equal(lab.usedPorts(sw.id).size, 3);
  assert.equal(ping(lab, a, server).result, 'Success');
  assert.match(ping(lab, b, server).reason, /ACL 3000/);
  const extra = lab.addDevice('pc');
  lab.addLink(extra.id, sw.id, { bPort: 'GigabitEthernet0/0/1' });
  lab.addLink(extra.id, a.id);
  assert.equal(lab.state.links.length, 4);
});

test('ACL 端口、ICMP、计数与删除在显示、存档和重新加载后仍有效', () => {
  const lab = createLab();
  const [a, , , ar, server] = lab.startLab('lab-acl');
  lab.cli(ar, 'sys', 'acl 3000', 'rule 1 deny tcp destination-port eq www', 'rule 2 deny icmp icmp-type 8');
  const tcp = (port) => lab.endpointReachable(a.id, server.id, { protocol: 'tcp', destinationPort: port });
  assert.equal(tcp(80), false);
  assert.equal(tcp(443), true);
  assert.match(ping(lab, a, server).reason, /ACL 3000/);
  assert.equal(lab.evaluateAcl(ar, '3000', '192.168.10.10', '10.10.10.10', { protocol: 'icmp', icmpType: 'echo-reply' }), 'permit');
  assert.match(lab.displayAclText(ar), /icmp-type 8 \(matches 1\)/);
  lab.hydrate(snapshot(lab.serialize()));
  lab.startSimulation();
  assert.equal(tcp(443), true);
  assert.equal(tcp(80), false);
  const restored = lab.getNode(ar.id);
  lab.cli(restored, 'sys', 'undo acl 3000');
  assert.equal(lab.ensureAclStore(restored)['3000'], undefined);
  assert.equal(tcp(80), true);
  assert.doesNotMatch(lab.buildConfig(restored), /^acl number 3000/m);
});

test('旧 ACL 从 raw 恢复范围和比较运算，不串到其他 ACL', () => {
  const lab = createLab();
  const router = lab.addDevice('router');
  router.acls = { '3100': { rules: [{ raw: 'rule 5 deny tcp source-port gt 1000 destination-port range 80 90' }] } };
  const match = (sourcePort, destinationPort) => lab.evaluateAcl(router, '3100', '10.0.0.1', '10.0.0.2', { protocol: 'tcp', sourcePort, destinationPort });
  assert.equal(match(2000, 85), 'deny');
  assert.equal(match(2000, 91), 'permit');
  assert.equal(match(1000, 85), 'permit');
  assert.equal(lab.ensureAclStore(router)['3000'], undefined);
});

test('返回方向 ACL 只匹配 Echo Reply，配置导出、重读和删除后不残留', () => {
  const lab = createLab();
  const [a, , , router, server] = lab.startLab('lab-acl');
  lab.applyVrpConfig(router, lab.buildConfig(router));
  lab.cli(router, 'sys', 'acl 3001', 'rule 0 deny icmp icmp-type 0', 'quit', 'int g0/0/1', 'traffic-filter inbound acl 3001');
  assert.match(ping(lab, a, server).reason, /返回路径：ACL 3001/);
  lab.applyVrpConfig(router, lab.buildConfig(router));
  assert.match(ping(lab, a, server).reason, /返回路径：ACL 3001/);
  lab.cli(router, 'sys', 'undo acl 3001');
  lab.applyVrpConfig(router, lab.buildConfig(router));
  assert.equal(ping(lab, a, server).result, 'Success');
  assert.equal(lab.ensureAclStore(router)['3001'], undefined);
});

test('底部 CLI 换设备不沿用上一台设备的接口视图', () => {
  const lab = createLab();
  const [pc, router] = lab.startLab('lab-static');
  lab.cli(router, 'sys', 'int g0/0/1');
  assert.equal(lab.state.cliMode, 'interface');
  lab.cli(pc, 'ip add 10.1.1.1 24');
  assert.equal(lab.state.cliMode, 'user');
  assert.equal(lab.primaryIp(pc), '192.168.1.10');
});

test('底部 CLI 与独立设备 Console 都将 network 写入当前 DHCP 池', () => {
  const lab = createLab();
  const commands = ['sys', 'dhcp enable', 'ip pool LAN', 'network 192.168.50.0 mask 255.255.255.0', 'gateway-list 192.168.50.1', 'dns-list 192.168.50.2'];
  for (const popup of [false, true]) {
    const node = lab.addDevice('router', null, { running: true });
    if (popup) {
      const session = { mode: 'user' };
      const win = { querySelector: () => ({ textContent: '' }) };
      for (const cmd of commands) lab.runVrpWindowCommand(win, node, session, cmd);
    } else lab.cli(node, ...commands);
    assert.equal(node.protocols.OSPF, false);
    assert.equal(node.ospf.networks.length, 0);
    assert.equal(node.dhcpPools[0].network, '192.168.50.0');
    const before = snapshot(node.dhcpPools);
    lab.parseConfig(node, lab.buildConfig(node));
    assert.deepEqual(snapshot(node.dhcpPools), before);
  }
});

test('OSPF 自定义进程和多区域、批量 VLAN 可无损往返，不自动生成样例网段', () => {
  const lab = createLab();
  const node = lab.addDevice('router', null, { running: true });
  lab.cli(node, 'sys', 'ospf 7 router-id 1.1.1.1', 'area 1', 'network 192.168.1.0 0.0.0.255', 'quit', 'area 2', 'network 10.0.0.0 0.0.0.3');
  const before = snapshot(node.ospf);
  const config = lab.buildConfig(node);
  assert.equal(config.match(/^ospf /gm).length, 1);
  lab.parseConfig(node, config);
  assert.deepEqual(snapshot(node.ospf), before);
  lab.parseConfig(node, 'vlan batch 10 20 to 22\n#');
  assert.deepEqual(snapshot(node.vlans), ['10', '20', '21', '22']);
  lab.parseConfig(node, lab.buildConfig(node));
  assert.deepEqual(snapshot(node.vlans), ['10', '20', '21', '22']);
});

test('导入后通过底部 CLI 改 IP，配置和导出结果不再使用旧缓存', () => {
  const lab = createLab();
  const node = lab.addDevice('router', null, { running: true });
  const raw = 'sysname AR\n#\ninterface GE0/0/0\n ip address 192.168.10.1 24\n mtu 1400\n#\nreturn';
  lab.applyVrpConfig(node, raw);
  assert.equal(lab.buildConfig(node), raw);
  lab.cli(node, 'sys', 'int g0/0/0', 'ip add 192.168.10.2 24');
  const output = lab.buildConfig(node);
  assert.match(output, /ip address 192\.168\.10\.2 24/);
  assert.doesNotMatch(output, /192\.168\.10\.1 /);
  assert.match(output, /mtu 1400/);
  lab.parseConfig(node, output);
  assert.equal(lab.primaryIp(node), '192.168.10.2');
});

test('模板、重复加载与另存副本使用独立 ID，继续编辑已保存项目保留原 ID', () => {
  const lab = createLab();
  const ids = [];
  for (const name of ['lab-ospf', 'lab-static', 'lab-static', 'empty']) {
    lab.loadTemplate(name);
    lab.saveProject();
    ids.push(lab.state.project.id);
  }
  assert.equal(new Set(ids).size, 4);
  lab.document.getElementById('projectSelect').value = ids[0];
  lab.loadSelectedProject();
  assert.equal(lab.state.nodes.length, 5);
  lab.saveProject();
  assert.equal(lab.state.project.id, ids[0]);
  assert.equal(lab.savedProjects().length, 4);
  lab.document.getElementById('projectNameInput').value = 'A'.repeat(300);
  lab.saveProjectCopy();
  assert.match(lab.state.project.id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
  assert.equal(lab.savedProjects().length, 5);
});

test('旧存档缺计数器或编号稀疏时，新增设备、链路、标注与报文不撞号', () => {
  const lab = createLab();
  const [a, b] = lab.startLab('lab-static');
  const nodes = snapshot([a, b]);
  nodes[1].id = 'n3';
  lab.hydrate({ nodes, links: [{ id: 'l2', a: 'n1', b: 'n3', aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' }],
    annotations: [{ id: 't7' }, { id: 't7' }], packets: [{ id: 9 }], counters: { link: 1, text: 1, packet: 1 } });
  const added = lab.addDevice('pc');
  const link = lab.addLink(added.id, 'n3');
  assert.equal(added.id, 'n4');
  assert.equal(link.id, 'l3');
  assert.equal(lab.state.counters.packet, 10);
  const labels = Array.from(lab.state.annotations, (item) => item.id);
  assert.equal(new Set([...labels, `t${lab.state.counters.text}`]).size, 3);
});

// 只记录文件系统请求。测试本身不读写任何用户导出目录。
function virtualFolder(name) {
  const entries = new Map();
  return {
    name, entries, keys: () => entries.keys(),
    async getDirectoryHandle(child) {
      if (!entries.has(child)) entries.set(child, virtualFolder(child));
      return entries.get(child);
    },
    async getFileHandle(file) {
      return { createWritable: async () => ({ write: async (blob) => entries.set(file, blob), close() {} }) };
    }
  };
}

test('导出拒绝清空、覆盖或写入非空目录；无法枚举目录时也拒绝', async () => {
  const lab = createLab();
  lab.state.project.name = 'Demo.lab';
  const parent = virtualFolder('parent');
  const target = await parent.getDirectoryHandle('Demo');
  const keep = new Blob(['important']);
  target.entries.set('Demo.topo', keep);
  let removals = 0;
  target.removeEntry = () => { removals++; };
  for (const root of [target, parent, { ...target, keys: undefined }]) {
    lab.showDirectoryPicker = async () => root;
    await lab.exportEnsPFolder();
    assert.match(lab.document.lastToast, /导出工程失败/);
    assert.equal(removals, 0);
    assert.equal(target.entries.size, 1);
    assert.equal(target.entries.get('Demo.topo'), keep);
  }
});

test('空目录正常导出，ZIP 内包含后续 CLI 修改；UTF-8 中文与旧 GBK 文本均可读取', async () => {
  const lab = createLab();
  const [pc, router] = lab.startLab('lab-static');
  lab.state.project.name = 'Demo.lab';
  lab.applyVrpConfig(router, 'interface GE0/0/0\n description 园区网络\n ip address 10.0.0.1 24\n#');
  lab.cli(router, 'sys', 'int g0/0/0', 'ip add 10.0.0.2 24');
  const root = virtualFolder('parent');
  lab.showDirectoryPicker = async () => root;
  await lab.exportEnsPFolder();
  const entries = root.entries.get('Demo').entries;
  assert.match(await entries.get('Demo.topo').text(), /<topo /);
  assert.match(await entries.get(pc.enspId).entries.get('PC.xml').text(), /192\.168\.1\.10/);
  const cfg = await lab.readZipEntryText(entries.get(router.enspId).entries.get('vrpcfg.zip'), 'vrpcfg.cfg');
  assert.match(cfg, /ip address 10\.0\.0\.2 24/);
  assert.match(cfg, /园区网络/);
  assert.equal(lab.decodeSmartText(Uint8Array.from([0xd6, 0xd0, 0xce, 0xc4])), '中文');
});

test('示例拓扑和 JSON 往返不丢设备、接口、链路或中文标题', async () => {
  const lab = createLab();
  const sample = readFileSync(new URL('../sample-topology.txt', import.meta.url), 'utf8');
  lab.applyImportedTopology(lab.parseImportedTopology(sample, 'demo.txt'), 'demo.txt');
  lab.state.project.name = '园区实验.lab';
  const json = new Blob([JSON.stringify(lab.serialize())]);
  const data = lab.parseImportedTopology(await lab.readFileTextSmart(json), 'demo.json');
  lab.hydrate(data.data);
  assert.equal(lab.state.project.name, '园区实验.lab');
  assert.equal(lab.state.nodes.length, 5);
  assert.equal(lab.state.links.length, 4);
  assert.equal(lab.primaryIp(lab.state.nodes[0]), '10.0.0.1');
});

test('云端前端和本地版共享相同脚本与样式', () => {
  for (const name of ['app.js', 'app-improvements.js', 'command-autocomplete.js', 'styles.css', 'styles-improvements.css', 'sample-topology.txt']) {
    const text = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(text(`../${name}`) === text(`../cf_ver/public/${name}`), `${name} 未同步，请执行 node cf_ver/scripts/sync-public.mjs`);
  }
});

test('云端面板和 Worker 联调：不同模板分开保存、重试保持快照、修改只更新当前项目', async () => {
  // 公开 CF 版默认不加载云端项目按钮；自部署开启 cf-sync.js 后可联调 KV 存储。
  const publicCloud = createLab({ cloud: true });
  assert.equal(publicCloud.document.getElementById('cfFab'), null);

  const lab = createLab({ cloud: true, cloudSync: true });
  const store = new Map();
  const env = {
    ADMIN_TOKEN: 'local-test-only',
    PROJECTS: {
      put: async (name, json, { metadata }) => store.set(name, { json, metadata }),
      get: async (name) => store.has(name) ? JSON.parse(store.get(name).json) : null,
      list: async () => ({ list_complete: true, keys: Array.from(store, ([name, { metadata }]) => ({ name, metadata })) })
    }
  };
  lab.fetch = (path, options) => worker.fetch(new Request(`https://lab.test${path}`, options), env);
  const save = () => lab.document.getElementById('cfSaveBtn').emit('click');
  lab.startLab('lab-ospf');
  const ospfId = lab.state.project.id;
  const oldName = lab.state.nodes[0].name;
  lab.prompt = () => {
    lab.state.nodes[0].name = 'ChangedWhileWaiting';
    return env.ADMIN_TOKEN;
  };
  await save();
  assert.equal((await env.PROJECTS.get(ospfId)).data.nodes[0].name, oldName);
  lab.startLab('lab-static');
  const staticId = lab.state.project.id;
  await save();
  lab.state.nodes[0].name = 'Updated';
  await save();
  assert.equal(store.size, 2);
  assert.equal((await env.PROJECTS.get(staticId)).data.nodes[0].name, 'Updated');
  assert.equal((await env.PROJECTS.get(ospfId)).data.nodes.length, 5);

  // 模拟旧存档和实际 KV 键不一致，点击列表中的加载按钮后仍应保存到所选项目。
  const legacy = await env.PROJECTS.get(ospfId);
  legacy.data.project.id = staticId;
  store.get(ospfId).json = JSON.stringify(legacy);
  const button = lab.document.createElement('button');
  button.getAttribute = (attr) => attr === 'data-act' ? 'load' : ospfId;
  lab.document.getElementById('cfList').querySelectorAll = () => [button];
  await lab.document.getElementById('cfRefreshBtn').emit('click');
  await button.emit('click');
  assert.equal(lab.state.project.id, ospfId);
  await save();
  assert.equal((await env.PROJECTS.get(staticId)).data.nodes[0].name, 'Updated');
});

test('Hybrid 端口：单交换机与双交换机共享服务器（去程回程不同 VLAN），PC 间隔离，配置无损往返', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw1 = lab.addDevice('switch', null, { name: 'SW1' });
  const sw2 = lab.addDevice('switch', null, { name: 'SW2' });
  const pc1 = lab.addDevice('pc', null, { name: 'PC1' });
  const pc2 = lab.addDevice('pc', null, { name: 'PC2' });
  const srv = lab.addDevice('server', null, { name: 'Server' });
  pc1.interfaces[0].ip = '192.168.1.1'; pc1.interfaces[0].mask = '24';
  pc2.interfaces[0].ip = '192.168.1.2'; pc2.interfaces[0].mask = '24';
  srv.interfaces[0].ip = '192.168.1.100'; srv.interfaces[0].mask = '24';
  lab.addLink(pc1.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pc2.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(sw1.id, sw2.id, { aPort: 'GE0/0/4', bPort: 'GE0/0/4' });
  lab.addLink(srv.id, sw2.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/3' });
  lab.startSimulation();

  // SW1 通过底部 CLI 配置 Hybrid，SW2 通过弹窗 VRP Console 配置 Hybrid，验证两套 CLI 一致
  lab.cli(sw1,
    'sys', 'vlan batch 10 20 100',
    'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 10', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 100', 'quit',
    'int g0/0/2', 'port link-type hybrid', 'port hybrid pvid vlan 20', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 20 100', 'quit',
    'int g0/0/4', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid tagged vlan 10 20 100'
  );
  const win = { querySelector: () => ({ textContent: '' }) };
  const session = { mode: 'user' };
  for (const cmd of [
    'sys', 'vlan batch 10 20 100',
    'int g0/0/4', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid tagged vlan 10 20 100', 'quit',
    'int g0/0/3', 'port link-type hybrid', 'port hybrid pvid vlan 100', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 20 100'
  ]) lab.runVrpWindowCommand(win, sw2, session, cmd);

  assert.equal(ping(lab, pc1, srv).result, 'Success');
  assert.equal(ping(lab, pc2, srv).result, 'Success');
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');

  // 漏放行回程 VLAN 100：去程走 VLAN 10 可达但回程阻断
  lab.cli(sw1, 'sys', 'int g0/0/4', 'undo port hybrid tagged vlan 100');
  assert.match(ping(lab, pc1, srv).reason, /返回路径/);
  lab.cli(sw1, 'sys', 'int g0/0/4', 'port hybrid tagged vlan 100');
  assert.equal(ping(lab, pc1, srv).result, 'Success');

  // 接 PC 的口误配成 tagged（无 untagged）应阻断
  lab.cli(sw1, 'sys', 'int g0/0/1', 'port hybrid tagged vlan 10 100');
  assert.equal(ping(lab, pc1, srv).result, 'Failed');
  lab.cli(sw1, 'sys', 'int g0/0/1', 'port hybrid untagged vlan 10 100');
  assert.equal(ping(lab, pc1, srv).result, 'Success');

  // 配置导出与解析往返：undo port hybrid vlan 1 不应让 VLAN 1 复活
  const cfg = lab.buildConfig(sw1);
  assert.match(cfg, /undo port hybrid vlan 1/);
  assert.match(cfg, /port hybrid pvid vlan 10/);
  assert.match(cfg, /port hybrid untagged vlan 10 100/);
  lab.parseConfig(sw1, cfg);
  assert.deepEqual(snapshot(lab.findExistingInterface(sw1, 'GE0/0/1').hybridUntagged), ['10', '100']);
  assert.equal(ping(lab, pc1, srv).result, 'Success');
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');
});

test('MAC-VLAN：按源 MAC（多格式兼容）划分 VLAN，未绑定 MAC 与未开 mac-vlan enable 均隔离', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw1 = lab.addDevice('switch', null, { name: 'SW1' });
  const sw2 = lab.addDevice('switch', null, { name: 'SW2' });
  const pcOk = lab.addDevice('pc', null, { name: 'PC_OK', mac: '54-89-98-01-00-01' });
  const pcDeny = lab.addDevice('pc', null, { name: 'PC_DENY', mac: '54-89-98-01-00-02' });
  const srv = lab.addDevice('server', null, { name: 'SRV' });
  pcOk.interfaces[0].ip = '192.168.10.10'; pcOk.interfaces[0].mask = '24';
  pcDeny.interfaces[0].ip = '192.168.10.20'; pcDeny.interfaces[0].mask = '24';
  srv.interfaces[0].ip = '192.168.10.100'; srv.interfaces[0].mask = '24';
  lab.addLink(pcOk.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pcDeny.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(sw1.id, sw2.id, { aPort: 'GE0/0/3', bPort: 'GE0/0/1' });
  lab.addLink(srv.id, sw2.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.startSimulation();

  // SW1 上 PVID 保持默认 1，仅靠 mac-vlan 把 PC_OK 划入 VLAN 10，并经 Trunk 跨 SW2 访问 SRV
  lab.cli(sw1,
    'sys', 'vlan 10', 'mac-vlan mac-address 5489-9801-0001 priority 3', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable', 'quit',
    'int g0/0/2', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable', 'quit',
    'int g0/0/3', 'port link-type trunk', 'port trunk allow-pass vlan 10'
  );
  lab.cli(sw2,
    'sys', 'vlan 10', 'quit',
    'int g0/0/1', 'port link-type trunk', 'port trunk allow-pass vlan 10', 'quit',
    'int g0/0/2', 'port link-type access', 'port default vlan 10'
  );

  assert.equal(ping(lab, pcOk, srv).result, 'Success');
  assert.equal(ping(lab, pcDeny, srv).result, 'Failed');
  assert.match(lab.displayMacVlanText(sw1), /5489-9801-0001\s+10\s+3/);

  // 关闭接口 mac-vlan enable 应立即阻断
  lab.cli(sw1, 'sys', 'int g0/0/1', 'undo mac-vlan enable');
  assert.equal(ping(lab, pcOk, srv).result, 'Failed');
  lab.cli(sw1, 'sys', 'int g0/0/1', 'mac-vlan enable');
  assert.equal(ping(lab, pcOk, srv).result, 'Success');

  // 配置往返（保留 mac-vlan 绑定和 mac-vlan enable）
  const cfg = lab.buildConfig(sw1);
  assert.match(cfg, /mac-vlan mac-address 5489-9801-0001 priority 3/);
  assert.match(cfg, /mac-vlan enable/);
  lab.parseConfig(sw1, cfg);
  assert.equal(ping(lab, pcOk, srv).result, 'Success');
  assert.equal(ping(lab, pcDeny, srv).result, 'Failed');
});

test('带 VLAN 状态的二层 BFS：冗余环路下自动绕开不放行该 VLAN 的短路径，不死循环', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw1 = lab.addDevice('switch', null, { name: 'SW1' });
  const sw2 = lab.addDevice('switch', null, { name: 'SW2' });
  const sw3 = lab.addDevice('switch', null, { name: 'SW3' });
  const pc1 = lab.addDevice('pc', null, { name: 'PC1' });
  const pc2 = lab.addDevice('pc', null, { name: 'PC2' });
  pc1.interfaces[0].ip = '192.168.10.1'; pc1.interfaces[0].mask = '24';
  pc2.interfaces[0].ip = '192.168.10.2'; pc2.interfaces[0].mask = '24';
  lab.addLink(pc1.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pc2.id, sw2.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  // 直连短路径 SW1-SW2 只放行 VLAN 20；绕行路径 SW1-SW3-SW2 放行 VLAN 10
  lab.addLink(sw1.id, sw2.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/2' });
  lab.addLink(sw1.id, sw3.id, { aPort: 'GE0/0/3', bPort: 'GE0/0/1' });
  lab.addLink(sw3.id, sw2.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/3' });
  sw1.interfaces[0].vlan = '10';
  sw2.interfaces[0].vlan = '10';
  Object.assign(sw1.interfaces[1], { linkType: 'trunk', trunkAllow: ['20'] });
  Object.assign(sw2.interfaces[1], { linkType: 'trunk', trunkAllow: ['20'] });
  Object.assign(sw1.interfaces[2], { linkType: 'trunk', trunkAllow: ['10'] });
  Object.assign(sw3.interfaces[0], { linkType: 'trunk', trunkAllow: ['10'] });
  Object.assign(sw3.interfaces[1], { linkType: 'trunk', trunkAllow: ['10'] });
  Object.assign(sw2.interfaces[2], { linkType: 'trunk', trunkAllow: ['10'] });
  lab.startSimulation();

  const res = ping(lab, pc1, pc2);
  assert.equal(res.result, 'Success');
  assert.deepEqual(snapshot(res.pathIds), [pc1.id, sw1.id, sw3.id, sw2.id, pc2.id]);
});

test('RIP 配置视图、主类校验、版本兼容、路由学习、选最短跳数、静默接口与无损往返', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const pc1 = lab.addDevice('pc', null, { name: 'PC1' });
  const pc2 = lab.addDevice('pc', null, { name: 'PC2' });
  const r1 = lab.addDevice('router', null, { name: 'R1' });
  const r2 = lab.addDevice('router', null, { name: 'R2' });
  const r3 = lab.addDevice('router', null, { name: 'R3' });
  const r4 = lab.addDevice('router', null, { name: 'R4' });
  // 上路径 R1-R2-R4（短，2 跳）；下路径 R1-R3-R4（初始断开，R2 停机后或同时开启验证跳数）
  pc1.interfaces[0].ip = '192.168.1.10'; pc1.interfaces[0].mask = '24'; pc1.gateway = '192.168.1.1';
  pc2.interfaces[0].ip = '192.168.2.10'; pc2.interfaces[0].mask = '24'; pc2.gateway = '192.168.2.1';
  Object.assign(r1.interfaces[0], { ip: '192.168.1.1', mask: '24' });
  Object.assign(r1.interfaces[1], { ip: '10.0.12.1', mask: '30' });
  Object.assign(r1.interfaces[2], { ip: '10.0.13.1', mask: '30' });
  Object.assign(r2.interfaces[0], { ip: '10.0.12.2', mask: '30' });
  Object.assign(r2.interfaces[1], { ip: '10.0.24.1', mask: '30' });
  Object.assign(r3.interfaces[0], { ip: '10.0.13.2', mask: '30' });
  Object.assign(r3.interfaces[1], { ip: '10.0.34.1', mask: '30' });
  Object.assign(r4.interfaces[0], { ip: '10.0.24.2', mask: '30' });
  Object.assign(r4.interfaces[1], { ip: '10.0.34.2', mask: '30' });
  Object.assign(r4.interfaces[2], { ip: '192.168.2.1', mask: '24' });
  lab.addLink(pc1.id, r1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(r1.id, r2.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(r2.id, r4.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(r1.id, r3.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(r3.id, r4.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(r4.id, pc2.id, { aPort: 'GE0/0/2', bPort: 'Ethernet0/0/1' });
  lab.startSimulation();

  // 进入 RIP 视图并验证提示符、非主类报错
  const errs = [];
  const origTerm = lab.addTerminal;
  lab.addTerminal = (text, cls) => { if (cls === 'bad') errs.push(text); };
  lab.cli(r1, 'sys', 'rip 1');
  assert.equal(lab.state.cliMode, 'rip');
  assert.equal(lab.promptText(), '[R1-rip-1]');
  lab.cli(r1, 'version 2', 'undo summary', 'network 10.0.12.0');
  assert.ok(errs.some((e) => /10\.0\.0\.0/.test(e)));
  assert.equal(r1.rip.networks.length, 0);
  lab.addTerminal = origTerm;

  // 尚未宣告网段：不通
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');

  // 完整宣告 RIPv2（R1/R2/R4 通过底部 CLI，R3 留空暂不参与）
  lab.cli(r1, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 192.168.1.0', 'network 10.0.0.0');
  const win = { querySelector: () => ({ textContent: '' }) };
  const sess = { mode: 'user' };
  for (const cmd of ['sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0']) {
    lab.runVrpWindowCommand(win, r2, sess, cmd);
  }
  assert.equal(lab.vrpPrompt(r2, sess), '[R2-rip-1]');
  lab.cli(r4, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.2.0');

  // R1 应自动学到 192.168.2.0/24（Cost 2 via 10.0.12.2），且路径走 R2
  const r1Rip = lab.computeRipRoutesForNode(r1.id);
  const toPc2 = r1Rip.find((item) => item.dest === '192.168.2.0');
  assert.equal(toPc2?.cost, 2);
  assert.equal(toPc2?.nextHop, '10.0.12.2');
  assert.match(lab.displayRoutingTableText(r1), /192\.168\.2\.0\/24 RIP Pre 100 Cost 2 via 10\.0\.12\.2/);
  const okRes = ping(lab, pc1, pc2);
  assert.equal(okRes.result, 'Success');
  assert.deepEqual(snapshot(okRes.pathIds), [pc1.id, r1.id, r2.id, r4.id, pc2.id]);

  // 版本不兼容（R2 改为 version 1）应学不到路由
  lab.cli(r2, 'sys', 'rip 1', 'version 1');
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');
  lab.cli(r2, 'sys', 'rip 1', 'version 2');
  assert.equal(ping(lab, pc1, pc2).result, 'Success');

  // 静默接口抑制 R2->R1 通告应阻断，撤销后恢复
  lab.cli(r2, 'sys', 'rip 1', 'silent-interface g0/0/0');
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');
  lab.cli(r2, 'sys', 'rip 1', 'undo silent-interface g0/0/0');
  assert.equal(ping(lab, pc1, pc2).result, 'Success');

  // 开启 R3 并关闭 R2，RIP 自动收敛走 R3
  lab.cli(r3, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0');
  lab.setNodePower(r2, false);
  const failover = ping(lab, pc1, pc2);
  assert.equal(failover.result, 'Success');
  assert.deepEqual(snapshot(failover.pathIds), [pc1.id, r1.id, r3.id, r4.id, pc2.id]);

  // RIP / OSPF / DHCP 三视图 network 互不串扰，且配置导出不再附带假 10.0.0.0
  const rMix = lab.addDevice('router', null, { name: 'R_Mix', running: true });
  lab.cli(rMix,
    'sys',
    'rip 2', 'version 2', 'undo summary', 'network 192.168.10.0', 'quit',
    'ip pool P1', 'network 192.168.50.0 mask 255.255.255.0', 'quit',
    'ospf 5', 'area 0', 'network 172.16.1.0 0.0.0.255', 'quit', 'quit'
  );
  const mixCfg = lab.buildConfig(rMix);
  assert.match(mixCfg, /^rip 2\n version 2\n undo summary\n network 192\.168\.10\.0\n#/m);
  assert.doesNotMatch(mixCfg, /network 10\.0\.0\.0/);
  const beforeRip = snapshot(rMix.rip);
  lab.parseConfig(rMix, mixCfg);
  assert.deepEqual(snapshot(rMix.rip), beforeRip);
  assert.equal(rMix.dhcpPools[0].network, '192.168.50.0');
  assert.equal(rMix.ospf.networks[0].network, '172.16.1.0');
});

test('tracert：在 PC 终端与两套 VRP 用户视图逐跳显示三层入接口 IP，跳过二层交换机并诊断中途断路', () => {
  const lab = createLab();
  // 1) 静态路由实验：完整 3 跳（PC_Left -> AR_Left -> AR_Right -> PC_Right）
  const [pc1, r1, r2, pc2] = lab.startLab('lab-static');
  const pcOut = { textContent: '' };
  lab.runEndpointCommand({ querySelector: () => pcOut }, pc1, 'tracert 192.168.2.10');
  assert.match(pcOut.textContent, /192\.168\.1\.1/);
  assert.match(pcOut.textContent, /10\.0\.0\.2/);
  assert.match(pcOut.textContent, /192\.168\.2\.10/);
  assert.match(pcOut.textContent, /Trace complete\./);
  assert.equal(lab.state.packets[0].protocol, 'TRACERT');

  // 2) VRP 用户视图（无需进入 system-view）执行 tracert
  const winOut = { textContent: '' };
  const session = { mode: 'user' };
  lab.runVrpWindowCommand({ querySelector: () => winOut }, r1, session, 'tracert PC_Right');
  assert.match(winOut.textContent, /traceroute to PC_Right\(192\.168\.2\.10\)/);
  assert.match(winOut.textContent, /1 10\.0\.0\.2/);
  assert.match(winOut.textContent, /2 192\.168\.2\.10/);

  // 3) 中途断路：删掉 AR_Right 回程路由，第 1 跳 192.168.1.1 可见，第 2 跳超时并提示返回路径
  r2.routes = [];
  const broken = lab.runTracert(pc1.id, pc2.id, { destIp: '192.168.2.10' });
  assert.equal(broken.result, 'Failed');
  assert.equal(broken.hops[0].ip, '192.168.1.1');
  assert.equal(broken.hops[1].timeout, true);
  assert.match(broken.hops[1].reason, /返回路径/);

  // 4) 单臂路由：跳过二层交换机 S5700，仅输出子接口 192.168.10.1 和终点 192.168.20.10 共 2 跳
  const [p10, p20] = lab.startLab('lab-trunk-stick');
  const stickTrace = lab.runTracert(p10.id, p20.id);
  assert.equal(stickTrace.result, 'Success');
  assert.deepEqual(snapshot(stickTrace.hops.map((h) => h.ip)), ['192.168.10.1', '192.168.20.10']);
});

test('导入原文后追加 Hybrid、MAC-VLAN、RIP 配置，保留未识别原文行且不丢失修改', () => {
  const lab = createLab();
  const sw = lab.addDevice('switch', null, { name: 'SW_Raw', running: true });
  const rawSw = 'sysname SW_Raw\n#\ninterface GE0/0/1\n port link-type hybrid\n port hybrid pvid vlan 10\n port hybrid untagged vlan 10\n mtu 1400\n#\nreturn';
  lab.applyVrpConfig(sw, rawSw);
  lab.cli(sw, 'sys', 'int g0/0/1', 'port hybrid untagged vlan 100', 'mac-vlan enable', 'quit', 'vlan 10', 'mac-vlan mac-address 5489-9801-0099');
  const outSw = lab.buildConfig(sw);
  assert.match(outSw, /mtu 1400/);
  assert.match(outSw, /port hybrid untagged vlan 1 10 100/);
  assert.match(outSw, /mac-vlan enable/);
  assert.match(outSw, /mac-vlan mac-address 5489-9801-0099/);
  // 重新解析后 mac-vlan enable 与 hybrid untagged 均应保留（即便 mac-vlan enable 位于 port link-type hybrid 之前）
  lab.parseConfig(sw, outSw);
  assert.equal(lab.findExistingInterface(sw, 'GE0/0/1').macVlanEnabled, true);
  assert.deepEqual(snapshot(lab.findExistingInterface(sw, 'GE0/0/1').hybridUntagged), ['1', '10', '100']);

  const router = lab.addDevice('router', null, { name: 'R_Raw', running: true });
  const rawR = 'sysname R_Raw\n#\nrip 1\n version 2\n network 192.168.1.0\n timers rip 30 180 120\n#\nreturn';
  lab.applyVrpConfig(router, rawR);
  lab.cli(router, 'sys', 'rip 1', 'network 10.0.0.0');
  const outR = lab.buildConfig(router);
  assert.match(outR, /timers rip 30 180 120/);
  assert.match(outR, /network 192\.168\.1\.0/);
  assert.match(outR, /network 10\.0\.0\.0/);
});

test('联动与兼容：RIP 跨 VLAN 交换机建邻居、最长前缀与静态优先级、同交换机 VLAN 隔离及旧存档迁移', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { name: 'SW' });
  const r1 = lab.addDevice('router', null, { name: 'R1' });
  const r2 = lab.addDevice('router', null, { name: 'R2' });
  const rAlt = lab.addDevice('router', null, { name: 'R_Alt' });
  const pc1 = lab.addDevice('pc', null, { name: 'PC7' });
  const pc2 = lab.addDevice('pc', null, { name: 'PC8' });
  pc1.interfaces[0].ip = '192.168.10.7'; pc1.interfaces[0].mask = '24'; pc1.gateway = '192.168.10.1';
  pc2.interfaces[0].ip = '192.168.20.8'; pc2.interfaces[0].mask = '24'; pc2.gateway = '192.168.20.1';
  Object.assign(r1.interfaces[0], { ip: '192.168.10.1', mask: '24' });
  Object.assign(r1.interfaces[1], { ip: '10.0.12.1', mask: '24' });
  Object.assign(r1.interfaces[2], { ip: '10.0.19.1', mask: '24' });
  Object.assign(r2.interfaces[0], { ip: '10.0.12.2', mask: '24' });
  Object.assign(r2.interfaces[1], { ip: '192.168.20.1', mask: '24' });
  Object.assign(rAlt.interfaces[0], { ip: '10.0.19.2', mask: '24' });
  lab.addLink(pc1.id, r1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(r1.id, sw.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(sw.id, r2.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(r1.id, rAlt.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(r2.id, pc2.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });
  sw.interfaces[0].vlan = '10';
  sw.interfaces[1].vlan = '10';
  lab.startSimulation();

  // R1 有指向黑洞 R_Alt 的静态默认路由 0.0.0.0/0，同时通过 SW 与 R2 跑 RIPv2 学到精确 192.168.20.0/24
  r1.routes.push({ dest: '0.0.0.0', mask: '0.0.0.0', nextHop: '10.0.19.2' });
  lab.cli(r1, 'sys', 'rip 1', 'version 2', 'network 192.168.10.0', 'network 10.0.0.0');
  lab.cli(r2, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.20.0');
  // 最长前缀匹配：明细 RIP /24 胜过静态默认 /0
  assert.equal(ping(lab, pc1, pc2).result, 'Success');
  // 同前缀静态路由（Pre 60）胜过 RIP（Pre 100）：指向 R_Alt 黑洞后应失败
  r1.routes.push({ dest: '192.168.20.0', mask: '255.255.255.0', nextHop: '10.0.19.2' });
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');
  r1.routes.pop();
  assert.equal(ping(lab, pc1, pc2).result, 'Success');

  // 交换机把 R2 口改成 VLAN 20：跨交换机 RIP 邻居中断
  sw.interfaces[1].vlan = '20';
  assert.equal(lab.computeRipRoutesForNode(r1.id).length, 0);
  assert.equal(ping(lab, pc1, pc2).result, 'Failed');

  // 旧版存档缺少 rip / macVlans / hybrid 字段时 hydrate 正常补齐
  const legacy = snapshot(lab.serialize());
  legacy.nodes.forEach((n) => {
    delete n.rip;
    delete n.macVlans;
    n.interfaces.forEach((i) => { delete i.pvid; delete i.hybridUntagged; delete i.hybridTagged; delete i.macVlanEnabled; });
  });
  lab.hydrate(legacy);
  assert.deepEqual(snapshot(lab.state.nodes[0].macVlans), []);
  assert.equal(lab.state.nodes[1].rip.process, '');

  // 命令自动补全涵盖新视图与新命令
  assert.ok(lab.CommandAutocomplete.getSuggestions('ver', 'rip').some((s) => s.text === 'version 2'));
  assert.ok(lab.CommandAutocomplete.getSuggestions('port hybrid', 'interface').some((s) => s.text === 'port hybrid untagged vlan'));
  assert.ok(lab.CommandAutocomplete.getSuggestions('mac-vlan', 'vlan').some((s) => s.text === 'mac-vlan mac-address'));
  assert.ok(lab.CommandAutocomplete.getSuggestions('trac', 'user').some((s) => s.text === 'tracert'));
});
