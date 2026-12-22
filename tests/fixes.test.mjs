import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';

const address = '192.168.2.53';
const replies = probes => probes.filter(probe => probe.ok).length;

// 去程 Client → Left → Right → Server；回程 Right 必须经 Back 才能到 Left。
function setup(serverPort = 0) {
  const lab = createLab();
  lab.loadTemplate('empty');
  const [client, left, right, back, server] = ['client', 'router', 'router', 'router', 'server'].map(type => lab.addDevice(type));
  const ip = (node, index, ip, mask = '24') => Object.assign(node.interfaces[index], { ip, mask });
  const wire = (a, i, b, j) => lab.addLink(a.id, b.id, { aPort: a.interfaces[i].name, bPort: b.interfaces[j].name });
  ip(client, 0, '192.168.1.10'); client.gateway = '192.168.1.1'; client.dns = address;
  ip(left, 0, client.gateway); ip(left, 1, '10.0.12.1', '30'); ip(left, 2, '10.0.13.1', '30');
  ip(right, 0, '10.0.12.2', '30'); ip(right, 1, '192.168.2.1'); ip(right, 2, '10.0.23.1', '30');
  ip(back, 0, '10.0.13.2', '30'); ip(back, 1, '10.0.23.2', '30');
  ip(server, serverPort, address); ip(server, 1 - serverPort, '192.168.99.53'); server.gateway = '192.168.2.1';
  left.routes = [{ dest: '192.168.2.0', mask: '24', nextHop: '10.0.12.2' }];
  right.routes = [{ dest: '192.168.1.0', mask: '24', nextHop: '10.0.23.2' }];
  back.routes = [{ dest: '192.168.1.0', mask: '24', nextHop: '10.0.13.1' }];
  wire(client, 0, left, 0);
  const forward = wire(left, 1, right, 0);
  const reverse = wire(right, 2, back, 1);
  wire(back, 0, left, 2);
  const shared = wire(right, 1, server, serverPort);
  const services = lab.ensureServerServices(server);
  Object.assign(services.dns, { enabled: true, records: { 'web.lab': address } });
  Object.assign(services.http, { enabled: true, port: 8080, files: [{ name: 'index.html', content: 'OK' }] });
  Object.assign(services.ftp, { enabled: true, files: [{ name: 'test.txt', content: 'OK' }] });
  lab.startSimulation();
  const run = command => {
    const out = { textContent: '' };
    lab.runEndpointCommand({ querySelector: () => out }, client, command);
    return out.textContent;
  };
  const checkServices = expected => {
    assert.equal(/Address: 192\.168\.2\.53/.test(run('nslookup web.lab')), expected);
    assert.equal(/200 OK/.test(run(`http ${address}:8080/`)), expected);
    assert.equal(/test\.txt/.test(run(`ftp ${address}`)), expected);
  };
  return { lab, client, left, right, back, server, forward, reverse, shared, run, checkServices };
}

test('双网卡 DNS 使用指定目的地址，不改用同设备的可达地址；未指定时保留自动查找', () => {
  for (const connected of [0, 1]) {
    const { lab, client, server, run } = setup(connected);
    assert.match(run('nslookup WEB.LAB'), /Address: 192\.168\.2\.53/);
    assert.match(run('http web.lab:8080/'), /200 OK/);
    client.dns = server.interfaces[1 - connected].ip;
    assert.equal(lab.runPing(client.id, server.id, { destIp: client.dns }).result, 'Failed');
    assert.match(run('nslookup web.lab'), /timed out/);
    assert.match(run('http web.lab:8080/'), /could not resolve/);
    assert.match(run(`http ${address}:8080/`), /200 OK/);
    if (connected === 0) {
      client.dns = '';
      assert.match(run('nslookup web.lab'), /Address: 192\.168\.2\.53/);
    }
  }
});

test('DNS 请求与应答各按命中规则计数；直连 IP（包括未知地址）不产生 DNS 查询', () => {
  const { lab, right, run } = setup(1);
  lab.cli(right, 'sys', 'acl 3100', `rule 5 permit udp destination ${address} 0 destination-port eq dns`,
    'quit', 'int g0/0/1', 'traffic-filter outbound acl 3100');
  const hits = (acl, seq) => right.acls[acl].rules.find(rule => rule.seq === seq).matches;
  assert.match(run('nslookup web.lab'), /Address:/);
  assert.equal(hits('3100', 5), 1);
  assert.match(run('ftp web.lab'), /test\.txt/);
  assert.match(run('http web.lab:8080/'), /200 OK/);
  assert.match(run(`http ${address}:8080/`), /200 OK/);
  assert.match(run('ftp 192.168.2.222'), /unknown host/);
  assert.equal(hits('3100', 5), 3);
  lab.cli(right, 'sys', 'acl 3101', 'rule 5 deny udp source-port eq 53', 'quit', 'int g0/0/1', 'traffic-filter inbound acl 3101');
  assert.match(run('nslookup web.lab'), /timed out/);
  assert.equal(hits('3100', 5), 4);
  assert.equal(hits('3101', 5), 1);
  lab.cli(right, 'sys', 'acl 3100', 'rule 1 deny udp destination-port eq 53');
  assert.match(run('nslookup web.lab'), /timed out/);
  assert.equal(hits('3100', 1), 1);
  assert.equal(hits('3101', 5), 1);
});

