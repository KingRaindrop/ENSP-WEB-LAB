// 两个终端共享设备，但各自持有视图。冻结样本与当前页面共用命令、工程和观测点。
import { networkWindow } from './edges-r10.mjs';
import { monitor, points, quiet, series } from './gates-r9.mjs';

const unavailable = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });

const initialText = ['sysname LAB', 'interface GE0/0/0', ' ip address 192.168.1.1 24', ' ospf enable 1 area 1',
  '#', 'ip pool LAN', ' network 192.168.1.0 mask 24', '#', 'ospf 1', ' area 1', '  network 192.168.1.1 0.0.0.0',
  '#', '! keep', 'return'].join('\n');

export function terminals(lab, kind) {
  lab.loadTemplate('empty');
  const { id } = lab.addDevice('router', null, { running: true });
  lab.handleNodeClick(id);
  lab.document.getElementById('configEditor').value = initialText;
  lab.applyConfig();
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 100, y: 100 });
  lab.undoTopology();
  lab.startSimulation();
  const router = lab.getNode(id);
  const iface = router?.interfaces[0], pool = router?.dhcpPools?.[0];
  if (!router?.running || iface?.ip !== '192.168.1.1' || iface.mask !== '24' || pool?.mask !== '24'
    || iface.ospf?.area !== '1' || router.ospf?.areas?.length !== 1 || router.ospf.networks.length !== 1
    || lab.buildConfig(router) !== initialText) return null;
  lab.handleNodeClick(id);
  const ui = networkWindow(lab, router);
  const run = (command, popup) => {
    if (!popup) return lab.runCommand(command)?.ok !== false;
    const length = ui.output.textContent.length;
    ui.submit(command);
    const feedback = ui.output.textContent.slice(length);
    return /Enter system view|executed successfully/i.test(feedback) && !/Error:/i.test(feedback);
  };
  const view = kind === 'pool' ? 'ip pool LAN' : kind === 'process' ? 'ospf 1' : 'interface GE0/0/0';
  for (const popup of [false, true]) if (!run('system-view', popup) || !run(view, popup)) return null;
  return { router, iface, pool, run, ui };
}

function equivalent(lab, kind) {
  const ready = terminals(lab, kind);
  if (!ready) return null;
  const { router, iface, pool, run } = ready;
  const binding = iface.ospf, redo = lab.state.redoHistory[0];
  let errors = 0, rewritten = 0;
  return monitor(lab, i => {
    const dotted = i % 2 === 1;
    const area = dotted ? '0.0.0.1' : '1', mask = dotted ? '255.255.255.0' : '24';
    const commands = {
      binding: [`ospf enable 1 area ${area}`],
      process: [`area ${area}`, `network 192.168.1.1 ${dotted ? '0' : '0.0.0.0'}`],
      address: [`ip address 192.168.1.1 ${mask}`],
      pool: [`network 192.168.1.0 mask ${mask}`]
    };
    for (const [index, command] of commands[kind].entries()) {
      if (index) lab.clock.tick(700); // area 和 network 各自越过一次防抖。
      if (!run(command, dotted)) errors++;
    }
    rewritten += Number(lab.buildConfig(router) !== initialText);
  }, () => ({
    errors, rewritten, area: iface.ospf?.area, areas: router.ospf.areas.length, networks: router.ospf.networks.length,
    sameBinding: binding === iface.ospf, mask: iface.mask, pool: pool.mask, running: router.running,
    // 早期页面重新启动会先清空重做，不能宣称该分支保护了重做。
    retainedRedo: redo == null ? null : lab.state.redoHistory[0] === redo
  }));
}

function cliProbe(lab, first, second) {
  const left = equivalent(lab, first), right = equivalent(lab, second);
  if (!left || !right) return unavailable('完整原文、设备运行或两个终端的初始视图未建立');
  const stable = row => Object.entries(quiet).every(([key, value]) => row[key] == null || row[key] === value)
    && !row.errors && !row.rewritten && row.area === '1' && row.areas === 1 && row.networks === 1
    && row.sameBinding && row.mask === '24' && row.pool === '24' && row.running && row.retainedRedo !== false;
  return result(left.map((row, i) => ({ [first]: row, [second]: right[i] })), row => stable(row[first]) && stable(row[second]));
}

