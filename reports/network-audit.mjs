// 离线诊断，已接入 cf_ver/package.json 的 npm test；也可单独运行。使用原页面脚本和仓库的模拟 DOM，不发网络请求。
// node reports/network-audit.mjs [--cloud] [--strict] [用例编号 ...]
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createLab } from '../tests/lab.mjs';

const args = process.argv.slice(2);
const cloud = args.includes('--cloud'); // 只读取本地发布副本，不连接线上站点
const selected = new Set(args.filter(arg => !arg.startsWith('--')));
const stats = { PASS: 0, DIFF: 0, OBS: 0, ERROR: 0 };
const snapshot = value => JSON.parse(JSON.stringify(value));
const fresh = () => createLab({ cloud });
const ping = (l, a, b, opts) => l.runPing(a.id, b.id, opts).result === 'Success' ? '通' : '断';
const ip = (node, index, address, mask = '24') => Object.assign(node.interfaces[index], { ip: address, mask });
const devices = (l, ...types) => types.map(type => l.addDevice(type));
function wire(l, a, b, options) {
  const link = l.addLink(a.id, b.id, options);
  assert.ok(link, `建链失败 ${a.name} - ${b.name}`);
  return link;
}
function reload(l) {
  const copy = fresh();
  copy.hydrate(snapshot(l.serialize()));
  copy.startSimulation(); // hydrate 会暂停设备
  return copy;
}
function bottom(l, node, ...commands) {
  const old = l.addTerminal, lines = [];
  l.addTerminal = text => lines.push(text);
  try { l.cli(node, ...commands); } finally { l.addTerminal = old; }
  return lines.join('\n');
}
function popup(l, node, ...commands) {
  const out = { textContent: '' }, session = { mode: 'user' };
  for (const cmd of commands) l.runVrpWindowCommand({ querySelector: () => out }, node, session, cmd);
  return out.textContent;
}
function terminal(l, node, command) {
  const out = { textContent: '' };
  l.runEndpointCommand({ querySelector: () => out }, node, command);
  return out.textContent;
}
function check(id, title, expected, run) {
  if (selected.size && !selected.has(id)) return;
  try {
    const l = fresh();
    l.loadTemplate('empty');
    const actual = snapshot(run(l));
    const kind = expected === null ? 'OBS' : isDeepStrictEqual(actual, expected) ? 'PASS' : 'DIFF';
    stats[kind]++;
    console.log(`${kind} ${id} ${title}：${JSON.stringify(actual)}` +
      (kind === 'DIFF' ? `；预期 ${JSON.stringify(expected)}` : ''));
  } catch (e) {
    stats.ERROR++;
    console.error(`ERROR ${id} ${title}：${e.stack}`);
  }
}

