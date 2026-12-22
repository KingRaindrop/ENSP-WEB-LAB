// 只用本地合成输入；提供相同的业务探针给历史版本、源码双入口与离线包。
import assert from 'node:assert/strict';
import { createMockElement } from './lab.mjs';
import { monitor, startMeter, points, quiet, series, copy, panel } from './gates-r9.mjs';

const HISTORY = 'ensp-web-lab-projects-v2';
const AUTO = 'ensp-web-lab-autosave-v2';
const silent = row => Object.entries(quiet).every(([k,v]) => row[k] === null || row[k] === v);
const missing = (reason, verdict = 'PRE') => ({ verdict, rows: null, reason });
const judge = (rows, test, extra = {}) => ({ rows, verdict: rows.every((row,i) => test(row, points[i])) ? 'PASS' : 'FAIL', ...extra });

async function sampleAsync(step, read) {
  const rows = [];
  for (let i = 1; i <= points.at(-1); i++) {
    await step(i);
    if (points.includes(i)) rows.push(copy(read(i)));
  }
  return rows;
}

export function endpointWindow(lab, node) {
  const win = createMockElement();
  win.dataset.endpointWindow = node.id;
  const controls = new Map();
  const field = win.querySelector = key => {
    if (!controls.has(key)) {
      const control = createMockElement('input');
      // HTMLInputElement.value 读回字符串，即使旧版直接赋的是数值端口。
      let value = '';
      Object.defineProperty(control, 'value', {get:()=>value, set:next=>{ value=String(next ?? ''); }});
      controls.set(key, control);
    }
    return controls.get(key);
  };
  field('[data-pc-form]').querySelector = field;
  const input = name => field(`#${name}-${node.id}`);
  const iface = node.interfaces.find(p => p.ip) || node.interfaces[0];
  const values = { pcIp: iface.ip, pcMask: iface.mask, pcDns: node.dns, pcGateway: node.gateway, pcMac: node.mac || lab.fakeMac(node.id) };
  if (node.type === 'server') {
    const { http, ftp, dns } = node.services;
    Object.assign(values, { srvHttpPort: http.port, srvHttpRoot: http.root, srvHttpIndex: http.index, srvHttpEnabled: http.enabled,
      srvFtpPort: ftp.port, srvFtpEnabled: ftp.enabled, srvFtpRoot: ftp.root, srvFtpUser: ftp.user, srvFtpPassword: ftp.password,
      srvDnsEnabled: dns.enabled, srvDnsRecords: lab.formatDnsRecords(dns.records) });
  }
  for (const [key,value] of Object.entries(values)) {
    const el = input(key);
    if (key.endsWith('Enabled')) { el.type = 'checkbox'; el.checked = !!value; }
    else el.value = String(value ?? '');
  }
  lab.bindEndpointWindow(win, node);
  return { win, field, input };
}

export function bulkCase(lab, power = true, save = false) {
  lab.startLab('lab-static');
  lab.selectAllDevices();
  if (!power) lab.pauseSimulation();
  if (lab.state.nodes.some(n => n.running !== power)) return missing('准备时未达到目标电源状态');
  lab.saveProject();
  const rows = monitor(lab, () => {
    lab.bulkPower(power);
    if (save) lab.saveProject();
  }, () => ({ power: lab.state.nodes.every(n => n.running === power) }));
  return judge(rows, r => silent(r) && r.power);
}

