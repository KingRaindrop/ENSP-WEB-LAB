import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, quiet, valuesAt } from './gates-r9.mjs';
import { dualGateway, learned, probes, ripPair } from './network-r15.mjs';

function prepareRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 100, y: 100 });
  lab.undoTopology();
  lab.startSimulation();
  const redo = lab.state.redoHistory[0];
  assert.ok(redo);
  return () => assert.equal(lab.state.redoHistory[0], redo);
}

function restore(lab, cloud) {
  lab.clock.tick(850);
  const loaded = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
  loaded.startSimulation();
  return loaded;
}

function directions(lab) {
  const [left, , right] = lab.state.nodes;
  return [learned(lab, left, right), learned(lab, right, left)];
}

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';

  test('QA79 ' + entry + ' | 异网终端各选其网关，正反向 Ping、Tracert、HTTP 走各自完整路径', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('79-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      const http = key.endsWith(':http');
      assert.deepEqual(result.rows, valuesAt(n => ({
        ...quiet, events: http ? 0 : 2 * n, runtime: http ? 0 : 2 * n,
        correct: n, responses: n, traced: http ? null : n
      })), key);
    }
  });

  test('QA79 ' + entry + ' | 双网关查询无写入，ACL、ARP、TTL 按真实方向计算，回程故障不能绕行', () => {
    const lab = createLab({ cloud });
    const { client, first, second, server } = dualGateway(lab);
    server.gateway = '192.168.2.2';
    for (const [node, port] of [[first, 0], [second, 1]]) {
      lab.cli(node, 'sys', 'acl 3101', 'rule 5 permit icmp', 'quit', 'int g0/0/' + port, 'traffic-filter inbound acl 3101');
    }
    const checkRedo = prepareRedo(lab);
    const ping = () => lab.runPing(client.id, server.id);
    const hits = () => [first, second].map(node => lab.getNode(node.id).acls[3101].rules[0].matches);
    const check = () => {
      const snapshot = lab.currentComputeSnapshot();
      const { Diagnostics } = lab.EnspLab.Engine;
      const result = Diagnostics.evaluatePing(snapshot, client.id, server.id);
      assert.equal(result.replyTtl, 127);
      assert.equal(result.status.segments[0].rxIface, lab.getNode(first.id).interfaces[0]);
      assert.equal(result.status.returnSegments[0].rxIface, lab.getNode(second.id).interfaces[1]);
      assert.equal(Diagnostics.evaluateTracert(snapshot, client.id, server.id).result, 'Success');
      const delivery = lab.serviceDeliveryStatus(client.id, server.id, { protocol: 'tcp', destinationPort: 80 });
      assert.ok(delivery.ok);
      assert.equal(delivery.path[2], first.id);
      assert.equal(delivery.returnPath[2], second.id);
      checkRedo();
    };
    const neighbors = () => [client, server].map(node => lab.arpTable(lab.getNode(node.id)).join());
    assertQuiet(monitor(lab, () => {
      check();
      assert.deepEqual(hits(), [0, 0]);
      assert.deepEqual(neighbors(), ['', '']);
    }));
    const rows = monitor(lab, () => assert.equal(ping().replyTtl, 127), () => ({ hits: hits() }));
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, events: n, runtime: n, hits: [n, n] })));
    const arp = neighbors();
    assert.match(arp[0], /^192\.168\.1\.1 /);
    assert.match(arp[1], /^192\.168\.2\.2 /);
    assertQuiet(monitor(lab, () => {
      check();
      assert.deepEqual(hits(), rows.at(-1).hits);
      assert.deepEqual(neighbors(), arp);
    }));
    const loaded = restore(lab, cloud);
    assert.equal(loaded.endpointReachabilityStatus(client.id, server.id).returnPath[2], second.id);
    const link = lab.state.links.find(item => item.a === second.id && item.aPort === 'GE0/0/1');
    link.loss = 100;
    assert.match(ping().reason, /返回路径.*100%/);
    link.loss = 0;
    lab.cli(lab.getNode(second.id), 'sys', 'acl 3101', 'rule 5 deny icmp icmp-type echo-reply');
    assert.match(ping().reason, /返回路径.*ACL 3101/);
    lab.undoTopology();
    assert.equal(ping().result, 'Success');
    lab.redoTopology();
    assert.match(ping().reason, /返回路径.*ACL 3101/);
  });

  test('QA79 ' + entry + ' | 缺少或填错回程网关只阻断回程，缺少源网关不应发出首跳', () => {
    const lab = createLab({ cloud });
    const { client, first, second, server } = dualGateway(lab);
    const status = () => lab.endpointReachabilityStatus(client.id, server.id);
    for (const gateway of ['', '192.168.2.99', client.gateway]) {
      server.gateway = gateway;
      const failed = status();
      assert.equal(failed.failure.stage, 'RETURN_ROUTING');
      assert.match(failed.reason, /返回路径.*网关/);
      assert.equal(failed.path[2], first.id);
      const trace = lab.runTracert(client.id, server.id);
      assert.deepEqual(Array.from(trace.hops, hop => hop.timeout ? '*' : hop.ip), [client.gateway, '*']);
    }
    server.gateway = '192.168.2.2';
    assert.equal(status().returnPath[2], second.id);
    client.gateway = '';
    assert.equal(status().failure.stage, 'ROUTING');
    assert.equal(lab.runPing(client.id, server.id).result, 'Failed');
    client.gateway = '192.168.1.2';
    assert.equal(status().path[2], second.id);
    assert.equal(status().returnPath[2], second.id);
  });

  test('QA80 ' + entry + ' | 单向 VLAN 双侧换位，静默单口与全部接口，通告方向及显示逐点一致', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('80-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      assert.deepEqual(result.rows, valuesAt(n => ({ ...quiet, received: n, leaked: 0, displayed: n })), key);
    }
  });

  test('QA80 ' + entry + ' | 接收通道中断与恢复、RIP 版本检查、撤销和重载，单向学习不保证双向通信', () => {
    const lab = createLab({ cloud });
    const { left, right, sw } = ripPair(lab);
    const ping = () => lab.runPing(left.id, right.id, { destIp: '192.168.2.1' });
    assert.deepEqual(directions(lab), [true, true]);
    assert.equal(ping().result, 'Success');
    lab.cli(sw, 'sys', 'int g0/0/1', 'undo port hybrid vlan 20');
    assert.deepEqual(directions(lab), [false, true]);
    assert.equal(ping().result, 'Failed');
    const noReturn = lab.runPing(right.id, left.id, { destIp: '192.168.1.1' });
    assert.equal(noReturn.result, 'Failed');
    assert.match(noReturn.reason, /VLAN/);
    lab.undoTopology();
    assert.deepEqual(directions(lab), [true, true]);
    lab.redoTopology();
    assert.deepEqual(directions(lab), [false, true]);
    assert.deepEqual(directions(restore(lab, cloud)), [false, true]);
    lab.cli(lab.getNode(right.id), 'sys', 'rip 1', 'version 1');
    assert.deepEqual(directions(lab), [false, false]);
    lab.cli(lab.getNode(right.id), 'version 2');
    assert.deepEqual(directions(lab), [false, true]);
    lab.cli(lab.getNode(sw.id), 'sys', 'int g0/0/1', 'port hybrid untagged vlan 20');
    assert.deepEqual(directions(lab), [true, true]);
    assert.equal(ping().result, 'Success');
  });

  test('QA80 ' + entry + ' | 重发静默指令和显示不换对象，仍接收但不发送，撤销静默可恢复', () => {
    const lab = createLab({ cloud });
    const { left, right } = ripPair(lab);
    lab.cli(right, 'sys', 'rip 1', 'silent-interface g0/0/0');
    const checkRedo = prepareRedo(lab);
    const receiver = lab.getNode(right.id);
    const { rip } = receiver;
    const { silentInterfaces, networks } = rip;
    lab.cli(receiver, 'sys', 'rip 1');
    assertQuiet(monitor(lab, () => {
      lab.cli(receiver, 'silent-interface GigabitEthernet0/0/0');
      assert.equal(receiver.rip, rip);
      assert.equal(rip.networks, networks);
      assert.equal(rip.silentInterfaces, silentInterfaces);
      assert.deepEqual(directions(lab), [false, true]);
      assert.match(lab.displayRipText(receiver, 'display rip 1 route'), /192\.168\.1\.0\/24.*10\.0\.0\.1/);
      assert.match(lab.buildConfig(receiver), /silent-interface GE0\/0\/0/);
      checkRedo();
    }));
    const loaded = restore(lab, cloud);
    assert.deepEqual(directions(loaded), [false, true]);
    assert.equal(loaded.runPing(right.id, left.id, { destIp: '192.168.1.1' }).result, 'Success');
    assert.equal(loaded.runPing(left.id, right.id, { destIp: '192.168.2.1' }).result, 'Failed');
    lab.cli(receiver, 'undo silent-interface g0/0/0');
    assert.deepEqual(directions(lab), [true, true]);
    assert.equal(lab.runPing(left.id, right.id, { destIp: '192.168.2.1' }).result, 'Success');
    lab.undoTopology();
    assert.deepEqual(directions(lab), [false, true]);
    lab.redoTopology();
    assert.deepEqual(directions(lab), [true, true]);
    for (const node of [left, right]) lab.cli(lab.getNode(node.id), 'sys', 'rip 1', 'silent-interface all');
    assert.deepEqual(directions(lab), [false, false]);
    lab.cli(lab.getNode(left.id), 'sys', 'rip 1', 'undo silent-interface all');
    assert.deepEqual(directions(lab), [false, true]);
    lab.cli(lab.getNode(right.id), 'sys', 'rip 1', 'undo silent-interface all');
    assert.deepEqual(directions(lab), [true, true]);
  });
}