// 拓扑与链路。断链同时做恢复验证；修复过的旧缺口也保留严格断言。
function chain(l, types) {
  const nodes = devices(l, 'pc', ...types, 'pc');
  const a = nodes[0], b = nodes.at(-1);
  ip(a, 0, '192.0.2.1'); ip(b, 0, '192.0.2.2');
  const links = nodes.slice(1).map((n, i) => wire(l, nodes[i], n));
  l.startSimulation();
  return { nodes, a, b, links };
}
check('T01', 'Hub 总线：正常、断开中段、恢复', ['通', '断', '通'], l => {
  const { a, b, links } = chain(l, ['hub', 'hub']);
  return ['up', 'down', 'up'].map(s => { links[1].status = s; return ping(l, a, b); });
});
check('T02', '星型：中心开、关、重启后的成功方向数', [12, 0, 12], l => {
  const [sw, ...hosts] = devices(l, 'switch', 'pc', 'pc', 'pc', 'pc');
  hosts.forEach((n, i) => { ip(n, 0, `192.0.2.${i + 1}`); wire(l, sw, n); });
  l.startSimulation();
  return [true, false, true].map(on => {
    l.setNodePower(sw, on);
    return hosts.flatMap(a => hosts.filter(b => a !== b && ping(l, a, b) === '通')).length;
  });
});
check('T03', '四交换机环：主路、绕行、双断、恢复', ['通', '绕行', '断', '通'], l => {
  const { nodes, a, b, links } = chain(l, ['switch', 'switch', 'switch']);
  const extra = l.addDevice('switch', null, { running: true });
  wire(l, nodes[1], extra); const other = wire(l, extra, nodes[3]);
  const original = ping(l, a, b);
  links[1].status = 'down';
  const alt = l.runPing(a.id, b.id);
  other.status = 'down'; const both = ping(l, a, b);
  links[1].status = other.status = 'up';
  return [original, alt.result === 'Success' && alt.pathIds.includes(extra.id) ? '绕行' : alt.reason, both, ping(l, b, a)];
});
check('T04', '树型：接入—汇聚—核心跨 VLAN，停汇聚再恢复', [2, '断', '通'], l => {
  const [a, , access, core, , , server] = l.startLab('campus');
  l.deleteLink(l.linkBetween(access.id, core.id).id);
  const dist = l.addDevice('switch', null, { running: true });
  wire(l, access, dist, { aPort: 'GE0/0/3' }); wire(l, dist, core, { bPort: 'GE1/0/1' });
  for (const p of [1, 2]) l.cli(dist, 'sys', `int g0/0/${p}`, 'port link-type trunk', 'port trunk allow-pass vlan 10 20');
  const trace = l.runTracert(a.id, server.id);
  l.setNodePower(dist, false); const down = ping(l, a, server); l.setNodePower(dist, true);
  return [trace.result === 'Success' ? trace.hops.length : trace.reason, down, ping(l, server, a)];
});
check('T05', '四路由 K4 RIPv2：直达、双等价备路、全断、恢复', [4, 5, 2, '断', '通'], l => {
  const routers = Array.from({ length: 4 }, () => l.addDevice('router', null, { model: 'AR2240' }));
  const [a, b] = devices(l, 'pc', 'pc');
  const ports = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const net = `10.0.${i * 4 + j}`;
    ip(routers[i], ports[i]++, `${net}.1`, '30'); ip(routers[j], ports[j]++, `${net}.2`, '30');
    wire(l, routers[i], routers[j]);
  }
  for (const [pc, index] of [[a, 0], [b, 3]]) {
    ip(pc, 0, `192.168.${index}.10`); pc.gateway = `192.168.${index}.1`;
    ip(routers[index], 3, pc.gateway); wire(l, routers[index], pc);
  }
  l.startSimulation();
  routers.forEach((r, i) => l.cli(r, 'sys', 'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0',
    ...([0, 3].includes(i) ? [`network 192.168.${i}.0`] : [])));
  const length = () => { const p = l.runPing(a.id, b.id); return p.result === 'Success' ? p.pathIds.length : p.reason; };
  const direct = length();
  const link = l.linkBetween(routers[0].id, routers[3].id); link.status = 'down';
  const backup = length();
  const count = l.computeRipRoutesForNode(routers[0].id).filter(r => r.dest === '192.168.3.0').length;
  for (const i of [1, 2]) l.setNodePower(routers[i], false);
  const isolated = ping(l, a, b); link.status = 'up';
  return [direct, backup, count, isolated, ping(l, b, a)];
});
check('T06', '混合型数据中心：补 IP、停一台 Spine、停两台、恢复', ['通', '通', '断', '通'], l => {
  const [, , s1, s2, , , a, b] = l.startLab('datacenter');
  ip(a, 0, '192.0.2.1'); ip(b, 0, '192.0.2.2');
  return [[true, true], [false, true], [false, false], [true, true]].map(([x, y]) => {
    l.setNodePower(s1, x); l.setNodePower(s2, y); return ping(l, a, b);
  });
});
check('T07', '中继对照：两段业务链路状态与端到端 Ping（非射频实验）', {
  switch: ['up', 'up', 'Success', ''], hub: ['up', 'up', 'Success', ''],
  ap: ['up', 'up', 'Success', ''], ac: ['up', 'up', 'Success', ''], cloud: ['up', 'up', 'Success', '']
}, () => {
  return Object.fromEntries(['switch', 'hub', 'ap', 'ac', 'cloud'].map(type => {
    const l = fresh(); l.loadTemplate('empty');
    const a = l.addDevice('pc', null, type === 'ap' ? { model: 'STA' } : {});
    const [mid, b] = devices(l, type, 'pc');
    ip(a, 0, '192.0.2.1'); ip(b, 0, '192.0.2.2');
    wire(l, a, mid, type === 'ap' ? { bPort: 'WLAN-Radio0' } : {}); wire(l, mid, b); l.startSimulation();
    const p = l.runPing(a.id, b.id);
    return [type, [...l.state.links.map(link => l.linkDiagnostic(link).traffic), p.result, p.reason]];
  }));
});
check('T08', '点对点 Serial /31：PPP、换 Console、恢复', ['通', '断', '通'], l => {
  const [a, b] = devices(l, 'router', 'router');
  const port = 'Serial0/0/0'; const link = wire(l, a, b, { aPort: port, bPort: port, cable: 'Serial' });
  l.startSimulation();
  [a, b].forEach((r, i) => l.cli(r, 'sys', `int ${port}`, 'link-protocol ppp', `ip add 192.0.2.${i} 31`));
  return ['Serial', 'Console', 'Serial'].map(c => { link.cable = c; return ping(l, a, b); });
});
check('T09', '菊花链：五交换机，中间掉电再重启', ['通', '断', '通'], l => {
  const { a, b, nodes } = chain(l, Array(5).fill('switch'));
  return [true, false, true].map(on => { l.setNodePower(nodes[3], on); return ping(l, a, b); });
});

