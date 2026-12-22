import { networkWindow } from './edges-r10.mjs';
import { copy, monitor, points, quiet } from './gates-r9.mjs';

const pre = reason => ({ verdict: 'PRE', rows: null, reason });
const outcome = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const port = 'interface GE0/0/2';
const trunk = 'port link-type trunk';
const hybrid = 'port link-type hybrid';
const allowed = 'port trunk allow-pass vlan ';
const tagged = 'port hybrid tagged vlan ';
const untagged = 'port hybrid untagged vlan ';
const mac = 'mac-vlan mac-address 5489-9801-0001';
const rip = ['rip 1', 'network 10.0.0.0', 'silent-interface GE0/0/2', 'version 2'];
const acl = ['acl 3100', 'rule 5 permit ip'];
const filter = 'traffic-filter inbound acl 3100';
const members = node => {
  const iface = node.interfaces[2];
  return [iface.trunkAllow, iface.hybridTagged, iface.hybridUntagged];
};
const bindings = node => [node.macVlans, node.macVlans[0]];
const ripLists = node => [node.rip.networks, node.rip.silentInterfaces];
const rules = node => [node.acls[3100]?.rules, node.acls[3100]?.rules[0]];

// 以已建好配置的两套会话重发，不让视图初始化、失败前置或一次真实配置混入计数。
export const cases = {
  '81-1': [['vlan batch 10 20'], '', 'vlan batch 20 10', node => [node.vlans]],
  '81-2': [[port, hybrid, tagged + '20'], port, hybrid, members],
  '81-2:trunk': [[port, trunk, allowed + '20'], port, trunk, members],
  '81-2:access': [[port, 'port link-type access'], port, 'undo port link-type', members],
  '81-3': [[port, trunk, allowed + '10 20'], port, allowed + '20', members],
  '81-3:trunkUndo': [[port, trunk, allowed + '10 20'], port, 'undo ' + allowed + '30', members],
  '81-3:tag': [[port, hybrid, tagged + '10 20'], port, tagged + '10', members],
  '81-3:untag': [[port, hybrid, untagged + '10 20'], port, untagged + '10', members],
  '81-3:hybridUndo': [[port, hybrid, tagged + '20'], port, 'undo port hybrid vlan 30', members],
  '81-4': [['vlan 10', mac], 'vlan 10', 'undo mac-vlan mac-address 5489-9801-0002', bindings],
  '81-4:all': [['vlan 10', mac, 'quit', 'vlan 20'], 'vlan 20', 'undo mac-vlan mac-address all', bindings],
  '81-5': [['vlan 10'], '', 'vlan 10', node => [node.vlans]],
  '81-5:batch': [['vlan 10'], '', 'vlan batch 10', node => [node.vlans]],
  '82-1': [rip, 'rip 1', rip[1], ripLists],
  '82-1:silent': [rip, 'rip 1', rip[2], ripLists],
  '82-1:version': [rip, 'rip 1', rip[3], ripLists],
  '82-1:summary': [rip, 'rip 1', 'summary', ripLists],
  '82-1:undo': [rip, 'rip 1', 'undo network 172.16.0.0', ripLists],
  '82-1:undoSilent': [rip, 'rip 1', 'undo silent-interface GE0/0/0', ripLists],
  '82-2': [acl, '', 'acl 3100', rules],
  '82-2:filter': [[...acl, 'quit', port, filter], port, filter, rules],
  '82-2:undo': [acl, 'acl 3100', 'undo rule 15', rules]
};

export function prepare(lab, key) {
  const [commands, view, repeat, objects] = cases[key];
  const [left, initial, , right] = lab.startLab('lab-static');
  lab.cli(initial, 'system-view', ...commands);
  if (key.startsWith('81-5')) {
    initial.vlans = [10];
    lab.hydrate(copy(lab.serialize()));
  }
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 200, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.getNode(initial.id);
  const ping = () => node.running && lab.endpointReachabilityStatus(left.id, right.id, { countAcl: false }).ok;
  if (!ping() || !objects(node).every(Boolean)) return null;
  if (key === '81-1' && !['10', '20'].every(id => node.vlans.includes(id))) return null;
  if (key.startsWith('81-5') && (node.vlans.length !== 1 || node.vlans[0] !== 10)) return null;
  if (objects === members && commands[1] !== 'port link-type access') {
    if (node.interfaces[2].linkType !== commands[1].split(' ').at(-1) ||
        !members(node).some(list => list.includes('20'))) return null;
  }
  if (objects === ripLists && (!node.rip.networks.includes('10.0.0.0') ||
      !node.rip.silentInterfaces.includes('GE0/0/2') || String(node.rip.version) !== '2')) return null;
  if (objects === rules) {
    if (key.endsWith(':filter') && node.interfaces[2].trafficFilters?.inbound !== '3100') return null;
    rules(node)[1].matches = 7;
  }
  lab.handleNodeClick(node.id);
  const ui = networkWindow(lab, node);
  function run(command, popup) {
    if (!popup) return lab.runCommand(command)?.ok !== false;
    const before = ui.output.textContent.length;
    ui.submit(command);
    const text = ui.output.textContent.slice(before);
    return /Enter system view|executed successfully/i.test(text) && !/Error:/i.test(text);
  }
  for (const popup of [true, false]) if (!run('system-view', popup) || (view && !run(view, popup))) return null;
  return { node, ping, run, repeat, objects };
}

