import { points, series, startMeter } from './gates-r9.mjs';

// 两个同优先级的静态下一跳均邻接可达，只有第二支能到达终端。
// 第一支也能向强制源应答 TTL，以便把选错分支与单纯超时区分开。
export function branchLab(lab) {
  lab.loadTemplate('empty');
  const [source, deadEnd, relay, dest] = ['router', 'router', 'router', 'pc'].map(type => lab.addDevice(type));
  for (const [node, index, ip] of [[source, 0, '10.1.0.1'], [source, 1, '10.2.0.1'], [deadEnd, 0, '10.1.0.2'],
    [relay, 0, '10.2.0.2'], [relay, 1, '192.168.2.1'], [dest, 0, '192.168.2.10']]) {
    Object.assign(node.interfaces[index], { ip, mask: '24' });
  }
  dest.gateway = '192.168.2.1';
  lab.addLink(source.id, deadEnd.id);
  const first = lab.addLink(source.id, relay.id);
  const last = lab.addLink(relay.id, dest.id);
  lab.startSimulation();
  lab.cli(source, 'sys', 'ip route-static 192.168.2.0 24 10.1.0.2', 'ip route-static 192.168.2.0 24 10.2.0.2');
  lab.cli(deadEnd, 'sys', 'ip route-static 10.2.0.0 24 10.1.0.1');
  const forced = { sourceIp: '10.2.0.1' };
  const ping = options => lab.runPing(source.id, dest.id, options);
  const trace = options => lab.runTracert(source.id, dest.id, options);
  return { source, deadEnd, relay, dest, first, last, forced, ping, trace };
}

const pre = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });

function selectedSource(lab) {
  const { source, relay, forced, ping, trace } = branchLab(lab);
  const control = ping(forced);
  if (source.routes.length !== 2 || control.result !== 'Success' || control.pathIds?.[1] !== relay.id
      || control.sourceIp !== forced.sourceIp) return pre('未能建立等价双出口或强制第二口的可达对照');
  const read = startMeter(lab);
  let via = 0, correctSource = 0, replies = 0, reached = 0;
  const rows = series(() => {
    const packet = ping(), record = trace();
    via += Number(packet.pathIds[1] === relay.id);
    correctSource += Number(packet.sourceIp === forced.sourceIp);
    replies += Number(packet.result === 'Success');
    reached += Number(record.result === 'Success' && record.sourceIp === forced.sourceIp && record.hops[0]?.ip === '10.2.0.2');
    lab.clock.tick(700);
  }, () => ({ ...read(), via, correctSource, replies, reached }));
  return result(rows, (row, n) => row.via === n && row.correctSource === n && row.replies === n && row.reached === n);
}

function selectedHops(lab) {
  const { source, deadEnd, relay, forced, trace, ping } = branchLab(lab);
  for (const node of [deadEnd, relay]) lab.cli(node, 'sys', 'acl 3100', 'rule 5 permit icmp icmp-type time-exceeded',
    'quit', 'int g0/0/0', 'traffic-filter outbound acl 3100');
  const hits = (node, id = 3100) => node.acls?.[id]?.rules[0]?.matches;
  const control = trace(forced);
  if (source.routes.length !== 2 || control.result !== 'Success' || control.sourceIp !== forced.sourceIp
      || control.hops[0]?.ip !== '10.2.0.2') return pre('无法确认强制源的正常去程及中间跳');
  lab.cli(relay, 'sys', 'acl 3101', 'rule 5 deny icmp icmp-type echo-reply', 'quit', 'int g0/0/1', 'traffic-filter inbound acl 3101');
  const blocked = ping(forced);
  if (blocked.result !== 'Failed' || blocked.pathIds?.[1] !== relay.id || !/ACL 3101/.test(blocked.reason)) {
    return pre('未能只拒绝第二支的终点回显');
  }
  // 旧页面有可比的跳点，但可能还没有给 TTL 应答记账；该列留空，不把缺少计数判为零次命中。
  const before = [hits(deadEnd), hits(relay), hits(relay, 3101)];
  const read = startMeter(lab);
  let wrongHop = 0, correctHop = 0, rejected = 0;
  const rows = series(() => {
    const record = trace(forced);
    wrongHop += Number(record.hops[0]?.ip === '10.1.0.2' || record.pathIds.includes(deadEnd.id));
    correctHop += Number(record.hops[0]?.ip === '10.2.0.2' && !record.hops[0].timeout && record.pathIds[1] === relay.id);
    rejected += Number(record.result === 'Failed' && record.hops.length === 2 && record.hops[1].timeout && /ACL 3101/.test(record.reason));
    lab.clock.tick(700);
  }, () => ({ ...read(), wrongHop, correctHop, rejected,
    wrongTtl: before[1] ? hits(deadEnd) - before[0] : null, correctTtl: before[1] ? hits(relay) - before[1] : null,
    denied: hits(relay, 3101) - before[2] }));
  return result(rows, (row, n) => row.wrongHop === 0 && row.correctHop === n && row.rejected === n
    && row.wrongTtl === 0 && row.correctTtl === n && row.denied === n);
}

export const probes = { '50-1': selectedSource, '51-1': selectedHops };
