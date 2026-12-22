import { buildDirectPrimaryRipBackupLab } from './fixtures.mjs';
import { copy, points, quiet, series, startMeter } from './gates-r9.mjs';

const missing = (reason, verdict = 'PRE') => ({ verdict, rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, index) => check(row, points[index])) ? 'PASS' : 'FAIL', rows });
const unchanged = row => Object.keys(quiet).every(key => row[key] == null || row[key] === quiet[key]);

// 每次比较调用前后的实际引用。旧页面有些查询只替换同值对象，字符串、命中或写盘次数均看不出变化。
function trackRead(lab, refs, query) {
  const read = startMeter(lab);
  let completed = 0, replaced = 0;
  const rows = series(() => {
    const before = refs();
    completed += Number(query());
    lab.clock.tick(700);
    replaced += Number(refs().some((item, index) => item !== before[index]));
  }, () => ({ ...read(), completed, replaced }));
  return result(rows, (row, n) => unchanged(row) && row.completed === n && row.replaced === 0);
}

function serverRead(lab, mode) {
  const [client, , , , server] = lab.startLab('lab-acl');
  if (!server.services?.http?.enabled || !server.services.ftp) return missing('缺少已启动的 HTTP 服务或 FTP 参数');
  const ip = server.interfaces[0].ip;
  const read = () => {
    const { http, ftp, dns } = server.services;
    return [server.services, http, http.files, ftp, ftp.files, dns, dns.records];
  };
  if (mode === 'http') {
    if (!lab.EnspLab?.Services?.simulateHttpRequest) return missing('没有无 DOM HTTP 只读评估接口', 'N/A');
    return trackRead(lab, read, () => /200 OK/.test(lab.EnspLab.Services.simulateHttpRequest(
      lab.currentComputeSnapshot(), client, ip, 80, '/', { countAcl: false })));
  }
  if (mode === 'ftp') {
    client.type = 'client';
    server.services.ftp.enabled = true;
    const output = { textContent: '' };
    const command = () => {
      output.textContent = '';
      lab.runEndpointCommand({ querySelector: () => output }, client, 'ftp ' + ip);
      return /230 Login successful/.test(output.textContent);
    };
    if (!command()) return missing('未能建立 FTP 双通道');
    return trackRead(lab, read, command);
  }
  return trackRead(lab, read, () => /HTTP\s+ON port 80/.test(lab.formatServerServices(server)));
}

function aclRead(lab, path = false) {
  const [allowed, blocked, , router, server] = lab.startLab('lab-acl');
  const acl = router.acls?.[3000];
  if (acl?.rules?.length !== 2 || lab.runPing(allowed.id, server.id).result !== 'Success'
    || acl.rules[0].matches !== 1) return missing('未能在允许规则上建立一次真实命中');
  const refs = () => [router.acls, router.acls[3000], acl.rules, ...acl.rules];
  const query = () => path
    ? !lab.endpointReachabilityStatus(blocked.id, server.id, { protocol: 'icmp', icmpType: 'echo' }).ok
    : /rule 5 permit/.test(lab.displayAclText(router));
  return trackRead(lab, refs, () => query() && acl.rules[0].matches === 1 && acl.rules[1].matches === 0);
}

function ripRead(lab) {
  const { ar1, ar2 } = buildDirectPrimaryRipBackupLab(lab);
  const query = () => lab.computeRipRoutesForNode(ar1.id).some(route =>
    route.dest === '192.168.2.0' && route.nextHop === '10.0.0.2');
  if (!query()) return missing('未能通过 RIP 学到目标前缀');
  return trackRead(lab, () => [ar1, ar2].flatMap(node => [node.rip, node.rip.networks, node.rip.silentInterfaces]), query);
}

export function macLab(lab) {
  lab.loadTemplate('empty');
  const [client, sw, server] = ['pc', 'switch', 'server'].map(type => lab.addDevice(type));
  client.mac = '54-89-98-01-00-01';
  Object.assign(client.interfaces[0], { ip: '192.168.5.2', mask: '24' });
  Object.assign(server.interfaces[0], { ip: '192.168.5.3', mask: '24' });
  lab.addLink(client.id, sw.id);
  lab.addLink(sw.id, server.id);
  lab.startSimulation();
  lab.cli(sw, 'sys', 'vlan 10', 'mac-vlan mac-address 5489-9801-0001 priority 3', 'quit',
    'int g0/0/1', 'port link-type hybrid', 'undo port hybrid vlan 1', 'port hybrid untagged vlan 10',
    'mac-vlan enable', 'quit', 'int g0/0/2', 'port link-type access', 'port default vlan 10');
  return { client, sw, server };
}

