// 冻结样本与两个入口共用输入。前置不成立时返回 null，不将不具备观测能力的旧版判为通过。
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createMockElement } from './lab.mjs';
import { monitor, startMeter, series, points, copy } from './gates-r9.mjs';

async function asyncSeries(action, read) {
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    await action(i);
    if (points.includes(i)) rows.push(copy(read(i)));
  }
  return rows;
}

function leaseLab(lab) {
  lab.loadTemplate('empty');
  const pc = lab.addDevice('pc', null, { running: true });
  const router = lab.addDevice('router', null, { running: true });
  lab.addLink(pc.id, router.id);
  lab.cli(router, 'sys', 'dhcp enable', 'ip pool LAB', 'network 192.168.55.0 mask 255.255.255.0',
    'quit', 'int g0/0/0', 'ip address 192.168.55.1 24', 'dhcp select global');
  lab.startSimulation();
  lab.saveProjectCopy();
  const result = lab.requestDhcpLease(pc);
  assert.ok(result.ok && pc.dhcpLease?.ip === '192.168.55.2');
  return { pc, router };
}

// 属性栏会重绘；临时使用新输入框，避免测试 DOM 按 ID 复用已拆除的绑定。
export function changeAddress(lab, node, key, value) {
  const original = lab.document.getElementById;
  const input = createMockElement('input');
  lab.document.getElementById = id => id === key ? input : original(id);
  try { lab.bindNodeInspector(node); } finally { lab.document.getElementById = original; }
  assert.equal(input.listenerCount('change'), 1);
  input.value = value;
  input.emit('change');
  return input.value;
}

export function maskCase(lab, ipOnly = false) {
  const { pc } = leaseLab(lab);
  lab.handleNodeClick(pc.id);
  const original = pc.dhcpLease;
  const rows = monitor(lab, i => ipOnly ? changeAddress(lab, pc, 'nodeIp', ` ${original.ip} `)
    : changeAddress(lab, pc, 'nodeMask', i % 2 ? '24' : '255.255.255.0'),
  () => ({ lease: pc.dhcpLease === original, mask: pc.interfaces[0].mask, ip: pc.interfaces[0].ip }));
  return { rows, pc };
}

export function boundsCase(lab) {
  lab.loadTemplate('empty');
  lab.resizeStage(1800, 1100);
  lab.addAnnotationAt({ x: 125.5, y: 246.75 });
  lab.addAnnotationAt({ x: 1400.45, y: 1000.5 });
  const [near, far] = lab.state.annotations;
  const large = [far.x, far.y];
  let outside = 0, kept = 0, restored = 0;
  const rows = series(i => {
    if (i > 1) {
      lab.resizeStage(1800, 1100);
      // 每次都从同一边界条件开始，不把第二次没有越界输入计为成功。
      [far.x, far.y] = large;
    }
    lab.resizeStage(900, 600);
    lab.clock.tick(700);
    outside += Number(far.x > lab.maxNodeX() || far.y > lab.maxNodeY());
    kept += Number(near.x === 125.5 && near.y === 246.75);
    const saved = lab.serialize().annotations[1];
    restored += Number(saved.x === 790 && saved.y === 510);
  }, () => ({ outside, kept, restored, x: far.x, y: far.y }));
  return { rows, near, far };
}

function endpointWindow(lab, node) {
  const win = createMockElement();
  win.dataset.endpointWindow = node.id;
  const inputs = new Map();
  const field = selector => {
    if (!inputs.has(selector)) inputs.set(selector, createMockElement('input'));
    return inputs.get(selector);
  };
  win.querySelector = field;
  field('[data-pc-form]').querySelector = field;
  const port = node.interfaces.find(p => p.ip) || node.interfaces[0];
  const input = key => field(`#pc${key}-${node.id}`);
  for (const [key, value] of Object.entries({ Ip: port.ip, Mask: port.mask, Dns: node.dns, Gateway: node.gateway,
    Mac: node.mac || lab.fakeMac(node.id) })) input(key).value = value || '';
  lab.bindEndpointWindow(win, node);
  return { win, field, input };
}

export function renewCase(lab, button = false) {
  const { pc, router } = leaseLab(lab);
  const { field, win, input } = endpointWindow(lab, pc);
  const original = pc.dhcpLease;
  input('Dns').value = '192.168.55.100';
  const renew = () => button ? field('[data-dhcp-pc]').click() : lab.runEndpointCommand(win, pc, 'ipconfig /renew');
  if (button && !field('[data-dhcp-pc]').listenerCount('click')) return null;
  const rows = monitor(lab, renew, () => ({ same: original === pc.dhcpLease, ip: pc.interfaces[0].ip,
    draft: input('Dns').value === '192.168.55.100' }));
  return { rows, pc, router, renew, field, input, win };
}

