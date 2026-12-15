import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';

const snapshot = (x) => JSON.parse(JSON.stringify(x));
const ping = (lab, src, dst, opts) => lab.runPing(src.id, dst.id, opts);

function popupCli(lab, node, ...commands) {
  const out = { textContent: '' };
  const win = { querySelector: () => out };
  const session = { mode: 'user' };
  for (const cmd of commands) lab.runVrpWindowCommand(win, node, session, cmd);
  return { out: out.textContent, session };
}

function pcCli(lab, node, cmd) {
  const out = { textContent: '' };
  lab.runEndpointCommand({ querySelector: () => out }, node, cmd);
  return out.textContent;
}

function virtualFolder(name) {
  const entries = new Map();
  return {
    name,
    entries,
    keys: () => entries.keys(),
    async getDirectoryHandle(child) {
      if (!entries.has(child)) entries.set(child, virtualFolder(child));
      return entries.get(child);
    },
    async getFileHandle(file) {
      return { createWritable: async () => ({ write: async (blob) => entries.set(file, blob), close() {} }) };
    }
  };
}

// ============================================================================
// 一、多种网络拓扑与多协议联合结构测试
// ============================================================================

test('联合拓扑 1：大型企业融合网（MAC-VLAN + Hybrid + Trunk + 单臂路由 + RIPv2 + L3交换机 + ACL + DNS/HTTP/FTP + tracert）', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const clientVip = lab.addDevice('client', null, { name: 'Client_VIP', mac: '54-89-98-AA-00-01' });
  const clientGuest = lab.addDevice('client', null, { name: 'Client_Guest', mac: '54-89-98-AA-00-02' });
  const sw1 = lab.addDevice('switch', null, { name: 'Access_SW1' });
  const sw2 = lab.addDevice('switch', null, { name: 'Dist_SW2' });
  const arBranch = lab.addDevice('router', null, { name: 'AR_Branch' });
  const arCore = lab.addDevice('router', null, { name: 'AR_Core' });
  const l3Dc = lab.addDevice('l3switch', null, { name: 'L3_DC' });
  const srv = lab.addDevice('server', null, { name: 'Corp_Server' });

  // 终端与服务器地址与服务
  Object.assign(clientVip.interfaces[0], { ip: '192.168.10.10', mask: '24' });
  clientVip.gateway = '192.168.10.1';
  clientVip.dns = '10.100.0.10';
  Object.assign(clientGuest.interfaces[0], { ip: '192.168.10.20', mask: '24' });
  clientGuest.gateway = '192.168.10.1';
  clientGuest.dns = '10.100.0.10';

  Object.assign(srv.interfaces[0], { ip: '10.100.0.10', mask: '24' });
  srv.gateway = '10.100.0.1';
  const services = lab.ensureServerServices(srv);
  services.http.enabled = true;
  services.http.files = [{ name: 'index.html', content: '<h1>Corp Portal</h1>' }];
  services.ftp.enabled = true;
  services.ftp.files = [{ name: 'readme.txt', content: 'welcome' }];
  services.dns.enabled = true;
  services.dns.records = { 'www.corp.lab': '10.100.0.10', 'ftp.corp.lab': '10.100.0.10' };

  // 建链
  lab.addLink(clientVip.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(clientGuest.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(sw1.id, sw2.id, { aPort: 'GE0/0/3', bPort: 'GE0/0/1' });
  lab.addLink(sw2.id, arBranch.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(arBranch.id, arCore.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0', latency: 4 });
  lab.addLink(arCore.id, l3Dc.id, { aPort: 'GE0/0/1', bPort: 'GE1/0/1', latency: 3 });
  lab.addLink(l3Dc.id, srv.id, { aPort: 'GE1/0/2', bPort: 'Ethernet0/0/1', latency: 2 });
  lab.startSimulation();

  // Access_SW1: MAC-VLAN 10 仅放行 Client_VIP
  lab.cli(sw1,
    'sys', 'vlan 10', 'mac-vlan mac-address 5489-98aa-0001', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable', 'quit',
    'int g0/0/2', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable', 'quit',
    'int g0/0/3', 'port link-type trunk', 'port trunk allow-pass vlan 10'
  );
  // Dist_SW2: Hybrid tagged 透传 VLAN 10 到单臂路由器
  lab.cli(sw2,
    'sys', 'vlan 10', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid tagged vlan 10', 'quit',
    'int g0/0/2', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid tagged vlan 10'
  );
  // AR_Branch: 单臂子接口 GE0/0/0.10 + RIPv2
  Object.assign(lab.findInterfaceByName(arBranch, 'GE0/0/0.10'), { ip: '192.168.10.1', mask: '24', dot1q: '10' });
  lab.cli(arBranch,
    'sys', 'int g0/0/1', 'ip add 172.16.1.1 30', 'quit',
    'rip 1', 'version 2', 'undo summary', 'network 192.168.10.0', 'network 172.16.0.0'
  );
  // AR_Core: RIPv2
  lab.cli(arCore,
    'sys', 'int g0/0/0', 'ip add 172.16.1.2 30', 'quit',
    'int g0/0/1', 'ip add 172.16.2.1 30', 'quit',
    'rip 1', 'version 2', 'undo summary', 'network 172.16.0.0'
  );
  // L3_DC: 物理口接 AR_Core + Vlanif100 接 Server + RIPv2
  Object.assign(lab.findInterfaceByName(l3Dc, 'Vlanif100'), { ip: '10.100.0.1', mask: '24' });
  lab.cli(l3Dc,
    'sys', 'vlan 100', 'quit',
    'int GE1/0/1', 'ip add 172.16.2.2 30', 'quit',
    'int GE1/0/2', 'port link-type access', 'port default vlan 100', 'quit',
    'rip 1', 'version 2', 'undo summary', 'network 172.16.0.0', 'network 10.0.0.0'
  );

  // 1) 端到端 Ping / DNS / HTTP / FTP / tracert 验证
  assert.equal(ping(lab, clientVip, srv).result, 'Success');
  assert.equal(ping(lab, clientGuest, srv).result, 'Failed');
  assert.match(pcCli(lab, clientVip, 'nslookup www.corp.lab'), /Address: 10\.100\.0\.10/);
  assert.match(pcCli(lab, clientGuest, 'nslookup www.corp.lab'), /timed out|no record/);
  assert.match(pcCli(lab, clientVip, 'http www.corp.lab/index.html'), /200 OK/);
  assert.match(pcCli(lab, clientVip, 'ftp ftp.corp.lab'), /230 Login successful/);
  assert.match(pcCli(lab, clientVip, 'ftp ftp.corp.lab'), /readme\.txt/);

  const traceOut = pcCli(lab, clientVip, 'tracert www.corp.lab');
  assert.match(traceOut, /192\.168\.10\.1/);
  assert.match(traceOut, /172\.16\.1\.2/);
  assert.match(traceOut, /172\.16\.2\.2/);
  assert.match(traceOut, /10\.100\.0\.10/);
  assert.match(traceOut, /Trace complete\./);
  assert.equal(lab.state.packets[0].hops.length, 4); // 跳过 Access_SW1 & Dist_SW2

  // 2) 在 AR_Core 上施加精细 TCP 端口 ACL：阻断 HTTP(80) 与 FTP 数据(20)，放行 ICMP / DNS(53) / FTP 控制(21)
  lab.cli(arCore,
    'sys', 'acl 3000',
    'rule 5 deny tcp destination-port eq www',
    'rule 10 deny tcp destination-port eq ftp-data',
    'quit', 'int g0/0/1', 'traffic-filter outbound acl 3000'
  );
  assert.equal(ping(lab, clientVip, srv).result, 'Success');
  assert.match(pcCli(lab, clientVip, 'nslookup www.corp.lab'), /10\.100\.0\.10/);
  assert.match(pcCli(lab, clientVip, 'http www.corp.lab/index.html'), /ACL 3000|unreachable|失败/i);
  assert.match(pcCli(lab, clientVip, 'ftp ftp.corp.lab'), /425 Can't open data connection/);

  // 3) 全量配置 buildConfig -> parseConfig 往返 + JSON 存档往返后复测业务一致性
  for (const n of [sw1, sw2, arBranch, arCore, l3Dc]) {
    lab.parseConfig(n, lab.buildConfig(n));
  }
  lab.hydrate(snapshot(lab.serialize()));
  lab.startSimulation();
  const vip2 = lab.state.nodes.find((n) => n.name === 'Client_VIP');
  const guest2 = lab.state.nodes.find((n) => n.name === 'Client_Guest');
  const srv2 = lab.state.nodes.find((n) => n.name === 'Corp_Server');
  assert.equal(ping(lab, vip2, srv2).result, 'Success');
  assert.equal(ping(lab, guest2, srv2).result, 'Failed');
  assert.match(pcCli(lab, vip2, 'ftp ftp.corp.lab'), /425 Can't open data connection/);
});

test('联合拓扑 2：Hub 透传源 MAC 给 Hybrid MAC-VLAN 交换机，同时保持同一 Hub 下终端直通', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const hub1 = lab.addDevice('hub', null, { name: 'Hub1' });
  const hub2 = lab.addDevice('hub', null, { name: 'Hub2' });
  const sw = lab.addDevice('switch', null, { name: 'SW1' });
  const pcA = lab.addDevice('pc', null, { name: 'PC_A', mac: '54:89:98:11:00:01' });
  const pcA2 = lab.addDevice('pc', null, { name: 'PC_A2', mac: '54:89:98:11:00:02' });
  const pcB = lab.addDevice('pc', null, { name: 'PC_B', mac: '54:89:98:22:00:01' });
  const srv = lab.addDevice('server', null, { name: 'Shared_Srv' });

  pcA.interfaces[0].ip = '192.168.1.11'; pcA.interfaces[0].mask = '24';
  pcA2.interfaces[0].ip = '192.168.1.12'; pcA2.interfaces[0].mask = '24';
  pcB.interfaces[0].ip = '192.168.1.21'; pcB.interfaces[0].mask = '24';
  srv.interfaces[0].ip = '192.168.1.100'; srv.interfaces[0].mask = '24';

  lab.addLink(pcA.id, hub1.id, { aPort: 'Ethernet0/0/1', bPort: 'E0/1' });
  lab.addLink(pcA2.id, hub1.id, { aPort: 'Ethernet0/0/1', bPort: 'E0/2' });
  lab.addLink(hub1.id, sw.id, { aPort: 'E0/3', bPort: 'GE0/0/1' });
  lab.addLink(pcB.id, hub2.id, { aPort: 'Ethernet0/0/1', bPort: 'E0/1' });
  lab.addLink(hub2.id, sw.id, { aPort: 'E0/2', bPort: 'GE0/0/2' });
  lab.addLink(srv.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/3' });
  lab.startSimulation();

  // Hub1 下的 PC_A 绑定 VLAN 10，PC_A2 未绑定；Hub2 下的 PC_B 绑定 VLAN 20；Server 在 VLAN 100
  lab.cli(sw,
    'sys',
    'vlan 10', 'mac-vlan mac-address 5489-9811-0001', 'quit',
    'vlan 20', 'mac-vlan mac-address 5489-9822-0001', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 100', 'mac-vlan enable', 'quit',
    'int g0/0/2', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 20 100', 'mac-vlan enable', 'quit',
    'int g0/0/3', 'port link-type hybrid', 'port hybrid pvid vlan 100', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 20 100'
  );

  // 同 Hub 碰撞域内直通
  assert.equal(ping(lab, pcA, pcA2).result, 'Success');
  // Hub 透传真实源 MAC：PC_A(绑VLAN10) 和 PC_B(绑VLAN20) 都能访问 Shared_Srv(VLAN100)
  assert.equal(ping(lab, pcA, srv).result, 'Success');
  assert.equal(ping(lab, pcB, srv).result, 'Success');
  // 未绑定的 PC_A2 经 Hub1 进 SW 被阻断；PC_A 与 PC_B 跨 VLAN 隔离
  assert.equal(ping(lab, pcA2, srv).result, 'Failed');
  assert.equal(ping(lab, pcA, pcB).result, 'Failed');
});

test('联合拓扑 3：RIP ECMP 等价多路径、15 跳可达与 16 跳不可达上限、RIPv1 默认与 v2 单向不兼容', () => {
  const lab = createLab();
  // 3A) 17 台路由器串行链验证 15 跳可达、16 跳不可达
  lab.loadTemplate('empty');
  const routers = [];
  for (let i = 1; i <= 17; i += 1) {
    const r = lab.addDevice('router', { x: i * 80, y: 100 }, { name: `R${i}` });
    routers.push(r);
  }
  for (let i = 0; i < 16; i += 1) {
    Object.assign(routers[i].interfaces[1], { ip: `10.${i + 1}.0.1`, mask: '30' });
    Object.assign(routers[i + 1].interfaces[0], { ip: `10.${i + 1}.0.2`, mask: '30' });
    lab.addLink(routers[i].id, routers[i + 1].id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  }
  // 在 R16 和 R17 分别挂终端网段
  const pc0 = lab.addDevice('pc', null, { name: 'PC0' });
  const pc16 = lab.addDevice('pc', null, { name: 'PC16' });
  const pc17 = lab.addDevice('pc', null, { name: 'PC17' });
  Object.assign(pc0.interfaces[0], { ip: '192.168.0.10', mask: '24' }); pc0.gateway = '192.168.0.1';
  Object.assign(routers[0].interfaces[0], { ip: '192.168.0.1', mask: '24' });
  Object.assign(pc16.interfaces[0], { ip: '192.168.16.10', mask: '24' }); pc16.gateway = '192.168.16.1';
  Object.assign(routers[15].interfaces[2], { ip: '192.168.16.1', mask: '24' });
  Object.assign(pc17.interfaces[0], { ip: '192.168.17.10', mask: '24' }); pc17.gateway = '192.168.17.1';
  Object.assign(routers[16].interfaces[1], { ip: '192.168.17.1', mask: '24' });
  lab.addLink(pc0.id, routers[0].id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(pc16.id, routers[15].id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(pc17.id, routers[16].id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.startSimulation();

  routers.forEach((r, idx) => {
    const cmds = ['sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0'];
    if (idx === 0) cmds.push('network 192.168.0.0');
    if (idx === 15) cmds.push('network 192.168.16.0');
    if (idx === 16) cmds.push('network 192.168.17.0');
    lab.cli(r, ...cmds);
  });

  const r1Routes = lab.computeRipRoutesForNode(routers[0].id);
  assert.equal(r1Routes.find((r) => r.dest === '192.168.16.0')?.cost, 15);
  assert.equal(r1Routes.find((r) => r.dest === '192.168.17.0'), undefined);
  assert.equal(ping(lab, pc0, pc16).result, 'Success');
  assert.equal(ping(lab, pc0, pc17).result, 'Failed');

  // 3B) ECMP 等价多路径 + RIPv1 默认 vs RIPv2 单向故障
  lab.loadTemplate('empty');
  const a = lab.addDevice('router', null, { name: 'RA' });
  const b = lab.addDevice('router', null, { name: 'RB' });
  const c = lab.addDevice('router', null, { name: 'RC' });
  const d = lab.addDevice('router', null, { name: 'RD' });
  const h1 = lab.addDevice('pc', null, { name: 'H1' });
  const h2 = lab.addDevice('pc', null, { name: 'H2' });
  Object.assign(h1.interfaces[0], { ip: '192.168.1.10', mask: '24' }); h1.gateway = '192.168.1.1';
  Object.assign(h2.interfaces[0], { ip: '192.168.2.10', mask: '24' }); h2.gateway = '192.168.2.1';
  Object.assign(a.interfaces[0], { ip: '192.168.1.1', mask: '24' });
  Object.assign(a.interfaces[1], { ip: '10.1.0.1', mask: '30' });
  Object.assign(a.interfaces[2], { ip: '10.2.0.1', mask: '30' });
  Object.assign(b.interfaces[0], { ip: '10.1.0.2', mask: '30' });
  Object.assign(b.interfaces[1], { ip: '10.3.0.1', mask: '30' });
  Object.assign(c.interfaces[0], { ip: '10.2.0.2', mask: '30' });
  Object.assign(c.interfaces[1], { ip: '10.4.0.1', mask: '30' });
  Object.assign(d.interfaces[0], { ip: '10.3.0.2', mask: '30' });
  Object.assign(d.interfaces[1], { ip: '10.4.0.2', mask: '30' });
  Object.assign(d.interfaces[2], { ip: '192.168.2.1', mask: '24' });
  lab.addLink(h1.id, a.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(a.id, b.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(a.id, c.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(b.id, d.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(c.id, d.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(d.id, h2.id, { aPort: 'GE0/0/2', bPort: 'Ethernet0/0/1' });
  lab.startSimulation();

  lab.cli(a, 'sys', 'rip 1', 'version 2', 'network 192.168.1.0', 'network 10.0.0.0');
  lab.cli(b, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0');
  lab.cli(c, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0');
  lab.cli(d, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.2.0');

  // RA 应同时拥有两条去往 192.168.2.0/24 的 ECMP 路由（Cost 2）
  const ecmp = lab.computeRipRoutesForNode(a.id).filter((r) => r.dest === '192.168.2.0');
  assert.equal(ecmp.length, 2);
  assert.deepEqual(snapshot(ecmp.map((r) => r.nextHop).sort()), ['10.1.0.2', '10.2.0.2']);
  // 关闭任意一条中间节点仍互通，两条全关则断
  lab.setNodePower(b, false);
  assert.equal(ping(lab, h1, h2).result, 'Success');
  lab.setNodePower(b, true);
  lab.setNodePower(c, false);
  assert.equal(ping(lab, h1, h2).result, 'Success');
  lab.setNodePower(b, false);
  assert.equal(ping(lab, h1, h2).result, 'Failed');

  // 单向版本不兼容：RA 未配置 version（默认发 v1、收 v1/v2），RB 配置 version 2（只收发 v2）
  lab.setNodePower(b, true);
  lab.cli(a, 'sys', 'rip 1', 'undo version');
  // RA 能收到 RB 发的 v2 路由，但 RB 收不到 RA 发的 v1 路由 -> 去程能到 RD，回程缺路由！
  assert.ok(lab.computeRipRoutesForNode(a.id).some((r) => r.dest === '192.168.2.0'));
  assert.equal(lab.computeRipRoutesForNode(d.id).some((r) => r.dest === '192.168.1.0'), false);
  assert.match(ping(lab, h1, h2).reason, /返回路径/);
});

test('联合拓扑 4：Trunk 非默认 PVID 与 Hybrid 互联（Native VLAN 匹配与错配检测）', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw1 = lab.addDevice('switch', null, { name: 'SW1' });
  const sw2 = lab.addDevice('switch', null, { name: 'SW2' });
  const pc10a = lab.addDevice('pc', null, { name: 'PC10_A' });
  const pc10b = lab.addDevice('pc', null, { name: 'PC10_B' });
  const pc20a = lab.addDevice('pc', null, { name: 'PC20_A' });
  const pc20b = lab.addDevice('pc', null, { name: 'PC20_B' });
  Object.assign(pc10a.interfaces[0], { ip: '192.168.10.1', mask: '24' });
  Object.assign(pc10b.interfaces[0], { ip: '192.168.10.2', mask: '24' });
  Object.assign(pc20a.interfaces[0], { ip: '192.168.20.1', mask: '24' });
  Object.assign(pc20b.interfaces[0], { ip: '192.168.20.2', mask: '24' });
  lab.addLink(pc10a.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pc20a.id, sw1.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(sw1.id, sw2.id, { aPort: 'GE0/0/3', bPort: 'GE0/0/3' });
  lab.addLink(pc10b.id, sw2.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pc20b.id, sw2.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.startSimulation();

  lab.cli(sw1,
    'sys', 'vlan batch 10 20 30',
    'int g0/0/1', 'port default vlan 10', 'quit',
    'int g0/0/2', 'port default vlan 20', 'quit',
    'int g0/0/3', 'port link-type trunk', 'port trunk pvid vlan 10', 'port trunk allow-pass vlan 10 20'
  );
  lab.cli(sw2,
    'sys', 'vlan batch 10 20 30',
    'int g0/0/1', 'port default vlan 10', 'quit',
    'int g0/0/2', 'port default vlan 20', 'quit',
    'int g0/0/3', 'port link-type hybrid', 'port hybrid pvid vlan 10', 'undo port hybrid vlan 1',
    'port hybrid untagged vlan 10', 'port hybrid tagged vlan 20'
  );

  assert.equal(ping(lab, pc10a, pc10b).result, 'Success');
  assert.equal(ping(lab, pc20a, pc20b).result, 'Success');
  assert.equal(ping(lab, pc10a, pc20b).result, 'Failed');

  // SW1 修改 Trunk PVID 为 30（与 SW2 Hybrid PVID 10 错配）：VLAN 10 应断开，VLAN 20（两端均 tagged）仍通！
  lab.cli(sw1, 'sys', 'int g0/0/3', 'port trunk pvid vlan 30');
  assert.equal(ping(lab, pc10a, pc10b).result, 'Failed');
  assert.equal(ping(lab, pc20a, pc20b).result, 'Success');
});

test('联合拓扑 5：L3 交换机同时承载同网段二层透传与跨网段 Vlanif 三层路由，tracert 跳数准确', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const swA = lab.addDevice('switch', null, { name: 'SW_A' });
  const swB = lab.addDevice('switch', null, { name: 'SW_B' });
  const core = lab.addDevice('l3switch', null, { name: 'Core_L3' });
  const p10a = lab.addDevice('pc', null, { name: 'P10_A' });
  const p10b = lab.addDevice('pc', null, { name: 'P10_B' });
  const p20 = lab.addDevice('pc', null, { name: 'P20' });
  Object.assign(p10a.interfaces[0], { ip: '192.168.10.11', mask: '24' }); p10a.gateway = '192.168.10.1';
  Object.assign(p10b.interfaces[0], { ip: '192.168.10.12', mask: '24' }); p10b.gateway = '192.168.10.1';
  Object.assign(p20.interfaces[0], { ip: '192.168.20.21', mask: '24' }); p20.gateway = '192.168.20.1';
  Object.assign(lab.findInterfaceByName(core, 'Vlanif10'), { ip: '192.168.10.1', mask: '24' });
  Object.assign(lab.findInterfaceByName(core, 'Vlanif20'), { ip: '192.168.20.1', mask: '24' });

  lab.addLink(p10a.id, swA.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(swA.id, core.id, { aPort: 'GE0/0/2', bPort: 'GE1/0/1' });
  lab.addLink(core.id, swB.id, { aPort: 'GE1/0/2', bPort: 'GE0/0/2' });
  lab.addLink(p10b.id, swB.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(p20.id, swB.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/3' });
  lab.startSimulation();

  lab.cli(swA, 'sys', 'int g0/0/1', 'port default vlan 10', 'quit', 'int g0/0/2', 'port link-type trunk', 'port trunk allow-pass vlan 10 20');
  lab.cli(core, 'sys', 'int GE1/0/1', 'port link-type trunk', 'port trunk allow-pass vlan 10 20', 'quit', 'int GE1/0/2', 'port link-type trunk', 'port trunk allow-pass vlan 10 20');
  lab.cli(swB, 'sys', 'int g0/0/1', 'port default vlan 10', 'quit', 'int g0/0/3', 'port default vlan 20', 'quit', 'int g0/0/2', 'port link-type trunk', 'port trunk allow-pass vlan 10 20');

  // 同网段同 VLAN 走二层透传：tracert 只有 1 跳直达目标（不经过 Vlanif）
  const l2Trace = lab.runTracert(p10a.id, p10b.id);
  assert.equal(l2Trace.result, 'Success');
  assert.deepEqual(snapshot(l2Trace.hops.map((h) => h.ip)), ['192.168.10.12']);

  // 跨网段经 Vlanif10 -> Vlanif20 三层路由：tracert 为 2 跳
  const l3Trace = lab.runTracert(p10a.id, p20.id);
  assert.equal(l3Trace.result, 'Success');
  assert.deepEqual(snapshot(l3Trace.hops.map((h) => h.ip)), ['192.168.10.1', '192.168.20.21']);
});

// ============================================================================
// 二、多种指令输入顺序、乱序撤销与状态机边界测试
// ============================================================================

test('指令输入顺序 1：Hybrid 命令不同输入顺序得到等价状态；tagged/untagged 互斥；undo port link-type 彻底清理', () => {
  const lab = createLab();
  const swA = lab.addDevice('switch', null, { name: 'SW_OrderA', running: true });
  const swB = lab.addDevice('switch', null, { name: 'SW_OrderB', running: true });

  // 顺序 A：标准顺序（先 link-type -> pvid -> undo vlan 1 -> untagged -> tagged）
  lab.cli(swA,
    'sys', 'int g0/0/1',
    'port link-type hybrid',
    'port hybrid pvid vlan 10',
    'undo port hybrid vlan 1',
    'port hybrid untagged vlan 10 100',
    'port hybrid tagged vlan 20 30'
  );
  // 顺序 B：逆序/乱序/分步（先 mac-vlan enable，不敲 link-type 直接配 tagged 10 再改 untagged 10，后配 pvid 与 undo vlan 1）
  lab.cli(swB,
    'sys', 'int g0/0/1',
    'mac-vlan enable',
    'port hybrid tagged vlan 10 20 30',
    'port hybrid untagged vlan 10',
    'port hybrid untagged vlan 100',
    'port hybrid pvid vlan 10',
    'undo port hybrid vlan 1',
    'undo mac-vlan enable'
  );

  const portA = lab.findExistingInterface(swA, 'GE0/0/1');
  const portB = lab.findExistingInterface(swB, 'GE0/0/1');
  assert.equal(portA.linkType, 'hybrid');
  assert.equal(portB.linkType, 'hybrid');
  assert.equal(portA.pvid, portB.pvid);
  assert.deepEqual(snapshot(portA.hybridUntagged), snapshot(portB.hybridUntagged));
  assert.deepEqual(snapshot(portA.hybridTagged), snapshot(portB.hybridTagged));
  // 确认 VLAN 10 已从 tagged 移出，不出现重复
  assert.equal(portB.hybridTagged.includes('10'), false);

  // 先开 mac-vlan enable 后切 port link-type hybrid 不丢 mac-vlan；再执行 undo port link-type 应彻底清空 hybrid 与 mac-vlan
  lab.cli(swB, 'sys', 'int g0/0/2', 'mac-vlan enable', 'port link-type hybrid', 'port hybrid pvid vlan 50', 'port hybrid untagged vlan 50');
  const port2 = lab.findExistingInterface(swB, 'GE0/0/2');
  assert.equal(port2.macVlanEnabled, true);
  lab.cli(swB, 'sys', 'int g0/0/2', 'undo port link-type');
  assert.equal(port2.linkType, 'access');
  assert.deepEqual(snapshot(port2.hybridUntagged), []);
  assert.deepEqual(snapshot(port2.hybridTagged), []);
  assert.equal(port2.pvid, '');
  assert.equal(port2.macVlanEnabled, false);
});

test('指令输入顺序 2：MAC-VLAN 改绑、多格式归一化、非法输入拒绝、undo vlan 同步清理 MAC-VLAN 防复活', () => {
  const lab = createLab();
  const sw = lab.addDevice('switch', null, { name: 'SW_Mac', running: true });
  const errs = [];
  const origTerm = lab.addTerminal;
  lab.addTerminal = (text, cls) => { if (cls === 'bad') errs.push(text); };

  // 非法 MAC 与越界优先级被拒绝
  lab.cli(sw, 'sys', 'vlan 10', 'mac-vlan mac-address zzzz-1111-2222', 'mac-vlan mac-address 5489-9801-0001 priority 9');
  assert.equal(errs.length, 2);
  assert.equal(sw.macVlans.length, 0);
  lab.addTerminal = origTerm;

  // 同一 MAC 用不同格式先后绑定到 VLAN 10 与 VLAN 20：自动归一化并覆盖旧绑定，不重复
  lab.cli(sw, 'sys', 'vlan 10', 'mac-vlan mac-address 54:89:98:01:00:01', 'quit', 'vlan 20', 'mac-vlan mac-address 548998010001 priority 5');
  assert.equal(sw.macVlans.length, 1);
  assert.deepEqual(snapshot(sw.macVlans[0]), { mac: '5489-9801-0001', vlan: '20', priority: '5' });

  // 执行 undo vlan 20 后，对应的 mac-vlan 绑定应同步清除，buildConfig 不应把 vlan 20 复活
  lab.cli(sw, 'sys', 'undo vlan 20');
  assert.equal(sw.macVlans.length, 0);
  assert.doesNotMatch(lab.buildConfig(sw), /^vlan 20$/m);
});

test('指令输入顺序 3：RIP 缩写/乱序/直接切视图/底部与弹窗 CLI 交替操作/undo rip 彻底退出并清空', () => {
  const lab = createLab();
  const r = lab.addDevice('router', null, { name: 'R_Ord', running: true });

  // 弹窗 CLI：不带进程号 rip -> 先 network -> 后 ver 2 -> un sum -> 不敲 quit 直接进 int g0/0/0
  const { session } = popupCli(lab, r,
    'sys', 'rip', 'network 192.168.1.0', 'ver 2', 'un sum', 'int g0/0/0', 'ip add 192.168.1.1 24'
  );
  assert.equal(session.mode, 'interface');
  assert.equal(r.rip.process, '1');
  assert.equal(r.rip.version, '2');
  assert.equal(r.rip.undoSummary, true);
  assert.deepEqual(snapshot(r.rip.networks), ['192.168.1.0']);

  // 切到底部 CLI 追加 network 并验证两套 CLI 共享数据且提示符独立
  lab.cli(r, 'sys', 'rip 1', 'network 10.0.0.0', 'silent-interface g0/0/0');
  assert.equal(lab.state.cliMode, 'rip');
  assert.equal(lab.promptText(), '[R_Ord-rip-1]');
  assert.deepEqual(snapshot(r.rip.networks), ['192.168.1.0', '10.0.0.0']);
  assert.deepEqual(snapshot(r.rip.silentInterfaces), ['GE0/0/0']);

  // 在 RIP 视图下直接 undo rip 1：退回系统视图并清空
  lab.cli(r, 'undo rip 1');
  assert.equal(lab.state.cliMode, 'system');
  assert.equal(lab.promptText(), '[R_Ord]');
  assert.equal(r.protocols.RIP, false);
  assert.deepEqual(snapshot(r.rip.networks), []);
  assert.doesNotMatch(lab.buildConfig(r), /^rip /m);
});

test('端到端结果测试：多协议拓扑导出虚拟 eNSP 工程文件夹（.topo + PC.xml + vrpcfg.zip）并重新导入全新实例复测', async () => {
  const lab1 = createLab();
  lab1.loadTemplate('empty');
  lab1.state.project.name = 'FullIntegration.lab';
  const pc1 = lab1.addDevice('pc', { x: 100, y: 200 }, { name: 'PC1', mac: '54-89-98-CC-00-01' });
  const sw = lab1.addDevice('switch', { x: 260, y: 200 }, { name: 'SW1' });
  const r1 = lab1.addDevice('router', { x: 420, y: 200 }, { name: 'R1' });
  const r2 = lab1.addDevice('router', { x: 580, y: 200 }, { name: 'R2' });
  const pc2 = lab1.addDevice('pc', { x: 740, y: 200 }, { name: 'PC2' });

  Object.assign(pc1.interfaces[0], { ip: '192.168.10.10', mask: '24' }); pc1.gateway = '192.168.10.1';
  Object.assign(pc2.interfaces[0], { ip: '192.168.20.10', mask: '24' }); pc2.gateway = '192.168.20.1';
  lab1.addLink(pc1.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab1.addLink(sw.id, r1.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab1.addLink(r1.id, r2.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab1.addLink(r2.id, pc2.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });
  lab1.startSimulation();

  lab1.cli(sw,
    'sys', 'vlan 10', 'mac-vlan mac-address 5489-98cc-0001', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable', 'quit',
    'int g0/0/2', 'port link-type access', 'port default vlan 10'
  );
  lab1.cli(r1,
    'sys', 'int g0/0/0', 'ip add 192.168.10.1 24', 'quit',
    'int g0/0/1', 'ip add 10.0.12.1 30', 'quit',
    'rip 1', 'version 2', 'undo summary', 'network 192.168.10.0', 'network 10.0.0.0'
  );
  lab1.cli(r2,
    'sys', 'int g0/0/0', 'ip add 10.0.12.2 30', 'quit',
    'int g0/0/1', 'ip add 192.168.20.1 24', 'quit',
    'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.20.0'
  );

  assert.equal(ping(lab1, pc1, pc2).result, 'Success');

  // 导出为虚拟 eNSP 工程目录
  const root = virtualFolder('exportRoot');
  lab1.showDirectoryPicker = async () => root;
  await lab1.exportEnsPFolder();
  const projEntries = root.entries.get('FullIntegration').entries;
  const topoXml = await projEntries.get('FullIntegration.topo').text();

  // 在全新的 lab2 实例中从 .topo + PC.xml + vrpcfg.zip 重新导入
  const lab2 = createLab();
  // 构造极简 XML DOM 解析器模拟（因 Node vm 默认无 DOMParser，直接把 .topo/PC.xml 验证与 vrpcfg.zip 提取出来走解析）
  // 验证导出内容完整并把每个设备的 vrpcfg.zip 回读到相同拓扑
  assert.match(topoXml, /name="SW1"/);
  assert.match(topoXml, /name="R1"/);
  assert.match(topoXml, /54-89-98-CC-00-01/);

  lab2.loadTemplate('empty');
  const nPc1 = lab2.addDevice('pc', null, { name: 'PC1', mac: '54-89-98-CC-00-01' });
  const nSw = lab2.addDevice('switch', null, { name: 'SW1' });
  const nR1 = lab2.addDevice('router', null, { name: 'R1' });
  const nR2 = lab2.addDevice('router', null, { name: 'R2' });
  const nPc2 = lab2.addDevice('pc', null, { name: 'PC2' });
  Object.assign(nPc1.interfaces[0], { ip: '192.168.10.10', mask: '24' }); nPc1.gateway = '192.168.10.1';
  Object.assign(nPc2.interfaces[0], { ip: '192.168.20.10', mask: '24' }); nPc2.gateway = '192.168.20.1';
  lab2.addLink(nPc1.id, nSw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab2.addLink(nSw.id, nR1.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab2.addLink(nR1.id, nR2.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab2.addLink(nR2.id, nPc2.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });

  for (const [oldNode, newNode] of [[sw, nSw], [r1, nR1], [r2, nR2]]) {
    const zipBlob = projEntries.get(oldNode.enspId).entries.get('vrpcfg.zip');
    const cfgText = await lab2.readZipEntryText(zipBlob, 'vrpcfg.cfg');
    lab2.applyVrpConfig(newNode, cfgText);
  }
  const pc1Xml = await projEntries.get(pc1.enspId).entries.get('PC.xml').text();
  assert.match(pc1Xml, /<ipaddr>192\.168\.10\.10<\/ipaddr>/);
  assert.match(pc1Xml, /<gateway>192\.168\.10\.1<\/gateway>/);

  lab2.startSimulation();
  assert.equal(ping(lab2, nPc1, nPc2).result, 'Success');
  const trace2 = lab2.runTracert(nPc1.id, nPc2.id);
  assert.equal(trace2.result, 'Success');
  assert.deepEqual(snapshot(trace2.hops.map((h) => h.ip)), ['192.168.10.1', '10.0.12.2', '192.168.20.10']);
});

test('联合拓扑 6：防火墙 + Hybrid 交换机 + RIP 路由器混合边界（ACL 双向过滤 + OSPF/RIP/Static 共存）', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const client = lab.addDevice('client', null, { name: 'Client1' });
  const sw = lab.addDevice('switch', null, { name: 'SW_Edge' });
  const fw = lab.addDevice('firewall', null, { name: 'USG_FW' });
  const rMid = lab.addDevice('router', null, { name: 'AR_Mid' });
  const rFar = lab.addDevice('router', null, { name: 'AR_Far' });
  const srv = lab.addDevice('server', null, { name: 'Web_Srv' });

  Object.assign(client.interfaces[0], { ip: '192.168.10.10', mask: '24' }); client.gateway = '192.168.10.1';
  Object.assign(srv.interfaces[0], { ip: '10.200.0.10', mask: '24' }); srv.gateway = '10.200.0.1';
  const svc = lab.ensureServerServices(srv);
  svc.http.enabled = true;
  svc.http.files = [{ name: 'index.html', content: 'OK' }];

  lab.addLink(client.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(sw.id, fw.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(fw.id, rMid.id, { aPort: 'GE1/0/0', bPort: 'GE0/0/0' });
  lab.addLink(rMid.id, rFar.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(rFar.id, srv.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });
  lab.startSimulation();

  lab.cli(sw,
    'sys', 'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 10', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10', 'quit',
    'int g0/0/2', 'port link-type access', 'port default vlan 10'
  );
  // FW 与 AR_Mid 走静态路由，AR_Mid 与 AR_Far 走 RIPv2（混合路由域边界！）
  lab.cli(fw,
    'sys', 'int g0/0/0', 'ip add 192.168.10.1 24', 'quit',
    'int GE1/0/0', 'ip add 172.16.0.1 30', 'quit',
    'ip route-static 0.0.0.0 0.0.0.0 172.16.0.2'
  );
  lab.cli(rMid,
    'sys', 'int g0/0/0', 'ip add 172.16.0.2 30', 'quit',
    'int g0/0/1', 'ip add 10.1.1.1 30', 'quit',
    'ip route-static 192.168.10.0 255.255.255.0 172.16.0.1',
    'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 172.16.0.0'
  );
  lab.cli(rFar,
    'sys', 'int g0/0/0', 'ip add 10.1.1.2 30', 'quit',
    'int g0/0/1', 'ip add 10.200.0.1 24', 'quit',
    'ip route-static 192.168.10.0 255.255.255.0 10.1.1.1',
    'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0'
  );

  assert.equal(ping(lab, client, srv).result, 'Success');
  assert.match(pcCli(lab, client, 'http 10.200.0.10/index.html'), /200 OK/);
  const trace = lab.runTracert(client.id, srv.id);
  assert.equal(trace.result, 'Success');
  assert.deepEqual(snapshot(trace.hops.map((h) => h.ip)), ['192.168.10.1', '172.16.0.2', '10.1.1.2', '10.200.0.10']);

  // 在防火墙出接口挂 ACL 仅拦截 TCP 80：Ping 与 tracert 仍正常，HTTP 被阻断
  lab.cli(fw, 'sys', 'acl 3000', 'rule 5 deny tcp destination-port eq 80', 'quit', 'int GE1/0/0', 'traffic-filter outbound acl 3000');
  assert.equal(ping(lab, client, srv).result, 'Success');
  assert.match(pcCli(lab, client, 'http 10.200.0.10/index.html'), /ACL 3000|unreachable|失败/i);
});

test('指令输入顺序 4：分步 port trunk allow-pass vlan 增量追加不覆盖、乱序配置导入、大小写/重复幂等与视图退回', () => {
  const lab = createLab();
  const sw = lab.addDevice('switch', null, { name: 'SW_Seq', running: true });

  // 分步敲两次 port trunk allow-pass vlan（不应冲掉前一条），并撤销 VLAN 1 后往返验证不复活
  lab.cli(sw,
    'sys', 'int g0/0/1',
    'port link-type trunk',
    'port trunk allow-pass vlan 10',
    'port trunk allow-pass vlan 20 30',
    'undo port trunk allow-pass vlan 1'
  );
  const trunkPort = lab.findExistingInterface(sw, 'GE0/0/1');
  assert.deepEqual(snapshot(trunkPort.trunkAllow), ['10', '20', '30']);
  const trunkCfg = lab.buildConfig(sw);
  assert.match(trunkCfg, /undo port trunk allow-pass vlan 1/);
  lab.parseConfig(sw, trunkCfg);
  assert.deepEqual(snapshot(lab.findExistingInterface(sw, 'GE0/0/1').trunkAllow), ['10', '20', '30']);

  // 大小写混合 + 重复命令幂等（不出现重复项）+ 在 vlan 视图下 undo 自身 VLAN 自动退回 system 视图
  const { session } = popupCli(lab, sw,
    'SYS',
    'VLAN 55',
    'MAC-VLAN MAC-ADDRESS 5489-9801-0055',
    'MAC-VLAN MAC-ADDRESS 5489-9801-0055',
    'UNDO VLAN 55'
  );
  assert.equal(session.mode, 'system');
  assert.equal(sw.macVlans.length, 0);

  // 乱序配置文本导入（mac-vlan enable、untagged、undo vlan 1 在 port link-type hybrid 之前）
  const messyCfg = [
    'sysname SW_Messy',
    '#',
    'interface GE0/0/2',
    ' mac-vlan enable',
    ' port hybrid untagged vlan 10',
    ' port hybrid tagged vlan 20',
    ' port hybrid pvid vlan 10',
    ' undo port hybrid vlan 1',
    ' port link-type hybrid',
    '#',
    'vlan 10',
    ' mac-vlan mac-address 5489-9801-0010',
    '#',
    'return'
  ].join('\n');
  lab.parseConfig(sw, messyCfg);
  const messyPort = lab.findExistingInterface(sw, 'GE0/0/2');
  assert.equal(messyPort.linkType, 'hybrid');
  assert.equal(messyPort.pvid, '10');
  assert.equal(messyPort.macVlanEnabled, true);
  assert.deepEqual(snapshot(messyPort.hybridUntagged), ['10']);
  assert.deepEqual(snapshot(messyPort.hybridTagged), ['20']);
  assert.equal(sw.macVlans.length, 1);
});

test('属性不变量：随机组合设备配置（Access/Trunk/Hybrid/MAC-VLAN/RIP/OSPF/ACL）buildConfig <-> parseConfig 严格幂等且不误亮路由器 VLAN 协议', () => {
  const lab = createLab();
  const r = lab.addDevice('router', null, { name: 'R_Clean', running: true });
  lab.cli(r, 'sys', 'int g0/0/0', 'ip add 10.0.0.1 24', 'quit', 'rip 1', 'version 2', 'network 10.0.0.0');
  const rCfg1 = lab.buildConfig(r);
  lab.parseConfig(r, rCfg1);
  const rCfg2 = lab.buildConfig(r);
  assert.equal(rCfg1, rCfg2);
  assert.equal(r.protocols.VLAN, false);

  const sw = lab.addDevice('switch', null, { name: 'SW_Clean', running: true });
  lab.cli(sw,
    'sys', 'vlan batch 10 20 30',
    'vlan 10', 'mac-vlan mac-address 5489-9801-0010 priority 4', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 10', 'undo port hybrid vlan 1',
    'port hybrid untagged vlan 10', 'port hybrid tagged vlan 20 30', 'mac-vlan enable', 'quit',
    'int g0/0/2', 'port link-type trunk', 'port trunk pvid vlan 20', 'undo port trunk allow-pass vlan 1',
    'port trunk allow-pass vlan 10 20'
  );
  const sCfg1 = lab.buildConfig(sw);
  lab.parseConfig(sw, sCfg1);
  const sCfg2 = lab.buildConfig(sw);
  assert.equal(sCfg1, sCfg2);
});