function repeatCommand(lab, key) {
  const ready = prepare(lab, key);
  if (!ready) return pre('初始配置、静态路由或会话前置不满足');
  const { node, ping, run, repeat, objects } = ready;
  const redo = lab.state.redoHistory[0], text = lab.buildConfig(node);
  const original = objects(node);
  let previous = original;
  let replaced = 0, errors = 0, changed = 0, reached = 0, lostHits = 0;
  const rows = monitor(lab, i => {
    errors += Number(!run(repeat, i % 2 === 0));
    const now = objects(node);
    replaced += Number(now.some((value, j) => value !== previous[j]));
    previous = now;
    changed += Number(lab.buildConfig(node) !== text);
    reached += Number(ping());
    if (objects === rules && rules(node)[1]?.matches !== 7) lostHits++;
  }, () => ({
    replaced, errors, changed, reached, lostHits,
    vlanCount: node.vlans.length,
    retained: objects(node).every((value, j) => value === original[j]),
    redoKept: redo ? lab.state.redoHistory[0] === redo : null
  }));
  return outcome(rows, (row, n) => !row.replaced && !row.errors && !row.changed && !row.lostHits &&
    row.retained && row.redoKept !== false && row.reached === n && (!key.startsWith('81-5') || row.vlanCount === 1) &&
    Object.entries(quiet).every(([k, v]) => row[k] == null || row[k] === v));
}

const fields = {
  '83-1': ['dns-list', 'dns', '192.168.55.53', '192.168.55.54'],
  '83-1:gateway': ['gateway-list', 'gateway', '192.168.55.1', '192.168.55.2'],
  '83-1:network': ['network', 'network', '192.168.55.0', '192.168.56.0']
};

export async function poolReplay(lab, key, newline = '\n') {
  const [, router] = lab.startLab('lab-static');
  const spaced = key.startsWith('83-2');
  const bare = key === '83-3';
  const [command, field, initial, updated] = fields[key] || fields['83-1'];
  const line = value => command + ' ' + value + (field === 'network' ? ' mask 24' : '');
  const original = ['ip pool Lab', ' ' + line(field === 'network' ? '10.0.0.0' : '10.0.0.1'), '#', 'ip pool lab', ' dns-list 10.0.0.2', '#',
    'IP POOL Lab', ' ' + line(initial), '! keep', '#', 'return'];
  if (spaced) original[6] = key.endsWith(':tab') ? 'ip\t\tpool Lab' : 'ip   pool Lab';
  if (bare) original.splice(6, 2, 'ip pool Lab', ' ' + line(initial), 'ip pool', ' ' + line('10.0.0.3'));
  const pool = () => router.dhcpPools.find(item => item.name === 'Lab');
  lab.applyVrpConfig(router, original.join(newline));
  if (!pool()) return pre('无法读取对照池');
  if (!spaced && !bare) {
    if (pool()[field] !== initial) return pre('末段配置未生效');
    lab.cli(router, 'system-view', 'ip pool Lab', line(updated));
    if (pool()[field] !== updated) return pre('真实编辑未生效');
  }
  const expected = spaced || bare ? initial : updated;
  const baseline = lab.buildConfig(router), rows = [];
  let restored = 0, wrongPools = 0, drift = 0;
  for (let i = 1; i <= points.at(-1); i++) {
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: lab.buildConfig(router) }]);
    lab.applyVrpConfig(router, await lab.readZipEntryText(zip, 'vrpcfg.cfg'));
    restored += Number(pool()?.[field] === expected);
    wrongPools += Number(router.dhcpPools.length !== 2 || router.dhcpPools.find(item => item.name === 'lab')?.dns !== '10.0.0.2');
    const text = lab.buildConfig(router);
    drift += Number(text !== baseline || !text.includes('! keep'));
    if (points.includes(i)) rows.push({ restored, wrongPools, drift });
  }
  return outcome(rows, (row, n) => row.restored === n && !row.wrongPools && !row.drift);
}