// 一台设备的 1 → 0 → 1 区域交错，互联口同时命中两条宣告。选择第一条是本平台已有的选路语义。
export function routeLab(lab, mode = 'overlap', newline = '\n') {
  const [first, router, peer, last] = lab.startLab('lab-static');
  const narrow = [' area 0', '  network 10.0.0.0 0.0.0.3'];
  const wide = [' area 1', mode === 'disjoint' ? '  network 10.1.0.0 0.0.0.255' : '  network 10.0.0.0 0.0.0.255'];
  const original = ['sysname AR_Left', 'interface GE0/0/0', ' ip address 192.168.1.1 24', '#', 'interface GE0/0/1',
    ' ip address 10.0.0.1 30', '#', 'ospf 1', ' area 1', '  network 192.168.1.0 0.0.0.255', '! keep',
    ...(mode === 'blocked' ? [...wide, ...narrow] : [...narrow, ...wide]), '#', 'return'].join(newline);
  lab.applyVrpConfig(peer, ['sysname AR_Right', 'interface GE0/0/0', ' ip address 10.0.0.2 30', '#', 'interface GE0/0/1',
    ' ip address 192.168.2.1 24', '#', 'ospf 1', ' area 0', '  network 10.0.0.0 0.0.0.3',
    '  network 192.168.2.0 0.0.0.255', '#', 'return'].join(newline));
  const apply = () => lab.applyVrpConfig(router, original);
  const ping = () => lab.endpointReachabilityStatus(first.id, last.id, { countAcl: false }).ok;
  const edit = () => lab.cli(router, 'system-view', 'ospf 1', 'area 1', 'network 172.16.0.0 0.0.0.255');
  return { router, apply, ping, edit, original };
}

// 开发中反例：未进入任何区域时，原文解析的 area 是空串，CLI 会话则是 null。
function defaultAreaCase(lab, explicit = false) {
  const { router, original, ping } = routeLab(lab);
  const input = original.slice(0, original.indexOf('ospf 1')) + 'ospf 1\n' + (explicit ? ' area 0\n' : '')
    + '  network 10.0.0.0 0.0.0.3\n area 1\n  network 192.168.1.0 0.0.0.255\n#\nreturn';
  let zero = 0, up = 0;
  return series(() => {
    lab.applyVrpConfig(router, input);
    zero += Number(router.ospf.networks[0]?.area === '0');
    up += Number(ping());
  }, () => ({ zero, up }));
}

export async function routeProbe(lab, mode = 'overlap', newline = '\n') {
  const { router, apply, ping, edit } = routeLab(lab, mode, newline);
  const rows = [];
  let live = 0, restored = 0, ordered = 0, kept = 0, changed = 0;
  const expected = mode !== 'blocked';
  for (let i = 1; i <= points.at(-1); i++) {
    apply();
    if (router.ospf?.networks?.length !== 3 || ping() !== expected) return unavailable('起始三条宣告或双向通断不符合前提');
    edit();
    if (router.ospf.networks.length !== 4 || router.ospf.networks.at(-1).network !== '172.16.0.0') {
      return unavailable('终端未真正追加第四条宣告');
    }
    live += Number(ping());
    const before = JSON.stringify(router.ospf.networks);
    // 早期样本没有整工程导出计划；各版在共同的设备 ZIP 编解码及原文应用边界取样。
    const raw = lab.buildConfig(router);
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw }]);
    const text = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    lab.applyVrpConfig(router, text);
    kept += Number(text === raw && text.includes('! keep') && text.includes(newline));
    changed += Number(router.ospf.networks.some(rule => rule.network === '172.16.0.0' && rule.area === '1'));
    ordered += Number(JSON.stringify(router.ospf.networks) === before);
    restored += Number(ping());
    if (points.includes(i)) rows.push({ live, restored, ordered, kept, changed, length: text.length });
  }
  return result(rows, (row, n) => row.live === (expected ? n : 0) && row.restored === row.live
    && row.ordered === n && row.changed === n && row.kept === n);
}

export const probes = {
  '52-1': lab => cliProbe(lab, 'binding', 'process'),
  '52-1:implicit': lab => {
    const implicit = defaultAreaCase(lab), explicit = defaultAreaCase(lab, true);
    if (!explicit.every((row, i) => row.zero === points[i] && row.up === points[i])) {
      return unavailable('显式区域 0 的对照未建立双向连通');
    }
    return result(implicit.map((row, i) => ({ ...row, explicitZero: explicit[i].zero, explicitUp: explicit[i].up })),
      (row, n) => row.zero === n && row.up === n);
  },
  '52-2': lab => cliProbe(lab, 'address', 'pool'),
  '53-1': lab => routeProbe(lab)
};