test('去程、非对称回程及共用接入链路全丢包时，探测、服务与显示一致失败，恢复后重通', () => {
  const { lab, client, left, right, back, server, forward, reverse, shared, checkServices } = setup();
  const status = lab.endpointReachabilityStatus(client.id, server.id);
  assert.deepEqual([...status.path], [client.id, left.id, right.id, server.id]);
  assert.deepEqual([...status.returnPath], [server.id, right.id, back.id, left.id, client.id]);
  checkServices(true);
  for (const link of [forward, reverse, shared]) {
    link.loss = 100;
    checkServices(false);
    const ping = lab.runPing(client.id, server.id);
    const trace = lab.runTracert(client.id, server.id);
    assert.equal(ping.probes.length, 4);
    assert.equal(replies(ping.probes), 0);
    assert.equal(replies(trace.hops[0].probes), 3);
    assert.equal(replies(trace.hops.at(-1).probes), 0);
    assert.equal(trace.hops.at(-1).timeout, true);
    for (const packet of [ping, trace]) {
      assert.equal(packet.result, 'Failed');
      assert.equal(packet.delay, 0);
      assert.match(packet.reason, link === reverse ? /返回路径.*100%/ : /100%/);
    }
    assert.match(lab.formatPcPing(ping, server), /Sent = 4, Received = 0, Lost = 4 \(100% loss\)/);
    assert.match(lab.formatPcTracert(trace, server), /Trace failed:/);
    assert.match(lab.formatVrpTracert(trace, server), /\*  \*  \*.*100%/);
    link.loss = 0;
    checkServices(true);
    assert.equal(lab.runPing(client.id, server.id).result, 'Success');
    assert.equal(lab.runTracert(client.id, server.id).result, 'Success');
  }
});

test('QA28 | 非对称回程全丢：保留损失点之前的 ACL，后续拒绝不应盖过丢包，服务亦不误计', () => {
  const { lab, client, server, left, right, reverse, run } = setup();
  lab.cli(right, 'sys', 'acl 3100', 'rule 5 permit ip', 'quit', 'int g0/0/2', 'traffic-filter outbound acl 3100');
  lab.cli(left, 'sys', 'acl 3101', 'rule 5 deny ip', 'quit', 'int g0/0/2', 'traffic-filter inbound acl 3101');
  const counts = () => [right.acls[3100].rules[0].matches, left.acls[3101].rules[0].matches];
  reverse.loss = 100;
  assert.match(lab.runPing(client.id, server.id).reason, /返回路径.*100%/);
  assert.match(run('nslookup web.lab'), /timed out/);
  assert.deepEqual(counts(), [2, 0]);
  reverse.loss = 0;
  assert.match(lab.runPing(client.id, server.id).reason, /返回路径.*ACL 3101/);
  assert.deepEqual(counts(), [3, 1]);
});

test('无损、部分丢包及多段近全丢均可重复；PC 四探测、VRP 五探测、Tracert 每跳三探测', () => {
  const { lab, client, left, right, server, forward, reverse, shared, checkServices } = setup();
  for (const [outLoss, backLoss, sharedLoss, expected] of [[0, 0, 0, 4], [50, 0, 0, 2], [0, 50, 0, 2], [0, 0, 50, 2], [96, 0, 96, 1]]) {
    forward.loss = outLoss; reverse.loss = backLoss; shared.loss = sharedLoss;
    checkServices(true);
    const ping = lab.runPing(client.id, server.id);
    const trace = lab.runTracert(client.id, server.id);
    assert.equal(ping.result, 'Success');
    assert.equal(replies(ping.probes), expected);
    assert.match(lab.formatPcPing(ping, server), new RegExp(`Sent = 4, Received = ${expected}, Lost = ${4 - expected}`));
    assert.equal(trace.result, 'Success');
    assert.ok(trace.hops.every(hop => hop.probes.length === 3));
    assert.ok(replies(trace.hops.at(-1).probes) > 0);
    assert.deepEqual(lab.runPing(client.id, server.id).probes, ping.probes);
    assert.deepEqual(lab.runTracert(client.id, server.id).hops, trace.hops);
  }
  const vrp = lab.runPing(left.id, right.id, { sourceIp: '10.0.12.1', destIp: '10.0.12.2' });
  assert.equal(vrp.probes.length, 5);
  assert.match(lab.formatVrpPing(vrp, right), /5 packet\(s\) transmitted/);
});