// 成功与拒绝都要按预期；再次加载时使用全新实例与序列化后的独立副本。
for (const [id, template, from, to, expected] of [
  ['P01', 'campus', 0, 6, '通'], ['P02', 'lab-trunk-stick', 0, 1, '通'], ['P03', 'lab-static', 0, 3, '通'],
  ['P04', 'lab-ospf', 0, 1, '通'], ['P05', 'lab-acl', 0, 4, '通'], ['P06', 'lab-acl', 1, 4, '断']
]) check(id, `${template} ${from}→${to}，JSON 重载前后`, [expected, expected], l => {
  const nodes = l.startLab(template), a = nodes[from], b = nodes[to];
  return [ping(l, a, b), ping(reload(l), a, b)];
});

for (const [id, template, logical, physical] of [
  ['A01', 'campus', 'Vlanif10', 'GE1/0/1'], ['A02', 'lab-trunk-stick', 'GE0/0/0.10', 'GE0/0/0']
]) check(id, `${logical} 入向 ACL：施加前、施加后、命中、JSON 重载、改绑物理口`, ['通', '断', 1, '断', '断'], l => {
  const [a, b, , r] = l.startLab(template), before = ping(l, a, b);
  l.cli(r, 'sys', 'acl 3100', 'rule 5 deny icmp', 'quit', `int ${logical}`, 'traffic-filter inbound acl 3100');
  assert.match(l.displayTrafficFilterText(r), new RegExp(`${logical}\\s+inbound\\s+acl 3100`, 'i'));
  const after = ping(l, a, b), hits = Number(r.acls['3100'].rules[0].matches || 0);
  const restored = ping(reload(l), a, b);
  l.cli(r, 'sys', `int ${logical}`, 'undo traffic-filter inbound', 'quit', `int ${physical}`, 'traffic-filter inbound acl 3100');
  return [before, after, hits, restored, ping(l, a, b)];
});
for (const [id, mode, prefix] of [['V01', 'trunk', 'port trunk allow-pass vlan'], ['V02', 'hybrid', 'port hybrid tagged vlan']]) {
  check(id, `${mode}：all、撤销 20、文本重读、只放 10、再加 20`, ['通', '断', '断', '断', '通'], l => {
    const [a, b, sw] = l.startLab('lab-trunk-stick');
    const set = (...cmds) => { l.cli(sw, 'sys', 'int g0/0/3', ...cmds); return ping(l, a, b); };
    const all = set(`port link-type ${mode}`, `${prefix} all`), minus = set(`undo ${prefix} 20`);
    l.parseConfig(sw, l.buildConfig(sw));
    return [all, minus, ping(l, a, b), set(`undo ${prefix} all`, `${prefix} 10`), set(`${prefix} 20`)];
  });
}
check('V03', 'Access 口收到非法 Trunk VLAN：报错、保持原端口类型和连通性', [true, 'access', '通'], l => {
  const [a, b, sw] = l.startLab('lab-trunk-stick');
  const text = bottom(l, sw, 'sys', 'int g0/0/1', 'port trunk allow-pass vlan 4095');
  return [/Error:/.test(text), sw.interfaces[0].linkType, ping(l, a, b)];
});
check('V04', '撤销越界 VLAN 不应清空原 Trunk 列表', [['10', '20'], '通'], l => {
  const [a, b, sw] = l.startLab('lab-trunk-stick');
  l.cli(sw, 'sys', 'int g0/0/3', 'undo port trunk allow-pass vlan 4095');
  return [sw.interfaces[2].trunkAllow, ping(l, a, b)];
});
check('V05', 'Access 不应接受保留 VLAN 4095', ['1', '1'], l => {
  const { nodes: [, sw] } = chain(l, ['switch']);
  for (const i of [1, 2]) l.cli(sw, 'sys', `int g0/0/${i}`, 'port default vlan 4095');
  return sw.interfaces.slice(0, 2).map(p => p.vlan);
});
check('V06', '无关的管理 VLANIF 不应切断 VLAN10 到外部网关的转发', ['通', '通', '通', '通', '通'], l => {
  const [a, sw, r, b, mgmt] = devices(l, 'pc', 'l3switch', 'router', 'pc', 'pc');
  for (const [pc, port, net] of [[a, 0, 10], [b, 1, 30]]) {
    ip(pc, 0, `192.168.${net}.10`); pc.gateway = `192.168.${net}.1`; ip(r, port, pc.gateway);
  }
  ip(mgmt, 0, '192.168.20.10');
  wire(l, a, sw); wire(l, sw, r); wire(l, r, b); wire(l, sw, mgmt); l.startSimulation();
  l.cli(sw, 'sys', 'vlan batch 10 20', 'int GE1/0/1', 'port default vlan 10', 'quit',
    'int GE1/0/2', 'port default vlan 10', 'quit', 'int GE1/0/3', 'port default vlan 20');
  const before = ping(l, a, b);
  l.cli(sw, 'sys', 'int Vlanif20', 'ip add 192.168.20.1 24');
  const active = [ping(l, mgmt, sw), ping(l, a, r), ping(l, a, b)];
  l.cli(sw, 'sys', 'int Vlanif20', 'shutdown');
  return [before, ...active, ping(l, a, b)];
});

