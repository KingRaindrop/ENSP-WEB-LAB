import { networkWindow } from './edges-r10.mjs';
import { copy, monitor, points, quiet } from './gates-r9.mjs';

const pre = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const port = 'interface GE0/0/1';
const vrrp = 'vrrp vrid 1 virtual-ip 10.0.0.3 priority 120';
const vty = 'user-interface vty 0 4';
const level = 'local-user Alice privilege level 5';
const service = 'local-user Alice service-type ssh ftp';
const password = 'local-user Alice password cipher Test';
const group = node => node.interfaces[1].vrrp;
const member = node => node.interfaces[1];
const user = node => node.users[0];
const line = node => node.userInterfaces[0];

// 先在 CLI 建立状态。早期版本的文本读入不一定支持相同命令，另设独立 ZIP 探针。
const cases = {
  '72-1': [port, vrrp, 'vrrp vrid 01 priority 120', 'vrrp vrid 1 priority 120', group],
  '72-1:ip': [port, vrrp, 'vrrp vrid 01 virtual-ip 10.0.0.3', 'vrrp vrid 1 virtual-ip 10.0.0.3', group],
  '72-2': [port, 'eth-trunk 1', 'eth-trunk 01', 'eth-trunk 1', member],
  '72-2:priority': [port, vrrp, 'vrrp vrid 1 priority 0120', 'vrrp vrid 1 priority 120', group],
  '72-2:stp': ['', 'stp priority 4096', 'stp priority 04096', 'stp priority 4096', node => node.stp],
  '73-1': [vty, 'authentication-mode aaa', 'user-interface vty 00 04', vty, line],
  '73-1:console': ['user-interface console 0', 'authentication-mode aaa', 'user-interface console 00', 'user-interface console 0', line],
  '73-1:aux': ['user-interface aux 0', 'authentication-mode aaa', 'user-interface aux 00', 'user-interface aux 0', line],
  '73-1:single': ['user-interface vty 5', 'authentication-mode aaa', 'user-interface vty 5 5', 'user-interface vty 5', line],
  '73-2': ['aaa', level, 'local-user Alice privilege level 05', level, user],
  '73-2:service': ['aaa', service, 'local-user Alice service-type SSH FTP', service, user],
  '73-2:password': ['aaa', password, 'local-user Alice password CIPHER Test', password, user]
};

export function prepare(lab, key) {
  const [view, base, alternate, original, target] = cases[key];
  const [source, left, , destination] = lab.startLab('lab-static');
  lab.cli(left, 'system-view', ...[view, base].filter(Boolean));
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 200, y: 180 });
  lab.undoTopology();
  lab.startSimulation();
  const router = lab.getNode(left.id);
  const ping = () => lab.endpointReachabilityStatus(source.id, destination.id, { countAcl: false }).ok;
  if (!router?.running || !ping() || !target(router) || !lab.buildConfig(router).includes(base)) return null;
  lab.handleNodeClick(router.id);
  const ui = networkWindow(lab, router);
  function run(command, popup = false) {
    if (!popup) return lab.runCommand(command)?.ok !== false;
    const length = ui.output.textContent.length;
    ui.submit(command);
    const feedback = ui.output.textContent.slice(length);
    return /Enter system view|executed successfully/i.test(feedback) && !/Error:/i.test(feedback);
  }
  for (const popup of [true, false]) {
    if (!run('system-view', popup) || (view && !run(view, popup))) return null;
  }
  return { router, run, ping, alternate, original, target, ui };
}

function noOp(lab, key) {
  const ready = prepare(lab, key);
  if (!ready) return pre('双终端、初始字段或静态路由连通前提失败');
  const { router, run, ping, alternate, original, target } = ready;
  const initial = target(router), baseline = JSON.stringify(initial);
  const text = lab.buildConfig(router), redo = lab.state.redoHistory[0];
  let errors = 0, changed = 0, replaced = 0, changedText = 0, reached = 0;
  const rows = monitor(lab, i => {
    if (!run(i % 2 ? alternate : original, i % 4 < 2)) errors++;
    changed += Number(JSON.stringify(target(router)) !== baseline);
    replaced += Number(target(router) !== initial);
    changedText += Number(lab.buildConfig(router) !== text);
    reached += Number(router.running && ping());
  }, () => ({
    errors, changed, replaced, changedText, reached, lines: router.userInterfaces?.length || 0,
    retainedRedo: redo ? lab.state.redoHistory[0] === redo : null
  }));
  return result(rows, (row, n) => Object.entries(quiet).every(([k, v]) => row[k] == null || row[k] === v)
    && !row.errors && !row.changed && !row.replaced && !row.changedText && row.reached === n
    && row.lines === Number(key.startsWith('73-1')) && row.retainedRedo !== false);
}

