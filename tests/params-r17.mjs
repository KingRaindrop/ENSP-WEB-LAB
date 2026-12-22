import { networkWindow } from './edges-r10.mjs';
import { copy, monitor, points, quiet } from './gates-r9.mjs';

const pre = reason => ({ verdict: 'PRE', rows: null, reason });
const outcome = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const unchanged = row => Object.entries(quiet).every(([key, value]) => row[key] == null || row[key] === value);
const port = 'interface GE0/0/2';
const sub = port + '.10';
const route = 'ip route-static 192.0.3.0 24 192.0.2.3';

export const invalid = {
  '96-1': ['interface GE0/0/2.1 0', 'system'],
  '96-1:port': ['interface GE0/0/ 2', 'system'],
  '96-1:type': ['interface G E0/0/2', 'system'],
  '96-1:vlan': ['port default vlan 4095', port],
  '96-1:ip': ['ip address 192.0.2.255 24', port],
  '96-1:mask': ['ip address 192.0.2.2 255.0.255.0', port],
  '97-3': ['undo network 10.1.2.3', 'rip 1'],
  '97-3:class': ['undo network 127.0.0.0', 'rip 1'],
  '97-3:iface': ['undo silent-interface Ghost0', 'rip 1'],
  '97-3:route': [route + ' preference 256', 'system'],
  '97-3:area': ['area 4294967296', 'ospf 1']
};

export function sessions(lab, key) {
  const [command, view] = invalid[key];
  const [, left] = lab.startLab('lab-static');
  lab.cli(left, 'system-view', sub, 'quit', 'rip 1', 'network 10.0.0.0', 'silent-interface GE0/0/2', 'quit', 'ospf 1');
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 200, y: 180 });
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.getNode(left.id);
  if (!node.running || !node.interfaces.some(item => item.name === 'GE0/0/2.10') ||
      !node.rip.networks.includes('10.0.0.0') || !node.rip.silentInterfaces.includes('GE0/0/2')) return null;
  lab.handleNodeClick(node.id);
  const ui = networkWindow(lab, node);
  const run = (text, popup) => {
    if (!popup) return lab.runCommand(text)?.ok !== false;
    const start = ui.output.textContent.length;
    ui.submit(text);
    const output = ui.output.textContent.slice(start);
    return /Enter system view|executed successfully/i.test(output) && !/Error:/i.test(output);
  };
  for (const popup of [false, true]) {
    if (!run('system-view', popup) || (view !== 'system' && !run(view, popup))) return null;
  }
  return { command, node, run };
}

function reject(lab, key) {
  const ready = sessions(lab, key);
  if (!ready) return pre('子接口、RIP 或两套会话前置失败');
  const { command, node, run } = ready;
  const redo = lab.state.redoHistory[0], baseline = lab.buildConfig(node), lists = [node.rip.networks, node.rip.silentInterfaces];
  let accepted = 0, changed = 0;
  const rows = monitor(lab, () => {
    accepted += Number(run(command, true));
    changed += Number(!node.running || lab.buildConfig(node) !== baseline);
  }, () => ({ accepted, changed, redoKept: redo ? lab.state.redoHistory[0] === redo : null,
    sameLists: node.rip.networks === lists[0] && node.rip.silentInterfaces === lists[1] }));
  return outcome(rows, row => !row.accepted && !row.changed && row.redoKept !== false && unchanged(row));
}

export function withMask(lab, target, mask) {
  const [left, router, , right] = lab.startLab('lab-static');
  const data = copy(lab.serialize());
  const candidate = data.nodes.find(node => node.id === router.id);
  if (target === 'route') candidate.routes = [{ dest: '0.0.0.0', mask, nextHop: '10.0.0.2' }];
  else Object.assign(candidate.interfaces[2], { ip: '192.0.2.5', mask });
  lab.hydrate(data);
  lab.startSimulation();
  const node = lab.getNode(router.id);
  const ping = () => lab.endpointReachabilityStatus(left.id, right.id, { countAcl: false }).ok;
  return { node, ping };
}

function prefix(lab, target, mask) {
  const { node, ping } = withMask(lab, target, mask);
  if (!node.running || (target === 'route' && node.routes[0]?.dest !== '0.0.0.0')) return pre('v2 数据未能恢复');
  let reached = 0, missing = 0;
  const rows = monitor(lab, () => {
    reached += Number(ping());
    const expected = target === 'route' ? 'ip route-static 0.0.0.0 0 10.0.0.2' : 'ip address 192.0.2.5 0';
    missing += Number(!lab.buildConfig(node).includes(expected));
  }, () => ({ reached, missing }));
  return outcome(rows, (row, n) => row.reached === n && !row.missing && unchanged(row));
}