check('R01', '静态路由：初始、用 /24 撤销、用点分掩码撤销、默认路由恢复', ['通', '断', '断', '通'], l => {
  const [a, left, , b] = l.startLab('lab-static'); const before = ping(l, a, b);
  l.cli(left, 'sys', 'undo ip route-static 192.168.2.0 24 10.0.0.2'); const after = ping(l, a, b);
  l.cli(left, 'sys', 'undo ip route-static 192.168.2.0 255.255.255.0 10.0.0.2'); const dotted = ping(l, a, b);
  l.cli(left, 'sys', 'ip route-static 0.0.0.0 0 10.0.0.2');
  return [before, after, dotted, ping(l, a, b)];
});
check('R02', 'RIP 末端物理断链、恢复、接口 shutdown 时的学习条数', [1, 0, 1, 0], l => {
  const [, left, right, b] = l.startLab('lab-static');
  for (const [r, local, peer] of [[left, 1, 2], [right, 2, 1]]) {
    l.cli(r, 'sys', `undo ip route-static 192.168.${peer}.0 255.255.255.0 10.0.0.${peer}`,
      'rip 1', 'version 2', 'undo summary', 'network 10.0.0.0', `network 192.168.${local}.0`);
    assert.equal(r.routes.length, 0);
  }
  const count = () => l.computeRipRoutesForNode(left.id).filter(r => r.dest === '192.168.2.0').length;
  const link = l.linkBetween(right.id, b.id);
  const samples = ['up', 'down', 'up'].map(status => { link.status = status; return count(); });
  l.cli(right, 'sys', 'int g0/0/1', 'shutdown');
  return [...samples, count()];
});
check('R03', '首接口关闭后 VRP Ping 另一接口的直连邻居：自动/指定有效源', ['通', '通'], l => {
  const [, left, right] = l.startLab('lab-static');
  l.cli(left, 'sys', 'int g0/0/0', 'shutdown', 'quit', 'ping 10.0.0.2');
  return [l.state.packets[0].result === 'Success' ? '通' : '断', ping(l, left, right, { sourceIp: '10.0.0.1', destIp: '10.0.0.2' })];
});
check('R04', '直连表：规范网络号、关口后撤销', [true, false], l => {
  const [, left] = l.startLab('lab-static'); const row = () => bottom(l, left, 'display ip routing-table');
  const before = /192\.168\.1\.0\/24 Direct/.test(row());
  l.cli(left, 'sys', 'int g0/0/0', 'shutdown');
  return [before, /Direct GE0\/0\/0/.test(row())];
});
for (const [id, rip] of [['R05', false], ['R06', true]]) {
  check(id, `静态主路 + ${rip ? 'RIP' : '静态'}备路：正常、主断、撤销失效路由、全断、恢复`,
    ['直达', '经备路', '经备路', '断', '直达'], l => {
      const [a, left, right, b] = l.startLab('lab-static');
      const backup = l.addDevice('router', null, { name: 'AR_Backup', running: true });
      const main = l.linkBetween(left.id, right.id), alt = wire(l, left, backup);
      wire(l, right, backup);
      const sides = [[1, left], [2, right]];
      const dynamic = ['rip 1', 'version 2', 'undo summary', 'network 10.0.0.0'];
      for (const [i, edge] of sides) {
        l.cli(edge, 'sys', 'int g0/0/2', `ip add 10.0.${i}.1 30`, 'quit',
          ...(rip ? [...dynamic, `network 192.168.${i}.0`] : [`ip route-static 192.168.${3 - i}.0 24 10.0.${i}.2`]));
        l.cli(backup, 'sys', `int g0/0/${i - 1}`, `ip add 10.0.${i}.2 30`, 'quit',
          ...(rip ? [] : [`ip route-static 192.168.${i}.0 24 10.0.${i}.1`]));
      }
      if (rip) l.cli(backup, 'sys', ...dynamic);
      const path = () => {
        const p = l.runPing(a.id, b.id);
        return p.result !== 'Success' ? '断' : p.pathIds.includes(backup.id) ? '经备路' : '直达';
      };
      const normal = path(); main.status = 'down'; const failover = path();
      for (const [i, edge] of sides) {
        const dest = `192.168.${3 - i}.0`;
        if (rip) assert.ok(l.computeRipRoutesForNode(edge.id).some(r => r.dest === dest && r.nextHop === `10.0.${i}.2`));
        l.cli(edge, 'sys', `undo ip route-static ${dest} 255.255.255.0 10.0.0.${3 - i}`);
      }
      const removed = path(); alt.status = 'down'; const isolated = path(); main.status = 'up';
      for (const [i, edge] of sides) l.cli(edge, 'sys', `ip route-static 192.168.${3 - i}.0 24 10.0.0.${3 - i}`);
      return [normal, failover, removed, isolated, path()];
    });
}