// 只在首次修改，之后重复设备导出和回读。先验证旧模型确能执行目标命令，再检查导出结果。
const sequences = {
  '72-3': [port, ['vrrp vrid 1 virtual-ip 10.0.0.3', 'vrrp vrid 2 virtual-ip 10.0.0.5', 'vrrp vrid 1 priority 120'],
    'vrrp vrid 1 priority 140', n => group(n)?.vrid === '1' && !group(n).virtualIp && group(n).priority],
  '72-4': [port, ['eth-trunk 1', 'eth-trunk 1 extension'], 'eth-trunk 2', n => member(n).ethTrunk],
  '72-4:bare': [port, ['vrrp vrid 1 priority 120', 'vrrp vrid 1'], 'vrrp vrid 1 priority 140', n => group(n)?.priority],
  '72-4:trunk': [port, ['eth-trunk 1', 'eth-trunk'], 'eth-trunk 2', n => member(n).ethTrunk],
  '73-3:bare': [vty, ['authentication-mode aaa', 'authentication-mode'], 'authentication-mode none', n => line(n)?.authenticationMode],
  '73-3': [vty, ['authentication-mode aaa', 'authentication-mode password extension'], 'authentication-mode none', n => line(n)?.authenticationMode]
};
const expected = {
  '72-3': ['120', '140'], '72-4': ['1', '2'], '72-4:bare': ['120', '140'], '72-4:trunk': ['1', '2'],
  '73-3': ['aaa', 'none'], '73-3:bare': ['aaa', 'none']
};

export async function replay(lab, key, separator = '\n') {
  const [view, body, update, read] = sequences[key];
  const [before, after] = expected[key];
  const [, router] = lab.startLab('lab-static');
  lab.applyVrpConfig(router, [view, ...body.map(s => ' ' + s), '! keep', '#', 'return'].join(separator));
  if (read(router) !== before) return pre('输入未正确建立目标值');
  lab.cli(router, 'system-view', view, update);
  if (read(router) !== after) return pre('真实编辑未建立目标值');
  const rows = [], text = lab.buildConfig(router);
  const keep = body[1];
  let mismatches = 0, lost = 0, drift = 0;
  for (let i = 1; i <= points.at(-1); i++) {
    const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: lab.buildConfig(router) }]);
    const config = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
    lab.applyVrpConfig(router, config);
    mismatches += Number(read(router) !== after);
    lost += Number(!config.split(/\r?\n/).includes(' ' + keep) || !config.includes('! keep'));
    drift += Number(config !== text);
    if (points.includes(i)) rows.push({ mismatches, lost, drift });
  }
  return result(rows, row => !row.mismatches && !row.lost && !row.drift);
}

// 旧版会把数值 0 改写为字符串才导出。分开测纯读取和显式命令后的重读，副作用由当前版另验。
function numericZero(lab, resend) {
  lab.startLab('lab-static');
  const data = copy(lab.serialize());
  const node = data.nodes[1];
  node.stp = { enabled: true, mode: '', priority: 0, root: '' };
  node.protocols.STP = node.aaaEnabled = true;
  node.users = [{ name: 'Alice', passwordType: '', password: '', serviceType: '', privilege: 0 }];
  node.interfaces[1].ethTrunk = 0;
  lab.hydrate(data);
  lab.startSimulation();
  const router = lab.state.nodes[1];
  const values = n => [n.stp?.priority, user(n)?.privilege, member(n)?.ethTrunk];
  if (values(router).some(v => v !== 0)) return pre('v2 无法保留数值零');
  if (resend) lab.cli(router, 'sys');
  const original = valuesAfterReload();
  function valuesAfterReload() {
    const next = copy(router);
    lab.applyVrpConfig(next, lab.buildConfig(router));
    return values(next);
  }
  let missing = 0;
  const rows = monitor(lab, () => {
    if (resend) lab.cli(router, 'stp priority 0', 'aaa', 'local-user Alice privilege level 0', 'quit', port, 'eth-trunk 0', 'quit');
    missing += Number(valuesAfterReload().some(v => v !== '0'));
  }, () => ({ before: original.every(v => v === '0'), numeric: values(router).every(v => v === 0), missing }));
  return result(rows, row => !row.missing);
}