export function windowCase(lab, address = false) {
  const [pc, , , , server] = lab.startLab('lab-acl');
  lab.saveProjectCopy();
  const a = endpointWindow(lab, pc), b = endpointWindow(lab, server);
  if (!b.win._refreshEndpoint) return missing('没有对象替换后的终端重绑入口', 'N/A');
  const fields = address ? [[a.input('pcDns'),'10.10.10.55'], [b.input('pcDns'),'10.10.10.66']]
    : [[b.input('srvHttpPort'),'8099'], [b.input('srvFtpUser'),'local-draft']];
  const fill = () => { for (const [field,value] of fields) field.value = value; };
  const retained = () => Number(fields.every(([field,value]) => field.value === value));
  lab.addAnnotationAt({x:100, y:180});
  lab.clock.flushRaf();
  const read = startMeter(lab);
  let undo = 0, redo = 0, valid = 0;
  const rows = series(() => {
    fill(); lab.undoTopology(); lab.clock.flushRaf(); lab.clock.tick(700);
    undo += retained();
    const removed = !lab.state.annotations.length;
    fill(); lab.redoTopology(); lab.clock.flushRaf(); lab.clock.tick(700);
    redo += retained();
    const current = lab.getNode(server.id);
    valid += Number(removed && lab.state.annotations.length === 1 && current.running && current.services.http.port === 80);
  }, () => ({ ...read(), undoRetained: undo, redoRetained: redo, valid }));
  if (valid !== 32) return missing('标注往返或设备运行前提未满足');
  return judge(rows, (r,n) => r.undoRetained === n && r.redoRetained === n && r.valid === n, { a,b,pc,server });
}

export function immediateUndoCase(lab) {
  const rows = {};
  for (const service of [true,false]) {
    const [pc,,,,server] = lab.startLab('lab-acl');
    lab.saveProjectCopy();
    lab.clock.flushRaf();
    const target = service ? server : pc;
    const {win,input,field} = endpointWindow(lab,target);
    if (!win._refreshEndpoint) return missing('窗口不支持历史重绑','N/A');
    const control = input(service ? 'srvHttpPort' : 'pcDns');
    const original = control.value, changed = service ? '8088':'10.10.10.90';
    const effective = () => {
      const live = lab.getNode(target.id);
      return String(service ? live.services.http.port : live.dns);
    };
    let applied=0, restored=0, displayed=0;
    lab.clock.setManualRaf(true);
    const meter=startMeter(lab);
    rows[service?'http':'dns']=series(()=>{
      control.value=changed;
      field(service?'[data-apply-services]':'[data-apply-pc]').click();
      applied+=Number(effective()===changed);
      lab.undoTopology();
      lab.clock.flushRaf(); lab.clock.tick(700);
      restored+=Number(effective()===original);
      displayed+=Number(control.value===original);
    },()=>({...meter(),applied,restored,displayed}));
    lab.clock.setManualRaf(false);
    if (applied!==32 || restored!==32) return missing('修改或撤销尚未真正写到当前设备');
  }
  return judge(rows.http.map((http,i)=>({http,dns:rows.dns[i]})), (row,n)=>row.http.displayed===n && row.dns.displayed===n);
}

