import { networkWindow } from './edges-r10.mjs';
import { copy, monitor, points, quiet } from './gates-r9.mjs';

const pre = reason => ({ verdict: 'PRE', rows: null, reason });
const outcome = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const port = 'GE0/0/2', sub = port + '.10';
export const commands = {
  ip: [port, 'ip address 192.0.2.1 24', 'undo ip address', p => p.ip, '192.0.2.1', ''],
  dhcp: [port, 'dhcp select global', 'undo dhcp select global', p => p.dhcpSelect, 'global', ''],
  ospf: [port, 'ospf enable 1 area 1', 'undo ospf enable', p => p.ospf?.area || '', '1', ''],
  cost: [port, 'ospf cost 23', 'undo ospf cost', p => Number(p.ospfCost || 0), 23, 0],
  vlan: [port, 'port default vlan 10', 'undo port default vlan', p => String(p.vlan || '1'), '10', '1'],
  dot1q: [sub, 'dot1q termination vid 10', 'undo dot1q termination vid', p => p.dot1q, '10', ''],
  arp: [sub, 'arp broadcast enable', 'undo arp broadcast enable', p => p.arpBroadcast, true, false]
};

// 第一次退出接口配置后，检查导出回读而非只看终端的成功提示。
export const rawCases = {
  '86-1': ['cost', 'ospf cost 24 extra'],
  '86-1:bareCost': ['cost', 'ospf cost'],
  '86-1:costRange': ['cost', 'ospf cost 65536'],
  '86-1:ospf': ['ospf', 'ospf enable 2 area 2 extra'],
  '86-1:bareOspf': ['ospf', 'ospf enable'],
  '86-1:dhcp': ['dhcp', 'dhcp select interface'],
  '86-1:ip': ['ip', 'ip address 192.0.2.1'],
  '86-1:ipRange': ['ip', 'ip address 192.0.2.255 24'],
  '86-2': ['dhcp', 'mtu 1400'],
  '86-2:explicit': ['dhcp', 'mtu 1400'],
  '86-2:other': ['dhcp', 'mtu 1400'],
  '87-2': ['dot1q', 'dot1q termination vid 20 extra'],
  '87-2:bare': ['dot1q', 'dot1q termination vid'],
  '87-2:range': ['dot1q', 'dot1q termination vid 4095'],
  '87-2:undo': ['dot1q', 'undo dot1q termination vid 50'],
  '87-2:arp': ['arp', 'arp broadcast enable extra'],
  '87-2:vlan': ['vlan', 'port default vlan 100 extra']
};

export async function replay(lab, key, newline = '\n') {
  const [field, keep] = rawCases[key];
  const [name, set, undo, read, enabled, disabled] = commands[field];
  const [, router] = lab.startLab('lab-static');
  const extra = key === '86-2:other' ? ['interface GE0/0/1', ' dhcp select global', '#'] : [];
  const explicit = field === 'dhcp' && key !== '86-2' && key !== '86-2:other';
  const text = [...(explicit ? ['dhcp enable', '#'] : []), ...extra,
    'interface ' + name, ' ' + set, ' ' + keep, '! untouched', '#', 'return'].join(newline);
  const iface = () => router.interfaces.find(p => p.name === name);
  lab.applyVrpConfig(router, text);
  if (!iface() || read(iface()) !== enabled || (field === 'dhcp' && !router.dhcpEnabled)) return pre('原文未能建立目标字段');
  lab.cli(router, 'system-view', 'interface ' + name, undo);
  if (read(iface()) !== disabled || (field === 'dhcp' && !router.dhcpEnabled)) return pre('未完成接口撤销或设备开关已改变');
  let missing = 0, revived = 0, lostGlobal = 0, drift = 0;
  const baseline = lab.buildConfig(router), rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: lab.buildConfig(router) }]);
    lab.applyVrpConfig(router, await lab.readZipEntryText(zip, 'vrpcfg.cfg'));
    const after = lab.buildConfig(router);
    missing += Number(!after.split(/\r?\n/).includes(' ' + keep) || !after.includes('! untouched'));
    revived += Number(!iface() || read(iface()) !== disabled);
    lostGlobal += Number(field === 'dhcp' && (!router.dhcpEnabled ||
      (key === '86-2:other' && router.interfaces[1].dhcpSelect !== 'global')));
    drift += Number(after !== baseline);
    if (points.includes(i)) rows.push({ missing, revived, lostGlobal, drift });
  }
  return outcome(rows, row => !row.missing && !row.revived && !row.lostGlobal && !row.drift);
}

