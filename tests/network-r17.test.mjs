import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, quiet, valuesAt } from './gates-r9.mjs';
import { binding, probes, routed, switched } from './network-r17.mjs';

function assign(node, index, ip) {
  Object.assign(node.interfaces[index], { ip, mask: '24' });
}

function mixed(lab) {
  const { client, edge, transit, backup, target, lan } = routed(lab);
  target.gateway = '192.168.2.2';
  lab.addLink(edge.id, backup.id);
  assign(edge, 3, '172.16.3.1');
  assign(backup, 2, '172.16.3.2');
  for (const node of [edge, backup]) {
    lab.cli(node, 'sys', 'ospf 1', 'area 0', 'network 172.16.3.0 0.0.0.255',
      'network ' + (node === edge ? '192.168.1.0' : '192.168.2.0') + ' 0.0.0.255');
  }
  lab.cli(transit, 'sys', 'acl 3101', 'rule 5 deny icmp icmp-type echo', 'quit', 'int g0/0/0', 'traffic-filter inbound acl 3101');
  return { client, edge, transit, backup, target, lan };
}

function restore(lab, cloud) {
  lab.clock.tick(850);
  const loaded = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
  loaded.startSimulation();
  return loaded;
}

function seedRedo(lab) {
  lab.saveProjectCopy();
  lab.addAnnotationAt({ x: 100, y: 100 });
  lab.undoTopology();
  lab.startSimulation();
  const redo = lab.state.redoHistory[0];
  assert.ok(redo);
  return () => assert.equal(lab.state.redoHistory[0], redo);
}

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';
  test('QA103 ' + entry + ' | VLANIF 关口、trunk 单 VLAN 过滤及子接口，备路和四跳追踪同步切换', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('103-'))) {
      const output = probe(createLab({ cloud }));
      assert.equal(output.verdict, 'PASS', output.reason || key);
      assert.deepEqual(output.rows, valuesAt(n => ({
        ...quiet, events: 2 * n, runtime: 2 * n, switched: n, pinged: n, traced: n
      })), key);
    }
  });

  test('QA103 ' + entry + ' | 本端过滤、仍有其他成员和未接线 VLANIF 分别判定', () => {
    const lab = createLab({ cloud });
    const { edge, client, target } = routed(lab, 'ospf', 'trunk');
    target.gateway = '192.168.2.2';
    const route = () => lab.displayRoutingTableText(edge);
    const filter = () => lab.cli(edge, 'sys', 'int g1/0/3', 'undo port trunk allow-pass vlan 10');
    lab.cli(edge, 'sys', 'int Vlanif30', 'ip address 192.168.30.1 24');
    filter();
    assertQuiet(monitor(lab, () => {
      assert.match(route(), /192\.168\.30\.0\/24 Direct Vlanif30/);
      assert.match(route(), /192\.168\.2\.0\/24 OSPF .*via 10\.0\.1\.2/);
      assert.ok(lab.endpointReachabilityStatus(client.id, target.id).ok);
    }));
    lab.cli(edge, 'sys', 'int g1/0/3', 'port trunk allow-pass vlan 10');
    assert.match(route(), /192\.168\.2\.0\/24 Direct Vlanif10/);
    const spare = lab.addDevice('pc', null, { running: true });
    lab.addLink(edge.id, spare.id);
    lab.cli(edge, 'sys', 'int g1/0/4', 'port default vlan 10');
    filter();
    assert.match(route(), /192\.168\.2\.0\/24 Direct Vlanif10/);
    lab.cli(edge, 'sys', 'int g1/0/4', 'shutdown');
    assert.match(route(), /192\.168\.2\.0\/24 OSPF .*via 10\.0\.1\.2/);
  });

  test('QA103 ' + entry + ' | 固定回程网关，直连 → OSPF → RIP，ACL 拒绝、放行、双断与逐级恢复', () => {
    const lab = createLab({ cloud });
    const { client, edge, transit, backup, lan, target } = mixed(lab);
    const live = node => lab.getNode(node.id);
    const ping = (source = lab) => source.runPing(client.id, target.id);
    const trace = () => lab.runTracert(client.id, target.id);
    const hits = () => live(transit).acls[3101].rules[0].matches;
    const run = (router, ...commands) => lab.cli(live(router), 'sys', ...commands);
    const primary = [client.id, edge.id, lan.id, target.id];
    const ospf = [client.id, edge.id, backup.id, lan.id, target.id];
    const rip = [client.id, edge.id, transit.id, backup.id, lan.id, target.id];
    const path = (expected, ttl) => {
      const response = ping();
      assert.equal(response.replyTtl, ttl);
      assert.deepEqual(Array.from(response.pathIds), expected);
      assert.equal(trace().result, 'Success');
    };
    path(primary, 126);
    run(lan, 'int g0/0/1', 'shutdown');
    path(ospf, 126);
    assert.equal(hits(), 0);
    const table = () => lab.displayRoutingTableText(live(edge));
    assert.match(table(), /192\.168\.2\.0\/24 OSPF .*via 172\.16\.3\.2/);
    assert.match(table(), /192\.168\.2\.0\/24 RIP .*via 10\.0\.1\.2/);
    run(edge, 'int g1/0/4', 'shutdown');
    assert.doesNotMatch(table(), /192\.168\.2\.0\/24 OSPF/);
    const verifyRedo = seedRedo(lab);
    const preview = () => lab.endpointReachabilityStatus(client.id, target.id, { protocol: 'icmp', icmpType: 'echo' });
    const routing = live(edge).rip.networks;
    assertQuiet(monitor(lab, () => {
      assert.match(table(), /192\.168\.2\.0\/24 RIP .*via 10\.0\.1\.2/);
      assert.match(preview().reason, /ACL 3101/);
      assert.equal(live(edge).rip.networks, routing);
      assert.equal(hits(), 0);
      verifyRedo();
    }));
    const denied = monitor(lab, () => {
      assert.match(ping().reason, /ACL 3101/);
      assert.deepEqual(Array.from(trace().hops, hop => hop.timeout ? '*' : hop.ip), ['192.168.1.1', '*']);
    }, () => ({ hits: hits() }));
    assert.deepEqual(denied, valuesAt(n => ({ ...quiet, events: 2 * n, runtime: 2 * n, hits: 2 * n })));
    verifyRedo();
    run(transit, 'acl 3101', 'rule 5 permit icmp icmp-type echo');
    path(rip, 125);
    assert.equal(hits(), 2);
    const loaded = restore(lab, cloud);
    assert.equal(ping(loaded).replyTtl, 125);
    assert.deepEqual(Array.from(ping(loaded).pathIds), rip);
    run(transit, 'int g0/0/1', 'shutdown');
    assert.equal(ping().result, 'Failed');
    lab.undoTopology();
    path(rip, 125);
    lab.redoTopology();
    assert.equal(ping().result, 'Failed');
    run(edge, 'int g1/0/4', 'undo shutdown');
    path(ospf, 126);
    run(lan, 'int g0/0/1', 'undo shutdown');
    path(primary, 126);
    assert.match(table(), /192\.168\.2\.0\/24 Direct Vlanif10/);
  });

  test('QA104 ' + entry + ' | Hybrid 重绑、撤销和禁用 MAC-VLAN 后两台交换机只学习新归属，HTTP 不串网', () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('104-'))) {
      const output = probe(createLab({ cloud }));
      assert.equal(output.verdict, 'PASS', output.reason || key);
      assert.deepEqual(output.rows, valuesAt(n => ({ ...quiet, stale: 0, learned: 2 * n, isolated: n })), key);
    }
  });

  test('QA104 ' + entry + ' | 中继只过滤一条 VLAN，保留上游，恢复不复活，撤销重做与存档重读', () => {
    const lab = createLab({ cloud });
    const { client, first, second, server, other } = switched(lab);
    const live = node => lab.getNode(node.id);
    const verifyRedo = seedRedo(lab);
    const ping = (target, source = lab) => source.runPing(client.id, target.id).result;
    const mac = node => lab.macTable(live(node));
    const arp = () => lab.arpTable(live(client));
    const learned = (node, peer) => mac(node).some(line => line.endsWith(' ' + peer.name));
    const tables = () => lab.currentComputeSnapshot().learnedTables;
    assert.equal(ping(server), 'Success');
    const front = tables().get(live(first)).mac;
    const rows = [...front.values()];
    const bindings = live(first).macVlans;
    assertQuiet(monitor(lab, () => {
      lab.cli(live(first), 'sys', 'vlan 10', binding);
      assert.equal(live(first).macVlans, bindings);
      assert.equal(tables().get(live(first)).mac, front);
      assert.ok(rows.every((row, i) => [...front.values()][i] === row));
      assert.ok(learned(first, client) && learned(second, client));
      assert.equal(arp().length, 1);
      verifyRedo();
    }));
    lab.cli(live(first), 'sys', 'int g0/0/2', 'undo port trunk allow-pass vlan 10');
    assert.equal(arp().length, 0);
    assert.ok(learned(first, client) && learned(second, server));
    assert.ok(!learned(second, client) && !learned(first, server));
    assert.equal(ping(server), 'Failed');
    lab.cli(live(first), 'sys', 'int g0/0/2', 'port trunk allow-pass vlan 10');
    assert.equal(mac(first).length, 1);
    assert.equal(mac(second).length, 1);
    assert.equal(ping(server), 'Success');
    lab.cli(live(first), 'sys', 'vlan 20', binding);
    // 先看底层缓存，排除 display 查询触发清理的假通过。
    assert.equal(tables().get(live(first)).mac.size, 1);
    assert.equal(tables().get(live(second)).mac.size, 1);
    assert.ok(learned(first, server) && learned(second, server));
    assert.equal(arp().length, 0);
    assert.equal(ping(server), 'Failed');
    assert.equal(ping(other), 'Success');
    lab.undoTopology();
    assert.ok(!learned(first, client) && !learned(second, client));
    assert.ok(learned(first, server) && learned(second, other));
    assert.equal(ping(server), 'Success');
    lab.redoTopology();
    assert.ok(!learned(first, client) && !learned(second, client));
    assert.equal(ping(other), 'Success');
    const loaded = restore(lab, cloud);
    assert.equal(loaded.macTable(loaded.getNode(first.id)).length, 0);
    assert.equal(ping(server, loaded), 'Failed');
    assert.equal(ping(other, loaded), 'Success');
    assert.match(loaded.buildConfig(loaded.getNode(first.id)), /vlan 20\s+mac-vlan mac-address 5489-9801-0001/);
  });
}
