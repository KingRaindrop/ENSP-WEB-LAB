// 一份探针同时用于冻结包与候选页面；这里只采集实际结果，不按版本修改输入。
import assert from 'node:assert/strict';

export const points = Object.freeze([1, 2, 4, 8, 16, 32]);
export const valuesAt = fn => points.map(fn);
export const constant = value => valuesAt(() => value);
export const copy = value => JSON.parse(JSON.stringify(value));

export function series(step, sample) {
  const data = [];
  for (let i = 1; i <= points.at(-1); i++) {
    step(i);
    if (points.includes(i)) data.push(copy(sample(i)));
  }
  return data;
}

// 计数前先排空准备动作的自动保存；每次操作都跨越 650ms 防抖，不允许延迟写盘掩盖问题。
export function startMeter(lab) {
  lab.clock.tick(850);
  lab.storageStats.reset();
  const read = () => {
    const revisions = lab.EnspLab?.appStore?.revisions;
    return {
      history: lab.state.history.length, redo: lab.state.redoHistory.length,
      writes: lab.storageStats.sets + lab.storageStats.removes, events: lab.state.events.length,
      edits: revisions?.editRev, network: revisions?.networkRev, runtime: revisions?.runtimeRev
    };
  };
  const base = read();
  const original = lab.EnspLab?.lifecycleManager?.editProbe();
  return () => {
    const now = read();
    const delta = Object.fromEntries(Object.keys(base).map(key => [key, base[key] == null ? null : now[key] - base[key]]));
    return { ...delta, unchanged: original == null ? null : original === lab.EnspLab.lifecycleManager.editProbe() };
  };
}

export function monitor(lab, action, detail = () => ({})) {
  const measure = startMeter(lab);
  return series(i => { action(i); lab.clock.tick(700); }, i => ({ ...measure(), ...detail(i) }));
}

export const quiet = { history: 0, redo: 0, writes: 0, events: 0, edits: 0, network: 0, runtime: 0, unchanged: true };
export function assertQuiet(rows, details = {}) {
  assert.deepEqual(rows, constant({ ...quiet, ...details }));
}

