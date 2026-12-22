// 保持输入与版本无关。旧版缺少功能时返回前置证据，不用新实现代替旧实现。
import assert from 'node:assert/strict';
import { createMockElement } from './lab.mjs';
import { monitor, panel, points, series } from './gates-r9.mjs';

export function counterCase(lab) {
  const [source, , , router, dest] = lab.startLab('lab-acl');
  lab.handleNodeClick(router.id);
  const hit = () => router.acls[3000].rules[0].matches;
  assert.equal(lab.runPing(source.id, dest.id).result, 'Success');
  assert.equal(hit(), 1);
  const reset = () => lab.runCommand('reset acl counter 3000');
  const first = reset();
  if (hit() !== 0 || !lab.EnspLab?.appStore || !first?.ok) return null;
  const rows = monitor(lab, () => assert.ok(reset().ok), () => ({ hits: hit() }));
  return { rows, source, dest, router, reset, hit };
}

function serverForm(node) {
  const { http, ftp, dns } = node.services;
  return { HttpEnabled: http.enabled, HttpPort: http.port, HttpRoot: http.root, HttpIndex: http.index,
    FtpEnabled: ftp.enabled, FtpPort: ftp.port, FtpRoot: ftp.root, FtpUser: ftp.user, FtpPassword: ftp.password,
    DnsEnabled: dns.enabled, DnsRecords: Object.entries(dns.records).map(entry => entry.join(' ')).join('\n') };
}

export function folderCase(lab, key = 'ftp', draft = true) {
  const [, , , , server] = lab.startLab('lab-acl');
  server.notes = 'user-note';
  lab.saveProjectCopy();
  const fields = serverForm(server);
  if (draft) fields.HttpPort = 8099;
  const inputs = panel(fields);
  const win = { querySelector: selector => selector.startsWith('#srv') ? inputs.querySelector(selector) : null };
  const clear = () => lab.clearServerFolder(win, server, key);
  const rows = monitor(lab, clear, () => ({ port: server.services.http.port, notes: server.notes === 'user-note' }));
  return { rows, fields, win, server, clear };
}

export function networkWindow(lab, router) {
  const win = createMockElement('div');
  const controls = new Map();
  const pick = selector => {
    if (!controls.has(selector)) controls.set(selector, createMockElement('div'));
    return controls.get(selector);
  };
  win.dataset.vrpWindow = router.id;
  win.querySelector = pick;
  const form = pick('[data-vrp-form]'), input = pick('input');
  form.querySelector = pick;
  lab.bindNetworkDeviceWindow(win, router);
  assert.equal(form.listenerCount('submit'), 1);
  return { win, input, output: pick('[data-vrp-output]'), submit(command) {
    input.value = command;
    form.emit('submit');
  } };
}

export function popupCase(lab, limit = true, command = 'save') {
  lab.loadTemplate('campus');
  lab.saveProject();
  const other = lab.state.project.id;
  const [, router] = lab.startLab('lab-static');
  const ui = networkWindow(lab, router);
  ui.submit('save');
  if (!lab.savedProjects().some(entry => entry.id === lab.state.project.id)) return null;
  const key = 'ensp-web-lab-projects-v2';
  const initial = lab.localStorage.getItem(key);
  const hasOther = () => lab.savedProjects().some(item => item.id === other);
  assert.ok(hasOther());
  lab.storageStats.setWriteHook((k, text) => {
    if (limit && k === key && text.length > initial.length) throw Object.assign(Error('capacity'), { name: 'QuotaExceededError' });
  });
  const rows = monitor(lab, () => {
    ui.submit(command);
    if (command !== 'save') lab.saveProject();
  }, () => ({ other: hasOther(), same: lab.localStorage.getItem(key) === initial }));
  lab.storageStats.setWriteHook(null);
  return { rows, router, ui };
}

export function restoreCase(lab, undo = true) {
  const [pc, , sw, router, server] = lab.startLab('lab-acl');
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 64, y: 96 });
  lab.undoTopology();
  const live = node => lab.getNode(node.id);
  if (!live(pc)?.running || !live(server)?.running || lab.state.annotations.length !== 0) return null;
  const metrics = () => [live(router).acls[3000].rules[0].matches, lab.macTable(live(sw)).length, lab.arpTable(live(pc)).length];
  let sent = 0, redone;
  lab.clock.tick(850);
  lab.storageStats.reset();
  const rows = series(() => {
    if (lab.runPing(pc.id, server.id).result === 'Success') sent++;
    if (undo) {
      lab.redoTopology();
      assert.equal(lab.state.annotations.length, 1);
      redone = metrics();
      lab.undoTopology();
      assert.equal(lab.state.annotations.length, 0);
    }
    lab.clock.tick(700);
  }, () => ({ sent, live: metrics(), redo: redone || metrics(), writes: lab.storageStats.sets }));
  return { rows, pc, sw, router, server, live, metrics };
}

