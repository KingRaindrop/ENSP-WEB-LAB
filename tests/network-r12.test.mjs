import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { assertQuiet, monitor, quiet, valuesAt } from './gates-r9.mjs';
import { branchLab, probes } from './network-r12.mjs';

const visible = trace => Array.from(trace.hops, hop => hop.timeout ? '*' : hop.ip);

for (const cloud of [false, true]) {
  const entry = cloud ? 'CF' : '根版';
  test(`QA50 ${entry} | 等价分支按实际出接口选源，自动 Ping 和 Tracert 与指定源一致`, () => {
    const lab = createLab({ cloud });
    const result = probes['50-1'](lab);
    assert.equal(result.verdict, 'PASS', result.reason);
    assert.deepEqual(result.rows, valuesAt(n => ({ ...quiet, events: 2 * n, runtime: 2 * n,
      via: n, correctSource: n, replies: n, reached: n })));
    const [source, , relay, dest] = lab.state.nodes;
    assert.equal(lab.normalizeFlowIps(source, dest).sourceIp, '10.2.0.1');
    const forced = lab.runTracert(source.id, dest.id, { sourceIp: '10.1.0.1' });
    assert.equal(forced.sourceIp, '10.1.0.1');
    assert.deepEqual([...forced.pathIds], [source.id, relay.id]);
    assert.deepEqual(visible(forced), ['*', '*']);
    assert.match(forced.reason, /返回路径/);
    lab.cli(source, 'ping 192.168.2.10');
    assert.equal(lab.state.packets[0].replyTtl, 127);
    assert.equal(lab.state.packets[0].sourceIp, '10.2.0.1');
    assert.match(lab.arpTable(source).join('\n'), /10\.2\.0\.2/);
    assert.doesNotMatch(lab.arpTable(source).join('\n'), /10\.1\.0\.2/);
  });

  test(`QA50 ${entry} | 目的设备在两个二层网段可达，主机路由切换实际出口后不能沿用直连口的地址`, () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const [a, b, x, y] = ['router', 'router', 'switch', 'switch'].map(type => lab.addDevice(type));
    for (const [node, index, ip] of [[a, 0, '10.1.0.1'], [a, 1, '10.2.0.1'], [b, 0, '10.1.0.2'], [b, 1, '10.2.0.2']]) {
      Object.assign(node.interfaces[index], { ip, mask: '24' });
    }
    for (const sw of [x, y]) {
      lab.addLink(a.id, sw.id);
      lab.addLink(sw.id, b.id);
    }
    lab.startSimulation();
    const check = (sw, index) => {
      const status = lab.endpointReachabilityStatus(a.id, b.id, { destIp: '10.2.0.2' });
      assert.equal(status.ok, true);
      assert.deepEqual([...status.path], [a.id, sw.id, b.id]);
      assert.equal(status.segments[0].txIface, a.interfaces[index]);
      assert.equal(status.normalizedFlow.sourceIp, a.interfaces[index].ip);
    };
    check(y, 1);
    lab.cli(a, 'sys', 'ip route-static 10.2.0.2 32 10.1.0.2');
    assertQuiet(monitor(lab, () => check(x, 0)));
    lab.cli(a, 'undo ip route-static 10.2.0.2 32 10.1.0.2');
    check(y, 1);
  });

  test(`QA50 ${entry} | 两路均能转发：策略与丢包不能换源绕行，真实断口、恢复和部分丢包可区分`, () => {
    const lab = createLab({ cloud });
    const { source, deadEnd, relay, dest, first, last, ping, trace } = branchLab(lab);
    Object.assign(deadEnd.interfaces[1], { ip: '10.3.0.1', mask: '24' });
    Object.assign(relay.interfaces[2], { ip: '10.3.0.2', mask: '24' });
    lab.addLink(deadEnd.id, relay.id);
    lab.cli(deadEnd, 'sys', 'ip route-static 192.168.2.0 24 10.3.0.2');
    lab.cli(relay, 'sys', 'ip route-static 10.1.0.0 24 10.3.0.1', 'acl 3102',
      'rule 5 deny icmp source 10.2.0.1 0 icmp-type echo', 'quit', 'int g0/0/0', 'traffic-filter inbound acl 3102');
    const hits = () => relay.acls[3102].rules[0].matches;
    const blocked = ping();
    assert.equal(blocked.sourceIp, '10.2.0.1');
    assert.match(blocked.reason, /ACL 3102/);
    assert.deepEqual(visible(trace()), ['*']);
    assert.equal(hits(), 2);
    first.loss = 100;
    const lost = ping();
    assert.match(lost.reason, /100%/);
    assert.equal(lost.sourceIp, '10.2.0.1');
    assert.deepEqual(visible(trace()), ['*', '*']);
    assert.equal(hits(), 2);
    lab.cli(source, 'sys', 'int g0/0/1', 'shutdown');
    const alternate = ping();
    assert.equal(alternate.result, 'Success');
    assert.deepEqual([...alternate.pathIds], [source.id, deadEnd.id, relay.id, dest.id]);
    assert.equal(alternate.sourceIp, '10.1.0.1');
    assert.equal(alternate.replyTtl, 126);
    first.loss = 0;
    lab.cli(source, 'undo shutdown');
    assert.match(ping().reason, /ACL 3102/);
    assert.equal(hits(), 3);
    lab.cli(relay, 'sys', 'int g0/0/0', 'undo traffic-filter inbound');
    first.loss = 50;
    assert.equal(ping().probes.filter(probe => probe.ok).length, 3);
    first.loss = 0;
    last.loss = 100;
    const tailLoss = trace();
    assert.match(tailLoss.reason, /100%/);
    assert.deepEqual(visible(tailLoss), ['10.2.0.2', '*']);
    last.loss = 0;
    assert.deepEqual(visible(trace()), ['10.2.0.2', '192.168.2.10']);
    assert.equal(ping().replyTtl, 127);
  });

  test(`QA51 ${entry} | 回程拒绝不应重选 TTL 跳点或给旁支记账，解除过滤后仍走原支`, () => {
    const lab = createLab({ cloud });
    const result = probes['51-1'](lab);
    assert.equal(result.verdict, 'PASS', result.reason);
    assert.deepEqual(result.rows, valuesAt(n => ({ ...quiet, events: n, runtime: n,
      wrongHop: 0, correctHop: n, rejected: n, wrongTtl: 0, correctTtl: n, denied: n })));
    const [source, deadEnd, relay, dest] = lab.state.nodes;
    const before = relay.acls[3100].rules[0].matches;
    const cli = lab.EnspLab.CLI;
    const session = cli.createSession({ nodeId: source.id, projectId: lab.state.project.id });
    const command = cli.executeCommand({ snapshot: lab.currentComputeSnapshot(), selectedNodeId: source.id,
      projectId: lab.state.project.id, getNode: lab.getNode, source: 'headless' }, session, 'tracert 192.168.2.10');
    assert.equal(command.ok, false);
    assert.match(command.outputs[0].text, /10\.2\.0\.2/);
    assert.doesNotMatch(command.outputs[0].text, /10\.1\.0\.2/);
    lab.cli(relay, 'sys', 'int g0/0/1', 'undo traffic-filter inbound');
    const trace = () => lab.runTracert(source.id, dest.id);
    assert.deepEqual(visible(trace()), ['10.2.0.2', '192.168.2.10']);
    lab.cli(relay, 'sys', 'acl 3103', 'rule 5 deny icmp icmp-type echo', 'quit', 'int g0/0/1', 'traffic-filter outbound acl 3103');
    const denied = trace();
    assert.match(denied.reason, /ACL 3103/);
    assert.deepEqual(visible(denied), ['10.2.0.2', '*']);
    assert.equal(deadEnd.acls[3100].rules[0].matches, 0);
    assert.equal(relay.acls[3100].rules[0].matches - before, 3); // CLI、恢复、出向拒绝各一次
    assert.equal(relay.acls[3103].rules[0].matches, 1);
  });

  test(`QA50/51 ${entry} | 只读查询不提交运行效果或破坏重做；实际命令、撤销和重载仍按所选路径`, () => {
    const lab = createLab({ cloud });
    const { source, relay, dest, trace } = branchLab(lab);
    lab.cli(relay, 'sys', 'acl 3101', 'rule 5 deny icmp icmp-type echo-reply', 'quit', 'int g0/0/1', 'traffic-filter inbound acl 3101');
    lab.saveProjectCopy();
    lab.addAnnotationAt({ x: 64, y: 96 });
    lab.undoTopology();
    const redo = lab.state.redoHistory[0];
    assert.ok(redo);
    const hits = () => lab.getNode(relay.id).acls[3101].rules[0].matches;
    const diagnostics = lab.EnspLab.Engine.Diagnostics;
    assertQuiet(monitor(lab, () => {
      const snapshot = lab.currentComputeSnapshot();
      const status = diagnostics.serviceDeliveryStatus(snapshot, source.id, dest.id, { protocol: 'udp', destinationPort: 53 });
      assert.ok(status.ok);
      assert.equal(status.normalizedFlow.sourceIp, status.segments[0].txIface.ip);
      assert.equal(diagnostics.evaluatePing(snapshot, source.id, dest.id).status.failure.stage, 'ACL_RETURN');
      assert.deepEqual(visible(diagnostics.evaluateTracert(snapshot, source.id, dest.id)), ['10.2.0.2', '*']);
    }, () => ({ hits: hits(), arp: lab.arpTable(lab.getNode(source.id)).length, packets: lab.state.packets.length })),
    { hits: 0, arp: 0, packets: 0 });
    assert.equal(lab.state.redoHistory[0], redo);
    assert.equal(trace().result, 'Failed');
    assert.equal(hits(), 1);
    lab.redoTopology();
    assert.equal(lab.state.annotations.length, 1);
    assert.equal(hits(), 1);
    lab.clock.tick(700);
    const restored = createLab({ cloud, initialStorage: Object.fromEntries(lab.rawStorage) });
    restored.startSimulation();
    assert.deepEqual(visible(restored.runTracert(source.id, dest.id)), ['10.2.0.2', '*']);
  });

  test(`QA51 ${entry} | 单臂路由两次经过同一交换机，按拒绝所在的访问次序截断`, () => {
    const lab = createLab({ cloud });
    const [a, b, sw] = lab.startLab('lab-trunk-stick');
    const trace = () => visible(lab.runTracert(a.id, b.id));
    lab.cli(sw, 'sys', 'acl 3110', 'rule 5 deny icmp icmp-type echo', 'quit', 'int g0/0/3', 'traffic-filter inbound acl 3110');
    assert.deepEqual(trace(), ['192.168.10.1', '*']);
    lab.cli(sw, 'undo traffic-filter inbound', 'traffic-filter outbound acl 3110');
    assert.deepEqual(trace(), ['*']);
    lab.cli(sw, 'undo traffic-filter outbound');
    assert.deepEqual(trace(), ['192.168.10.1', '192.168.20.10']);
    assert.equal(sw.acls[3110].rules[0].matches, 2);
  });
}