test('FTP 显式端口用于 ACL 与服务校验；省略端口仍跟随服务配置，数据通道独立', () => {
  const { lab, server, right, run } = setup();
  assert.match(run('ftp web.lab:21'), /test\.txt/);
  assert.match(run('ftp web.lab:2121'), /Connection refused/);
  server.services.ftp.port = 2121;
  assert.match(run('ftp web.lab'), /test\.txt/);
  assert.match(run(`ftp ${address}:2121`), /test\.txt/);
  assert.match(run('ftp web.lab:21'), /Connection refused/);
  for (const bad of ['', '0', '65536', 'abc', '2121:21']) assert.match(run(`ftp web.lab:${bad}`), /invalid/);
  lab.cli(right, 'sys', 'acl 3200', 'rule 5 deny tcp destination-port eq 21', 'rule 10 deny tcp destination-port eq ftp-data',
    'quit', 'int g0/0/1', 'traffic-filter outbound acl 3200');
  assert.match(run('ftp web.lab:21'), /unreachable/);
  assert.match(run('ftp web.lab:2121'), /425 Can't open data connection/);
  assert.match(run('ftp web.lab'), /425 Can't open data connection/);
});

function bottom(lab, node, ...commands) {
  const original = lab.addTerminal, lines = [];
  lab.addTerminal = text => lines.push(text);
  try { lab.cli(node, ...commands); } finally { lab.addTerminal = original; }
  return lines.join('\n');
}

test('Vlanif 与子接口 ACL 出向/入向按实际接口生效，计数和 JSON 重载一致', () => {
  const lab = createLab();
  const [pc10, pc20, , router] = lab.startLab('lab-trunk-stick');
  const pingStick = () => lab.runPing(pc10.id, pc20.id).result;
  assert.equal(pingStick(), 'Success');
  lab.cli(router, 'sys', 'acl 3100', 'rule 5 deny icmp', 'quit', 'int g0/0/0.10', 'traffic-filter inbound acl 3100');
  assert.equal(pingStick(), 'Failed');
  assert.equal(router.acls['3100'].rules[0].matches, 1);
  const copy = createLab();
  copy.hydrate(JSON.parse(JSON.stringify(lab.serialize())));
  copy.startSimulation();
  assert.equal(copy.runPing(pc10.id, pc20.id).result, 'Failed');
  lab.cli(router, 'sys', 'int g0/0/0.10', 'undo traffic-filter inbound', 'quit',
    'int g0/0/0.20', 'traffic-filter outbound acl 3100');
  assert.equal(pingStick(), 'Failed');
  assert.equal(router.acls['3100'].rules[0].matches, 2);

  const l3 = createLab();
  l3.loadTemplate('empty');
  const [a, b, sw] = ['pc', 'pc', 'l3switch'].map(type => l3.addDevice(type, null, { running: true }));
  Object.assign(a.interfaces[0], { ip: '192.168.10.10', mask: '24' }); a.gateway = '192.168.10.1';
  Object.assign(b.interfaces[0], { ip: '192.168.20.10', mask: '24' }); b.gateway = '192.168.20.1';
  l3.addLink(a.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE1/0/1' });
  l3.addLink(b.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE1/0/2' });
  l3.cli(sw, 'sys', 'vlan batch 10 20', 'int GE1/0/1', 'port default vlan 10', 'quit',
    'int GE1/0/2', 'port default vlan 20', 'quit', 'int Vlanif10', 'ip address 192.168.10.1 24', 'quit',
    'int Vlanif20', 'ip address 192.168.20.1 24', 'quit');
  l3.startSimulation();
  assert.equal(l3.runPing(a.id, b.id).result, 'Success');
  l3.cli(sw, 'sys', 'acl 3100', 'rule 5 deny icmp', 'quit', 'int Vlanif20', 'traffic-filter outbound acl 3100');
  assert.equal(l3.runPing(a.id, b.id).result, 'Failed');
  assert.equal(sw.acls['3100'].rules[0].matches, 1);
  l3.cli(sw, 'sys', 'int Vlanif20', 'undo traffic-filter outbound');
  assert.equal(l3.runPing(a.id, b.id).result, 'Success');
});

test('VLAN all 减单段保持区间差集，非法批量原子拒绝，撤销 all 不复活 VLAN 1', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  lab.cli(sw, 'sys', 'int g0/0/1', 'port link-type trunk', 'port trunk allow-pass vlan all',
    'undo port trunk allow-pass vlan 20');
  assert.deepEqual([...sw.interfaces[0].trunkAllow], ['1-19', '21-4094']);
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '20'), false);
  assert.match(lab.buildConfig(sw), /port trunk allow-pass vlan 1 to 19 21 to 4094/);
  lab.applyVrpConfig(sw, lab.buildConfig(sw));
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '20'), false);
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '10'), true);
  const errors = [];
  const original = lab.addTerminal;
  lab.addTerminal = (text, cls) => { if (cls === 'bad') errors.push(text); };
  lab.cli(sw, 'sys', 'int g0/0/1', 'port trunk allow-pass vlan 10 4095');
  lab.addTerminal = original;
  assert.ok(errors.some(text => /Error:/.test(text)));
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '10'), true);
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '20'), false);
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '4095'), false);
  lab.cli(sw, 'sys', 'int g0/0/1', 'undo port trunk allow-pass vlan all');
  assert.equal(lab.trunkVlanList(sw.interfaces[0]).length, 0);
  const emptyConfig = lab.buildConfig(sw);
  assert.match(emptyConfig, /undo port trunk allow-pass vlan 1/);
  lab.applyVrpConfig(sw, emptyConfig);
  assert.equal(lab.trunkVlanList(sw.interfaces[0]).length, 0);
  lab.cli(sw, 'sys', 'int g0/0/1', 'port trunk allow-pass vlan 10');
  assert.deepEqual([...sw.interfaces[0].trunkAllow], ['10']);
  assert.equal(lab.listAllowsVlan(sw.interfaces[0].trunkAllow, '1'), false);
  lab.cli(sw, 'sys', 'int g0/0/2', 'port link-type hybrid', 'port hybrid tagged vlan all',
    'undo port hybrid tagged vlan 20');
  assert.equal(lab.hybridAllowsVlan(sw.interfaces[1], '20'), false);
  assert.equal(lab.hybridAllowsVlan(sw.interfaces[1], '10'), true);
});