export function addresslessCase(lab, fault = 'missing') {
  const [pc, , , router, server] = lab.startLab('lab-acl');
  lab.cli(router, 'sys', 'acl 3100', 'rule 5 permit icmp icmp-type echo', 'quit',
    'acl 3101', 'rule 5 permit icmp icmp-type time-exceeded', 'quit', 'int g0/0/0',
    'traffic-filter inbound acl 3100', 'traffic-filter outbound acl 3101');
  if (fault === 'missing') server.interfaces[0].ip = '';
  if (fault === 'cut') lab.state.links[3].status = 'down';
  const run = () => lab.runTracert(pc.id, server.id);
  let gateways = 0, success = 0;
  const rows = series(() => {
    const result = run();
    gateways += Number(result.hops.some(h => !h.timeout && h.ip === '192.168.10.1'));
    success += Number(result.result === 'Success');
  }, () => ({ gateways, success, echo: router.acls[3100].rules[0].matches, ttl: router.acls[3101].rules[0].matches }));
  return { rows, pc, router, server, run };
}

export function literalCase(lab, mode = 'collision') {
  lab.loadTemplate('empty');
  const ip = '192.168.1.3';
  const client = lab.addDevice('client');
  const alias = lab.addDevice('server', null, { name: mode === 'name' ? 'Alias' : ip });
  const actual = lab.addDevice('server', null, { name: 'Actual' });
  const sw = lab.addDevice('switch');
  for (const [i, node] of [client, alias, actual].entries()) {
    const port = node.interfaces[node === actual ? 1 : 0];
    Object.assign(port, { ip: `192.168.1.${i + 1}`, mask: '24' });
    lab.addLink(node.id, sw.id, { aPort: port.name });
    if (i) Object.assign(node.services.http, { enabled: true, index: i === 1 ? 'ALIAS_PAGE' : 'ACTUAL_PAGE' });
  }
  Object.assign(actual.interfaces[0], { ip: '192.168.2.3', mask: '24' });
  client.dns = ip;
  actual.services.dns = { enabled: true, records: { 'actual.lab': ip } };
  lab.startSimulation();
  const bind = (node, port, action) => lab.cli(node, 'sys', 'acl 3100', `rule 5 ${action} tcp destination-port eq 80`, 'quit',
    `int e0/0/${port}`, 'traffic-filter inbound acl 3100');
  bind(alias, 1, 'permit');
  bind(actual, 2, mode === 'permit' ? 'permit' : 'deny');
  const target = mode === 'dns' ? 'actual.lab' : mode === 'name' ? 'Alias' : ip;
  const find = () => lab.findEndpointTargetInfo(target, client);
  let aliasPage = 0, actualPage = 0, blocked = 0, correct = 0;
  const rows = series(() => {
    const response = lab.simulateHttpRequest(client, target);
    aliasPage += Number(response.includes('ALIAS_PAGE'));
    actualPage += Number(response.includes('ACTUAL_PAGE'));
    blocked += Number(response.includes('ACL 3100'));
    const info = find();
    const trace = lab.runTracert(client.id, info.node.id, { destIp: info.ip });
    correct += Number(trace.hops.at(-1)?.ip === ip);
  }, () => ({ aliasPage, actualPage, blocked, correct, a: alias.acls[3100].rules[0].matches, b: actual.acls[3100].rules[0].matches }));
  return { rows, alias, actual, client, find, ip };
}

async function deviceZip(lab, router) {
  const raw = lab.buildConfig(router);
  const archive = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: raw }]);
  const decoded = await lab.readZipEntryText(archive, 'vrpcfg.cfg');
  assert.equal(decoded, raw);
  lab.applyVrpConfig(router, decoded);
  return decoded;
}