// 旧版重发时会顺便把 010 改写成 10。单独记录重发前的放行状态，避免用事后的成功掩盖旧输入问题。
function legacyMembership(lab, field, prefix) {
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  const iface = sw.interfaces[0], command = prefix + '10';
  lab.cli(sw, 'sys', 'interface ' + iface.name, field === 'trunkAllow' ? trunk : hybrid, command);
  if (!lab.listAllowsVlan(iface[field], '10')) return pre('标准 VLAN 10 配置未放行');
  iface[field] = field === 'hybridTagged' ? ['010'] : ['1', '010'];
  lab.hydrate(copy(lab.serialize()));
  lab.addAnnotationAt({ x: 200, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
  const target = lab.getNode(sw.id), current = target.interfaces[0], original = current[field];
  if (!target.running || !lab.state.running) return pre('重发前设备未启动');
  if (!original.includes('010')) return pre('加载时已提前改写前导零');
  const redo = lab.state.redoHistory[0];
  lab.handleNodeClick(target.id);
  lab.cli(target, 'sys', 'interface ' + iface.name);
  const passes = () => {
    const frame = lab.switchEgressFrame(current, '10');
    return lab.listAllowsVlan(current[field], '10') && frame?.vlan === '10' && frame.tagged === (field !== 'hybridUntagged');
  };
  const before = passes();
  let admitted = 0, accepted = 0;
  const rows = monitor(lab, () => {
    accepted += Number(lab.runCommand(command)?.ok !== false);
    admitted += Number(passes());
  }, () => ({ before, admitted, accepted, retained: current[field] === original, redoKept: !!redo && lab.state.redoHistory[0] === redo }));
  return outcome(rows, (row, n) => row.admitted === n && row.accepted === n);
}

export const displayCases = [
  ['display ipv6 routing-table', 'display ip routing-table', 'dis ip route', 'display routing-table'],
  ['display bogus arp', 'display arp', 'dis arp'],
  ['display bogus mac-address', 'display mac-address', 'dis mac-address'],
  ['display bogus traffic-filter', 'display traffic-filter applied-record', 'dis traffic-filter applied-record', 'display traffic-filter'],
  ['display bogus dhcp', 'display dhcp', 'dis dhcp'],
  ['display bogus vlan', 'display vlan', 'dis vlan', 'display port vlan', 'dis port vlan'],
  ['display mac-vlanx', 'display mac-vlan', 'dis mac-vlan'],
  ['display ospfxyz', 'display ospf', 'dis ospf']
];

function displayQueries(lab) {
  const [, router] = lab.startLab('lab-static');
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 200, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.getNode(router.id), redo = lab.state.redoHistory[0];
  lab.handleNodeClick(node.id);
  const ui = networkWindow(lab, node);
  const send = command => {
    const before = ui.output.textContent.length;
    ui.submit(command);
    return ui.output.textContent.slice(before).split('\n').slice(1).join('\n').trim();
  };
  const unknown = send('display bogus');
  const reference = displayCases.map(([, valid]) => send(valid));
  if (!/Unrecognized display command/i.test(unknown) || !reference[0].includes('192.168.1.0/24') ||
      reference.some(text => !text || text === unknown)) return pre('查询对照或合法表输出不完整');
  const wrong = displayCases.map(() => 0);
  let valid = 0;
  const rows = monitor(lab, () => {
    for (const [index, [invalid]] of displayCases.entries()) wrong[index] += Number(send(invalid) !== unknown);
    valid += Number(send('display routing-table') === reference[0]);
  }, () => ({ wrong, valid, redoKept: redo ? lab.state.redoHistory[0] === redo : null }));
  return outcome(rows, (row, n) => row.wrong.every(value => value === 0) && row.valid === n && row.redoKept !== false &&
    Object.entries(quiet).every(([k, v]) => row[k] == null || row[k] === v));
}

export const probes = {
  ...Object.fromEntries(Object.keys(cases).map(key => [key, lab => repeatCommand(lab, key)])),
  '82-3': displayQueries,
  '81-3:legacy': lab => legacyMembership(lab, 'trunkAllow', allowed),
  '81-3:legacyTag': lab => legacyMembership(lab, 'hybridTagged', tagged),
  '81-3:legacyUntag': lab => legacyMembership(lab, 'hybridUntagged', untagged),
  ...Object.fromEntries([...Object.keys(fields), '83-2', '83-2:tab', '83-3'].map(key => [key, lab => poolReplay(lab, key)]))
};
