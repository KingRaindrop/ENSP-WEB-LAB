import { monitor, points } from './gates-r9.mjs';

const missing = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });

function assign(node, index, ip) {
  Object.assign(node.interfaces[index], { ip, mask: '24' });
}

// PC → 三层交换机 → 接入交换机 → Server，备路经 AR1、AR2 再到接入交换机。
export function routed(lab, protocol = 'rip', mode = 'access') {
  lab.loadTemplate('empty');
  const [client, edge, transit, backup, lan, target] =
    ['pc', mode === 'dot1q' ? 'router' : 'l3switch', 'router', 'router', 'switch', 'server'].map(type => lab.addDevice(type));
  assign(client, 0, '192.168.1.10');
  client.gateway = '192.168.1.1';
  assign(edge, 0, '192.168.1.1');
  assign(edge, 1, '10.0.1.1');
  assign(transit, 0, '10.0.1.2');
  assign(transit, 1, '10.0.2.1');
  assign(backup, 0, '10.0.2.2');
  assign(backup, 1, '192.168.2.2');
  assign(target, 0, '192.168.2.10');
  target.gateway = '192.168.2.1';
  for (const [a, b] of [[client, edge], [edge, transit], [transit, backup], [edge, lan], [backup, lan], [target, lan]]) {
    lab.addLink(a.id, b.id);
  }
  lab.startSimulation();
  const trunk = ['port link-type trunk', 'port trunk allow-pass vlan 10 20'];
  const access = ['port link-type access', 'port default vlan 10'];
  const tagged = mode === 'trunk' || mode === 'dot1q';
  if (mode === 'dot1q') {
    lab.cli(edge, 'sys', 'int g0/0/2.10', 'dot1q termination vid 10', 'ip address 192.168.2.1 24', 'quit',
      'int g0/0/2.20', 'dot1q termination vid 20', 'ip address 192.168.20.1 24', 'quit');
  } else {
    lab.cli(edge, 'sys', 'vlan batch 10 20', 'int g1/0/3', ...(tagged ? trunk : access), 'quit',
      'int Vlanif10', 'ip address 192.168.2.1 24', 'quit');
  }
  lab.cli(lan, 'sys', 'vlan batch 10 20', 'int g0/0/1', ...(tagged ? trunk : access), 'quit',
    'int g0/0/2', ...access, 'quit', 'int g0/0/3', ...access, 'quit');
  for (const router of [edge, transit, backup]) {
    const prefix = router === transit ? null : router === edge ? '192.168.1.0' : '192.168.2.0';
    if (protocol === 'ospf') {
      lab.cli(router, 'sys', 'ospf 1', 'area 0', 'network 10.0.0.0 0.255.255.255',
        ...(prefix ? ['network ' + prefix + ' 0.0.0.255'] : []));
    } else {
      lab.cli(router, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', ...(prefix ? ['network ' + prefix] : []));
    }
  }
  return { client, edge, transit, backup, lan, target };
}

function routedProbe(lab, protocol, mode) {
  const { client, edge, transit, backup, lan, target } = routed(lab, protocol, mode);
  const table = () => lab.displayRoutingTableText(edge);
  const prefix = '192.168.2.0/24 ';
  const direct = lab.runPing(client.id, target.id);
  if (direct.result !== 'Success' || direct.pathIds.join() !== [client.id, edge.id, lan.id, target.id].join()
      || !table().includes(prefix + 'Direct') || !table().includes('10.0.2.0/24 ' + protocol.toUpperCase())) {
    return missing('主路未直达或路由协议未建邻');
  }
  // 同步更换目标网关，让所有旧版使用对称回程，隔离 QA79-1。
  target.gateway = '192.168.2.2';
  lab.cli(lan, 'sys', 'int g0/0/1', mode === 'access' ? 'shutdown' : 'undo port trunk allow-pass vlan 10');
  if (mode === 'access' ? lan.interfaces[0].status !== 'down' : lan.interfaces[0].trunkAllow.includes('10')) {
    return missing('未成功切断 VLAN 10');
  }
  let switched = 0, pinged = 0, traced = 0;
  const expected = [client.id, edge.id, transit.id, backup.id, lan.id, target.id].join();
  const rows = monitor(lab, () => {
    const routes = table();
    switched += Number(!routes.includes(prefix + 'Direct') && routes.includes(prefix + protocol.toUpperCase()));
    const ping = lab.runPing(client.id, target.id);
    const trace = lab.runTracert(client.id, target.id);
    pinged += Number(ping.result === 'Success' && ping.pathIds.join() === expected);
    traced += Number(trace.result === 'Success' &&
      trace.hops.map(hop => hop.ip).join() === '192.168.1.1,10.0.1.2,10.0.2.2,192.168.2.10');
  }, () => ({ switched, pinged, traced }));
  return result(rows, (row, n) => row.switched === n && row.pinged === n && row.traced === n);
}

export const binding = 'mac-vlan mac-address 5489-9801-0001 priority 3';

export function switched(lab) {
  lab.loadTemplate('empty');
  const [client, first, second, server, other] = ['pc', 'switch', 'switch', 'server', 'server'].map(type => lab.addDevice(type));
  assign(client, 0, '192.168.5.2');
  client.mac = '54-89-98-01-00-01';
  assign(server, 0, '192.168.5.3');
  assign(other, 0, '192.168.5.4');
  for (const [a, b] of [[client, first], [first, second], [server, second], [other, second]]) lab.addLink(a.id, b.id);
  lab.startSimulation();
  lab.cli(first, 'sys', 'vlan batch 10 20', 'vlan 10', binding, 'quit', 'int g0/0/1',
    'port link-type hybrid', 'port hybrid pvid vlan 20', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 20',
    'mac-vlan enable', 'quit', 'int g0/0/2', 'port link-type trunk', 'port trunk allow-pass vlan 10 20');
  lab.cli(second, 'sys', 'vlan batch 10 20', 'int g0/0/1', 'port link-type trunk', 'port trunk allow-pass vlan 10 20',
    'quit', 'int g0/0/2', 'port link-type access', 'port default vlan 10', 'quit',
    'int g0/0/3', 'port link-type access', 'port default vlan 20');
  server.services.http.enabled = other.services.http.enabled = true;
  return { client, first, second, server, other };
}

function switchedProbe(lab, ...commands) {
  const { client, first, second, server, other } = switched(lab);
  const read = node => lab.simulateHttpRequest(client, node.interfaces[0].ip, 80, '/').includes('200 OK');
  const has = (sw, vlan) => lab.macTable(sw).some(row => row.includes('5489-9801-0001') && row.includes('VLAN ' + vlan + ' '));
  if (lab.runPing(client.id, server.id).result !== 'Success' || !has(first, 10) || !has(second, 10)
      || !read(server) || read(other)) return missing('未学习 VLAN 10 或服务隔离前置不成立');
  lab.cli(first, 'sys', ...commands);
  if (lab.switchIngressVlan(first, first.interfaces[0], { tagged: false }, '548998010001') !== '20') {
    return missing('未改为 VLAN 20 入站');
  }
  let stale = 0, learned = 0, isolated = 0;
  const rows = monitor(lab, () => {
    const denied = read(server);
    const allowed = read(other);
    isolated += Number(!denied && allowed);
    stale += Number(has(first, 10)) + Number(has(second, 10));
    learned += Number(has(first, 20)) + Number(has(second, 20));
  }, () => ({ stale, learned, isolated }));
  return result(rows, (row, n) => !row.stale && row.learned === 2 * n && row.isolated === n);
}

export const probes = {
  '103-1': lab => routedProbe(lab, 'rip', 'access'),
  '103-1:ospf': lab => routedProbe(lab, 'ospf', 'access'),
  '103-1:trunk': lab => routedProbe(lab, 'ospf', 'trunk'),
  '103-1:dot1q': lab => routedProbe(lab, 'rip', 'dot1q'),
  '104-1': lab => switchedProbe(lab, 'vlan 20', binding),
  '104-1:undo': lab => switchedProbe(lab, 'vlan 10', 'undo mac-vlan mac-address 5489-9801-0001'),
  '104-1:disable': lab => switchedProbe(lab, 'int g0/0/1', 'undo mac-vlan enable')
};
