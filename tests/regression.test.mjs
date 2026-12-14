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
  const lab = createLab({ cloud: true });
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
