import vm from 'node:vm';

// 同一组探针可在冻结的旧版和两个候选入口运行。只读工作区，所有工程压缩包留在内存中。
export const cycles = [1, 2, 4, 8, 16];

export async function readDeviceZip(lab, node) {
  const plan = lab.buildEnspExportPlan({ nodes: [node], links: [] });
  const text = await lab.readZipEntryText(plan.deviceFiles[0].content, 'vrpcfg.cfg');
  lab.applyVrpConfig(node, text);
  return text;
}

export const mutations = {
  control: [],
  vlan: ['vlan batch 10', 'undo vlan 10'],
  acl: ['acl 3100', 'quit', 'undo acl 3100'],
  rip: ['rip 1', 'quit', 'undo rip 1'],
  route: ['ip route-static 192.168.22.0 24 10.0.0.1', 'undo ip route-static 192.168.22.0 24 10.0.0.1']
};

export async function measureConfigCycles(lab, kind, lineBreak = '\n', checkpoints = cycles) {
  lab.loadTemplate('empty');
  const node = lab.addDevice('switch', null, { running: true });
  const original = ['#', 'sysname SW', '#', '! keep', 'return'].join(lineBreak);
  lab.applyVrpConfig(node, original);
  lab.resetHistoryBaseline();
  const savedSize = () => JSON.stringify(node).length;
  const historySize = () => lab.state.history.reduce((sum, text) => sum + text.length, 0);
  const initial = savedSize(), initialHistory = historySize();
  lab.cli(node, 'sys');
  const samples = [];
  for (let i = 1; i <= checkpoints.at(-1); i++) {
    for (const command of mutations[kind]) {
      const result = lab.runCommand(command);
      if (!result.ok) throw Error(`${command}: ${result.error}`);
    }
    const text = await readDeviceZip(lab, node);
    if (checkpoints.includes(i)) samples.push({
      i, length: text.length, same: text === original, extraJson: savedSize() - initial,
      historyChars: historySize() - initialHistory, history: lab.state.history.length
    });
  }
  return samples;
}

export async function measureVlanReplay(lab, order = 'after', repetitions = 16, popup = false) {
  lab.loadTemplate('empty');
  const [a, b, sw] = ['router', 'router', 'switch'].map(type => lab.addDevice(type, null, { running: true }));
  for (const [i, router] of [a, b].entries()) {
    lab.addLink(router.id, sw.id, { aPort: 'GE0/0/0', bPort: `GE0/0/${i + 1}` });
    lab.cli(router, 'sys', 'int g0/0/0.10', 'dot1q termination vid 10', `ip address 192.168.1.${i + 1} 24`, 'arp broadcast enable');
  }
  const ports = 'interface GE0/0/1\n port link-type trunk\n#\ninterface GE0/0/2\n port link-type trunk\n#';
  const old = 'vlan batch 10\nundo vlan 10\n#';
  const block = order === 'before' ? [old, ports] : [ports, old];
  lab.applyVrpConfig(sw, ['#', 'sysname SW', '#', ...block, '! keep', 'return'].join('\n'));
  lab.startSimulation();
  lab.handleNodeClick(sw.id);
  const session = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: sw.id });
  const output = { textContent: '' };
  const run = command => popup ? lab.runVrpWindowCommand({ querySelector: () => output }, sw, session, command) : lab.runCommand(command);
  const works = () => lab.runPing(a.id, b.id).result === 'Success';
  const initial = works();
  let before = 0, after = 0, missing = 0;
  for (let i = 0; i < repetitions; i++) {
    for (const command of ['sys', 'vlan batch 10', 'int g0/0/1', 'port trunk allow-pass vlan 10', 'quit', 'int g0/0/2', 'port trunk allow-pass vlan 10']) {
      const result = run(command);
      if (!result.ok) throw Error(`${command}: ${result.error}`);
    }
    before += Number(works());
    const text = await readDeviceZip(lab, sw);
    if (!text.includes('! keep') || !sw.vlans.includes('10')) throw Error('丢失注释或 VLAN');
    missing += sw.interfaces.slice(0, 2).filter(port => !port.trunkAllow.includes('10')).length;
    after += Number(works());
  }
  return { initial, before, after, missing };
}