// r13 可直接用两次不同拼写生成这份 v2。所有版本都先加载同一旧记录，再修改生效的范围。
function oldVty(lab) {
  lab.startLab('lab-static');
  const data = copy(lab.serialize());
  data.nodes[1].userInterfaces = [
    { name: 'vty 00 04', authenticationMode: 'aaa' }, { name: 'vty 0 4', authenticationMode: 'password' }
  ];
  lab.hydrate(data);
  lab.startSimulation();
  const router = lab.state.nodes[1];
  if (router.userInterfaces?.length !== 2 || router.userInterfaces.at(-1).authenticationMode !== 'password') {
    return pre('v2 无法保留等价双记录');
  }
  lab.cli(router, 'sys', vty);
  let wrong = 0, restored = 0;
  const rows = monitor(lab, i => {
    const mode = i % 2 ? 'none' : 'password';
    lab.runCommand('authentication-mode ' + mode);
    wrong += Number(router.userInterfaces.at(-1).authenticationMode !== mode);
    const next = copy(router);
    lab.applyVrpConfig(next, lab.buildConfig(router));
    restored += Number(next.userInterfaces.at(-1).authenticationMode === mode);
  }, () => ({ wrong, restored }));
  return result(rows, (row, n) => !row.wrong && row.restored === n);
}

const bind = 'mac-vlan mac-address 5489-9801-0001';
const other = 'mac-vlan mac-address 5489-9801-0002 priority 4';

function macPriority(lab, loadZero) {
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  lab.cli(sw, 'sys', 'vlan 10', bind+' priority 3', other);
  if (sw.macVlans?.length!==2) return pre('未能建立两条 MAC 绑定');
  if (loadZero) {
    const data=copy(lab.serialize());
    data.nodes[0].macVlans[0].priority=0;
    let kept=0, exported=0;
    const rows=[];
    for(let i=1;i<=points.at(-1);i++) {
      lab.hydrate(copy(data));
      lab.clock.tick(850);
      const current=lab.state.nodes[0];
      kept+=Number(String(current.macVlans[0].priority)==='0');
      exported+=Number(lab.buildConfig(current).includes(bind+' priority 0'));
      if(points.includes(i)) rows.push({kept,exported});
    }
    return result(rows,(r,n)=>r.kept===n && r.exported===n);
  }
  lab.addAnnotationAt({x:80,y:80});
  lab.undoTopology();
  lab.startSimulation();
  const live=lab.state.nodes[0];
  lab.cli(live,'sys','vlan 10');
  const table=live.macVlans, first=table[0], initial=lab.buildConfig(live);
  if (first.priority!=='3' || !initial.includes(other)) return pre('撤销后绑定状态不完整');
  let errors=0;
  const rows=monitor(lab,i=>{
    if (lab.runCommand(bind+' priority '+(i%2?'03':'3'))?.ok===false) errors++;
  },()=>({errors,same:table===live.macVlans && first===live.macVlans[0],sameText:lab.buildConfig(live)===initial}));
  return result(rows,r=>r.same && r.sameText && !r.errors && Object.entries(quiet).every(([k,v])=>r[k]==null || r[k]===v));
}

async function oldBinding(lab) {
  lab.loadTemplate('empty');
  const sw=lab.addDevice('switch',null,{running:true});
  const raw=['sysname SW','vlan 10',' '+bind+' priority 03',' '+other,'#','vlan 20',' '+bind+' priority 4','#','! keep','return'].join('\n');
  let removed=0,revived=0,kept=0;
  const rows=[];
  for(let i=1;i<=points.at(-1);i++) {
    lab.applyVrpConfig(sw,raw);
    if(sw.macVlans?.length!==2 || sw.macVlans.at(-1).vlan!=='20') return pre('旧绑定未被新 VLAN 覆盖');
    lab.cli(sw,'sys','vlan 20','undo '+bind);
    removed+=Number(sw.macVlans.length===1);
    const zip=lab.createStoredZip([{name:'vrpcfg.cfg',content:lab.buildConfig(sw)}]);
    const text=await lab.readZipEntryText(zip,'vrpcfg.cfg');
    lab.applyVrpConfig(sw,text);
    revived+=Number(sw.macVlans.some(item=>item.mac==='5489-9801-0001'));
    kept+=Number(text.includes('! keep') && text.includes(other));
    if(points.includes(i)) rows.push({removed,revived,kept,length:text.length});
  }
  if(rows.some((r,i)=>r.removed!==points[i])) return pre('当前绑定撤销命令未成功');
  return result(rows,(r,n)=>!r.revived && r.kept===n);
}

const legacy = { '72-6': lab => macPriority(lab,true), '72-7': lab => macPriority(lab,false), '72-8': oldBinding,
  '72-5': lab => numericZero(lab, false), '72-5:resend': lab => numericZero(lab, true), '73-1:legacy': oldVty };
export const probes = Object.fromEntries([...Object.keys(cases), ...Object.keys(sequences), ...Object.keys(legacy)].sort()
  .map(key => [key, legacy[key] || (lab => key in cases ? noOp(lab, key) : replay(lab, key))]));
