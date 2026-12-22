import { monitor, points, quiet } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';

const missing = (reason, verdict = 'PRE') => ({ verdict, rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, index) => check(row, points[index])) ? 'PASS' : 'FAIL', rows });
const unchanged = row => Object.keys(quiet).every(key => row[key] == null || row[key] === quiet[key]);

function configurePool(lab, server, subnet = '55') {
  lab.cli(server, 'sys', 'dhcp enable', 'ip pool LAN', 'network 192.168.' + subnet + '.0 mask 255.255.255.0',
    'quit', 'int g0/0/0', 'ip address 192.168.' + subnet + '.1 24', 'dhcp select global');
}

export function sharedPool(lab, redo = false) {
  lab.loadTemplate('empty');
  const [a, b, sw, router] = ['pc', 'pc', 'switch', 'router'].map(type => lab.addDevice(type, null, { running: true }));
  for (const node of [a, b, router]) lab.addLink(node.id, sw.id);
  configurePool(lab, router);
  lab.startSimulation();
  lab.saveProjectCopy();
  if (redo) {
    lab.addAnnotationAt({ x: 255, y: 240 });
    lab.undoTopology();
    lab.startSimulation();
  }
  const first = lab.getNode(a.id), pc = lab.getNode(b.id), server = lab.getNode(router.id);
  if (lab.requestDhcpLease(first).ip !== '192.168.55.2' || lab.requestDhcpLease(pc).ip !== '192.168.55.3'
    || !lab.releaseDhcpLease(first) || first.interfaces[0].ip || pc.interfaces[0].ip !== '192.168.55.3') return null;
  return { first, pc, server };
}

function renew(lab, mode = 'api') {
  const setup = sharedPool(lab);
  if (!setup) return missing('未能取得两个相邻租约并释放低地址');
  const { first, pc } = setup;
  const lease = pc.dhcpLease;
  const ui = mode === 'api' ? null : endpointWindow(lab, pc);
  const button = ui?.field('[data-dhcp-pc]');
  if (mode === 'button' && !button.listenerCount('click')) return missing('终端没有 DHCP 按钮', 'N/A');
  if (ui) ui.input('pcDns').value = '192.168.55.99';
  let retained = 0;
  const rows = monitor(lab, () => {
    if (mode === 'button') button.click();
    else if (mode === 'command') lab.runEndpointCommand(ui.win, pc, 'ipconfig /renew');
    else if (!lab.requestDhcpLease(pc).ok) return;
    retained += Number(pc.interfaces[0].ip === '192.168.55.3' && pc.dhcpLease?.ip === '192.168.55.3' && !first.interfaces[0].ip);
  }, () => ({ retained, ip: pc.interfaces[0].ip, same: pc.dhcpLease === lease, draft: ui ? ui.input('pcDns').value === '192.168.55.99' : null }));
  return result(rows, (row, n) => row.retained === n && unchanged(row) && row.same && row.draft !== false);
}

// 两台服务器同名池，不同网段。晚启动的有线段不应夺走已生效的无线租约。
export function dualPool(lab) {
  lab.loadTemplate('empty');
  const pc = lab.addDevice('pc', null, { model: 'Laptop', running: true });
  const [wired, wifi, ap] = ['router', 'router', 'ap'].map(type => lab.addDevice(type, null, { running: true }));
  lab.addLink(pc.id, wired.id);
  lab.addLink(pc.id, ap.id, { aPort: 'WLAN0', bPort: 'WLAN-Radio0', cable: 'Wireless' });
  lab.addLink(ap.id, wifi.id, { aPort: 'GE0/0/0', bPort: 'GE0/0/0' });
  configurePool(lab, wired, '54');
  configurePool(lab, wifi);
  lab.startSimulation();
  wired.dhcpEnabled = false;
  const before = lab.requestDhcpLease(pc);
  if (before.ip !== '192.168.55.2' || pc.dhcpLease?.ifaceName !== 'WLAN0') return null;
  wired.dhcpEnabled = true;
  return { pc, wired, wifi };
}

function renewDual(lab) {
  const setup = dualPool(lab);
  if (!setup) return missing('无线口未能独立取址');
  const { pc, wifi } = setup;
  const lease = pc.dhcpLease;
  let retained = 0;
  const rows = monitor(lab, () => {
    const next = lab.requestDhcpLease(pc);
    retained += Number(next.ok && next.ip === '192.168.55.2' && next.server.id === wifi.id && !pc.interfaces[0].ip);
  }, () => ({ retained, ip: pc.dhcpLease?.ip, same: pc.dhcpLease === lease }));
  return result(rows, (row, n) => row.retained === n && unchanged(row) && row.same);
}

export function fileLab(lab, reverse = false) {
  const [client, , , router, server] = lab.startLab('lab-acl');
  client.type = 'client';
  const files = ['Docs/Intro.txt', 'docs/intro.txt', 'prices100%.txt', 'index.html', 'nested/index.html']
    .map(path => ({ path, size: path.length, content: path }));
  server.services.http.files = reverse ? files.reverse() : files;
  const ip = server.interfaces[0].ip;
  const get = url => lab.simulateHttpRequest(client, ip, 80, url);
  return { client, router, server, ip, get };
}

function fileRequest(lab, kind, reverse = false) {
  const { server, get } = fileLab(lab, reverse);
  const path = kind === 'case' ? (reverse ? 'Docs/Intro.txt' : 'docs/intro.txt') : 'prices100%.txt';
  const url = '/' + path + (kind === 'fragment' ? '#note' : '?rev=1');
  const control = kind === 'case' ? (reverse ? 'docs/intro.txt' : 'Docs/Intro.txt') : path;
  if (!get('/' + control).endsWith('\n' + control)) return missing('普通文件请求失败');
  const files = server.services.http.files;
  let success = 0, correct = 0;
  const rows = monitor(lab, () => {
    const response = get(url);
    success += Number(response.includes('200 OK'));
    correct += Number(response.endsWith('\n' + path));
  }, () => ({ success, correct, same: files === server.services.http.files }));
  // QA60-1 之前读取服务会替换等值对象，单独采集，不能据此判断 HTTP 内容。
  return result(rows, (row, n) => row.success === n && row.correct === n);
}

export const probes = {
  '70-1': lab => renew(lab), '70-1:command': lab => renew(lab, 'command'),
  '70-1:button': lab => renew(lab, 'button'), '70-1:dual': renewDual,
  '71-1': lab => fileRequest(lab, 'case'), '71-1:reverse': lab => fileRequest(lab, 'case', true),
  '71-2': lab => fileRequest(lab, 'query'), '71-2:fragment': lab => fileRequest(lab, 'fragment')
};