test('静态路由掩码规范化、幂等、preference 选路/撤销和非法输入拒绝', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const r = lab.addDevice('router', null, { running: true });
  lab.cli(r, 'sys', 'int g0/0/0', 'ip address 10.0.0.1 24', 'quit',
    'int g0/0/1', 'ip address 10.1.0.1 24', 'quit',
    'ip route-static 192.0.2.7 24 10.0.0.2 preference 200',
    'ip route-static 192.0.2.0 255.255.255.0 10.0.0.2 preference 200',
    'ip route-static 192.0.2.0 24 10.1.0.2 preference 50');
  assert.equal(r.routes.length, 2);
  const route = r.routes.find(item => item.nextHop === '10.0.0.2');
  assert.deepEqual([route.dest, route.mask, route.preference], ['192.0.2.0', '255.255.255.0', 200]);
  assert.deepEqual([...lab.bestRouteNextHops(r, '192.0.2.5')], ['10.1.0.2']);
  lab.cli(r, 'sys', 'ip route-static 192.0.2.0 24 10.0.0.2 preference 10');
  assert.deepEqual([...lab.bestRouteNextHops(r, '192.0.2.5')], ['10.0.0.2']);
  assert.match(lab.displayRoutingTableText(r), /192\.0\.2\.0\/24 Static Pre 10 via 10\.0\.0\.2/);
  assert.match(lab.displayRoutingTableText(r), /192\.0\.2\.0\/24 Static Pre 50 via 10\.1\.0\.2/);
  const config = lab.buildConfig(r);
  assert.match(config, /ip route-static 192\.0\.2\.0 255\.255\.255\.0 10\.0\.0\.2 preference 10/);
  lab.applyVrpConfig(r, config);
  assert.deepEqual([...r.routes.map(item => item.preference)].sort((a, b) => a - b), [10, 50]);
  lab.cli(r, 'sys', 'undo ip route-static 192.0.2.0 24 10.0.0.2 preference 60');
  assert.equal(r.routes.length, 2);
  lab.cli(r, 'sys', 'undo ip route-static 192.0.2.0 24 10.1.0.2 preference 50',
    'undo ip route-static 192.0.2.0 255.255.255.0 10.0.0.2');
  assert.equal(r.routes.length, 0);
  const errors = [];
  const original = lab.addTerminal;
  lab.addTerminal = (text, cls) => { if (cls === 'bad') errors.push(text); };
  lab.cli(r, 'sys', 'ip route-static 192.168.8.0 24', 'ip route-static 192.168.8.0 33 10.0.0.2',
    'ip route-static 192.168.8.0 24 224.0.0.1', 'ip route-static 192.168.8.0 24 10.0.0.2 preference 0',
    'ip route-static 192.168.8.0 24 10.0.0.2 preference 256', 'ip route-static 192.168.8.0 24 10.0.0.2 extra');
  lab.addTerminal = original;
  assert.equal(r.routes.length, 0);
  assert.equal(errors.filter(text => /Error:/.test(text)).length, 6);
});