function macRead(lab) {
  const { sw } = macLab(lab);
  const ingress = mac => lab.switchIngressVlan(sw, sw.interfaces[0], { tagged: false }, mac);
  if (sw.macVlans?.length !== 1 || ingress('548998010001') !== '10') return missing('无法启用 MAC-VLAN 绑定');
  return trackRead(lab, () => [sw.macVlans, ...sw.macVlans],
    () => ingress('548998010001') === '10' && !ingress('548998010002'));
}

function sortedConfig(lab) {
  lab.startLab('lab-acl');
  const project = copy(lab.serialize());
  project.nodes[3].acls[3000].rules.reverse();
  lab.hydrate(project);
  lab.startSimulation();
  const router = lab.state.nodes[3];
  const sequence = () => router.acls[3000].rules.map(rule => rule.seq).join(',');
  lab.saveProject();
  const read = startMeter(lab);
  if (sequence() !== '10,5') return missing('逆序规则未按原顺序保留到首次保存');
  let sorted = 0, preserved = 0;
  const rows = series(() => {
    const body = lab.buildStructuredConfig(router);
    sorted += Number(/rule 5 permit[\s\S]+rule 10 deny/.test(body));
    preserved += Number(sequence() === '10,5');
    lab.saveProject();
    lab.clock.tick(700);
  }, () => ({ ...read(), sorted, preserved }));
  return result(rows, (row, n) => unchanged(row) && row.sorted === n && row.preserved === n);
}

// 同一对路由器接在两个二层段上。先接目标所在段，或先接另一个下一跳所在段。
export function dualLinkLab(lab, directFirst = true, prefix = 32) {
  lab.loadTemplate('empty');
  const [source, dest, first, second] = ['router', 'router', 'switch', 'switch'].map(type => lab.addDevice(type));
  const [direct, via] = directFirst ? [first, second] : [second, first];
  const primary = directFirst ? 0 : 1;
  for (const [node, suffix] of [[source, '1'], [dest, '2']]) {
    Object.assign(node.interfaces[primary], { ip: '10.1.0.' + suffix, mask: '24' });
    Object.assign(node.interfaces[1 - primary], { ip: '10.2.0.' + suffix, mask: '24' });
  }
  for (const sw of [first, second]) {
    lab.addLink(source.id, sw.id);
    lab.addLink(sw.id, dest.id);
  }
  lab.startSimulation();
  const target = prefix === 32 ? '10.1.0.2' : '10.1.0.0';
  const route = 'ip route-static ' + target + ' ' + prefix + ' 10.2.0.2';
  const flow = { destIp: '10.1.0.2' };
  const ping = () => lab.runPing(source.id, dest.id, flow);
  const initial = ping();
  lab.cli(source, 'sys', route);
  return { source, dest, direct, via, route, flow, ping, initial };
}

function routeSelection(lab, directFirst = true, prefix = 32) {
  const { source, dest, direct, via, flow, ping, initial } = dualLinkLab(lab, directFirst, prefix);
  if (initial.result !== 'Success' || initial.pathIds[1] !== direct.id
      || !lab.bestRouteNextHops(source, flow.destIp).has('10.2.0.2')) return missing('无法确认直连对照或静态下一跳');
  const expected = prefix > 24 ? via.id : direct.id;
  const ip = prefix > 24 ? '10.2.0.1' : '10.1.0.1';
  const read = startMeter(lab);
  let replies = 0, selected = 0, traced = 0, sourced = 0;
  const rows = series(() => {
    const packet = ping(), trace = lab.runTracert(source.id, dest.id, flow);
    replies += Number(packet.result === 'Success');
    selected += Number(packet.pathIds[1] === expected);
    traced += Number(trace.result === 'Success' && trace.pathIds[1] === expected);
    sourced += Number(packet.sourceIp === ip && trace.sourceIp === ip);
    lab.clock.tick(700);
  }, () => ({ ...read(), replies, selected, traced, sourced }));
  return result(rows, (row, n) => row.replies === n && row.selected === n && row.traced === n && row.sourced === n);
}

export const probes = {
  '60-1': lab => serverRead(lab), '60-1:http': lab => serverRead(lab, 'http'), '60-1:ftp': lab => serverRead(lab, 'ftp'),
  '60-2': lab => aclRead(lab), '60-2:path': lab => aclRead(lab, true),
  '60-3': ripRead, '60-4': macRead, '60-5': sortedConfig,
  '61-1': lab => routeSelection(lab), '61-1:reverse': lab => routeSelection(lab, false),
  '61-1:equal': lab => routeSelection(lab, false, 24)
};