export function leaseCase(lab, key = 'Dns', value = '192.168.55.8', imported = false) {
  lab.loadTemplate('empty');
  const pc = lab.addDevice(key === 'Gateway' ? 'client' : 'pc', null, { running:true });
  const server = lab.addDevice('router', null, {running:true});
  lab.addLink(pc.id,server.id);
  lab.cli(server,'sys','dhcp enable','ip pool LAB','network 192.168.55.0 mask 255.255.255.0',
    'dns-list 192.168.55.53','quit','int g0/0/0','ip address 192.168.55.1 24','dhcp select global');
  lab.startSimulation();
  lab.saveProjectCopy();
  const current = () => lab.getNode(pc.id);
  const reachable = () => lab.endpointReachabilityStatus(pc.id,server.id,{countAcl:false}).ok;
  const actual = key.toLowerCase();
  if (imported) {
    if (!lab.requestDhcpLease(current()).ok) return missing('原始工程无法取址');
    const data = copy(lab.serialize());
    data.nodes[0][actual] = value;
    lab.hydrate(data); lab.startSimulation(); lab.saveProjectCopy();
    if (!current().dhcpLease || !reachable() || current()[actual] !== value) return missing('v2 初次加载已丢租约或字段');
  }
  let before = 0, live = 0, reachableAfter = 0, saved = 0, explicit = 0, redone = 0;
  const rows = [];
  for (let i=1;i<=points.at(-1);i++) {
    const node = current();
    if (!imported) {
      if (!lab.requestDhcpLease(node).ok) return missing('初次取址失败');
      const fields = { Ip: node.interfaces[0].ip, Mask: node.interfaces[0].mask, Dns: node.dns, Gateway: node.gateway, Mac: node.mac || lab.fakeMac(node.id), [key]:value };
      lab.applyEndpointConfig(panel(fields),node);
      if (!node.dhcpLease || !reachable() || node[actual] !== value) return missing('仅改附属字段已提前断租或未生效');
    }
    before += Number(!!node.dhcpLease && reachable() && node[actual] === value);
    lab.addAnnotationAt({x:80+i,y:120});
    lab.clock.tick(850);
    lab.undoTopology(); lab.clock.tick(700);
    if (!current()?.running) return missing('撤销先使终端停机，不能比较租约及连通性');
    live += Number(current().dhcpLease?.ip === '192.168.55.2');
    reachableAfter += Number(reachable());
    explicit += Number(current()[actual] === value);
    const persisted = JSON.parse(lab.localStorage.getItem(AUTO)).nodes.find(n => n.id === pc.id);
    saved += Number(persisted?.interfaces[0]?.ip === '192.168.55.2' && persisted[actual] === value);
    lab.redoTopology(); lab.clock.tick(700);
    redone += Number(current().dhcpLease?.ip === '192.168.55.2' && current()[actual] === value && reachable());
    if (points.includes(i)) rows.push({before, live, reachableAfter, saved, explicit, redone});
  }
  return judge(rows, (r,n) => Object.values(r).every(v => v === n), {current,server,reachable});
}

export function directory(fault = '', files = new Map(), onWrite = () => {}) {
  const make = (name, prefix = '') => ({
    name, async *keys() {},
    async getDirectoryHandle(part) { return make(part, `${prefix}${part}/`); },
    async getFileHandle(file) {
      if (fault === 'first' || (fault === 'device' && file.endsWith('.zip'))) throw Error('synthetic write failed');
      return { createWritable: async () => ({
        async write(blob) { onWrite(); files.set(prefix + file,blob); },
        async close() { if (fault === 'close') throw Error('synthetic close failed'); }
      }) };
    }
  });
  return make('parent');
}

export async function exportCase(lab, fault = 'first') {
  lab.startLab('lab-static');
  lab.saveProjectCopy();
  const read = startMeter(lab);
  let complete = 0, failures = 0, same = 0, previous;
  const rows = await sampleAsync(async () => {
    const files = new Map();
    lab.showDirectoryPicker = async () => directory(fault, files);
    await lab.exportEnsPFolder();
    lab.clock.tick(700);
    if (/导出工程失败/.test(lab.document.lastToast)) failures++;
    const ids = lab.state.nodes.map(n => n.enspId);
    if (files.size === 5 && ids.every(id => [...files.keys()].some(k=>k.includes(`/${id}/`)))) complete++;
    if (previous == null || previous === JSON.stringify(ids)) same++;
    previous = JSON.stringify(ids);
  }, () => ({ ...read(), complete, failures, same, ids: lab.state.nodes.filter(n => !!n.enspId).length }));
  return judge(rows, (r,n) => silent(r) && r.same === n && (fault ? r.ids === 0 && r.failures === n : r.ids === 4 && r.complete === n));
}

export function downloadCase(lab) {
  lab.startLab('lab-static');
  lab.saveProject();
  const originalTime = lab.state.project.updatedAt = '2020-01-01T00:00:00.000Z';
  let downloads = 0;
  const create = lab.document.createElement;
  lab.document.createElement = tag => {
    const element = create(tag);
    if (tag === 'a') element.addEventListener('click', () => { if (element.download === 'ensp-web-lab.json') downloads++; });
    return element;
  };
  const rows = monitor(lab, () => { lab.exportProject(); lab.saveProject(); }, () => ({ downloads, time: originalTime === lab.state.project.updatedAt }));
  lab.document.createElement = create;
  return judge(rows, (r,n) => silent(r) && r.time && r.downloads === n);
}

