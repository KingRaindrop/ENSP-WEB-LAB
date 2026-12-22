import { copy, monitor, points, quiet } from './gates-r9.mjs';
import { terminals } from './display-r16.mjs';

const blocked = reason => ({ verdict: 'PRE', reason, rows: null });
const outcome = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
export const pool = 'nat address-group 0 192.0.2.1 192.0.2.9';
export const binding = 'nat outbound 3000 address-group 0';
export const initial = 'rule deny tcp source 192.0.1.0 0.255.0.255 destination-port eq www';
export const equivalent = 'rule 5 deny tcp source 192.168.1.23 0.255.0.255 dest 0.0.0.0 255.255.255.255 dest-port eq 80';

function track(lab, node, step) {
  const redo = lab.state.redoHistory[0], text = lab.buildConfig(node), totals = {};
  const rows = monitor(lab, i => {
    for (const [key, ok] of Object.entries(step(i))) totals[key] = (totals[key] ?? 0) + Number(ok);
  }, () => ({ ...totals, running: node.running && lab.getNode(node.id) === node,
    sameText: lab.buildConfig(node) === text, redoKept: redo ? lab.state.redoHistory[0] === redo : null }));
  return outcome(rows, (row, n) => Object.entries(quiet).every(([key, value]) => row[key] == null || row[key] === value)
    && row.running && row.sameText && row.redoKept !== false && Object.keys(totals).every(key => row[key] === n));
}

function ready(lab, id, ...commands) {
  lab.addAnnotationAt({ x: 90, y: 90 });
  lab.undoTopology();
  lab.startSimulation();
  const node = lab.getNode(id);
  lab.handleNodeClick(id);
  const { popup, bottom } = terminals(lab, node);
  for (const command of ['system-view', ...commands]) {
    bottom(command);
    popup(command);
  }
  return { node, popup, bottom };
}

export function aclCase(lab) {
  const [src, router, , dest] = lab.startLab('lab-static');
  lab.cli(router, 'sys', 'acl 3300', initial, 'quit', 'int g0/0/0', 'traffic-filter inbound acl 3300');
  const terminals = ready(lab, router.id, 'acl 3300');
  const run = port => lab.endpointReachabilityStatus(src.id, dest.id,
    { protocol: 'tcp', destinationPort: port, countAcl: false }).ok;
  return { ...terminals, run };
}

function resend(lab, invalid = false) {
  const { node, popup, bottom, run } = aclCase(lab);
  const original = node.acls[3300]?.rules[0];
  if (original?.seq !== 5 || run(80) || !run(81)) return blocked('隐式序号 5 或 TCP 端口过滤未建立');
  original.matches = 7;
  const rejected = text => /Error:/i.test(text);
  return track(lab, node, i => {
    const change = invalid ? 'rule 5 permit icmp icmp-type 256' : equivalent;
    const alternate = invalid ? 'rule 5 permit icmp icmp-type source' : initial.replace('rule ', 'rule 5 ');
    const text = i % 2 ? popup(change) : bottom(alternate).text;
    const rule = node.acls[3300].rules[0];
    return { response: rejected(text) === invalid, retained: rule === original, hits: rule.matches === 7,
      filtered: !run(80) && run(81) };
  });
}

function portZero(lab, direction, field) {
  const [src, router, , dest] = lab.startLab('lab-static');
  lab.cli(router, 'sys', 'acl 3300', 'rule 5 deny tcp ' + field + '-port eq 0',
    'quit', 'int g0/0/0', 'traffic-filter ' + direction + ' acl 3300');
  const { node } = ready(lab, router.id);
  const run = value => lab.endpointReachabilityStatus(src.id, dest.id, {
    protocol: 'tcp', countAcl: false,
    ...(direction === 'outbound' && field === 'destination'
      ? { sourcePort: value, destinationPort: 80 } : { sourcePort: 2000, destinationPort: value })
  }).ok;
  if (run('0') || !run(1)) return blocked('无法建立文本端口 0 的拒绝对照或正常端口已被拒绝');
  return track(lab, node, () => ({ numeric: !run(0), text: !run('0'), other: run(1) }));
}

