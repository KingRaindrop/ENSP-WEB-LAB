// 同一输入在历史快照与双入口执行。优先级使用静态路由模板中原本缺省的记录。
import { networkWindow } from './edges-r10.mjs';
import { monitor, points, quiet } from './gates-r9.mjs';

const unavailable = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const natGroup = 'nat address-group 2 203.0.113.10 203.0.113.12';
const otherGroup = 'nat address-group 3 203.0.113.20 203.0.113.22';
const outbound = 'nat outbound 3000 address-group 2';
const port = 'interface GE0/0/1';
const removeGroup = 'undo nat address-group 2';

export function prepare(lab, kind) {
  const [source, left, right, destination] = lab.startLab('lab-static');
  const rip = kind === 'rip';
  const nat = kind === 'nat';
  if (rip) {
    for (const [router, i] of [[left, 1], [right, 2]]) {
      lab.cli(router, 'system-view', `undo ip route-static 192.168.${3 - i}.0 24`, 'rip 1', 'version 2',
        'network 10.0.0.0', `network 192.168.${i}.0`, 'quit');
    }
    lab.handleNodeClick(left.id);
    lab.document.getElementById('configEditor').value = lab.buildConfig(left).replace(/return$/, '! keep\nreturn');
    lab.applyConfig();
  }
  if (nat) lab.cli(left, 'system-view', natGroup, port, outbound, 'quit');
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 100, y: 100 });
  lab.undoTopology();
  lab.startSimulation();
  const router = lab.getNode(left.id);
  const ping = () => lab.endpointReachabilityStatus(source.id, destination.id, { countAcl: false }).ok;
  if (!router?.running || !ping()) return null;
  if (rip) {
    if (router.routes.length || router.rip?.process !== '1' || router.rip.networks.length !== 2
        || !lab.buildConfig(router).includes('! keep')) return null;
  } else {
    const route = router.routes[0];
    if (route?.dest !== '192.168.2.0' || route.nextHop !== '10.0.0.2' || route.preference != null || !router.protocols.Static) return null;
  }
  if (nat && (router.natAddressGroups?.[0]?.id !== '2' || router.interfaces[1].natOutbound?.[0]?.group !== '2')) return null;
  lab.handleNodeClick(router.id);
  const ui = networkWindow(lab, router);
  const run = (command, popup = false) => {
    if (!popup) return lab.runCommand(command)?.ok !== false;
    const length = ui.output.textContent.length;
    ui.submit(command);
    const feedback = ui.output.textContent.slice(length);
    return /Enter system view|executed successfully/i.test(feedback) && !/Error:/i.test(feedback);
  };
  for (const popup of [true, false]) if (!run('system-view', popup)) return null;
  if (nat && !run(port, true)) return null;
  return { router, run, ping, ui };
}

function noOp(lab, kind) {
  const ready = prepare(lab, kind);
  if (!ready) return unavailable('起始模板、两终端、原文或路由连通前提失败');
  const { router, run, ping } = ready;
  const text = lab.buildConfig(router);
  const redo = lab.state.redoHistory[0];
  const target = () => kind === 'nat' ? router.natAddressGroups[0] : kind === 'rip' ? router.rip : router.routes[0];
  const initial = target(), binding = router.interfaces[1].natOutbound?.[0];
  let errors = 0, changedText = 0, replaced = 0, rebound = 0, reached = 0;
  const rows = monitor(lab, i => {
    const popup = i % 2 === 1;
    if (kind === 'nat') {
      if (!run(natGroup)) errors++;
      lab.clock.tick(700);
      if (!run(outbound, true)) errors++;
      rebound += Number(router.interfaces[1].natOutbound[0] !== binding);
    } else if (kind === 'rip') {
      if (!run(popup ? 'rip 01' : 'rip 1', popup)) errors++;
    } else {
      if (!run(popup ? 'ip route-static 192.168.2.0 24 10.0.0.2'
        : 'ip route-static 192.168.2.0 255.255.255.0 10.0.0.2 preference 60', popup)) errors++;
    }
    changedText += Number(lab.buildConfig(router) !== text);
    replaced += Number(target() !== initial);
    reached += Number(ping());
  }, () => ({
    errors, changedText, replaced, rebound, reached, running: router.running,
    retainedRedo: redo == null ? null : lab.state.redoHistory[0] === redo
  }));
  return result(rows, (row, n) => Object.entries(quiet).every(([key, value]) => row[key] == null || row[key] === value)
    && !row.errors && !row.changedText && !row.replaced && !row.rebound && row.reached === n
    && row.running && row.retainedRedo !== false);
}