export function partialUndoCase(lab) {
  lab.startLab('lab-static');
  lab.saveProject();
  lab.clock.tick(850);
  const source = lab.state.project.id;
  let attempts = 0;
  lab.storageStats.setWriteHook(key => { if (key === AUTO) { attempts++; throw Error('synthetic full'); } });
  const initial = lab.saveProjectCopy();
  if (!initial?.partial || source !== lab.state.project.id) return missing('首个副本未停留在原项目部分成功状态');
  const id = lab.savedProjects()[0].id;
  attempts = 0;
  const rows = monitor(lab, i => {
    lab.addAnnotationAt({ x:90+i,y:165 });
    lab.undoTopology();
    assert.ok(lab.saveProjectCopy().partial);
  }, () => ({ attempts, count: lab.savedProjects().length, same: lab.savedProjects()[0].id === id, active: lab.state.project.id === source }));
  lab.storageStats.setWriteHook(null);
  return judge(rows, (r,n) => !r.writes && !r.events && r.attempts === n && r.count === 2 && r.same && r.active, { id });
}

export function staleCase(lab, method = 'save') {
  lab.startLab('lab-static'); lab.saveProject(); lab.clock.tick(850);
  const external = lab.savedProjects();
  const first = external[0];
  first.data.nodes[0].name = 'EXTERNAL';
  const h = JSON.stringify(external), a = JSON.stringify(first.data);
  let kept = 0, history = 0, errors = 0;
  const read = startMeter(lab);
  const rows = series(i => {
    lab.rawStorage.set(HISTORY,h);
    lab.rawStorage.set(AUTO,a);
    if (method === 'edit') lab.addAnnotationAt({x:i + 80,y:150});
    else if (method === 'delete') {
      lab.document.getElementById('projectSelect').value=first.id;
      lab.deleteSelectedProject();
      errors += Number(/其他页面/.test(lab.document.lastToast));
    }
    else if (lab.saveProject()?.ok === false) errors++;
    lab.clock.tick(700);
    kept += Number(lab.localStorage.getItem(AUTO) === a);
    history += Number(lab.localStorage.getItem(HISTORY) === h);
  }, () => ({...read(),kept,historyKept:history,errors}));
  return judge(rows, (r,n) => !r.writes && r.kept === n && r.historyKept === n && (method === 'edit' || (r.errors === n && silent(r))), { h,a });
}

export function staleWarningCase(lab, mode = 'overwrite') {
  lab.loadTemplate('empty'); lab.saveProject(); lab.clock.tick(850);
  const old = lab.localStorage.getItem(AUTO);
  lab.addAnnotationAt({x:100,y:140}); lab.clock.tick(850);
  const saved = lab.localStorage.getItem(AUTO);
  const state = () => lab.EnspLab?.lifecycleManager?.getUnsavedState();
  if (!state()) return missing('旧版无离开警告判定器','N/A');
  if (state().needsUnloadWarning || old === saved) return missing('有效未入历史的自动存档未准备好');
  const activate = () => mode === 'missing' ? lab.rawStorage.delete(AUTO) : lab.rawStorage.set(AUTO,old);
  let protectedCount = 0, recovered = 0;
  const rows = monitor(lab, () => {
    activate();
    protectedCount += Number(state().needsUnloadWarning && !state().autosaveMatches);
    lab.rawStorage.set(AUTO,saved);
    recovered += Number(!state().needsUnloadWarning && state().autosaveMatches);
  }, () => ({protectedCount,recovered}));
  return judge(rows, (r,n) => silent(r) && r.protectedCount === n && r.recovered === n, { activate,old,saved });
}