function services(l) {
  const [, , sw, r, server] = l.startLab('lab-acl');
  const c = l.addDevice('client', null, { running: true });
  ip(c, 0, '192.168.10.30'); c.gateway = '192.168.10.1'; c.dns = '10.10.10.10';
  const link = wire(l, c, sw), svc = l.ensureServerServices(server);
  Object.assign(svc.dns, { enabled: true, records: { 'web.lab': c.dns } });
  Object.assign(svc.http, { enabled: true, port: 8080, files: [{ name: 'index.html', size: 2, content: 'OK' }] });
  Object.assign(svc.ftp, { enabled: true, files: [{ name: 'test.txt', content: 'lab' }] });
  const run = cmd => terminal(l, c, cmd);
  const probe = () => [/Address: 10\.10\.10\.10/.test(run('nslookup web.lab')),
    /200 OK/.test(run('http 10.10.10.10:8080/index.html')), /test\.txt/.test(run('ftp 10.10.10.10'))];
  return { c, server, link, r, run, probe };
}
check('S01', '域名 HTTP：正确端口、错误端口、文件缺失和断链', [true, true, true, false, false, false], l => {
  const { link, run, probe } = services(l);
  const tests = [/200 OK/.test(run('curl http://web.lab:8080/')), /no HTTP service/.test(run('http web.lab')),
    /404 Not Found/.test(run('http web.lab:8080/missing.txt'))];
  link.status = 'down'; return [...tests, ...probe()];
});
check('S02', 'DNS 被 ACL 拒绝时：域名失败、IP 可用、规则命中数', [false, true, true, 1], l => {
  const { r, probe } = services(l);
  l.cli(r, 'sys', 'acl 3000', 'rule 1 deny udp destination-port eq 53');
  return [...probe(), Number(r.acls['3000'].rules.find(x => x.seq === 1).matches || 0)];
});
check('S03', '双网卡 DNS：配置可达第二口、配置不可达第二口（各含 Ping 对照）', ['通', true, '断', false], () => {
  return [1, 0].flatMap(connected => {
    const l = fresh(); l.loadTemplate('empty');
    const [c, s] = devices(l, 'client', 'server'); ip(c, 0, '10.1.0.10');
    ip(s, connected, '10.1.0.53'); ip(s, 1 - connected, '10.2.0.53'); c.dns = s.interfaces[1].ip;
    Object.assign(l.ensureServerServices(s).dns, { enabled: true, records: { 'web.lab': '10.1.0.53' } });
    wire(l, c, s, { bPort: s.interfaces[connected].name }); l.startSimulation();
    return [ping(l, c, s, { destIp: c.dns }), /Address: 10\.1\.0\.53/.test(terminal(l, c, 'nslookup web.lab'))];
  });
});
check('S04', '100% 丢包：Ping、末跳响应数、Tracert 总结果、DNS、HTTP、FTP', ['断', 0, 'Failed', false, false, false], l => {
  const { c, server, link, probe } = services(l);
  assert.deepEqual(probe(), [true, true, true]); link.loss = 100;
  const t = l.runTracert(c.id, server.id);
  return [ping(l, c, server), t.hops.at(-1).probes?.filter(p => p.ok).length || 0, t.result, ...probe()];
});
check('S05', 'FTP 数据口拒绝、撤销、控制口拒绝', [true, true, true], l => {
  const { r, run } = services(l), ftp = () => run('ftp web.lab');
  l.cli(r, 'sys', 'acl 3000', 'rule 1 deny tcp destination-port eq ftp-data');
  const data = /425 Can't open/.test(ftp()); l.cli(r, 'sys', 'acl 3000', 'undo rule 1');
  const restored = /test\.txt/.test(ftp()); l.cli(r, 'sys', 'acl 3000', 'rule 1 deny tcp destination-port eq ftp');
  return [data, restored, /unreachable/.test(ftp())];
});

