import { monitor, points, quiet } from './gates-r9.mjs';

const missing = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, index) => check(row, points[index])) ? 'PASS' : 'FAIL', rows });
const unchanged = row => Object.keys(quiet).every(key => row[key] == null || row[key] === quiet[key]);

export function dualGateway(lab) {
  lab.loadTemplate('empty');
  const [client, sourceLan, first, second, targetLan, server] =
    ['pc', 'switch', 'router', 'router', 'switch', 'server'].map(type => lab.addDevice(type));
  function setIp(node, index, ip) {
    Object.assign(node.interfaces[index], { ip, mask: '24' });
  }
  setIp(client, 0, '192.168.1.10');
  setIp(server, 0, '192.168.2.10');
  client.gateway = '192.168.1.1';
  server.gateway = '192.168.2.1';
  for (const [index, router] of [first, second].entries()) {
    setIp(router, 0, '192.168.1.' + (index + 1));
    setIp(router, 1, '192.168.2.' + (index + 1));
    lab.addLink(router.id, sourceLan.id);
    lab.addLink(router.id, targetLan.id);
  }
  lab.addLink(client.id, sourceLan.id);
  lab.addLink(server.id, targetLan.id);
  lab.startSimulation();
  return { client, sourceLan, first, second, targetLan, server };
}

export function ripPair(lab) {
  lab.loadTemplate('empty');
  const [left, sw, right] = ['router', 'switch', 'router'].map(type => lab.addDevice(type));
  for (const [index, router] of [left, right].entries()) {
    Object.assign(router.interfaces[0], { ip: '10.0.0.' + (index + 1), mask: '24' });
    Object.assign(router.interfaces[1], { ip: '192.168.' + (index + 1) + '.1', mask: '24' });
    lab.addLink(router.id, sw.id);
  }
  lab.startSimulation();
  for (const [index, router] of [left, right].entries()) {
    lab.cli(router, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.' + (index + 1) + '.0');
  }
  lab.cli(sw, 'sys', 'vlan batch 10 20',
    'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 10', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 20',
    'quit', 'int g0/0/2', 'port link-type hybrid', 'port hybrid pvid vlan 20', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10 20');
  return { left, sw, right };
}

function gatewayProbe(lab, mode) {
  const { client, first, second, server } = dualGateway(lab);
  const [source, target, outbound, inbound] = mode === 'reverse'
    ? [server, client, second, first] : [client, server, first, second];
  const status = () => lab.endpointReachabilityStatus(source.id, target.id, { protocol: 'icmp', icmpType: 'echo' });
  server.services.http.enabled = true;
  const request = () => lab.simulateHttpRequest(client, server.interfaces[0].ip, 80, '/');
  const control = status();
  if (!control.ok || control.path[2] !== first.id || control.returnPath[2] !== first.id
      || (mode === 'http' && !request().includes('200 OK'))) return missing('同网关对照未通过');
  server.gateway = '192.168.2.2';
  let correct = 0, responses = 0, traced = 0;
  const rows = monitor(lab, () => {
    const flow = status();
    correct += Number(flow.ok && flow.path[2] === outbound.id && flow.returnPath[2] === inbound.id);
    if (mode === 'http') {
      responses += Number(request().includes('200 OK'));
    } else {
      const ping = lab.runPing(source.id, target.id);
      const trace = lab.runTracert(source.id, target.id);
      responses += Number(ping.result === 'Success' && ping.pathIds[2] === outbound.id);
      traced += Number(trace.result === 'Success' && trace.hops.length === 2 &&
        trace.hops[0].ip === source.gateway && trace.hops[1].ip === target.interfaces[0].ip);
    }
  }, () => ({ correct, responses, traced: mode === 'http' ? null : traced }));
  return result(rows, (row, n) => row.correct === n && row.responses === n && (row.traced == null || row.traced === n));
}

export const learned = (lab, node, from) => lab.computeRipRoutesForNode(node.id).some(route =>
  route.dest === from.interfaces[1].ip.replace(/\.\d+$/, '.0') && route.prefix === 24
  && route.nextHop === from.interfaces[0].ip && route.outIface === node.interfaces[0].name && route.cost === 1);

function ripProbe(lab, mode, mirror = false) {
  const { left, right, sw } = ripPair(lab);
  const [sender, receiver] = mirror ? [right, left] : [left, right];
  const reaches = (a, b) => lab.discoverL2Reachable(a, null, node => node.id === b.id).length === 1;
  if (!learned(lab, left, right) || !learned(lab, right, left)
      || !reaches(left, right) || !reaches(right, left)) return missing('未建立双向 RIP 对照');
  if (mode === 'vlan') {
    lab.cli(sw, 'sys', mirror ? 'int g0/0/2' : 'int g0/0/1', mirror ? 'undo port hybrid vlan 10' : 'undo port hybrid vlan 20');
    if (!reaches(sender, receiver) || reaches(receiver, sender)) return missing('未得到预期方向的单向二层通道');
  } else {
    const all = mode === 'all';
    lab.cli(receiver, 'sys', 'rip 1', all ? 'silent-interface all' : 'silent-interface g0/0/0');
    if (!receiver.rip.silentInterfaces.includes(all ? 'all' : receiver.interfaces[0].name)
        || !reaches(sender, receiver) || !reaches(receiver, sender)) return missing('未能在双向链路上开启静默');
  }
  let received = 0, leaked = 0, displayed = 0;
  const rows = monitor(lab, () => {
    received += Number(learned(lab, receiver, sender));
    leaked += Number(learned(lab, sender, receiver));
    const expected = 'RIP Pre 100 Cost 1 via ' + sender.interfaces[0].ip;
    displayed += Number(lab.displayRoutingTableText(receiver).includes(expected)
      && !lab.displayRoutingTableText(sender).includes(' RIP '));
  }, () => ({ received, leaked, displayed }));
  return result(rows, (row, n) => unchanged(row) && row.received === n && !row.leaked && row.displayed === n);
}

export const probes = {
  '79-1': lab => gatewayProbe(lab, 'forward'),
  '79-1:reverse': lab => gatewayProbe(lab, 'reverse'),
  '79-1:http': lab => gatewayProbe(lab, 'http'),
  '80-1': lab => ripProbe(lab, 'vlan'),
  '80-1:reverse': lab => ripProbe(lab, 'vlan', true),
  '80-2': lab => ripProbe(lab, 'silent'),
  '80-2:all': lab => ripProbe(lab, 'all', true)
};