export async function folderPickCase(lab, key = 'ftp', draft = '8099') {
  const [, , , , server] = lab.startLab('lab-acl');
  const { http, ftp, dns } = server.services;
  const controls = new Map();
  for (const [name, value] of Object.entries({ HttpEnabled: http.enabled, HttpPort: http.port, HttpRoot: http.root,
    HttpIndex: http.index, FtpEnabled: ftp.enabled, FtpPort: ftp.port, FtpRoot: ftp.root, FtpUser: ftp.user,
    FtpPassword: ftp.password, DnsEnabled: dns.enabled, DnsRecords: Object.entries(dns.records).map(p => p.join(' ')).join('\n') })) {
    controls.set(`#srv${name}-${server.id}`, { value: String(value ?? ''), checked: Boolean(value), focus() {} });
  }
  const win = { querySelector: selector => controls.get(selector) || null };
  const port = win.querySelector(`#srvHttpPort-${server.id}`);
  const pick = async (content = 'OK', name = 'demo') => {
    lab.pickServerFolder(win, server, key);
    const input = lab.document.body.children.at(-1);
    input.files = content == null ? [] : [{ name: 'index.html', type: 'text/html', size: content.length, lastModified: 100,
      webkitRelativePath: `${name}/index.html`, slice: () => ({ text: async () => content }) }];
    await input.emit('change');
  };
  await pick();
  const files = server.services[key].files;
  if (files?.[0]?.content !== 'OK') return null;
  server.notes = 'my note';
  lab.saveProjectCopy();
  port.value = draft;
  const read = startMeter(lab);
  const rows = await asyncSeries(async () => { await pick(); lab.clock.tick(700); }, () => ({ ...read(),
    same: files === server.services[key].files, port: server.services.http.port, notes: server.notes === 'my note', draft: port.value }));
  return { rows, pick, port, server, win };
}

// 与重复选择相反，已有设备原文时每次选择真正不同的目录都必须改到当前服务对象。
export async function changedFolderCase(lab, key = 'http') {
  const ready = await folderPickCase(lab, key, '80');
  if (!ready) return null;
  const { pick, server } = ready;
  lab.applyVrpConfig(server, lab.buildConfig(server));
  if (!server.rawConfig) return null;
  lab.saveProjectCopy();
  const read = startMeter(lab);
  let served = 0, persisted = 0, text = 0;
  const rows = await asyncSeries(async i => {
    const folder = `folder${i}`, body = `body-${i}`;
    await pick(body, folder);
    lab.clock.tick(700);
    const current = service => service?.root === folder && service.files[0]?.content === body;
    served += Number(current(server.services[key]));
    const stored = JSON.parse(lab.localStorage.getItem('ensp-web-lab-autosave-v2'));
    persisted += Number(current(stored.nodes.find(n => n.id === server.id).services[key]));
    text += Number(lab.buildConfig(server).includes(`root ${folder}`));
  }, () => ({ ...read(), served, persisted, text }));
  return { rows, server };
}

export function nicCase(lab, mode = 'switch') {
  lab.loadTemplate('empty');
  const server = lab.addDevice('server');
  Object.assign(server.interfaces[1], { ip: '192.168.2.1', mask: '24' });
  lab.handleNodeClick(server.id);
  lab.clock.flushRaf();
  lab.saveProjectCopy();
  const { win, field, input } = endpointWindow(lab, server);
  if (!win._refreshEndpoint) return null;
  const editor = lab.document.getElementById('configEditor');
  const original = lab.buildConfig(server);
  const mask = mode === 'different' ? '25' : '24';
  const next = mode === 'same' ? original.replace('192.168.2.1', '192.168.2.2')
    : original.replace('interface Ethernet0/0/1', `interface Ethernet0/0/1\n ip address 10.0.1.1 ${mask}`);
  assert.notEqual(original, next);
  const applyText = text => {
    editor.value = text;
    lab.applyConfig();
    lab.clock.flushRaf();
    lab.clock.tick(700);
  };
  let wrong = 0, retained = 0, shown = 0, writes = 0, edits = 0, oldMask = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    if (i > 1) applyText(original);
    if (input('Ip').value !== '192.168.2.1' || server.interfaces[1].ip !== '192.168.2.1') return null;
    input('Mask').value = '16';
    applyText(next);
    if (server.interfaces[mode === 'same' ? 1 : 0].ip !== (mode === 'same' ? '192.168.2.2' : '10.0.1.1')) return null;
    shown += Number(input('Ip').value === (mode === 'same' ? '192.168.2.2' : '10.0.1.1'));
    oldMask += Number(input('Mask').value === '16');
    const read = startMeter(lab);
    field('[data-apply-pc]').click();
    lab.clock.flushRaf();
    lab.clock.tick(700);
    const delta = read();
    writes += delta.writes;
    edits += delta.edits;
    wrong += Number(server.interfaces[0].mask === '16');
    retained += Number(server.interfaces[1].mask === '16');
    if (points.includes(i)) rows.push({ shown, oldMask, wrong, retained, writes, edits });
  }
  return { rows, server, input, field, win, editor, original };
}