check('C01', '两套 CLI 只读查询后的新增接口数（即时、JSON 重载）', [[0, 0], [0, 0]], l => {
  return [bottom, popup].map(send => {
    const r = l.addDevice('router', null, { running: true }), n = r.interfaces.length;
    send(l, r, 'dis int br', 'display interface GE0/0/42');
    return [r.interfaces.length - n, reload(l).getNode(r.id).interfaces.length - n];
  });
});
check('C02', 'STP mode/priority/edged-port：底部与弹窗分别保留的字段数', [3, 3], l => {
  return [bottom, popup].map(send => {
    const sw = l.addDevice('switch', null, { running: true });
    send(l, sw, 'sys', 'stp mode rstp', 'stp priority 4096', 'int g0/0/1', 'stp edged-port enable');
    return ['stp mode rstp', 'stp priority 4096', 'stp edged-port enable'].filter(x => l.buildConfig(sw).includes(x)).length;
  });
});
check('C03', '文本重读后的建模字段：PPP、VRRP、Eth-Trunk、端口安全、STP 边缘口', [true, true, true, true, true], l => {
  const [r, sw, r2, sw2] = devices(l, 'router', 'switch', 'router', 'switch');
  l.setNodePower(r, true); l.setNodePower(sw, true);
  popup(l, r, 'sys', 'int Serial0/0/0', 'link-protocol ppp', 'quit', 'int g0/0/0', 'ip add 192.0.2.1 24', 'vrrp vrid 1 virtual-ip 192.0.2.254');
  popup(l, sw, 'sys', 'int g0/0/1', 'eth-trunk 1', 'quit', 'int g0/0/2', 'port-security enable', 'stp edged-port enable');
  const fields = (ar, s) => [ar.interfaces[3].linkProtocol === 'ppp', ar.interfaces[0].vrrp?.virtualIp === '192.0.2.254',
    s.interfaces[0].ethTrunk === '1', !!s.interfaces[1].portSecurity, !!s.interfaces[1].stpEdged];
  assert.ok(fields(r, sw).every(Boolean));
  l.applyVrpConfig(r2, l.buildConfig(r)); l.applyVrpConfig(sw2, l.buildConfig(sw));
  return fields(r2, sw2); // 直接检查模型；回显 rawConfig 并不代表解析成功
});
check('C04', '静态模板：大写关键字配置重读与原文重读', ['通', '通'], l => {
  const [a, r, , b] = l.startLab('lab-static'), text = l.buildConfig(r);
  return [text.toUpperCase(), text].map(cfg => { l.applyVrpConfig(r, cfg); return ping(l, a, b); });
});
check('C05', '非法接口地址和缺下一跳路由均不应写入', ['', 0], l => {
  const r = l.addDevice('router', null, { running: true });
  l.cli(r, 'sys', 'int g0/0/0', 'ip address 10.0.0.333 33', 'quit', 'ip route-static 192.168.8.0 24');
  return [r.interfaces[0].ip, r.routes.length];
});
check('C06', '两台不同 PC 用组播、回环、普通单播地址通信', ['断', '断', '通'], l => {
  const { a, b } = chain(l, ['switch']);
  return ['224.10.0', '127.0.0', '192.0.2'].map(net => {
    ip(a, 0, `${net}.1`); ip(b, 0, `${net}.2`); return ping(l, a, b);
  });
});