// 先释放 2 的区间再让 3 使用；反向用例只改 3 到一个没有用过的区间。
// unbind 检查因占用而未执行的撤销，不能在解除绑定后读回时误删地址池。
export async function natReplay(lab, mode = 'reuse', newline = '\n') {
  const [, router] = lab.startLab('lab-static');
  const unbind = mode === 'unbind';
  const lines = unbind ? [natGroup, '#', port, ' ' + outbound, '#', removeGroup] :
    [natGroup, otherGroup, removeGroup, '#', port, ' nat outbound 3000 address-group 3'];
  const text = ['sysname R', ...lines, '! keep', '#', 'return'].join(newline);
  const id = unbind ? '2' : '3';
  const range = mode === 'fresh' ? '203.0.113.30 203.0.113.32' : '203.0.113.10 203.0.113.12';
  const expected = () => router.natAddressGroups.length === 1 && router.natAddressGroups[0].id === id
    && [router.natAddressGroups[0].start, router.natAddressGroups[0].end].join(' ') === range;
  const bindings = () => router.interfaces[1].natOutbound;
  let live = 0, restored = 0, bound = 0, kept = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(router, text);
    if (router.natAddressGroups?.length !== 1 || router.natAddressGroups[0].id !== id
      || bindings()?.[0]?.group !== id || (!unbind && router.natAddressGroups[0].start !== '203.0.113.20')) {
      return unavailable('地址池释放、占用保护或接口绑定未建立');
    }
    lab.cli(router, 'system-view', ...(unbind ? [port, 'undo nat outbound 3000', 'quit'] : ['nat address-group 3 ' + range]));
    if (!expected() || bindings().length !== (unbind ? 0 : 1)) return unavailable('编辑没有真正生效');
    live++;
    const raw = lab.buildConfig(router);
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw }]);
    const saved = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    lab.applyVrpConfig(router, saved);
    restored += Number(expected());
    bound += Number(unbind ? !bindings().length : bindings()[0]?.group === id);
    kept += Number(raw === saved && saved.includes('! keep') && saved.includes(newline));
    if (points.includes(i)) rows.push({ live, restored, bound, kept, length: saved.length });
  }
  return result(rows, (row, n) => row.live === n && row.restored === n && row.bound === n && row.kept === n);
}

// 全局命令即使没有 # 也结束接口视图。移走它不得让不属于该接口的 shutdown 变成有效配置。
async function natBoundary(lab) {
  const [, router] = lab.startLab('lab-static');
  const text = ['sysname R', natGroup, port, ' ip address 10.0.0.1 30', otherGroup, ' shutdown', '#', 'return'].join('\n');
  let live = 0, restored = 0, edited = 0, kept = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(router, text);
    const up = () => router.interfaces[1].ip === '10.0.0.1' && router.interfaces[1].status === 'up';
    if (router.natAddressGroups?.length !== 2 || !up()) return unavailable('导入时无分隔符的全局地址池未结束接口段');
    lab.cli(router, 'system-view', 'nat address-group 3 203.0.113.30 203.0.113.32');
    const changed = () => router.natAddressGroups.length === 2 && router.natAddressGroups[1]?.start === '203.0.113.30';
    if (!changed() || !up()) return unavailable('编辑第二地址池或原接口状态前提失败');
    live++;
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: lab.buildConfig(router) }]);
    const saved = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    lab.applyVrpConfig(router, saved);
    restored += Number(up());
    edited += Number(changed());
    kept += Number(saved.includes('\n shutdown\n'));
    if (points.includes(i)) rows.push({ live, restored, edited, kept, length: saved.length });
  }
  return result(rows, (row, n) => row.live === n && row.restored === n && row.edited === n && row.kept === n);
}

export const probes = {
  '62-1': lab => noOp(lab, 'static'),
  '62-2': lab => noOp(lab, 'rip'),
  '63-1': lab => natReplay(lab),
  '63-1:unbind': lab => natReplay(lab, 'unbind'),
  '63-1:fresh': lab => natReplay(lab, 'fresh'),
  '63-1:boundary': natBoundary,
  '63-2': lab => noOp(lab, 'nat')
};
