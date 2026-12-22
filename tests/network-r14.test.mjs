import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, quiet, startMeter, valuesAt } from './gates-r9.mjs';
import { endpointWindow } from './state-r12.mjs';
import { dualPool, fileLab, probes, sharedPool } from './network-r14.mjs';

function restore(lab, cloud) {
  lab.clock.tick(850);
  const loaded = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
  loaded.startSimulation();
  return loaded;
}

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';

  test('QA70 ' + entry + ' | 释放较低地址、双网卡先序服务器上线，六点保持当前租约与草稿', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('70-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      const dual = key.endsWith(':dual');
      assert.deepEqual(result.rows, valuesAt(n => ({
        ...quiet, retained: n, ip: dual ? '192.168.55.2' : '192.168.55.3', same: true,
        ...(dual ? {} : { draft: key === '70-1' ? null : true })
      })), key);
    }
  });

  test('QA70 ' + entry + ' | 已学 ARP、非空重做、恢复和再次分配，无效链路不能直接续租', () => {
    const lab = createLab({ cloud });
    const { pc, first, server } = sharedPool(lab, true);
    const redo = lab.state.redoHistory[0], lease = pc.dhcpLease;
    assert.ok(redo);
    assert.equal(lab.runPing(pc.id, server.id).result, 'Success');
    const arp = lab.arpTable(pc);
    assert.ok(arp.length);
    const { win, input, field } = endpointWindow(lab, pc);
    input('pcDns').value = '192.168.55.99';
    assertQuiet(monitor(lab, i => {
      if (i % 2) field('[data-dhcp-pc]').click();
      else lab.runEndpointCommand(win, pc, 'ipconfig /renew');
      assert.equal(lab.state.redoHistory[0], redo);
      assert.equal(pc.dhcpLease, lease);
      assert.equal(input('pcDns').value, '192.168.55.99');
      assert.deepEqual(lab.arpTable(pc), arp);
    }));
    const link = lab.state.links.find(item => item.a === pc.id);
    link.loss = 100;
    assertQuiet(monitor(lab, () => {
      assert.equal(lab.requestDhcpLease(pc).ok, false);
      assert.equal(pc.dhcpLease, lease);
    }));
    link.loss = 0;
    assert.equal(lab.requestDhcpLease(pc).unchanged, true);
    lab.redoTopology();
    assert.equal(lab.state.annotations.length, 1);
    assert.equal(lab.getNode(pc.id).dhcpLease.ip, lease.ip);
    const back = restore(lab, cloud), restored = back.getNode(pc.id);
    assert.equal(restored.dhcpLease.ip, lease.ip);
    assert.equal(back.requestDhcpLease(restored).unchanged, true);
    assert.equal(back.requestDhcpLease(back.getNode(first.id)).ip, '192.168.55.2');
    assert.equal(back.runPing(pc.id, first.id).result, 'Success');
    assert.equal(back.releaseDhcpLease(restored), true);
    assert.equal(restored.interfaces[0].ip, '');
    assert.equal(back.requestDhcpLease(restored).ip, lease.ip);
  });

  test('QA70 ' + entry + ' | 真实 DNS 变化保留地址并刷新一次，冲突、网关占用、缩池和耗尽均重新校验', () => {
    for (const reason of ['conflict', 'gateway', 'broadcast', 'full']) {
      const lab = createLab({ cloud });
      const { pc, first, server } = sharedPool(lab);
      const pool = server.dhcpPools[0];
      const { input, field } = endpointWindow(lab, pc);
      pool.dns = '192.168.55.53';
      const read = startMeter(lab);
      field('[data-dhcp-pc]').click();
      lab.clock.tick(700);
      assert.deepEqual(read(), { ...quiet, events: 1, network: 1, runtime: 1 });
      assert.equal(input('pcDns').value, pool.dns);
      const lease = pc.dhcpLease;
      assert.equal(lease.ip, '192.168.55.3');
      assertQuiet(monitor(lab, () => field('[data-dhcp-pc]').click()));
      if (reason === 'conflict') Object.assign(first.interfaces[0], { ip: lease.ip, mask: '24' });
      if (reason === 'gateway') pool.gateway = lease.ip;
      if (reason === 'broadcast' || reason === 'full') pool.mask = '255.255.255.252';
      if (reason === 'full') {
        Object.assign(first.interfaces[0], { ip: '192.168.55.2', mask: '30' });
        assert.equal(lab.requestDhcpLease(pc).ok, false);
        assert.equal(pc.dhcpLease, lease);
        assert.equal(lab.releaseDhcpLease(first), false);
        first.interfaces[0].ip = '';
      }
      const fresh = lab.requestDhcpLease(pc);
      assert.equal(fresh.ip, '192.168.55.2', reason);
      assert.equal(fresh.unchanged, false);
      assert.equal(fresh.mask, pool.mask);
      assert.equal(pc.gateway, pool.gateway || server.interfaces[0].ip);
      assert.equal(lab.requestDhcpLease(pc).unchanged, true);
    }
  });

  test('QA70 ' + entry + ' | 无线池真正失效后回退有线，释放原口，恢复无线后仍保留当前有线租约', () => {
    const lab = createLab({ cloud });
    const { pc, wired, wifi } = dualPool(lab);
    wifi.dhcpEnabled = false;
    assert.equal(lab.requestDhcpLease(pc).server, wired);
    assert.deepEqual(Array.from(pc.interfaces, iface => iface.ip), ['192.168.54.2', '']);
    wifi.dhcpEnabled = true;
    assertQuiet(monitor(lab, () => assert.equal(lab.requestDhcpLease(pc).unchanged, true)));
    assert.equal(lab.runPing(pc.id, wired.id).result, 'Success');
    wired.dhcpEnabled = false;
    assert.equal(lab.requestDhcpLease(pc).server, wifi);
    assert.deepEqual(Array.from(pc.interfaces, iface => iface.ip), ['', '192.168.55.2']);
    assert.equal(lab.runPing(pc.id, wifi.id).result, 'Success');
  });

  test('QA71 ' + entry + ' | 两种文件顺序、字面百分号带查询或片段，六点逐次检查响应正文', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('71-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      assert.deepEqual(result.rows, valuesAt(n => ({ ...quiet, success: n, correct: n, same: true })), key);
    }
  });

  test('QA71 ' + entry + ' | 目录载入、HTTP 终端、获取按钮、只读评估、存档恢复及兼容查找', async () => {
    const lab = createLab({ cloud });
    const { client, server, router, ip, get } = fileLab(lab);
    const entries = [...server.services.http.files, { path: 'tags#1?.txt', content: 'hash' }, { path: 'INTRO.TXT', content: 'root' }];
    server.services.http.files = [];
    const ftpFiles = server.services.ftp.files;
    lab.commitProjectEdit({ network: true });
    lab.pickServerFolder(endpointWindow(lab, server).win, server, 'http');
    const picker = lab.document.body.children.at(-1);
    picker.files = entries.map(({ path, content }) => ({
      name: path.split('/').at(-1), webkitRelativePath: 'web/' + path, size: content.length, type: '',
      slice: () => ({ text: async () => content })
    }));
    await picker.emit('change');
    const files = server.services.http.files;
    assert.deepEqual(Array.from(files, file => file.path), entries.map(file => file.path));
    assert.equal(server.services.ftp.files, ftpFiles);
    lab.saveProject();
    const rule = router.acls[3000].rules[0];
    const dry = url => lab.EnspLab.Services.simulateHttpRequest(lab.currentComputeSnapshot(), client, ip, 80, url, { countAcl: false });
    assertQuiet(monitor(lab, () => {
      assert.ok(dry('/docs/intro.txt?x=1').endsWith('\ndocs/intro.txt'));
      assert.ok(dry('/prices100%.txt?x=1#top').endsWith('\nprices100%.txt'));
      assert.equal(server.services.http.files, files);
    }, () => ({ hits: rule.matches, learned: lab.arpTable(client).length })), { hits: 0, learned: 0 });
    const { field, input, win } = endpointWindow(lab, client);
    input('clientHost').value = ip;
    input('clientPort').value = '80';
    input('clientUrl').value = '/prices100%.txt?x=1';
    const rows = monitor(lab, i => {
      field('[data-client-get]').click();
      assert.ok(field('[data-client-response]').textContent.endsWith('\nprices100%.txt'));
      field('[data-pc-output]').textContent = '';
      lab.runEndpointCommand(win, client, (i % 2 ? 'curl ' : 'http ') + ip + '/docs/intro.txt');
      assert.ok(field('[data-pc-output]').textContent.trimEnd().endsWith('\ndocs/intro.txt'));
    }, () => ({ hits: rule.matches, learned: lab.arpTable(client).length }));
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, hits: 2 * n, learned: 1 })));
    assert.equal(server.services.http.files, files);
    assert.equal(lab.findServerFile(files.slice(0, 2), '/intro.txt').path, 'docs/intro.txt');
    for (const [url, body] of [['/', 'index.html'], ['/intro.txt', 'root'], ['/DoCs/INTRO.TXT', 'Docs/Intro.txt'],
      ['/prices100%25.txt?x=1', 'prices100%.txt'], ['/tags%231%3F.txt#anchor', 'hash']]) {
      assert.ok(get(url).endsWith('\n' + body), url);
    }
    assert.match(get('/absent%.txt?x=1'), /404 Not Found/);
    const back = restore(lab, cloud);
    const fetch = url => back.simulateHttpRequest(back.getNode(client.id), ip, 80, url);
    assert.ok(fetch('/docs/intro.txt').endsWith('\ndocs/intro.txt'));
    assert.ok(fetch('/prices100%.txt?x=1').endsWith('\nprices100%.txt'));
    lab.undoTopology();
    assert.equal(lab.getNode(server.id).services.http.files.length, 0);
    lab.redoTopology();
    assert.ok(lab.simulateHttpRequest(lab.getNode(client.id), ip, 80, '/docs/intro.txt').endsWith('\ndocs/intro.txt'));
  });
}