export function ripCase(lab, mode = 'link') {
  lab.loadTemplate('empty');
  const [a, b, sw, pc] = ['router','router','switch','pc'].map(t => lab.addDevice(t));
  for (const [node, i, ip] of [[a,0,'10.1.0.1'], [b,0,'10.1.0.2'], [a,1,'192.168.2.254'], [b,1,'192.168.2.1'], [pc,0,'192.168.2.10']]) {
    Object.assign(node.interfaces[i], { ip, mask: '24' });
  }
  pc.gateway = '192.168.2.1';
  lab.addLink(a.id, b.id);
  const main = lab.addLink(a.id, sw.id);
  const backup = lab.addLink(b.id, sw.id);
  lab.addLink(pc.id, sw.id);
  lab.startSimulation();
  for (const node of [a,b]) lab.cli(node, 'sys', 'rip 1', 'version 2', 'network 10.0.0.0', 'network 192.168.2.0');
  const ping = () => lab.runPing(a.id, pc.id);
  const table = () => lab.displayRoutingTableText(a);
  if (ping().result !== 'Success') return null;
  if (mode === 'local') a.interfaces[1].status = 'down';
  if (mode === 'link') main.status = 'down';
  if (mode === 'peer') sw.interfaces[0].status = 'down';
  let direct = 0, rip = 0, sent = 0, via = 0;
  const rows = series(() => {
    const text = table();
    direct += Number(text.includes('192.168.2.0/24 Direct'));
    rip += Number(/192\.168\.2\.0\/24 RIP .*via 10\.1\.0\.2/.test(text));
    const result = ping();
    sent += Number(result.result === 'Success');
    via += Number(result.result === 'Success' && result.pathIds?.includes(b.id));
  }, () => ({ direct, rip, sent, via }));
  return { rows, main, backup, a, b, sw, pc, table, ping };
}

export function sourceCase(lab, mode = 'off') {
  const [, a, b, pc] = lab.startLab('lab-static');
  lab.cli(b, 'sys', 'undo ip route-static 192.168.1.0 24 10.0.0.1', 'acl 3100', 'rule 5 permit icmp icmp-type time-exceeded',
    'quit', 'int g0/0/0', 'traffic-filter outbound acl 3100');
  if (b.routes.length || !b.acls[3100]?.rules.length) return null;
  if (mode === 'off' || mode === 'forced') pc.running = false;
  if (mode === 'cut') lab.state.links.at(-1).status = 'down';
  const send = (options = {}) => lab.runTracert(a.id, mode === 'unknown' ? '192.168.2.200' : pc.id, options);
  let source = 0, first = 0, success = 0;
  const rows = series(() => {
    const packet = send(mode === 'forced' ? { sourceIp: '10.0.0.1' } : {});
    source += Number(packet.sourceIp === '10.0.0.1');
    first += Number(packet.hops[0]?.ip === '10.0.0.2' && !packet.hops[0].timeout);
    success += Number(packet.result === 'Success');
  }, () => ({ source, first, success, hits: b.acls[3100].rules[0].matches }));
  return { rows, a, b, pc, send };
}