const rip = ['rip 1', ' network 10.0.0.0'];
const ospf = ['ospf 1', ' area 1', ' network 10.0.0.0 0.0.0.255'];
export const sources = {
  '96-1:text': [port, ' description keep', 'interface GE0/0/ 2', ' shutdown'],
  '97-2': [...rip, 'rip 65536', ' network 172.16.0.0'],
  '97-2:zero': [...rip, 'rip 0', ' network 172.16.0.0'],
  '97-2:extra': [...rip, 'rip 2 extra', ' network 172.16.0.0'],
  '98-1': [port, ' ip address 192.0.2.2 24', route, ' shutdown'],
  '98-1:undo': [port, ' ip address 192.0.2.2 24', 'undo ' + route, ' shutdown'],
  '98-1:separator': [port, ' ip address 192.0.2.2 24', '#', route, ' shutdown'],
  '98-2': [...ospf, ' network 10.1.1.0 0.0.0.256'],
  '98-2:extra': [...ospf, ' network 10.1.1.0 0 extra'],
  '98-2:area': [...ospf, ' area 4294967296', ' network 192.168.3.0 0']
};

export async function replay(lab, key, newline = '\n') {
  const [, router] = lab.startLab('lab-static');
  const source = sources[key];
  const group = key.split(':')[0];
  lab.applyVrpConfig(router, [...source, '! untouched', '#', 'return'].join(newline));
  const edit = (...commands) => lab.cli(router, 'system-view', ...commands);
  const hasRoute = () => router.routes.some(item => item.dest === '192.0.3.0');
  const portDown = () => router.interfaces[2].status === 'down';
  const badRip = () => router.rip.networks.includes('172.16.0.0');
  let expected, correct;
  if (group === '97-2') {
    if (!router.rip.networks.includes('10.0.0.0')) return pre('无已生效的 RIP 网络');
    expected = !badRip();
    edit('rip 1', 'network 192.0.2.0');
    correct = () => !badRip() && router.rip.networks.includes('192.0.2.0') && router.rip.networks.includes('10.0.0.0');
  } else if (group === '98-2') {
    if (router.ospf.networks.length !== 1 || router.ospf.networks[0].area !== '1') return pre('无效扩展已经破坏输入值');
    expected = true;
    edit('ospf 1', 'area 2', 'network 10.2.0.0 0');
    correct = () => router.ospf.networks.length === 2 && router.ospf.networks[1].area === '2';
  } else if (group === '98-1') {
    if (router.interfaces[2].ip !== '192.0.2.2' || hasRoute() !== !key.endsWith(':undo')) return pre('接口地址或静态路由前置失败');
    expected = !portDown();
    edit(key.endsWith(':undo') ? route : 'undo ' + route);
    correct = () => !portDown() && hasRoute() === key.endsWith(':undo');
  } else {
    expected = !portDown();
    edit(port, 'description edited');
    correct = () => !portDown() && router.interfaces[2].desc === 'edited';
  }
  const baseline = lab.buildConfig(router), rows = [];
  let wrong = 0, lost = 0, drift = 0;
  for (let i = 1; i <= points.at(-1); i++) {
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: lab.buildConfig(router) }]);
    lab.applyVrpConfig(router, await lab.readZipEntryText(zip, 'vrpcfg.cfg'));
    const text = lab.buildConfig(router);
    wrong += Number(!correct());
    lost += Number(!text.includes('! untouched') || (group === '98-2' && !source.slice(3).every(line => text.split(/\r?\n/).includes(line))));
    drift += Number(text !== baseline);
    if (points.includes(i)) rows.push({ expected, wrong, lost, drift });
  }
  return outcome(rows, row => row.expected && !row.wrong && !row.lost && !row.drift);
}

const cases = round => Object.fromEntries([...Object.keys(invalid), ...Object.keys(sources)]
  .filter(key => key.startsWith(round)).map(key => [key, lab => invalid[key] ? reject(lab, key) : replay(lab, key)]));
export const probes = {
  ...cases('96'),
  '96-2': lab => prefix(lab, 'interface', 0),
  '96-2:text': lab => prefix(lab, 'interface', '0'),
  '97-1': lab => prefix(lab, 'route', 0),
  '97-1:text': lab => prefix(lab, 'route', '0'),
  ...Object.fromEntries(Object.keys(sources).filter(key => key.startsWith('97')).map(key => [key, lab => replay(lab, key)])),
  ...Object.fromEntries(Object.keys(invalid).filter(key => key.startsWith('97')).map(key => [key, lab => reject(lab, key)])),
  ...cases('98')
};
