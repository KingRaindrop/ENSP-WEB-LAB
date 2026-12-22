import { monitor, points, quiet, series, startMeter } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';

const missing = reason => ({ verdict: 'PRE', rows: null, reason });
const result = (rows, check) => ({ verdict: rows.every((row, i) => check(row, points[i])) ? 'PASS' : 'FAIL', rows });
const unchanged = row => Object.keys(quiet).every(key => row[key] == null || row[key] === quiet[key]);

export function terminal(lab, node) {
  const { win, field, input } = endpointWindow(lab, node);
  const output = field('[data-pc-output]');
  const run = command => {
    lab.runEndpointCommand(win, node, command);
    return output.textContent;
  };
  const submit = command => {
    field('input').value = command;
    field('[data-pc-form]').emit('submit');
    return output.textContent;
  };
  return { win, field, input, output, run, submit };
}

function routeTable(lab, explicitZero = false) {
  const [pc] = lab.startLab('lab-static');
  const { run, output } = terminal(lab, pc);
  if (!run('route print').includes('0.0.0.0/0 via ' + pc.gateway)) return missing('有网关时未显示默认路由');
  pc.gateway = explicitZero ? '0.0.0.0' : '';
  let direct = 0, spurious = 0;
  const rows = monitor(lab, () => {
    output.textContent = '';
    const text = run('route print');
    direct += Number(text.includes('192.168.1.0/24 Direct'));
    spurious += Number(text.includes('0.0.0.0/0 via'));
  }, () => ({ direct, spurious }));
  return result(rows, (row, n) => unchanged(row) && row.direct === n && !row.spurious);
}

export function fileServer(lab) {
  const [client, , , router, server] = lab.startLab('lab-acl');
  client.type = 'client';
  const { http, ftp } = server.services;
  ftp.enabled = true;
  http.files = [{ path: 'empty.txt', size: 0, content: '', type: 'text/plain' },
    { path: 'one.txt', size: 1, content: 'x', type: 'text/plain' }];
  ftp.files = [{ path: 'first.txt', modified: Date.UTC(2020, 1, 3) }, { path: 'last.txt', modified: Date.UTC(2024, 0, 5) }];
  return { client, router, server, ip: server.interfaces[0].ip };
}

function emptyFile(lab, mode) {
  const { client, ip } = fileServer(lab);
  const { run, output } = terminal(lab, client);
  const request = path => {
    if (mode === 'api') return lab.simulateHttpRequest(client, ip, 80, '/' + path);
    output.textContent = '';
    return run(mode + ' ' + ip + '/' + path).replace(/\n$/, '');
  };
  if (!request('one.txt').endsWith('\n\nx')) return missing('非空文件请求未返回正确正文');
  let empty = 0, headers = 0;
  const rows = monitor(lab, () => {
    const response = request('empty.txt');
    headers += Number(response.includes('200 OK') && response.includes('Content-Length: 0\n'));
    empty += Number(response.endsWith('Content-Length: 0\n\n'));
  }, () => ({ empty, headers }));
  return result(rows, (row, n) => row.headers === n && row.empty === n);
}

function ftpDate(lab, modified) {
  const { client, server, ip } = fileServer(lab);
  const { run, output } = terminal(lab, client);
  const command = 'ftp ' + ip;
  if (!run(command).includes('2020-02-03 first.txt')) return missing('正常 FTP 文件日期未显示');
  server.services.ftp.files[0].modified = modified;
  let errors = 0, complete = 0;
  const rows = monitor(lab, () => {
    output.textContent = '';
    try {
      const listing = run(command);
      complete += Number(listing.includes('230 Login successful') && listing.includes('first.txt') &&
        listing.includes('2024-01-05 last.txt'));
    } catch (error) {
      if (error.name !== 'RangeError' || !/Invalid time value/.test(error.message)) throw error;
      errors++;
    }
  }, () => ({ errors, complete }));
  return result(rows, (row, n) => !row.errors && row.complete === n);
}

function serverHelp(lab) {
  const [pc, , , , server] = lab.startLab('lab-acl');
  const { run, output } = terminal(lab, server);
  if (!run('services').includes('HTTP ON port 80')) return missing('当前 Server 不支持 services');
  const other = terminal(lab, pc);
  let help = 0, alias = 0, pcOnly = 0;
  const rows = monitor(lab, () => {
    output.textContent = '';
    help += Number(run('help').includes('services'));
    output.textContent = '';
    alias += Number(run('?').includes('services'));
    other.output.textContent = '';
    pcOnly += Number(!other.run('help').includes('services'));
  }, () => ({ help, alias, pcOnly }));
  return result(rows, (row, n) => unchanged(row) && row.help === n && row.alias === n && row.pcOnly === n);
}

function pingClear(lab, mode) {
  const [pc, , , , server] = lab.startLab('lab-acl');
  const from = mode === 'server' ? server : pc, to = mode === 'server' ? pc : server;
  if (mode === 'client') from.type = 'client';
  const { run, output } = terminal(lab, from);
  const ping = 'ping ' + to.interfaces[0].ip;
  run(ping);
  lab.clock.tick(4500);
  if (!output.textContent.includes('Received = 4, Lost = 0')) return missing('未能正常完成一次终端 Ping');
  run('clear');
  if (output.textContent) return missing('空闲时 clear 未清除文字');
  if (mode === 'burst') {
    let sent = 0, stale = 0;
    const rows = monitor(lab, () => {
      stale += Number(output.textContent !== '');
      run(ping);
      sent += Number(lab.state.packets[0]?.result === 'Success');
      run('clear');
    }, () => ({ sent, stale: stale + Number(output.textContent !== ''), pending: lab.clock.activeTimeouts() }));
    lab.clock.tick(4500);
    return result(rows, (row, n) => row.sent === n && !row.stale && !output.textContent);
  }
  const read = startMeter(lab);
  let started = 0, cleared = 0, returned = 0, stale = 0;
  const rows = series(() => {
    run(ping);
    lab.clock.tick(700);
    started += Number(output.textContent.includes('Reply from'));
    run('clear');
    cleared += Number(output.textContent === '');
    lab.clock.tick(4000);
    returned += Number(output.textContent !== '');
    stale += (output.textContent.match(/Reply from/g) || []).length;
  }, () => ({ ...read(), started, cleared, returned, stale }));
  return result(rows, (row, n) => row.started === n && row.cleared === n && !row.returned && !row.stale);
}

export const probes = {
  '90-1': lab => routeTable(lab),
  '90-1:zero': lab => routeTable(lab, true),
  '90-2': lab => emptyFile(lab, 'http'),
  '90-2:curl': lab => emptyFile(lab, 'curl'),
  '90-2:api': lab => emptyFile(lab, 'api'),
  '90-3': lab => ftpDate(lab, 9e15),
  '90-3:negative': lab => ftpDate(lab, -9e15),
  '90-4': serverHelp,
  '91-1': lab => pingClear(lab, 'pc'),
  '91-1:client': lab => pingClear(lab, 'client'),
  '91-1:server': lab => pingClear(lab, 'server'),
  '91-1:burst': lab => pingClear(lab, 'burst')
};