export function panel(values) {
  return { querySelector(selector) {
    const key = selector.match(/^#(?:pc|srv)(\w+)-/)[1];
    assert.ok(Object.hasOwn(values, key), `缺少表单字段 ${key}`);
    return { value: String(values[key] ?? ''), checked: Boolean(values[key]), focus() {} };
  } };
}

export function endpointCase(lab) {
  lab.loadTemplate('empty');
  const pc = lab.addDevice('pc', null, { running: true });
  const router = lab.addDevice('router', null, { running: true });
  lab.addLink(pc.id, router.id);
  lab.cli(router, 'sys', 'dhcp enable', 'ip pool LAB', 'network 192.168.55.0 mask 24', 'quit',
    'int g0/0/0', 'ip address 192.168.55.1 24', 'dhcp select global');
  lab.startSimulation();
  pc.notes = 'KEEP';
  lab.saveProjectCopy();
  assert.ok(lab.requestDhcpLease(pc).ok);
  const fields = { Ip: pc.interfaces[0].ip, Mask: pc.interfaces[0].mask, Gateway: pc.gateway, Dns: pc.dns, Mac: pc.mac || lab.fakeMac(pc.id) };
  assert.equal(fields.Ip, '192.168.55.2');
  const apply = () => lab.applyEndpointConfig(panel(fields), pc);
  const rows = monitor(lab, apply, () => ({ lease: !!pc.dhcpLease, notes: pc.notes === 'KEEP' }));
  return { rows, pc, fields, apply };
}

export function servicesCase(lab) {
  const [client, , , , server] = lab.startLab('lab-acl');
  const { http, ftp, dns } = server.services;
  const fields = {
    HttpEnabled: http.enabled, HttpPort: http.port, HttpRoot: http.root, HttpIndex: http.index,
    FtpEnabled: ftp.enabled, FtpPort: ftp.port, FtpRoot: ftp.root, FtpUser: ftp.user, FtpPassword: ftp.password,
    DnsEnabled: dns.enabled, DnsRecords: lab.formatDnsRecords(dns.records)
  };
  client.type = 'client';
  server.notes = 'KEEP';
  lab.saveProjectCopy();
  const apply = () => lab.applyServerServices(panel(fields), server);
  const rows = monitor(lab, apply, () => ({ notes: server.notes === 'KEEP', port: server.services.http.port }));
  return { rows, client, server, fields, apply };
}

export function powerCase(lab, running = true) {
  const [first, second] = lab.startLab('lab-static');
  lab.clearSelection();
  if (!running) lab.pauseSimulation();
  const rows = monitor(lab, () => running ? lab.startSimulation() : lab.pauseSimulation(),
    () => ({ power: lab.state.nodes.every(n => n.running === running) }));
  return { rows, first, second };
}

export function layoutCase(lab) {
  lab.startLab('lab-static');
  lab.saveUiState();
  const rows = monitor(lab, () => lab.saveUiState());
  return { rows };
}

export function zoomCase(lab) {
  lab.startLab('lab-static');
  const viewport = lab.document.getElementById('stageViewport');
  viewport.scrollLeft = 100;
  viewport.scrollTop = 50;
  lab.setZoom(1);
  const rows = monitor(lab, i => lab.zoomAtViewportPoint(i % 2 ? 1.1 : 1, 90, 60), () => {
    const layout = JSON.parse(lab.localStorage.getItem('ensp-web-lab-ui-v1'));
    return { final: layout.zoom === lab.state.zoom && layout.stageScrollLeft === viewport.scrollLeft && layout.stageScrollTop === viewport.scrollTop };
  });
  return { rows, viewport };
}

export function bundleCase(lab) {
  const [a, , , router, b] = lab.startLab('lab-acl');
  const bundle = { mode: 'config-bundle', configs: [{ name: router.name, config: lab.buildConfig(router) }], endpoints: [], dnsRecords: [] };
  lab.applyConfigBundle(bundle);
  assert.equal(lab.runPing(a.id, b.id).result, 'Success');
  const first = lab.getNode(router.id);
  lab.handleNodeClick(first.id);
  const apply = () => lab.applyConfigBundle(bundle);
  const rows = monitor(lab, apply, () => ({ hits: lab.getNode(first.id).acls[3000].rules[0].matches,
    sameNode: lab.getNode(first.id) === first, selected: lab.state.selected?.id === first.id }));
  return { rows, bundle, a, b, router: first, apply };
}

export function saveCase(lab, limited = true) {
  const key = 'ensp-web-lab-projects-v2';
  lab.loadTemplate('campus');
  lab.saveProject();
  const other = lab.state.project.id;
  lab.loadTemplate('lab-static');
  lab.saveProjectCopy();
  lab.clock.tick(850);
  lab.saveProject();
  const original = lab.localStorage.getItem(key);
  const hasOther = () => lab.savedProjects().some(item => item.id === other);
  assert.ok(hasOther());
  lab.storageStats.setWriteHook((name, text) => {
    if (limited && name === key && text.length > original.length) throw Object.assign(Error('quota'), { name: 'QuotaExceededError' });
  });
  const rows = monitor(lab, () => lab.saveProject(), () => ({ other: hasOther(), same: original === lab.localStorage.getItem(key) }));
  lab.storageStats.setWriteHook(null);
  return { rows, other };
}

export async function draftCase(lab, hide = true, extra = '') {
  const [, left, right] = lab.startLab('lab-static');
  lab.saveProjectCopy();
  const select = id => { lab.handleNodeClick(id); lab.clock.flushRaf(); };
  select(left.id);
  const editor = lab.document.getElementById('configEditor');
  const original = editor.value;
  lab.cli(left, 'sys', 'sysname BRANCH');
  lab.clock.flushRaf();
  assert.match(editor.value, /sysname BRANCH/);
  editor.value = original + extra;
  if (hide) select(right.id);
  const manager = lab.EnspLab?.lifecycleManager;
  // 旧版没有按设备保存草稿时，不将“已丢失输入而不询问”计作通过。
  if (!manager?.draftDeviceIds || (hide && !manager.draftDeviceIds().has(left.id))) return null;
  lab.undoTopology();
  lab.clock.tick(850);
  lab.storageStats.reset();
  let count = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { count++; return 'cancel'; };
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    await lab.requestProjectSwitch(() => true);
    lab.clock.tick(700);
    if (points.includes(i)) rows.push({ count, warning: manager.getUnsavedState().needsUnloadWarning,
      history: lab.state.history.length, redo: lab.state.redoHistory.length, writes: lab.storageStats.sets });
  }
  lab.redoTopology();
  select(left.id);
  return { rows, displayed: editor.value === lab.buildConfig(lab.getNode(left.id)), retained: editor.value === original + extra };
}