export function prepare(lab, field, configured = false, implicit = false) {
  const [name, set, undo, read, enabled, disabled] = commands[field];
  const [, left] = lab.startLab('lab-static');
  const kind = typeof implicit === 'string' ? implicit : '';
  if (kind) {
    lab.cli(left, 'sys', 'interface ' + name, 'port link-type ' + kind);
    const data = copy(lab.serialize());
    data.nodes.find(node => node.id === left.id).interfaces[2].pvid = '';
    lab.hydrate(data);
    lab.startSimulation();
    lab.cli(lab.getNode(left.id), 'system-view', 'sysname BeforeUndo');
  } else if (implicit) {
    lab.applyVrpConfig(left, ['interface ' + name, ' description retained', '#', 'return'].join('\n'));
    lab.cli(left, 'system-view', 'sysname BeforeUndo');
  } else {
    lab.cli(left, 'system-view', 'interface ' + name, ...(configured ? [set] : []));
  }
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 250, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.getNode(left.id);
  const iface = node.interfaces.find(item => item.name === name);
  if (!node.running || !iface || read(iface) !== (configured ? enabled : disabled) || (implicit === true && iface.vlan !== '')) return null;
  if (kind && (iface.linkType !== kind || iface.pvid !== '')) return null;
  lab.handleNodeClick(node.id);
  const ui = networkWindow(lab, node);
  function run(command, popup) {
    if (!popup) return lab.runCommand(command)?.ok !== false;
    const before = ui.output.textContent.length;
    ui.submit(command);
    const text = ui.output.textContent.slice(before);
    return /Enter system view|executed successfully/i.test(text) && !/Error:/i.test(text);
  }
  for (const popup of [true, false]) {
    if (!run('system-view', popup) || !run('interface ' + name, popup)) return null;
  }
  if (kind) {
    const command = 'port ' + kind + ' pvid vlan';
    return { node, iface, run, set: command + ' 10', undo: 'undo ' + command, read: p => p.pvid || '1', disabled, enabled };
  }
  return { node, iface, run, set, undo, read, disabled, enabled };
}

export function repeatUndo(lab, ready) {
  const { node, iface, run, undo, read, disabled } = ready;
  const redo = lab.state.redoHistory[0], original = lab.buildConfig(node), rawValue = JSON.stringify(iface);
  const siblings = [...node.interfaces], members = [iface.trunkAllow, iface.hybridTagged, iface.hybridUntagged];
  let errors = 0, changed = 0, replaced = 0;
  return monitor(lab, i => {
    errors += Number(!run(undo, i % 2 === 0));
    changed += Number(!node.running || read(iface) !== disabled || JSON.stringify(iface) !== rawValue || lab.buildConfig(node) !== original);
    replaced += Number(siblings.some((port, index) => port !== node.interfaces[index]) ||
      members.some((list, index) => list !== [iface.trunkAllow, iface.hybridTagged, iface.hybridUntagged][index]));
  }, () => ({ errors, changed, replaced, redoKept: redo ? lab.state.redoHistory[0] === redo : null }));
}

function noOp(lab, field, implicit = false) {
  const ready = prepare(lab, field, false, implicit);
  if (!ready) return pre('空接口、双终端或运行状态未就绪');
  const rows = repeatUndo(lab, ready);
  return outcome(rows, row => !row.errors && !row.changed && !row.replaced && row.redoKept !== false &&
    Object.entries(quiet).every(([k, v]) => row[k] == null || row[k] === v));
}

const rawProbes = round => Object.fromEntries(Object.keys(rawCases).filter(key => key.startsWith(round)).map(key => [key, lab => replay(lab, key)]));
export const probes = {
  ...rawProbes('86'),
  '86-1:emptyIp': lab => noOp(lab, 'ip'),
  '86-1:emptyOspf': lab => noOp(lab, 'ospf'),
  '86-1:emptyCost': lab => noOp(lab, 'cost'),
  '86-2:emptyDhcp': lab => noOp(lab, 'dhcp'),
  '87-1': lab => noOp(lab, 'vlan', true),
  '87-1:default': lab => noOp(lab, 'vlan'),
  '87-1:trunk': lab => noOp(lab, 'vlan', 'trunk'),
  '87-1:hybrid': lab => noOp(lab, 'vlan', 'hybrid'),
  ...rawProbes('87'),
  '87-2:emptyArp': lab => noOp(lab, 'arp'),
  '87-2:emptyDot1q': lab => noOp(lab, 'dot1q')
};