// 按深度独立建链，不从路径名或字符串中的分隔符推断三层转发次数。
export function ttlCase(lab, routed = false) {
  lab.loadTemplate('empty');
  const end = lab.addDevice(routed ? 'router' : 'pc', null, { running: true });
  const relay = lab.addDevice(routed ? 'router' : 'switch', null, { running: true });
  lab.startSimulation();
  const rows = points.map(depth => {
    const nodes = Array.from({ length: depth + 2 }, (_, i) => ({ ...copy(!i || i > depth ? end : relay), id: `n${i + 1}`, name: `Hop${i}` }));
    const links = [];
    for (let i = 0; i <= depth; i++) {
      const a = nodes[i], b = nodes[i + 1], left = a.interfaces[i ? 1 : 0], right = b.interfaces[0];
      if (routed || !i) Object.assign(left, { ip: `10.0.${i}.1`, mask: '24' });
      if (routed || i === depth) Object.assign(right, { ip: `10.0.${routed ? i : 0}.2`, mask: '24' });
      if (routed && i < depth) a.routes.push({ dest: `10.0.${depth}.0`, mask: '24', nextHop: right.ip });
      if (routed && i > 0) b.routes.push({ dest: '10.0.0.0', mask: '24', nextHop: left.ip });
      links.push({ id: `l${i + 1}`, a: a.id, b: b.id, aPort: left.name, bPort: right.name, status: 'up', cable: 'Auto', bandwidth: 1000, latency: 1, loss: 0 });
    }
    lab.state.nodes = nodes;
    lab.state.links = links;
    lab.rebuildLinkIndex();
    const packet = lab.runPing(nodes[0].id, nodes.at(-1).id);
    const text = (routed ? lab.formatVrpPing : lab.formatPcPing)(packet, nodes.at(-1));
    return { depth, ok: packet.result === 'Success', ttl: Number(text.match(/ttl=(\d+)/i)?.[1]) || null };
  });
  return { rows };
}

const binding = 'mac-vlan mac-address 5489-9801-0001 priority 3';
const other = 'mac-vlan mac-address 5489-9801-0002 priority 4';
export function macCase(lab, alternate = true) {
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  lab.applyVrpConfig(sw, `sysname SW\nvlan 10\n ${binding}\n ${other}\n#\n! keep\nreturn`);
  lab.cli(sw, 'sys', 'vlan 10');
  if (sw.macVlans?.length !== 2) return null;
  lab.saveProjectCopy();
  lab.cli(sw, 'sys', 'vlan 10');
  const original = lab.buildConfig(sw);
  const rows = monitor(lab, i => {
    const result = lab.runCommand(alternate && i % 2 ? binding : other);
    if (result?.ok === false) throw Error(result.error);
  },
    () => ({ count: sw.macVlans.length, sameText: lab.buildConfig(sw) === original, first: sw.macVlans[0].priority }));
  return { rows, sw, binding, other };
}

export async function vlanCase(lab, id = '010', eol = '\n') {
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  lab.cli(sw, 'sys');
  const original = ['#', 'sysname SW', '#', 'vlan 20', '#', `vlan ${id}`, ` ${binding}`, '#', '! keep', 'return'].join(eol);
  const reload = async () => {
    const raw = lab.buildConfig(sw);
    const blob = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw }]);
    const text = await lab.readZipEntryText(blob, 'vrpcfg.cfg');
    assert.equal(text, raw);
    lab.applyVrpConfig(sw, text);
    return text;
  };
  let removed = 0, alive = 0, kept = 0, mac = 0, bytes = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(sw, original);
    if (!sw.vlans.includes('10') || sw.macVlans?.length !== 1) return null;
    lab.runCommand('undo vlan 10');
    if (sw.vlans.includes('10') || sw.macVlans.length) return null;
    removed++;
    const raw = await reload();
    alive += Number(sw.vlans.includes('10'));
    mac += Number(sw.macVlans.length > 0);
    kept += Number(raw.includes('! keep') && sw.vlans.includes('20'));
    bytes += raw.length;
    if (points.includes(i)) rows.push({ removed, alive, mac, kept, length: raw.length, bytes });
  }
  return { rows, original, sw, reload };
}

export const importText = (lab, text) => lab.importProject({ target: { files: [new File([text], 'view.txt')] } });
export async function queryCase(lab, command = 'disp ip int br') {
  const [a, r, , b] = lab.startLab('lab-static');
  const text = [`<${r.name}>system-view`, `[${r.name}]${command}`];
  if (/^dis/.test(command)) text.push('Interface  IP Address/Mask  Physical  Protocol', 'GE0/0/0 192.168.1.1/24 up up');
  lab.saveProjectCopy();
  const ping = () => lab.endpointReachabilityStatus(a.id, b.id, { countAcl: false }).ok;
  if (!ping()) return null;
  const read = startMeter(lab);
  let lost = 0, stopped = 0, refused = 0;
  const rows = await asyncSeries(async () => {
    // 直接测试可比的解析/合并边界；当前入口另走实际 File 事件，不让旧版 FileReader 前置影响判定。
    try {
      const parsed = lab.parseVrpTranscriptBundle(text.join('\n'), 'view.txt');
      if (parsed) lab.applyConfigBundle(parsed);
    } catch (error) {
      if (!/没有可应用/.test(error.message)) throw error;
      refused++;
    }
    lab.clock.tick(700);
    const router = lab.getNode(r.id);
    lost += Number(!router?.routes.length || !router?.interfaces.some(iface => iface.ip === '192.168.1.1'));
    stopped += Number(!ping());
  }, () => ({ ...read(), lost, stopped, refused }));
  return { rows, a, r, b, ping };
}