function partialRule(lab, legacy = false) {
  const [src, router, , dest] = lab.startLab('lab-static');
  lab.cli(router, 'sys', 'acl 3300', 'rule 10 deny tcp destination-port eq 443',
    'quit', 'int g0/0/0', 'traffic-filter inbound acl 3300');
  const saved = copy(lab.serialize()), record = saved.nodes.find(n => n.id === router.id);
  const raw = legacy ? 'rule 5 deny icmp icmp-type 256' : 'rule 5 deny tcp destination-port eq 65536';
  record.acls[3300].rules.unshift({ seq: 5, action: 'deny', raw });
  lab.hydrate(saved);
  const { node } = ready(lab, router.id);
  const run = port => lab.endpointReachabilityStatus(src.id, dest.id, {
    protocol: 'tcp', countAcl: false, destinationPort: port
  }).ok;
  if (!node.acls[3300]?.rules.some(rule => rule.seq === 10) || run(443)) return blocked('合法拒绝规则或入口绑定未恢复');
  return track(lab, node, () => ({ http: run(80), https: !run(443) }));
}

export function natCase(lab, mode) {
  const [, router] = lab.startLab('lab-static');
  lab.cli(router, 'sys', 'acl 3000', 'rule 5 permit ip', 'acl 3100', 'rule 5 deny ip', 'quit', pool,
    'int g0/0/1', binding, 'nat outbound 3100');
  const saved = copy(lab.serialize()), record = saved.nodes.find(n => n.id === router.id);
  if (mode === 'pool') record.natAddressGroups[0].id = 0;
  else Object.assign(record.interfaces[1].natOutbound[0], { acl: 3000, group: 0 });
  lab.hydrate(saved);
  return ready(lab, router.id, ...(mode === 'binding' ? ['int g0/0/1'] : []));
}

function natIds(lab, mode) {
  const { node, bottom, popup } = natCase(lab, mode);
  const groups = node.natAddressGroups, bindings = node.interfaces[1].natOutbound;
  const group = groups[0], first = bindings[0], second = bindings[1];
  if (groups.length !== 1 || bindings.length !== 2 || String(first?.group) !== '0'
      || String(group.id) !== '0' || second.acl !== '3100') return blocked('v2 地址池和两份绑定没有恢复');
  const command = mode === 'pool' ? pool : mode === 'delete' ? 'undo nat address-group 0' : binding;
  return track(lab, node, i => {
    const text = i % 2 ? popup(command) : bottom(command).text;
    const output = popup('display nat outbound');
    return { response: mode === 'delete' ? /in use/i.test(text) : !/Error:/i.test(text),
      pool: node.natAddressGroups.length === 1 && node.natAddressGroups[0] === group,
      bindings: bindings.length === 2 && bindings[0] === first && bindings[1] === second,
      displayed: output.includes(binding) && !output.includes('inactive:') };
  });
}

export async function replay(lab, newline = '\n') {
  const [, router] = lab.startLab('lab-static');
  const bad = ' nat outbound 3000 address-group 256', badUndo = ' undo nat outbound 3000 address-group 00';
  const raw = ['sysname R', pool, 'interface GE0/0/1', ' ip address 10.0.0.1 30',
    ' ' + binding, bad, badUndo, ' nat outbound 3100', '! keep', '#', 'return'].join(newline);
  const bindings = () => router.interfaces[1].natOutbound;
  let kept = 0, keptUndo = 0, restored = 0, intact = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(router, raw);
    if (bindings()?.length !== 2 || bindings()[0].group !== '0' || !lab.buildConfig(router).includes(bad)) {
      return blocked('未形成两条有效绑定或导入时已丢失原文');
    }
    lab.cli(router, 'sys', 'int g0/0/1', 'undo nat outbound 3000');
    if (bindings().length !== 1 || bindings()[0].acl !== '3100') return blocked('未成功删除目标绑定');
    const text = lab.buildConfig(router);
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: text }]);
    const saved = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    kept += Number(saved.includes(bad));
    keptUndo += Number(saved.includes(badUndo));
    intact += Number(text === saved && saved.includes('! keep') && saved.includes(newline));
    lab.applyVrpConfig(router, saved);
    restored += Number(bindings().length === 1 && bindings()[0].acl === '3100' && router.natAddressGroups[0]?.id === '0');
    if (points.includes(i)) rows.push({ kept, keptUndo, restored, intact });
  }
  return outcome(rows, (row, n) => Object.values(row).every(value => value === n));
}

export const probes = {
  '99-1': lab => resend(lab),
  '99-2': lab => portZero(lab, 'inbound', 'destination'),
  '99-2:return-source': lab => portZero(lab, 'outbound', 'source'),
  '99-2:return-destination': lab => portZero(lab, 'outbound', 'destination'),
  '99-3': lab => resend(lab, true),
  '99-4': lab => partialRule(lab),
  '99-4:legacy': lab => partialRule(lab, true),
  '100-1': lab => natIds(lab, 'binding'),
  '100-1:pool': lab => natIds(lab, 'pool'),
  '100-1:delete': lab => natIds(lab, 'delete'),
  '100-2': lab => replay(lab)
};