test('RIP 保留无接线教学 LAN；已有物理链路断开时撤回', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const [r1, r2] = ['router', 'router'].map(() => lab.addDevice('router', null, { running: true }));
  Object.assign(r1.interfaces[0], { ip: '10.0.0.1', mask: '24' });
  Object.assign(r2.interfaces[0], { ip: '10.0.0.2', mask: '24' });
  Object.assign(r1.interfaces[1], { ip: '192.168.50.1', mask: '24' });
  lab.addLink(r1.id, r2.id, { aPort: 'GE0/0/0', bPort: 'GE0/0/0' });
  lab.cli(r1, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.50.0');
  lab.cli(r2, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0');
  const learned = () => lab.computeRipRoutesForNode(r2.id).some(item => item.dest === '192.168.50.0');
  assert.equal(learned(), true);
  lab.cli(r1, 'sys', 'int g0/0/1', 'shutdown');
  assert.equal(learned(), false);
  lab.cli(r1, 'sys', 'int g0/0/1', 'undo shutdown');
  assert.equal(learned(), true);
});

test('NAT 地址池/绑定双 CLI 与文本往返，拒绝占用、重叠和非法输入', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const r = lab.addDevice('router', null, { running: true });
  lab.cli(r, 'sys', 'acl number 3000',
    'rule 5 permit ip source 192.168.1.0 0.0.0.255 destination 203.0.113.0 0.0.0.255', 'quit',
    'nat address-group 3 203.0.113.10 203.0.113.15', 'nat address-group 4 203.0.113.16 203.0.113.20',
    'int g0/0/1', 'ip address 203.0.113.1 24', 'nat outbound 3000 address-group 3', 'quit');
  assert.equal(r.natAddressGroups.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(r.interfaces[1].natOutbound)), [{ acl: '3000', group: '3' }]);
  const config = lab.buildConfig(r);
  assert.match(config, /nat address-group 3 203\.0\.113\.10 203\.0\.113\.15/);
  assert.match(config, /nat outbound 3000 address-group 3/);
  lab.applyVrpConfig(r, config);
  assert.equal(r.natAddressGroups.length, 2);
  assert.equal(r.interfaces[1].natOutbound[0].group, '3');
  assert.match(bottom(lab, r, 'display nat'), /address-group 4 203\.0\.113\.16 203\.0\.113\.20/);
  assert.match(bottom(lab, r, 'display nat'), /nat outbound 3000 address-group 3/);
  assert.match(bottom(lab, r, 'sys', 'undo nat address-group 3'), /Error:/);
  assert.ok(r.natAddressGroups.some(item => item.id === '3'));
  assert.match(bottom(lab, r, 'sys', 'nat address-group 5 203.0.113.12 203.0.113.18'), /Error:/);
  assert.equal(r.natAddressGroups.some(item => item.id === '5'), false);
  assert.match(bottom(lab, r, 'sys', 'nat address-group 6 203.0.113.20 203.0.113.10'), /Error:/);
  assert.match(bottom(lab, r, 'sys', 'nat address-group 256 203.0.113.21 203.0.113.22'), /Error:/);
  assert.match(bottom(lab, r, 'sys', 'int g0/0/1', 'nat outbound 1999'), /Error:/);
  lab.cli(r, 'sys', 'int g0/0/1', 'undo nat outbound 3000', 'quit');
  assert.equal(r.interfaces[1].natOutbound.length, 0);
  lab.cli(r, 'sys', 'undo nat address-group 3');
  assert.equal(r.natAddressGroups.some(item => item.id === '3'), false);
  const clean = lab.addDevice('router', null, { running: true });
  clean.protocols.NAT = true;
  assert.doesNotMatch(lab.buildConfig(clean), /202\.100\.1\.10|nat address-group/);
});