export function fillCase(lab, vary = true) {
  const [client, , , , server] = lab.startLab('lab-acl');
  client.type = 'client';
  const address = server.interfaces[0].ip;
  server.services.dns.enabled = true;
  server.services.dns.records = Object.fromEntries(['www','ftp','dns'].map(k=>[`${k}.lab.local`, address]));
  server.protocols.DNS = true;
  lab.applyVrpConfig(server,lab.buildConfig(server));
  server.notes = 'KEEP';
  lab.saveProjectCopy();
  const { field, input, win } = endpointWindow(lab, server);
  const button = field('[data-fill-services]');
  if (!button.listenerCount('click')) return missing('示例入口不可用','N/A');
  let listening = 0, changed = 0, displayed = 0;
  const rows = monitor(lab, i => {
    const port = vary ? 8100 + i : 8099;
    input('srvHttpPort').value = String(port);
    button.click();
    listening += Number(lab.simulateHttpRequest(client,address,80).includes('200 OK'));
    changed += Number(server.services.http.port === port);
    displayed += Number(input('srvDnsRecords').value.includes('www.lab.local'));
  }, () => ({ listening,changed,displayed, port:server.services.http.port, notes:server.notes === 'KEEP' }));
  return judge(rows, (r,n) => silent(r) && r.listening === n && !r.changed && r.displayed === n && r.notes, {field,input,win,client,server});
}

export function portCase(lab, mode = 'panel', value = '0', dns = false) {
  const [client, , sw, router, server] = lab.startLab('lab-acl');
  client.type = 'client';
  const address = server.interfaces[0].ip;
  const host = dns ? 'www.lab.local' : address;
  if (dns) {
    client.dns = address;
    server.services.dns = { enabled:true,records:{[host]:address} };
  }
  const {win,field,input} = endpointWindow(lab,client);
  input('clientHost').value = host;
  input('clientPort').value = value;
  input('clientUrl').value = '/';
  lab.saveProject();
  let ok = 0, rejected = 0;
  const send = () => {
    if (mode === 'direct') return lab.simulateHttpRequest(client,host,value);
    if (mode === 'panel') {
      lab.runClientHttpGet(win,client);
      return field('[data-client-response]').textContent;
    }
    const out = field('[data-pc-output]');
    out.textContent = '';
    lab.runEndpointCommand(win,client,`${mode} ${host}${value === '' ? '' : ':' + value}`);
    return out.textContent;
  };
  const rows = monitor(lab, () => {
    const text = send();
    ok += Number(text.includes('200 OK'));
    rejected += Number(/invalid.*port|端口.*无效/i.test(text));
  }, () => ({ok,rejected,hits:router.acls[3000].rules[0].matches,arp:lab.arpTable(client).length,mac:lab.macTable(sw).length,
    preference:client.clientPort ?? null}));
  return judge(rows, (r,n) => silent(r) && !r.ok && !r.hits && !r.arp && !r.mac && r.rejected === n && r.preference === null,
    {send,client,router,server,sw,field,input,win});
}

export const probes = {
  '46-1': bulkCase, '46-1:off': l => bulkCase(l,false), '46-1:save': l => bulkCase(l,true,true),
  '46-2': windowCase, '46-2:address': l=>windowCase(l,true), '46-2:immediate': immediateUndoCase,
  '47-1': leaseCase, '47-1:gateway': l=>leaseCase(l,'Gateway','192.168.55.10'),
  '47-1:import': l=>leaseCase(l,'Dns','192.168.55.8',true), '47-1:default': l=>leaseCase(l,'Dns','192.168.55.53',true),
  '48-1': exportCase, '48-1:device': l=>exportCase(l,'device'), '48-1:success': l=>exportCase(l,''),
  '48-2': downloadCase, '48-3': partialUndoCase,
  '49-1': staleCase, '49-1:auto': l=>staleCase(l,'edit'), '49-1:delete': l=>staleCase(l,'delete'),
  '49-2': staleWarningCase, '49-2:missing': l=>staleWarningCase(l,'missing'),
  '55-1': fillCase, '55-1:fixed': l=>fillCase(l,false), '55-2': portCase,
  '55-2:console': l=>portCase(l,'http','abc'), '55-2:curl':l=>portCase(l,'curl','0'), '55-2:dns': l=>portCase(l,'direct','65536',true)
};