// 每层两个等价路由器，连接到下一层的两台。末层只需改路由、不必拔线即可阻断目的 LAN。
export function measureRouteSearch(lab, depth, outcome = 'no-route', faultMask = 0, relay = '') {
  const { L2, Routing } = lab.EnspLab.Engine;
  const nodes = [], links = [];
  function router(id) {
    const node = { id, name: id, type: 'router', interfaces: [], routes: [], running: true, protocols: {} };
    nodes.push(node);
    return node;
  }
  function port(node, ip, mask) {
    const name = `GE0/0/${node.interfaces.length}`;
    node.interfaces.push({ name, ip, mask, status: 'up' });
    return name;
  }
  function join(left, right, routed = true, lan = false) {
    const net = lan ? '198.51.100.' : `10.0.${links.length}.`;
    const mask = lan ? '24' : '30';
    links.push({ id: `l${links.length}`, a: left.id, b: right.id, aPort: port(left, net + '1', mask),
      bPort: port(right, net + '2', mask), status: 'up', cable: 'Auto' });
    if (routed && !lan) left.routes.push({ dest: '198.51.100.0', mask: '24', nextHop: net + '2' });
  }
  let last = [router('source')];
  for (let i = 0; i < depth; i++) {
    const next = [router('a' + i), router('b' + i)];
    for (const left of last) for (const right of next) join(left, right);
    last = next;
  }
  const gateway = router('gateway');
  for (const [index, left] of last.entries()) join(left, gateway, outcome === 'both' || (outcome === 'second' && index === 1));
  const dest = router('dest');
  dest.type = 'pc';
  dest.gateway = '198.51.100.1';
  join(gateway, dest, false, true);
  // 保持路由表、分支及 IP 不变，只给源的两条上联各串入一台透明转发设备。
  if (relay) for (const [i, link] of links.slice(0, 2).entries()) {
    const bridge = router(`bridge${i}`);
    bridge.type = relay === 'managed' ? 'l3switch' : relay;
    const ingress = port(bridge, '', ''), egress = port(bridge, '', '');
    if (relay === 'managed') bridge.interfaces.push({ name: 'Vlanif1', ip: `172.16.${i}.99`, mask: '24', status: 'up' });
    links.push({ ...link, id: `e${i}`, a: bridge.id, aPort: egress });
    link.b = bridge.id;
    link.bPort = ingress;
  }
  for (let i = 0; i < Math.min(6, links.length); i++) {
    if (faultMask & (1 << i)) links[i].status = 'down';
  }
  const context = L2.createContext({ nodes, links, running: true });
  const physical = Routing.findTrafficPath(context, 'source', 'dest').length;
  // 只计可重复的查找次数，不用受机器负载影响的毫秒值作断言。
  const original = context.linksOf;
  let lookups = 0;
  context.linksOf = (...args) => {
    if (++lookups > 200000) throw Error('查找次数超出合成压力样本的安全预算');
    return original(...args);
  };
  const path = Array.from(Routing.findPath(context, 'source', 'dest'));
  return { depth, nodes: nodes.length, links: links.length, physical, lookups, path };
}

export function measureReplays(lab, checkpoints = cycles) {
  lab.loadTemplate('lab-static');
  lab.clock.tick(3000);
  const [first, second, third] = lab.state.links.map(link => link.id);
  const active = () => Array.from(vm.runInContext('flashingLinks.keys()', lab)).sort();
  const start = lab.clock.activeTimeouts();
  const pending = () => lab.clock.activeTimeouts() - start;
  const counts = [];
  for (let i = 1; i <= checkpoints.at(-1); i++) {
    lab.flashLinks([first, second]);
    if (checkpoints.includes(i)) counts.push(pending());
  }
  lab.clock.tick(1000);
  lab.flashLinks([second, third]);
  lab.clock.tick(701);
  const recent = active();
  lab.clock.tick(1000);
  return { counts, recent, expected: [second, third], remaining: active(), pending: pending() };
}