export function partialCase(lab) {
  lab.loadTemplate('empty');
  lab.saveProject();
  const otherId = lab.state.project.id;
  lab.loadTemplate('lab-static');
  lab.saveProject();
  const sourceId = lab.state.project.id;
  lab.clock.tick(850);
  let failed = 0;
  lab.storageStats.setWriteHook(key => {
    if (key !== 'ensp-web-lab-autosave-v2') return;
    failed++;
    throw Object.assign(Error('limit'), { name: 'QuotaExceededError' });
  });
  const first = lab.saveProjectCopy();
  const id = lab.savedProjects()[0]?.id;
  if (!id || failed !== 1 || lab.savedProjects().length !== 3 || lab.state.project.id !== sourceId) return null;
  failed = 0;
  const rows = monitor(lab, () => lab.saveProjectCopy(), () => {
    const list = lab.savedProjects();
    return { failed, count: list.length, sameCopy: list[0].id === id, active: lab.state.project.id === sourceId,
      other: list.some(item => item.id === otherId), source: list.some(item => item.id === sourceId) };
  });
  lab.storageStats.setWriteHook(null);
  return { rows, first, id, otherId, sourceId };
}

export function clientCase(lab, mode = 'panel') {
  lab.loadTemplate('empty');
  const client = lab.addDevice('client'), server = lab.addDevice('server');
  Object.assign(client.interfaces[0], { ip: '10.1.1.2', mask: '24' });
  Object.assign(server.interfaces[0], { ip: '10.1.1.1', mask: '24' });
  lab.addLink(client.id, server.id);
  server.services.http.enabled = true;
  server.services.dns = { enabled: true, records: { 'www.lab.local': '10.1.1.1' } };
  client.dns = '10.1.1.1';
  lab.startSimulation();
  lab.saveProjectCopy();
  const out = createMockElement();
  const window = { querySelector: k => k.startsWith('#') ? { value: k.startsWith('#clientHost') ? 'www.lab.local'
    : k.startsWith('#clientPort') ? '80' : '/' } : out };
  let ok = 0, warned = 0;
  const manager = lab.EnspLab?.lifecycleManager;
  const rows = monitor(lab, () => {
    out.textContent = '';
    if (mode === 'console') lab.runEndpointCommand(window, client, 'http www.lab.local');
    else lab.runClientHttpGet(window, client);
    ok += Number(out.textContent.includes('200 OK'));
    warned += Number(!!manager?.getUnsavedState().needsUnloadWarning);
  }, () => ({ ok, warned: manager ? warned : null }));
  return { rows, client, server, window };
}

export function restoredSaveCase(lab, restore = true) {
  lab.startLab('lab-static');
  lab.saveProjectCopy();
  lab.clock.tick(850);
  const saved = copy(lab.savedProjects()[0].data);
  if (restore) {
    lab.addAnnotationAt({ x: 160, y: 240 });
    lab.undoTopology();
  }
  lab.clock.tick(850);
  const current = copy(lab.serialize());
  if (!isDeepStrictEqual(saved.nodes, current.nodes) || current.annotations.length || !lab.state.running) return null;
  const reordered = JSON.stringify(saved.nodes) !== JSON.stringify(current.nodes);
  const rows = monitor(lab, () => lab.saveProject(), () => ({ reordered, power: lab.state.nodes.every(n => n.running) }));
  return { rows };
}

export function lateBackupCase(lab, mode = 'broken') {
  const key = 'ensp-web-lab-autosave-v2';
  lab.loadTemplate('empty');
  lab.saveProject();
  lab.clock.tick(850);
  const valid = lab.localStorage.getItem(key);
  assert.ok(JSON.parse(valid).nodes);
  const raw = mode === 'valid' ? valid : mode === 'nested' ? '{"version":2,"nodes":[{"id":"n1","interfaces":42}]}' : '{"damaged":';
  const read = startMeter(lab);
  let overwritten = 0, retained = 0;
  const rows = series(i => {
    lab.addAnnotationAt({ x: 160 + i, y: 245 });
    // 第二个页面的写入不计入本页面自身的存储写入量。
    lab.rawStorage.set(key, raw);
    lab.clock.tick(700);
    overwritten += Number(lab.localStorage.getItem(key) !== raw);
    retained += Number(lab.state.annotations.length === i);
  }, () => ({ ...read(), overwritten, retained, protected: lab.state.corruptedSavedRaw === raw }));
  return { rows, key, raw, valid };
}