export function traceCase(lab, action = 'permit', fault = 'down') {
  const [source, , , router, dest] = lab.startLab('lab-acl');
  lab.cli(router, 'sys', 'acl 3100', `rule 5 ${action} icmp icmp-type echo`, 'quit',
    'acl 3101', 'rule 5 permit icmp icmp-type time-exceeded', 'quit', 'int g0/0/0',
    'traffic-filter inbound acl 3100', 'traffic-filter outbound acl 3101');
  if (fault === 'down') lab.state.links[3].status = 'down';
  if (fault === 'off') lab.setNodePower(dest, false);
  if (fault === 'loss') lab.state.links[3].loss = 100;
  if (fault === 'before') lab.state.links[2].loss = 100;
  let trace;
  const hit = id => router.acls[id].rules[0].matches;
  const rows = series(() => { trace = lab.runTracert(source.id, dest.id); }, () => ({
    echo: hit(3100), ttl: hit(3101), acl: /ACL 3100/.test(trace.reason), arrived: trace.result === 'Success',
    first: trace.hops[0]?.ip === '192.168.10.1' && !trace.hops[0].timeout
  }));
  return { rows, source, router, dest };
}

export function dnsCase(lab, mode = 'auto') {
  lab.loadTemplate('empty');
  const client = lab.addDevice('client'), server = lab.addDevice('server');
  Object.assign(client.interfaces[0], { ip: '192.168.1.1', mask: '24' });
  Object.assign(server.interfaces[0], { ip: '192.168.2.2', mask: '24', status: mode === 'off' ? 'down' : 'up' });
  Object.assign(server.interfaces[1], { ip: '192.168.1.2', mask: '24' });
  lab.addLink(client.id, server.id, { aPort: client.interfaces[0].name, bPort: server.interfaces[1].name });
  server.services.dns = { enabled: true, records: { 'web.lab': '192.168.1.2' } };
  server.services.http.enabled = true;
  client.dns = mode === 'bad' ? server.interfaces[0].ip : mode === 'good' ? server.interfaces[1].ip : '';
  if (mode === 'loss') lab.state.links[0].loss = 100;
  lab.startSimulation();
  let dns = 0, web = 0, ip = 0;
  const rows = series(() => {
    dns += Number(lab.resolveDnsName('web.lab', client) === '192.168.1.2');
    web += Number(lab.simulateHttpRequest(client, 'web.lab').includes('200 OK'));
    ip += Number(lab.simulateHttpRequest(client, '192.168.1.2').includes('200 OK'));
  }, () => ({ dns, web, ip }));
  return { rows, client, server };
}

async function reload(lab, router) {
  // 所有存量版本都有相同的配置生成、实际 ZIP 编解码接口；早期没有独立的全工程导出计划。
  const text = lab.buildConfig(router);
  const zip = lab.createStoredZip([{ name: 'vrpcfg.cfg', content: text }]);
  const decoded = await lab.readZipEntryText(zip, 'vrpcfg.cfg');
  assert.equal(decoded, text);
  lab.applyVrpConfig(router, decoded);
  return text;
}

export async function natCase(lab, separated = false, newline = '\n') {
  const [, router] = lab.startLab('lab-static');
  const add = 'nat address-group 3 203.0.113.10 203.0.113.15';
  const raw = ['sysname R', 'interface GE0/0/0', ' ip address 203.0.113.1 24', ...(separated ? ['#'] : []),
    add, '! keep', '#', 'return'].join(newline);
  lab.applyVrpConfig(router, raw);
  const parsed = router.natAddressGroups.length === 1;
  lab.cli(router, 'sys');
  let removed = 0, revived = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.runCommand(add);
    lab.runCommand('undo nat address-group 3');
    removed += Number(router.natAddressGroups.length === 0);
    const text = await reload(lab, router);
    revived += Number(router.natAddressGroups.length !== 0);
    if (points.includes(i)) rows.push({ removed, revived, length: text.length, kept: text.includes('! keep') });
  }
  return { rows, router, parsed, raw, add };
}

export async function ripCase(lab, next = 2, newline = '\n') {
  const [a, router, peer, b] = lab.startLab('lab-static');
  for (const [node, index] of [[router, 1], [peer, 2]]) {
    lab.cli(node, 'sys', `undo ip route-static 192.168.${3 - index}.0 24`, 'rip 1', 'version 2',
      'network 10.0.0.0', `network 192.168.${index}.0`);
  }
  const ping = () => lab.runPing(a.id, b.id).result === 'Success';
  assert.ok(ping(), 'RIP 拓扑对照必须先可达');
  const raw = lab.buildConfig(router).replace(/return$/, 'undo rip 2\n! keep\nreturn').replaceAll('\n', newline);
  lab.cli(router, 'sys');
  let initial = 0, before = 0, after = 0;
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    lab.applyVrpConfig(router, raw);
    initial += Number(router.rip.process === '1');
    lab.runCommand(`rip ${next}`);
    before += Number(router.rip.process === String(next) && ping());
    const text = await reload(lab, router);
    after += Number(router.rip.process === String(next) && ping());
    if (points.includes(i)) rows.push({ initial, before, after, length: text.length, kept: text.includes('! keep') });
  }
  return { rows, router, ping };
}
