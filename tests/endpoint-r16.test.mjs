import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, quiet, valuesAt } from './gates-r9.mjs';
import { pendingRedo, TransferXml } from './transfer-r12.mjs';
import { fileServer, probes, terminal } from './endpoint-r16.mjs';

function activeLab(cloud) {
  const lab = createLab({ cloud });
  lab.DOMParser = TransferXml;
  const { client, server, ip, router } = fileServer(lab);
  client.dns = ip;
  Object.assign(server.services.dns, { enabled: true, records: { 'web.test': ip } });
  server.services.ftp.files[0].modified = 9e15;
  server.services.http.files.push({ path: 'blob.bin', size: 12, content: '' });
  lab.applyPcConfig(server, lab.parsePcXml(lab.buildPcXml(server)));
  lab.saveProjectCopy();
  const redo = pendingRedo(lab);
  assert.ok(redo);
  lab.startSimulation();
  const hits = () => lab.getNode(router.id).acls[3000].rules[0].matches;
  return { lab, ip, hits, client: lab.getNode(client.id), server: lab.getNode(server.id),
    checkRedo: () => assert.equal(lab.state.redoHistory[0], redo) };
}

function serviceReferences(server) {
  const { http, ftp, dns } = server.services;
  return [server.services, http, ftp, dns, http.files, ...http.files, ftp.files, ...ftp.files, dns.records];
}

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';
  for (const [key, probe] of Object.entries(probes)) {
    test('QA' + key + ' ' + entry + ' | 真实终端及业务评估六点复验', () => {
      const { verdict, rows, reason } = probe(createLab({ cloud }));
      assert.equal(verdict, 'PASS', reason);
      const expected = n => key === '91-1:burst' ? { events: n, runtime: n, sent: n, stale: 0, pending: 1 } : ({
        '90-1': { direct: n, spurious: 0 },
        '90-2': { empty: n, headers: n },
        '90-3': { errors: 0, complete: n },
        '90-4': { help: n, alias: n, pcOnly: n },
        '91-1': { events: n, runtime: n, started: n, cleared: n, returned: 0, stale: 0 }
      })[key.split(':')[0]];
      assert.deepEqual(rows, valuesAt(n => ({ ...quiet, ...expected(n) })));
    });
  }

  test('QA90 ' + entry + ' | 三类终端表单的帮助、服务、ARP 和路由查询不重建对象或记流量', () => {
    const { lab, client, server, ip, hits, checkRedo } = activeLab(cloud);
    const pc = lab.state.nodes[1];
    const users = [pc, client, server].map(node => ({ node, ...terminal(lab, node) }));
    assert.match(users[1].submit('arp -a'), /No ARP Entries/);
    users[1].submit('ping ' + ip);
    lab.clock.tick(4200);
    assert.equal(hits(), 1);
    const arp = lab.arpTable(client), before = serviceReferences(server);
    const xml = lab.buildPcXml(server);
    assert.equal(arp.length, 1);
    assertQuiet(monitor(lab, () => {
      for (const { node, submit, output } of users) {
        submit('clear');
        assert.equal(output.textContent, '');
        const help = submit('help');
        assert.match(help, /arp -a.*route print.*clear/);
        assert.equal(help.includes('services'), node === server);
        assert.equal(help.includes('http '), node === client);
        assert.equal(help.includes('ftp '), node === client);
        assert.match(submit('services'), node === server ? /HTTP ON port 80[\s\S]*FTP\s+ON port 21[\s\S]*web\.test/ : /no server services/);
        assert.ok(submit('route print').includes('0.0.0.0/0 via ' + node.gateway));
        assert.match(submit('arp -a'), node === pc ? /No ARP Entries/ : /AR_ACL/);
        assert.match(submit('ipconfig /all'), /IPv4 Address/);
      }
      lab.applyPcConfig(server, lab.parsePcXml(xml));
      const after = serviceReferences(server);
      assert.equal(after.length, before.length);
      before.forEach((item, index) => assert.equal(after[index], item));
      assert.deepEqual(lab.arpTable(client), arp);
      assert.equal(hits(), 1);
      checkRedo();
    }));
    const { submit } = users[1];
    submit('clear');
    const historyLength = client.pcHistory.length;
    assertQuiet(monitor(lab, () => {
      assert.equal(submit('clear'), '');
      assert.equal(client.pcHistory.length, historyLength);
      checkRedo();
    }));
    assert.match(submit('ipconfig /release'), /No DHCP lease/);
    assert.match(submit('ipconfig /renew'), /DHCP renew failed/);
    assert.match(submit('nslookup web.test'), /Address: 10\.10\.10\.10/);
    assert.match(submit('tracert ' + ip), /Trace complete/);
    assert.equal(lab.state.packets[0].result, 'Success');
  });

  test('QA90 ' + entry + ' | 默认网关真实添加、关口和撤销后重读，显示跟随当前接口', () => {
    const lab = createLab({ cloud });
    const [pc] = lab.startLab('lab-static');
    const { submit, input, field } = terminal(lab, pc);
    const routes = () => { submit('clear'); return submit('route print'); };
    const gateway = pc.gateway;
    input('pcGateway').value = '';
    field('[data-apply-pc]').click();
    assert.doesNotMatch(routes(), /0\.0\.0\.0\/0/);
    lab.undoTopology();
    assert.ok(routes().includes('via ' + gateway));
    lab.redoTopology();
    assert.doesNotMatch(routes(), /0\.0\.0\.0\/0/);
    input('pcGateway').value = gateway;
    field('[data-apply-pc]').click();
    assert.ok(routes().includes('via ' + gateway));
    lab.getNode(pc.id).interfaces[0].status = 'down';
    assert.doesNotMatch(routes(), / Direct /);
    lab.getNode(pc.id).interfaces[0].status = 'up';
    assert.match(routes(), / Direct /);
  });

  test('QA90 ' + entry + ' | 空正文、二进制占位、有效日期与越界日期并存，按钮及命令按通道计数', () => {
    const { lab, client, server, ip, hits, checkRedo } = activeLab(cloud);
    const { input, field, submit } = terminal(lab, client);
    const refs = serviceReferences(server);
    const dry = url => lab.EnspLab.Services.simulateHttpRequest(lab.currentComputeSnapshot(), client, ip, 80, url, { countAcl: false });
    assertQuiet(monitor(lab, () => {
      assert.ok(dry('/empty.txt').endsWith('Content-Length: 0\n\n'));
      assert.ok(dry('/one.txt').endsWith('\n\nx'));
      assert.match(dry('/blob.bin'), /binary file: blob.bin, 12 B/);
      assert.match(dry('/absent'), /404 Not Found/);
      assert.equal(hits(), 0);
      assert.equal(lab.arpTable(client).length, 0);
      checkRedo();
    }));
    input('clientHost').value = ip;
    input('clientPort').value = '80';
    input('clientUrl').value = '/empty.txt';
    const rows = monitor(lab, i => {
      field('[data-client-get]').click();
      const response = field('[data-client-response]');
      assert.ok(response.textContent.endsWith('Content-Length: 0\n\n'));
      field('[data-client-clear]').click();
      assert.equal(response.textContent, '');
      submit('clear');
      assert.match(submit((i % 2 ? 'curl ' : 'http ') + ip + '/one.txt'), /Content-Length: 1\n\nx\n$/);
      assert.match(submit('ftp ' + ip), /---------- first\.txt[\s\S]*2024-01-05 last\.txt/);
      const after = serviceReferences(server);
      refs.forEach((item, index) => assert.equal(after[index], item));
      checkRedo();
    }, () => ({ hits: hits(), arp: lab.arpTable(client).length }));
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, hits: 4 * n, arp: 1 })));
    const loaded = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
    loaded.startSimulation();
    const again = terminal(loaded, loaded.getNode(client.id));
    assert.match(again.submit('ftp ' + ip), /---------- first\.txt/);
    assert.match(again.submit('http ' + ip + '/empty.txt'), /Content-Length: 0\n\n\n$/);
    server.services.ftp.enabled = false;
    assert.match(submit('ftp ' + ip), /Connection refused/);
    server.services.http.enabled = false;
    assert.match(dry('/empty.txt'), /disabled/);
  });

  test('QA91 ' + entry + ' | 清屏只取消本窗口的回显，后续请求、另一窗口和焦点回调独立', () => {
    const { lab, client, server, ip, hits, checkRedo } = activeLab(cloud);
    const first = terminal(lab, client);
    const second = terminal(lab, server);
    const manager = lab.EnspLab.windowManager;
    let focused = 0;
    const rows = monitor(lab, () => {
      first.submit('ping ' + ip);
      second.submit('ping ' + client.interfaces[0].ip);
      manager.scheduleWindowTimeout(first.win, () => focused++, 10);
      first.submit('clear');
      first.submit('help');
      lab.clock.tick(4200);
      assert.match(first.output.textContent, /ipconfig/);
      assert.doesNotMatch(first.output.textContent, /Pinging|Reply from|statistics/);
      assert.match(second.output.textContent, /Received = 4, Lost = 0/);
      second.submit('clear');
      checkRedo();
    }, () => ({ focused, timers: lab.clock.activeTimeouts(), windows: manager.activeWindowCount(), hits: hits() }));
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, events: 2 * n, runtime: 2 * n,
      focused: n, timers: 0, windows: 2, hits: 2 * n })));
    first.submit('ping ' + ip);
    lab.clock.tick(4200);
    assert.equal(first.output.textContent.match(/Reply from/g).length, 4);
    assert.equal(first.output.textContent.match(/Ping statistics/g).length, 1);
  });

  test('QA91 ' + entry + ' | 延迟回显期间关窗、重开、撤销及替换同编号项目，旧回调不串窗', async () => {
    const { lab, client, ip } = activeLab(cloud);
    const first = terminal(lab, client);
    const manager = lab.EnspLab.windowManager;
    first.submit('ping ' + ip);
    lab.clock.tick(700);
    const atClose = first.output.textContent;
    first.field('[data-close-window]').click();
    assert.equal(manager.activeWindowCount(), 0);
    const next = terminal(lab, client);
    lab.clock.tick(4200);
    assert.equal(first.output.textContent, atClose);
    assert.equal(next.output.textContent, '');
    next.submit('ping ' + ip);
    lab.clock.tick(700);
    lab.redoTopology();
    lab.undoTopology();
    lab.clock.tick(4200);
    assert.match(next.output.textContent, /Received = 4, Lost = 0/);
    next.submit('clear');
    next.submit('ping ' + ip);
    lab.clock.tick(700);
    const atSwitch = next.output.textContent;
    lab.EnspEnhancements.showProjectSwitchDialog = async () => 'discard';
    await lab.requestProjectSwitch(() => lab.loadTemplate('lab-acl'));
    assert.equal(manager.activeWindowCount(), 0);
    const fresh = terminal(lab, lab.getNode(client.id));
    lab.clock.tick(5000);
    assert.equal(next.output.textContent, atSwitch);
    assert.equal(fresh.output.textContent, '');
    assert.equal(lab.clock.activeTimeouts(), 0);
  });
}