test('DHCP 按二层段和地址池取址，避免冲突，支持 renew/release 与真实回显', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const [pc1, pc2, sw, router] = ['pc', 'pc', 'switch', 'router'].map(type => lab.addDevice(type, null, { running: true }));
  Object.assign(pc2.interfaces[0], { ip: '192.168.50.2', mask: '24' }); pc2.gateway = '192.168.50.1';
  lab.addLink(pc1.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/1' });
  lab.addLink(pc2.id, sw.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(sw.id, router.id, { aPort: 'GE0/0/3', bPort: 'GE0/0/0' });
  lab.cli(router, 'sys', 'dhcp enable', 'ip pool LAN', 'network 192.168.50.0 mask 255.255.255.0',
    'gateway-list 192.168.50.1', 'dns-list 192.168.50.53', 'quit',
    'int g0/0/0', 'ip address 192.168.50.1 24', 'dhcp select global');
  lab.startSimulation();
  const first = lab.requestDhcpLease(pc1);
  assert.equal(first.ok, true);
  assert.deepEqual([first.ip, first.gateway, first.dns, first.server.name, first.pool.name],
    ['192.168.50.3', '192.168.50.1', '192.168.50.53', router.name, 'LAN']);
  const existing = lab.requestDhcpLease(pc2);
  assert.equal(existing.ip, '192.168.50.2');
  assert.equal(lab.requestDhcpLease(pc1).ip, '192.168.50.3');
  assert.equal(lab.runPing(pc1.id, pc2.id).result, 'Success');
  assert.match(lab.displayDhcpText(router), /Pool LAN : network 192\.168\.50\.0\/24 gateway 192\.168\.50\.1/);
  assert.match(lab.displayDhcpText(pc1), /leased 192\.168\.50\.3\/24/);
  const out = { textContent: '' };
  lab.runEndpointCommand({ querySelector: () => out }, pc1, 'ipconfig /release');
  assert.match(out.textContent, /DHCP lease released/);
  assert.equal(pc1.interfaces[0].ip, '');
  lab.runEndpointCommand({ querySelector: () => out }, pc1, 'ipconfig /renew');
  assert.match(out.textContent, /Assigned 192\.168\.50\.3\/24 from .* pool LAN/);
  const isolated = lab.addDevice('pc', null, { running: true });
  Object.assign(isolated.interfaces[0], { ip: '192.0.2.5', mask: '24' });
  assert.equal(lab.requestDhcpLease(isolated).ok, false);
  assert.equal(isolated.interfaces[0].ip, '192.0.2.5');
});

test('无线 AP、AC 和 Cloud 只透传二层帧：断开或接 Console 仍不能绕过', () => {
  for (const type of ['ap', 'ac', 'cloud']) {
    const lab = createLab();
    lab.loadTemplate('empty');
    const source = lab.addDevice('pc', null, type === 'ap' ? { model: 'STA' } : {});
    const middle = lab.addDevice(type);
    const target = lab.addDevice('pc');
    Object.assign(source.interfaces[0], { ip: '192.0.2.1', mask: '24' });
    Object.assign(target.interfaces[0], { ip: '192.0.2.2', mask: '24' });
    const first = lab.addLink(source.id, middle.id, type === 'ap' ? { bPort: 'WLAN-Radio0' } : {});
    lab.addLink(middle.id, target.id);
    lab.startSimulation();
    assert.equal(lab.runPing(source.id, target.id).result, 'Success', type);
    const cable = first.cable;
    first.status = 'down';
    assert.equal(lab.runPing(source.id, target.id).result, 'Failed', `${type} link down`);
    first.status = 'up'; first.cable = 'Console';
    assert.equal(lab.runPing(source.id, target.id).result, 'Failed', `${type} console`);
    first.cable = cable;
    assert.equal(lab.runPing(source.id, target.id).result, 'Success', type);
  }
});

test('运行态 MAC/ARP 表不会把旧学习项永久保留或写进存档表', () => {
  const lab = createLab();
  const [a, b, sw] = lab.startLab('lab-trunk-stick');
  assert.equal(lab.runPing(a.id, b.id).result, 'Success');
  assert.ok(lab.macTable(sw).some(row => /VLAN 10/.test(row)));
  assert.ok(lab.arpTable(a).some(row => row.includes('192.168.10.1')));
  lab.state.seconds += 300;
  assert.equal(lab.macTable(sw).length, 0);
  assert.equal(lab.arpTable(a).length, 0);
  lab.setNodePower(sw, false);
  assert.equal(lab.macTable(sw).length, 0);
});

test('OSPF 接口 cost、非法 network/ospf 命令校验与末端物理断链撤回', () => {
  const lab = createLab();
  const [, pb, r1, , r3] = lab.startLab('lab-ospf');
  assert.equal(lab.ospfRoutes(r1).some(r => r.dest === '192.168.30.0'), true);
  lab.linkBetween(r3.id, pb.id).status = 'down';
  assert.equal(lab.ospfRoutes(r1).some(r => r.dest === '192.168.30.0'), false);
  lab.linkBetween(r3.id, pb.id).status = 'up';
  assert.equal(lab.ospfRoutes(r1).some(r => r.dest === '192.168.30.0'), true);

  // 两套 CLI 设置 ospf cost 不应误切到 ospf 视图或损坏进程号
  lab.cli(r1, 'sys', 'int g0/0/1', 'ospf cost 15');
  assert.equal(lab.state.cliMode, 'interface');
  assert.equal(r1.ospf.process, '1');
  assert.equal(r1.interfaces[1].ospfCost, 15);
  const winOut = { textContent: '' }, session = { mode: 'user' };
  for (const cmd of ['sys', 'int g0/0/1', 'ospf cost 25', 'ospf cost 0', 'quit', 'ospf 1', 'area 0', 'network 10.0.0.0']) {
    lab.runVrpWindowCommand({ querySelector: () => winOut }, r1, session, cmd);
  }
  assert.equal(r1.interfaces[1].ospfCost, 25);
  assert.match(winOut.textContent, /Error: OSPF cost/);
  assert.match(winOut.textContent, /Error: usage network/);
  assert.equal(r1.ospf.networks.some(n => !n.wildcard), false);
});

test('经二层交换机的静态主路对端断链时切至 RIP 备路；原文 /24 静态路由撤销与非法 undo 报错', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const [h1, lr, sw, rr, br, h2] = ['pc', 'router', 'switch', 'router', 'router', 'pc'].map(t => lab.addDevice(t, null, { running: true }));
  Object.assign(h1.interfaces[0], { ip: '192.168.1.10', mask: '24' }); h1.gateway = '192.168.1.1';
  Object.assign(h2.interfaces[0], { ip: '192.168.2.10', mask: '24' }); h2.gateway = '192.168.2.1';
  Object.assign(lr.interfaces[0], { ip: '192.168.1.1', mask: '24' });
  Object.assign(lr.interfaces[1], { ip: '10.0.0.1', mask: '30' });
  Object.assign(lr.interfaces[2], { ip: '10.0.1.1', mask: '30' });
  Object.assign(rr.interfaces[0], { ip: '10.0.0.2', mask: '30' });
  Object.assign(rr.interfaces[1], { ip: '192.168.2.1', mask: '24' });
  Object.assign(rr.interfaces[2], { ip: '10.0.2.1', mask: '30' });
  Object.assign(br.interfaces[0], { ip: '10.0.1.2', mask: '30' });
  Object.assign(br.interfaces[1], { ip: '10.0.2.2', mask: '30' });
  lab.addLink(h1.id, lr.id, { aPort: 'Ethernet0/0/1', bPort: 'GE0/0/0' });
  lab.addLink(lr.id, sw.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/1' });
  const farMain = lab.addLink(sw.id, rr.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(lr.id, br.id, { aPort: 'GE0/0/2', bPort: 'GE0/0/0' });
  lab.addLink(br.id, rr.id, { aPort: 'GE0/0/1', bPort: 'GE0/0/2' });
  lab.addLink(rr.id, h2.id, { aPort: 'GE0/0/1', bPort: 'Ethernet0/0/1' });
  lab.startSimulation();
  lab.cli(lr, 'sys', 'ip route-static 192.168.2.0 24 10.0.0.2', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.1.0');
  lab.cli(rr, 'sys', 'ip route-static 192.168.1.0 24 10.0.0.1', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', 'network 192.168.2.0');
  lab.cli(br, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0');
  assert.equal(lab.runPing(h1.id, h2.id).pathIds.includes(sw.id), true);
  farMain.status = 'down';
  const failover = lab.runPing(h1.id, h2.id);
  assert.equal(failover.result, 'Success');
  assert.equal(failover.pathIds.includes(br.id), true);

  // rawConfig 中的 /24 写法撤销后不残留，非法 undo 报错
  const rawRouter = lab.addDevice('router', null, { name: 'R_RawStatic', running: true });
  lab.applyVrpConfig(rawRouter, 'sysname R_RawStatic\n#\ninterface GE0/0/0\n ip address 10.0.0.1 24\n#\nip route-static 192.168.2.0 24 10.0.0.2\n#\nreturn');
  assert.match(bottom(lab, rawRouter, 'sys', 'undo ip route-static 192.168.2.0 33'), /Error:/);
  assert.equal(rawRouter.routes.length, 1);
  lab.cli(rawRouter, 'sys', 'undo ip route-static 192.168.2.0 24 10.0.0.2');
  assert.equal(rawRouter.routes.length, 0);
  assert.equal(lab.buildConfig(rawRouter).includes('192.168.2.0'), false);
});

test('DHCP 边界：/30 服务器在 .2、100% 丢包拒绝、多网卡 Laptop 与手动静态改写清租约', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  const lap = lab.addDevice('pc', null, { name: 'Lap', model: 'Laptop', running: true });
  const ap = lab.addDevice('ap', null, { running: true });
  const r = lab.addDevice('router', null, { running: true });
  const wireless = lab.addLink(lap.id, ap.id, { aPort: 'WLAN0', bPort: 'WLAN-Radio0', cable: 'Wireless' });
  lab.addLink(ap.id, r.id, { aPort: 'GE0/0/0', bPort: 'GE0/0/0' });
  lab.cli(r, 'sys', 'dhcp enable', 'ip pool P30', 'network 192.168.10.0 mask 255.255.255.252',
    'gateway-list 192.168.10.2', 'quit', 'int g0/0/0', 'ip address 192.168.10.2 30', 'dhcp select global');
  lab.startSimulation();
  const lease = lab.requestDhcpLease(lap);
  assert.equal(lease.ok, true);
  assert.equal(lease.ip, '192.168.10.1');
  assert.equal(lease.ifaceName, 'WLAN0');
  const out = { textContent: '' };
  lab.runEndpointCommand({ querySelector: () => out }, lap, 'ipconfig');
  assert.match(out.textContent, /WLAN adapter WLAN0:/);
  assert.match(out.textContent, /192\.168\.10\.1/);
  // 手动改为静态地址后清除旧租约，release 不得误清静态 IP
  lab.applyInterfaceInput(lap, lap.interfaces[1], '192.168.10.1', '255.255.255.252');
  lab.runEndpointCommand({ querySelector: () => out }, lap, 'ipconfig /release');
  assert.equal(lap.interfaces[1].ip, '192.168.10.1');
  // 100% 丢包时 DHCP 不可取址
  wireless.loss = 100;
  assert.equal(lab.requestDhcpLease(lap).ok, false);
});

test('配置整洁度、display port vlan、端口改 VLAN 失效旧 MAC、无 # NAT 导入与旧存档迁移', () => {
  const lab = createLab();
  const [a, b, sw] = lab.startLab('lab-trunk-stick');
  assert.equal((lab.buildStructuredConfig(sw).match(/\n\n/g) || []).length, 0);
  const pv = bottom(lab, sw, 'display port vlan');
  assert.doesNotMatch(pv, /Error:/);
  assert.match(pv, /VLAN/);

  // 端口改 VLAN 后旧 VLAN 的 MAC 学习表项立即失效
  assert.equal(lab.runPing(a.id, b.id).result, 'Success');
  assert.ok(lab.macTable(sw).some(row => /VLAN 10.*GE0\/0\/1/.test(row)));
  lab.cli(sw, 'sys', 'int g0/0/1', 'port default vlan 99');
  assert.equal(lab.macTable(sw).some(row => /VLAN 10.*GE0\/0\/1/.test(row)), false);

  // 文本导入无 # 分隔的 nat address-group 及省略协议的 ACL destination 规则
  const r = lab.addDevice('router', null, { running: true });
  lab.parseConfig(r, 'interface GE0/0/0\n ip address 203.0.113.1 24\n nat outbound 3000 address-group 3\nnat address-group 3 203.0.113.10 203.0.113.15');
  assert.equal(r.natAddressGroups.length, 1);
  const rule = lab.parseAclRule('rule 5 permit destination 10.0.0.1 0');
  assert.deepEqual([rule.protocol, rule.destination], ['ip', '10.0.0.1']);

  // 旧存档缺少 natAddressGroups 时 hydrate 补齐
  const legacy = JSON.parse(JSON.stringify(lab.serialize()));
  delete legacy.nodes[0].natAddressGroups;
  lab.hydrate(legacy);
  assert.equal(Array.isArray(lab.state.nodes[0].natAddressGroups), true);
});

test('VRP Console 报错与提示类消息自动归类为黄色提示样式，且保持文本输出兼容', () => {
  const lab = createLab();
  assert.equal(lab.classifyVrpConsoleLine('Error: incomplete or unknown command.'), 'vrp-msg-warn');
  assert.equal(lab.classifyVrpConsoleLine('Warning: NAT outbound inactive: ACL 3000 is missing or empty.'), 'vrp-msg-warn');
  assert.equal(lab.classifyVrpConsoleLine('Unrecognized display command.'), 'vrp-msg-warn');
  assert.equal(lab.classifyVrpConsoleLine('ACL 3999 not found.'), 'vrp-msg-warn');
  assert.equal(lab.classifyVrpConsoleLine('Info: command executed successfully.'), 'vrp-msg-notice');
  assert.equal(lab.classifyVrpConsoleLine('Enter system view, return user view with Ctrl+Z.'), 'vrp-msg-notice');
  assert.equal(lab.classifyVrpConsoleLine('No peer found.'), 'vrp-msg-notice');
  assert.equal(lab.classifyVrpConsoleLine('MAC address table is empty.'), 'vrp-msg-notice');
  assert.equal(lab.classifyVrpConsoleLine('<AR1> display ip routing-table'), '');
  assert.equal(lab.classifyVrpConsoleLine('192.168.1.0/24 Direct GE0/0/0'), '');

  // 模拟真实 DOM 节点验证按行创建 span 与 className
  const children = [];
  const domOut = { nodeType: 1, scrollTop: 0, scrollHeight: 120, appendChild: el => children.push(el) };
  lab.appendVrpConsole({ querySelector: () => domOut }, 'OSPF Process 1 with Router ID 1.1.1.1\nNo peer found.\nError: invalid command.');
  assert.deepEqual(children.map(el => el.className || ''), ['', 'vrp-msg-notice', 'vrp-msg-warn']);
  assert.equal(children.map(el => el.textContent).join(''), 'OSPF Process 1 with Router ID 1.1.1.1\nNo peer found.\nError: invalid command.\n');
});

test('终端输入光标：尾部显示下划线 _，左移进入中间切换为竖光标 |，选区高亮', () => {
  const lab = createLab();
  const makeNode = (tag) => {
    const node = {
      tag, nodeType: 1, className: '', children: [], scrollLeft: 0, scrollWidth: 0, clientWidth: 0,
      offsetLeft: 0, offsetWidth: 0, listeners: new Map(),
      setAttribute() {},
      addEventListener(type, fn) { this.listeners.set(type, fn); },
      appendChild(child) { this.children.push(child); }
    };
    Object.defineProperty(node, 'textContent', {
      get() { return this._text ?? ''; },
      set(v) { this._text = String(v); if (v === '') this.children = []; }
    });
    return node;
  };
  lab.document.createElement = makeNode;
  const prompt = makeNode('span');
  const typed = makeNode('span');
  const input = makeNode('input');
  input.value = 'system-view';
  input.selectionStart = 11;
  input.selectionEnd = 11;
  const form = {
    querySelector: (sel) => sel === '.console-prompt' ? prompt : sel === '[data-console-typed]' ? typed : input
  };
  const update = lab.bindEchoPrompt(form, () => '<AR1>');
  assert.deepEqual(typed.children.map(c => [c.className, c.textContent]), [['', 'system-view'], ['console-caret console-caret-end', '_']]);

  // 左移 1 位：system-vie|w
  input.selectionStart = 10; input.selectionEnd = 10;
  update();
  assert.deepEqual(typed.children.map(c => [c.className, c.textContent]), [
    ['', 'system-vie'], ['console-caret console-caret-mid', ''], ['', 'w']
  ]);

  // 选中片段：system-[vie]w
  input.selectionStart = 7; input.selectionEnd = 10;
  update();
  assert.deepEqual(typed.children.map(c => [c.className, c.textContent]), [
    ['', 'system-'], ['console-selection', 'vie'], ['', 'w']
  ]);

  // 多连续空格时按位分段且不折叠（styles.css 使用 white-space: pre 保留每个空格宽度）
  input.value = 'sy     s';
  input.selectionStart = 5; input.selectionEnd = 5;
  update();
  assert.deepEqual(typed.children.map(c => [c.className, c.textContent]), [
    ['', 'sy   '], ['console-caret console-caret-mid', ''], ['', '  s']
  ]);
});