// 已修复的旧缺口也保留为断言，避免修复以后悄悄退化回观察项。
check('K01', '模板：有 IP 设备数、健康提示、无线终端的直连邻居', [['wlan', 4, '未发现明显问题', 'AP_Office'], ['datacenter', 6, '未发现明显问题']], l => {
  return ['wlan', 'datacenter'].map(key => {
    const nodes = l.startLab(key), pc = nodes.find(n => n.name === 'Wireless_Client');
    return [key, nodes.filter(n => l.primaryIp(n)).length, l.topologyHealthItems()[0]?.title,
      ...(pc ? l.neighborNodes(pc.id).map(n => n.name) : [])];
  });
});
check('K02', '新建逻辑口：底部、弹窗是否创建成功', [['GE0/0/0.10', true, true], ['Vlanif33', true, true], ['Eth-Trunk 1', true, true]], l => {
  return [['router', 'GE0/0/0.10'], ['l3switch', 'Vlanif33'], ['switch', 'Eth-Trunk 1']].map(([type, name]) =>
    [name, ...[bottom, popup].map(send => {
      const n = l.addDevice(type, null, { running: true }); send(l, n, 'sys', `interface ${name}`);
      return !!l.findExistingInterface(n, name);
    })]);
});
check('K03', '单臂路由通讯后，交换机按真实 VLAN 学习 MAC，PC 获得网关 ARP', ['通', true, true, true], l => {
  const [a, b, sw] = l.startLab('lab-trunk-stick');
  const result = ping(l, a, b);
  const rows = l.macTable(sw), arp = terminal(l, a, 'arp -a').trim();
  return [result, rows.some(row => /VLAN 10/.test(row) && row.includes('PC_VLAN10')),
    rows.some(row => /VLAN 20/.test(row) && row.includes('AR_Stick')),
    rows.some(row => /VLAN 10/.test(row) && row.includes('AR_Stick')) && arp.includes('192.168.10.1') && arp.includes('AR_Stick')];
});
check('K04', 'OSPF 中间路由器未宣告匹配网段/区域：不建立邻接且不转发', ['断', true], l => {
  const [a, b, , r] = l.startLab('lab-ospf');
  l.parseConfig(r, 'interface GE0/0/0\n ip address 10.0.12.2 30\n#\ninterface GE0/0/1\n ip address 10.0.23.1 30\n#\n' +
    'ospf 1 router-id 1.1.1.2\n area 2\n network 192.168.88.0 0.0.0.255\n#');
  return [ping(l, a, b), /No peer found/.test(bottom(l, r, 'display ospf peer'))];
});
check('K05', '静态 preference 90、NAT 地址池 3、DHCP 服务端回显', [
  '192.0.2.0/24 Static Pre 90 via 10.0.0.2', 'nat address-group 3 203.0.113.10 203.0.113.15',
  'DHCP server : enabled\nGlobal address assignment : GE0/0/0\nPool LAN : network 192.168.1.0/24 gateway 192.168.1.1 dns none'
], l => {
  const [, r] = l.startLab('lab-static');
  l.cli(r, 'sys', 'ip route-static 192.0.2.0 24 10.0.0.2 preference 90', 'nat address-group 3 203.0.113.10 203.0.113.15',
    'dhcp enable', 'ip pool LAN', 'network 192.168.1.0 mask 255.255.255.0', 'gateway-list 192.168.1.1', 'quit',
    'int g0/0/0', 'dhcp select global');
  return [l.displayRoutingTableText(r).split('\n').find(x => x.includes('192.0.2.0/24')),
    l.buildConfig(r).split('\n').find(x => x.startsWith('nat ')), bottom(l, r, 'display dhcp')];
});

console.log(cloud ? '发布副本' : '本地版', stats);
if (stats.ERROR || (selected.size && selected.size !== Object.values(stats).reduce((a, b) => a + b, 0))) process.exitCode = 2;
else if (args.includes('--strict') && stats.DIFF) process.exitCode = 1;
