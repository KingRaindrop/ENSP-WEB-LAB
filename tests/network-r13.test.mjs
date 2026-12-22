import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { buildDirectPrimaryRipBackupLab } from './fixtures.mjs';
import { assertQuiet, monitor, quiet, valuesAt } from './gates-r9.mjs';
import { dualLinkLab, macLab, probes } from './network-r13.mjs';

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

function frozenSnapshot(lab) {
  const { nodes, links } = lab.serialize();
  return freeze({ nodes: structuredClone(nodes), links: structuredClone(links), running: true });
}

function withRedo(lab) {
  lab.saveProject();
  lab.addAnnotationAt({ x: 66, y: 72 });
  lab.undoTopology();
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

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';

  test(`QA60 ${entry} | 服务、ACL、RIP、MAC 读取六点均不换引用，逆序 ACL 只对输出排序`, () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('60-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      assert.deepEqual(result.rows, valuesAt(n => key === '60-5'
        ? { ...quiet, sorted: n, preserved: n } : { ...quiet, completed: n, replaced: 0 }), key);
    }
  });

  test(`QA60 ${entry} | 冻结的服务与 ACL 可查，真实 HTTP 与 FTP 分别记一次和两次命中`, () => {
    const lab = createLab({ cloud });
    const [client, , , router, server] = lab.startLab('lab-acl');
    client.type = 'client';
    server.services.ftp.enabled = true;
    lab.commitProjectEdit({ network: true });
    const checkRedo = withRedo(lab);
    const snapshot = frozenSnapshot(lab);
    const { Services, Engine } = lab.EnspLab;
    const [source, , , policy, target] = snapshot.nodes;
    const ip = target.interfaces[0].ip;
    const current = lab.getNode(client.id), live = lab.getNode(server.id);
    const services = live.services;
    const rule = lab.getNode(router.id).acls[3000].rules[0];
    assertQuiet(monitor(lab, () => {
      assert.match(lab.formatServerServices(target), /HTTP ON port 80/);
      assert.match(Engine.Policy.displayAclText(policy), /rule 5 permit/);
      assert.match(Services.simulateHttpRequest(snapshot, source, ip, 80, '/', { countAcl: false }), /200 OK/);
      assert.match(Services.simulateHttpRequest(lab.currentComputeSnapshot(), current, ip, 80, '/', { countAcl: false }), /200 OK/);
      assert.equal(live.services, services);
      checkRedo();
    }, () => ({ hits: rule.matches, learned: lab.arpTable(current).length })), { hits: 0, learned: 0 });
    assert.match(lab.simulateHttpRequest(current, ip), /200 OK/);
    assert.equal(rule.matches, 1);
    const output = { textContent: '' };
    lab.runEndpointCommand({ querySelector: () => output }, current, 'ftp ' + ip);
    assert.match(output.textContent, /230 Login successful/);
    assert.equal(rule.matches, 3);
    assert.ok(lab.arpTable(current).length);
    assert.equal(live.services, services);
    checkRedo();
    lab.redoTopology();
    assert.equal(lab.state.annotations.length, 1);
    assert.equal(lab.getNode(router.id).acls[3000].rules[0].matches, 3);
    const applied = lab.ensureServerServices(lab.getNode(server.id));
    applied.http.port = 8080;
    lab.commitProjectEdit({ network: true });
    assert.match(lab.simulateHttpRequest(lab.getNode(client.id), ip, 80), /no HTTP service/);
    assert.match(lab.simulateHttpRequest(lab.getNode(client.id), ip, 8080), /200 OK/);
    assert.equal(lab.getNode(server.id).services, applied);
    assert.equal(restore(lab, cloud).getNode(server.id).services.http.port, 8080);
  });

  test(`QA60 ${entry} | 只读策略兼容旧字符串、缺字段对象和未建表设备，显式应用才允许记账`, () => {
    const { Policy } = createLab({ cloud }).EnspLab.Engine;
    const legacy = { aclRules: ['rule 5 deny icmp', { raw: 'rule 10 permit tcp destination-port eq 80', matches: 6 }] };
    const original = structuredClone(legacy);
    const match = protocol => Policy.findAclMatch(legacy, 3000, '10.0.0.1', '10.0.0.2', { protocol, destinationPort: 80 });
    const deny = match('icmp'), permit = match('tcp');
    assert.equal(deny.action, 'deny');
    assert.equal(permit.action, 'permit');
    assert.equal(match('udp'), null);
    assert.match(Policy.displayAclText(freeze(structuredClone(legacy))), /rule 10 permit/);
    assert.equal(Policy.displayAclText(freeze({})), 'No ACL configured.');
    assert.deepEqual(legacy, original);
    Policy.applyAclHits([{ rule: deny }, { rule: permit }]);
    assert.equal(match('icmp').matches, 1);
    assert.equal(match('tcp').matches, 7);
    const migrated = Policy.ensureAclStore(legacy);
    assert.equal(legacy.aclRules, undefined);
    assert.equal(migrated[3000].rules[1].matches, 7);
    assert.equal(match('tcp'), migrated[3000].rules[1]);
    assert.equal(Policy.resetAclCounters(legacy), true);
    assert.equal(Policy.resetAclCounters(legacy), false);
  });

  test(`QA60 ${entry} | RIP 搜索、路由查询与导出不改宣告，真静默仍撤回相邻路由并可恢复`, () => {
    const lab = createLab({ cloud });
    const { ar1, ar2, pc1, pc2 } = buildDirectPrimaryRipBackupLab(lab);
    const checkRedo = withRedo(lab);
    const snapshot = frozenSnapshot(lab);
    const { Routing } = lab.EnspLab.Engine;
    const source = lab.getNode(ar1.id), neighbor = lab.getNode(ar2.id);
    const networks = source.rip.networks, silent = neighbor.rip.silentInterfaces;
    const viaNeighbor = routes => routes.some(route => route.dest === '192.168.2.0' && route.nextHop === '10.0.0.2');
    const learned = () => viaNeighbor(lab.computeRipRoutesForNode(ar1.id));
    assertQuiet(monitor(lab, () => {
      assert.ok(viaNeighbor(Routing.computeRipRoutesForNode(snapshot, ar1.id)));
      assert.ok(learned());
      assert.match(lab.buildStructuredConfig(source), /network 10\.0\.0\.0/);
      assert.equal(source.rip.networks, networks);
      assert.equal(neighbor.rip.silentInterfaces, silent);
      checkRedo();
    }));
    lab.cli(neighbor, 'sys', 'rip 1', 'silent-interface g0/0/0');
    assert.equal(learned(), false);
    lab.undoTopology();
    assert.equal(learned(), true);
    lab.redoTopology();
    assert.equal(learned(), false);
    lab.cli(lab.getNode(ar2.id), 'sys', 'rip 1', 'undo silent-interface g0/0/0');
    assert.equal(learned(), true);
    const loaded = restore(lab, cloud);
    assert.ok(viaNeighbor(loaded.computeRipRoutesForNode(ar1.id)));
    assert.equal(loaded.runPing(pc1.id, pc2.id).result, 'Success');
  });

  test(`QA60 ${entry} | MAC-VLAN 入向、校验、学习表与配置生成共用绑定，真实开关仍控制业务`, () => {
    const lab = createLab({ cloud });
    const { client, sw, server } = macLab(lab);
    const ping = () => lab.runPing(client.id, server.id).result;
    assert.equal(ping(), 'Success');
    const checkRedo = withRedo(lab);
    const snapshot = frozenSnapshot(lab);
    const live = lab.getNode(sw.id), bindings = live.macVlans, item = bindings[0];
    assertQuiet(monitor(lab, () => {
      assert.ok(lab.EnspLab.Engine.Diagnostics.evaluateFlow(snapshot, client.id, server.id).ok);
      assert.ok(lab.endpointReachabilityStatus(client.id, server.id).ok);
      assert.match(lab.buildStructuredConfig(live), /mac-vlan mac-address 5489-9801-0001 priority 3/);
      assert.equal(live.macVlans, bindings);
      assert.equal(live.macVlans[0], item);
      checkRedo();
    }, () => ({ arp: lab.arpTable(lab.getNode(client.id)).length, mac: lab.macTable(live).length })), { arp: 1, mac: 2 });
    lab.cli(live, 'sys', 'int g0/0/1', 'undo mac-vlan enable');
    assert.equal(ping(), 'Failed');
    assert.equal(lab.arpTable(lab.getNode(client.id)).length, 0);
    lab.undoTopology();
    assert.equal(ping(), 'Success');
    lab.redoTopology();
    assert.equal(ping(), 'Failed');
    lab.cli(lab.getNode(sw.id), 'sys', 'int g0/0/1', 'mac-vlan enable');
    assert.equal(restore(lab, cloud).runPing(client.id, server.id).result, 'Success');
  });

  test(`QA60 ${entry} | 逆序 v2 规则的配置预览保留重做和存档，真实改策略、撤销和恢复可区分`, () => {
    const lab = createLab({ cloud });
    lab.startLab('lab-acl');
    const data = lab.serialize();
    data.nodes[3].acls[3000].rules.reverse();
    lab.hydrate(data);
    lab.startSimulation();
    const checkRedo = withRedo(lab);
    const [client, , , router, server] = lab.state.nodes;
    const rules = router.acls[3000].rules;
    const ping = () => lab.runPing(client.id, server.id).result;
    assertQuiet(monitor(lab, () => {
      assert.match(lab.buildStructuredConfig(router), /rule 5 permit[\s\S]+rule 10 deny/);
      assert.equal(router.acls[3000].rules, rules);
      assert.deepEqual(Array.from(rules, rule => rule.seq), [10, 5]);
      lab.saveProject();
      checkRedo();
    }));
    assert.deepEqual(Array.from(restore(lab, cloud).getNode(router.id).acls[3000].rules, rule => rule.seq), [10, 5]);
    lab.cli(router, 'sys', 'acl 3000', 'rule 5 deny ip source 192.168.10.10 0 destination 10.10.10.10 0');
    assert.equal(ping(), 'Failed');
    lab.undoTopology();
    assert.equal(ping(), 'Success');
    lab.redoTopology();
    assert.equal(ping(), 'Failed');
    assert.equal(restore(lab, cloud).runPing(client.id, server.id).result, 'Failed');
  });

  test(`QA61 ${entry} | 先接直连或先接下一跳都按前缀选路，同长直连优先`, () => {
    for (const [key, probe] of Object.entries(probes).filter(([id]) => id.startsWith('61-'))) {
      const result = probe(createLab({ cloud }));
      assert.equal(result.verdict, 'PASS', result.reason || key);
      assert.deepEqual(result.rows, valuesAt(n => ({ ...quiet, events: 2 * n, runtime: 2 * n,
        replies: n, selected: n, traced: n, sourced: n })), key);
    }
  });

  test(`QA61 ${entry} | 主机路由被 ACL 拒绝或全丢不能换路，关口、撤销、重做与存档恢复均按实际出口`, () => {
    const lab = createLab({ cloud });
    const { source, dest, direct, via, route, flow, ping } = dualLinkLab(lab);
    const checkRedo = withRedo(lab);
    const status = () => lab.serviceDeliveryStatus(source.id, dest.id, { ...flow, protocol: 'tcp', destinationPort: 80 });
    assertQuiet(monitor(lab, () => {
      const delivery = status();
      assert.ok(delivery.ok);
      assert.equal(delivery.path[1], via.id);
      assert.equal(delivery.normalizedFlow.sourceIp, '10.2.0.1');
      assert.equal(delivery.returnPath[1], via.id);
      checkRedo();
    }));
    lab.cli(lab.getNode(source.id), 'sys', 'acl 3111', 'rule 5 deny icmp icmp-type echo',
      'quit', 'int g0/0/1', 'traffic-filter outbound acl 3111');
    assert.match(ping().reason, /ACL 3111/);
    assert.ok(status().ok);
    lab.cli(lab.getNode(source.id), 'shutdown');
    assert.equal(ping().pathIds[1], direct.id);
    lab.cli(lab.getNode(source.id), 'undo shutdown');
    assert.match(ping().reason, /ACL 3111/);
    assert.equal(lab.getNode(source.id).acls[3111].rules[0].matches, 2);
    lab.cli(lab.getNode(source.id), 'undo traffic-filter outbound');
    const link = lab.state.links.find(item => item.a === source.id && item.b === via.id);
    link.loss = 100;
    assert.match(ping().reason, /100%/);
    link.loss = 0;
    assert.equal(ping().pathIds[1], via.id);
    lab.cli(lab.getNode(source.id), 'sys', 'undo ' + route);
    assert.equal(ping().pathIds[1], direct.id);
    lab.undoTopology();
    assert.equal(ping().pathIds[1], via.id);
    lab.redoTopology();
    assert.equal(ping().pathIds[1], direct.id);
    lab.cli(lab.getNode(source.id), 'sys', route);
    const loaded = restore(lab, cloud);
    assert.equal(loaded.runPing(source.id, dest.id, flow).pathIds[1], via.id);
  });

  test(`QA61 ${entry} | 经第三台路由器转发，更具体的去程不强迫指定源的回程绕行`, () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const [a, b, relay] = ['router', 'router', 'router'].map(type => lab.addDevice(type));
    for (const [node, index, ip] of [[a, 0, '10.1.0.1'], [a, 1, '10.2.0.1'], [b, 0, '10.1.0.2'],
      [b, 1, '10.3.0.2'], [relay, 0, '10.2.0.2'], [relay, 1, '10.3.0.1']]) Object.assign(node.interfaces[index], { ip, mask: '24' });
    lab.addLink(a.id, b.id);
    lab.addLink(a.id, relay.id);
    lab.addLink(relay.id, b.id);
    lab.startSimulation();
    lab.cli(a, 'sys', 'ip route-static 10.1.0.2 32 10.2.0.2');
    lab.cli(relay, 'sys', 'ip route-static 10.1.0.2 32 10.3.0.2', 'ip route-static 10.1.0.1 32 10.2.0.1');
    lab.cli(b, 'sys', 'ip route-static 10.2.0.0 24 10.3.0.1');
    const forced = { destIp: '10.1.0.2', sourceIp: '10.1.0.1' };
    const status = lab.endpointReachabilityStatus(a.id, b.id, forced);
    assert.deepEqual([...status.path], [a.id, relay.id, b.id]);
    assert.deepEqual([...status.returnPath], [b.id, a.id]);
    assert.equal(lab.runPing(a.id, b.id, forced).replyTtl, 255);
    assert.equal(lab.runPing(a.id, b.id, { destIp: forced.destIp }).replyTtl, 254);
    assert.deepEqual(Array.from(lab.runTracert(a.id, b.id, forced).hops, hop => hop.ip), ['10.2.0.2', '10.1.0.2']);
  });
}