export async function processCase(lab, split = true, crlf = false, protocol = 'ospf') {
  const [first, router, peer, last] = lab.startLab('lab-static');
  const ospf = protocol === 'ospf';
  for (const [node, index] of [[router, 1], [peer, 2]]) {
    const commands = ospf
      ? ['ospf 1', 'area 0', `network 192.168.${index}.0 0.0.0.255`, 'network 10.0.0.0 0.0.0.3']
      : ['rip 1', 'version 2', `network 192.168.${index}.0`, 'network 10.0.0.0'];
    lab.cli(node, 'sys', `undo ip route-static 192.168.${3 - index}.0 24`, ...commands);
  }
  const target = ospf ? '  network 10.' : ' network 10.';
  const header = ospf ? 'ospf 1\n area 0' : 'rip 1';
  const replacement = split ? `#\n! keep\n${header}\n${target}` : `! keep\n${target}`;
  const original = lab.buildConfig(router).replace(target, replacement).replaceAll('\n', crlf ? '\r\n' : '\n');
  assert.ok(original.includes('! keep'));
  lab.cli(router, 'sys');
  const ping = () => Number(lab.runPing(first.id, last.id).result === 'Success');
  let initial = 0, before = 0, after = 0, identity = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(router, original);
    initial += ping();
    lab.runCommand(ospf ? 'ospf 1 router-id 1.1.1.1' : 'rip 5');
    before += ping();
    const text = await deviceZip(lab, router);
    after += ping();
    identity += Number(ospf ? router.ospf.routerId === '1.1.1.1' : router.rip.process === '5');
    if (points.includes(i)) rows.push({ initial, before, after, identity, networks: router[protocol].networks.length,
      kept: text.includes('! keep'), length: text.length });
    lab.runCommand('return');
    lab.runCommand('sys');
  }
  return { rows, router, ping, reload: () => deviceZip(lab, router) };
}

export function duplicateCase(lab, kind = 'ppp', popup = false) {
  const [, router] = lab.startLab('lab-static');
  const ppp = kind === 'ppp';
  const view = ppp ? 'interface Serial0/0/0' : 'interface Eth-Trunk 1';
  const command = ppp ? 'ppp authentication-mode chap' : 'trunkport GigabitEthernet0/0/1';
  const other = ppp ? 'ppp chap user alice' : 'trunkport GigabitEthernet0/0/2';
  lab.applyVrpConfig(router, 'sysname R\n! keep\nreturn');
  lab.handleNodeClick(router.id);
  const ui = popup ? networkWindow(lab, router) : null;
  const run = value => popup ? ui.submit(value) : lab.runCommand(value);
  run('sys');
  run(view);
  if (ppp) run('link-protocol ppp');
  run(command);
  const items = () => ppp ? router.interfaces.find(port => /^serial0\/0\/0$/i.test(port.name)).ppp : router.trunkPorts;
  assert.equal(items().length, 1);
  const length = lab.buildConfig(router).length;
  const rows = monitor(lab, () => run(command), () => ({ count: items().length, raw: lab.buildConfig(router).length - length }));
  return { rows, router, items, command, other, view, run, reload: () => deviceZip(lab, router) };
}

// mock DOM 不会像真实 innerHTML 那样销毁原按钮。每轮重新绑定一个全新按钮，避免监听累积的假阳性。
function inspectorAction(lab, id, bind) {
  const original = lab.document.getElementById;
  const button = createMockElement('button');
  lab.document.getElementById = key => key === id ? button : original(key);
  try { bind(); } finally { lab.document.getElementById = original; }
  assert.equal(button.listenerCount('click'), 1);
  button.click();
}

export function clearCase(lab) {
  const [a, , , b] = lab.startLab('lab-static');
  const clear = () => inspectorAction(lab, 'clearPackets', () => lab.bindTopologyInspector());
  const rows = monitor(lab, clear, () => ({ packets: lab.state.packets.length }));
  return { rows, a, b, clear };
}

export function resizeCase(lab) {
  lab.startLab('campus');
  const stage = lab.state.stage;
  const rows = monitor(lab, () => lab.resizeStage(stage.width, stage.height), () => ({ sameStage: lab.state.stage === stage }));
  return { rows, stage };
}

export function noteCase(lab) {
  lab.loadTemplate('empty');
  lab.addAnnotationAt({ x: 140.45, y: 246.62 });
  const note = lab.state.annotations[0];
  const position = () => [note.x, note.y];
  const initial = position();
  const apply = (patch = {}) => {
    const markup = lab.annotationInspector(note);
    for (const k of ['X', 'Y']) {
      const value = markup.match(new RegExp(`id="annotation${k}"[^>]*value="([^"]+)"`))[1];
      lab.document.getElementById('annotation' + k).value = String(patch[k] ?? value);
    }
    lab.document.getElementById('annotationText').value = patch.text ?? note.text;
    inspectorAction(lab, 'applyAnnotation', () => lab.bindAnnotationInspector(note));
  };
  const rows = monitor(lab, () => apply(), () => ({ position: position() }));
  return { rows, note, initial, apply };
}
