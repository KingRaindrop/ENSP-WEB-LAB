import { copy, monitor, points, quiet } from './gates-r9.mjs';
import { networkWindow } from './edges-r10.mjs';

const unavailable = reason => ({ verdict: 'N/A', reason, rows: null });
const blocked = reason => ({ verdict: 'PRE', reason, rows: null });

// 旧版底部命令没有结果对象，读取实际追加的终端行。只在结果对象存在时比较 ok 标记。
export function terminals(lab, node) {
  const terminal = lab.document.getElementById('terminal');
  const ui = node && networkWindow(lab, node);
  return {
    bottom(command) {
      const length = terminal.children.length;
      const result = lab.runCommand(command);
      const text = terminal.children.slice(length).map(item => item.textContent).join('\n').trim();
      return { result, text };
    },
    popup(command) {
      const before = ui.output.textContent.length;
      ui.submit(command);
      return ui.output.textContent.slice(before).split('\n').slice(1).join('\n').trim();
    }
  };
}

export function populated(lab) {
  const [, left, right] = lab.startLab('lab-static');
  for (const [index, router] of [left, right].entries()) {
    lab.cli(router, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.' + (index + 1) + '.0');
  }
  lab.cli(left, 'sys', 'acl 3100', 'rule 5 permit ip', 'quit', 'nat address-group 3 192.0.2.1 192.0.2.9',
    'int g0/0/1', 'nat outbound 3100 address-group 3', 'quit',
    'acl Lab', 'rule 5 permit ip', 'quit', 'acl lab', 'rule 5 deny ip', 'return');
  return left;
}

function measure(lab, step) {
  const redo = lab.state.redoHistory[0], running = lab.state.running, active = [...lab.state.nodes], totals = {};
  const rows = monitor(lab, () => {
    for (const [name, ok] of Object.entries(step())) totals[name] = (totals[name] ?? 0) + Number(ok);
  }, () => ({ ...totals, kept: lab.state.running === running && lab.state.nodes.length === active.length &&
    active.every((node, index) => lab.state.nodes[index] === node), redoKept: redo ? lab.state.redoHistory[0] === redo : null }));
  const pass = rows.every((row, index) => row.kept && row.redoKept !== false &&
    Object.keys(totals).every(key => row[key] === points[index]) &&
    Object.entries(quiet).every(([key, value]) => row[key] == null || row[key] === value));
  return { verdict: pass ? 'PASS' : 'FAIL', rows };
}

function prepare(lab) {
  lab.addAnnotationAt({ x: 200, y: 160 });
  lab.undoTopology();
  lab.startSimulation();
}

function shape(lab, kind) {
  lab.loadTemplate('empty');
  if (kind === 'global') {
    prepare(lab);
    const { bottom } = terminals(lab);
    if (lab.state.nodes.length || !/Empty topology/i.test(bottom('display topology').text)) return blocked('空拓扑查询不可用');
    return measure(lab, () => ({ device: /empty|no device/i.test(bottom('display device').text),
      topology: /Empty topology/i.test(bottom('display topology').text) }));
  }
  const device = lab.addDevice('router', null, { running: true });
  const saved = copy(lab.serialize());
  if (kind === 'interfaces') saved.nodes[0].interfaces = [];
  if (kind === 'vlan') saved.nodes[0].interfaces[0].vlan = 10;
  lab.hydrate(saved);
  prepare(lab);
  const node = lab.getNode(device.id);
  // 早期属性栏无法选中零端口设备，使用独立浮窗比较相同的只读查询。
  const { popup } = terminals(lab, node);
  if (kind === 'interfaces') {
    if (node.interfaces.length || !/No VLAN interfaces/i.test(popup('display vlan'))) return blocked('空接口设备未能恢复');
    return measure(lab, () => ({ ipBrief: /no interfaces|empty/i.test(popup('display ip interface brief')),
      brief: /no interfaces|empty/i.test(popup('display interface brief')) }));
  }
  if (kind === 'vlan') {
    if (node.interfaces[0].vlan !== 10) return blocked('端口数值 VLAN 已提前转换');
    const read = command => {
      try { return /GE0\/0\/0\s+VLAN 10\s+access/.test(popup(command)); }
      catch (error) {
        if (!error.message.includes('padEnd')) throw error;
        return false;
      }
    };
    return measure(lab, () => ({ vlan: read('display vlan'), ports: read('display port vlan') }));
  }
  return measure(lab, () => ({
    acl: /No ACL configured/.test(popup('display acl all')),
    groups: /No matching NAT/.test(popup('display nat address-group')),
    bindings: /No matching NAT/.test(popup('display nat outbound')),
    rip: /RIP is not enabled/.test(popup('display rip route'))
  }));
}

function query(lab, kind) {
  const initial = populated(lab);
  prepare(lab);
  const node = lab.getNode(initial.id);
  lab.handleNodeClick(node.id);
  const { bottom, popup } = terminals(lab, node);
  if (!node.running || !/192\.168\.1\.1/.test(popup('display ip interface brief'))) return blocked('正常接口回显缺失');
  if (kind === 'acl') {
    if (!node.acls.Lab || !node.acls.lab) return blocked('未建立同拼写大小写不同的两份 ACL');
    const exact = (text, name, action) => text.startsWith('Advanced ACL ' + name + '\n') && text.includes('rule 5 ' + action);
    return measure(lab, () => ({
      upper: exact(popup('display acl Lab'), 'Lab', 'permit'),
      number: exact(bottom('display acl number Lab').text, 'Lab', 'permit'),
      lower: exact(popup('display acl lab'), 'lab', 'deny')
    }));
  }
  if (kind === 'missing') {
    if (!bottom('display acl all').result) return unavailable('底部终端没有返回命令结果对象');
    const rejected = command => bottom(command).result.ok === false;
    return measure(lab, () => ({ absent: rejected('display acl 3999'), incomplete: rejected('display acl number'),
      trailing: rejected('display acl 3100 extra'), existing: bottom('display acl 3100').result.ok }));
  }
  if (kind === 'ospf') {
    const rejected = text => /^(?:Unrecognized|Error:)/.test(text);
    return measure(lab, () => ({ suffix: rejected(popup('display ospf bogus')), nested: rejected(bottom('display ospf bogus routing').text),
      peer: popup('display ospf peer').includes('OSPF Process'), routing: popup('display ospf routing').includes('No OSPF route') }));
  }
  const route = /192\.168\.2\.0\/24\s+1\s+10\.0\.0\.2\s+GE0\/0\/1/;
  if (!route.test(popup('display rip route'))) return blocked('未建立 RIP 路由或路由摘要不可用');
  if (kind === 'handler') {
    const display = lab.EnspLab?.CLI?.HANDLERS?.display;
    if (typeof display !== 'function') return unavailable('未提供公开查询处理器');
    const context = { snap: lab.currentComputeSnapshot(), node, session: {}, lower: 'display rip route' };
    const read = input => {
      try {
        const result = display(input);
        return result.ok && route.test(result.outputs[0].text);
      } catch (error) {
        if (!error.message.includes('toLowerCase')) throw error;
        return false;
      }
    };
    return measure(lab, () => ({ lower: read(context), alias: read({ ...context, cmd: 'dis rip route' }) }));
  }
  if (kind === 'rip') {
    return measure(lab, () => ({ selected: route.test(popup('display rip 1 route')),
      bottom: route.test(bottom('display rip 1 route').text), bare: route.test(popup('display rip route')) }));
  }
  if (kind === 'legacy') {
    if (typeof lab.displayRipText !== 'function') return unavailable('未提供旧版 RIP 查询函数');
    return measure(lab, () => ({ implicit: /^RIP process : 1\b/.test(lab.displayRipText(node)),
      explicit: /^RIP process : 1\b/.test(lab.displayRipText(node, 'display rip')) }));
  }
  return measure(lab, () => ({
    ipBrief: /GE0\/0\/0\s+192\.168\.1\.1\s+up/.test(popup('display ip interface brief')),
    brief: /GE0\/0\/1\s+10\.0\.0\.1\s+up/.test(popup('display interface brief')),
    routes: route.test(popup('display rip route')),
    acl: /Advanced ACL 3100\s+rule 5 permit ip/.test(popup('display acl all')),
    groups: popup('display nat address-group') === 'nat address-group 3 192.0.2.1 192.0.2.9',
    bindings: /interface GE0\/0\/1\s+nat outbound 3100 address-group 3/.test(popup('display nat outbound')),
    topology: /AR_Left\s+AR2220\s+Running/.test(bottom('display topology').text),
    device: /AR_Left AR2220 interfaces:4/.test(bottom('display device').text)
  }));
}

export const probes = {
  '88-1': lab => shape(lab, 'interfaces'),
  '88-2': lab => shape(lab, 'global'),
  '88-3': lab => shape(lab, 'vlan'),
  '88-1:control': lab => query(lab, 'populated'),
  '88-1:empty': lab => shape(lab, 'empty'),
  '89-1': lab => query(lab, 'acl'),
  '89-1:handler': lab => query(lab, 'handler'),
  '89-2': lab => query(lab, 'missing'),
  '89-3': lab => query(lab, 'ospf'),
  '89-4': lab => query(lab, 'rip'),
  '89-4:legacy': lab => query(lab, 'legacy')
};
