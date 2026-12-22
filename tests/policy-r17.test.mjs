import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { assertQuiet, copy, monitor, points, quiet, startMeter } from './gates-r9.mjs';
import { aclCase, binding, equivalent, natCase, pool, probes, replay } from './policy-r17.mjs';

const fields = {
  '99-1': ['response', 'retained', 'hits', 'filtered'],
  '99-2': ['numeric', 'text', 'other'],
  '99-3': ['response', 'retained', 'hits', 'filtered'],
  '99-4': ['http', 'https'],
  '100-1': ['response', 'pool', 'bindings', 'displayed'],
  '100-2': ['kept', 'keptUndo', 'restored', 'intact']
};

for (const cloud of [false, true]) {
  const page = cloud ? 'CF' : '根目录';
  const fresh = () => createLab({ cloud });
  for (const [key, probe] of Object.entries(probes)) {
    test(page + ' QA' + key + ' | ACL 与 NAT 的六点累计、实际转发或设备配置回读', async () => {
      const main = key.split(':')[0];
      const frame = main === '100-2' ? {} : { ...quiet, running: true, sameText: true, redoKept: true };
      const expected = points.map(n => ({ ...frame, ...Object.fromEntries(fields[main].map(field => [field, n])) }));
      const result = await probe(fresh());
      assert.equal(result.verdict, 'PASS', result.reason);
      assert.deepEqual(result.rows, expected);
      if (main === '100-2') assert.deepEqual((await replay(fresh(), '\r\n')).rows, expected);
    });
  }

  test(page + ' QA99 | 两端拒绝错误组合并保留命中，掩码有效位和真实序号修改可撤销重做', () => {
    const lab = fresh(), { node, bottom, popup, run } = aclCase(lab);
    const original = node.acls[3300].rules;
    original[0].matches = 11;
    const bad = [
      'deny tcp source-port range 2 1', 'deny udp destination-port eq 65536',
      'deny tcp dest-port eq', 'deny tcp destination-port eq 80 dest-port eq 81',
      'deny ip destination-port eq 80', 'permit tcp icmp-type 8', 'deny icmp source-port eq 0',
      'permit icmp icmp-type -1', 'deny icmp icmp-type 256', 'deny icmp icmp-type dest',
      'deny icmp icmp-type source-port', 'permit icmp icmp-type 8 icmp-type 0',
      'deny ip source any 0', 'deny ip destination 192.0.2.1 0.256.0.0', 'deny ip destination any dest any'
    ];
    assertQuiet(monitor(lab, () => {
      for (const body of bad) {
        const command = 'rule 5 ' + body;
        assert.equal(bottom(command).result.ok, false, command);
        assert.match(popup(command), /Error:/, command);
      }
      assert.equal(bottom(equivalent).result.mutated, false);
      assert.match(popup(equivalent), /executed successfully/i);
      assert.equal(node.acls[3300].rules, original);
      assert.equal(original[0].matches, 11);
      assert.equal(run(80), false);
      assert.equal(run(81), true);
    }));
    const measure = startMeter(lab);
    assert.equal(bottom(equivalent.replace('192.168.1.23', '192.168.2.23')).result.mutated, true);
    lab.clock.tick(700);
    assert.equal(measure().history, 1);
    assert.equal(measure().writes, 1);
    assert.equal(run(80), true);
    assert.equal(node.acls[3300].rules[0].matches, 0);
    assert.match(popup('rule 0 deny tcp destination-port eq 65535'), /executed successfully/i);
    assert.equal(bottom('rule deny tcp destination-port range 0 1').result.mutated, true);
    assert.deepEqual(Array.from(node.acls[3300].rules, rule => rule.seq), [0, 5, 10]);
    assert.equal(run(65535), false);
    assert.equal(run(65534), true);
    assert.equal(run(0), false);
    assert.equal(run(1), false);
    assert.equal(run(2), true);
    lab.undoTopology();
    assert.equal(run(0), true);
    lab.redoTopology();
    assert.equal(run(0), false);
    const restored = lab.getNode(node.id), text = lab.buildConfig(restored);
    lab.applyVrpConfig(restored, text);
    assert.deepEqual(Array.from(restored.acls[3300].rules, rule => rule.seq), [0, 5, 10]);
    assert.equal(run(0), false);
    assert.equal(run(80), true);
  });

  test(page + ' QA99 | 旧规则投影、文本导入和真实流量匹配同一组条件', () => {
    const lab = fresh(), { Policy } = lab.EnspLab.Engine;
    const partial = { seq: 5, action: 'deny', raw: 'rule 5 deny tcp destination-port eq 65536' };
    const valid = { seq: 10, action: 'deny', raw: 'rule 10 deny tcp destination-port eq www' };
    const source = { acls: { 3300: { rules: [partial, valid] } } };
    const before = copy(source);
    const action = (node, flow) => Policy.evaluateAcl(node, '3300', '192.0.2.1', '192.0.2.2', flow);
    const { node } = aclCase(lab);
    const config = ['acl 3300', ' ' + partial.raw, ' ' + valid.raw, ' rule deny icmp icmp-type 256',
      ' rule deny icmp icmp-type 8', ' rule deny icmp icmp-type 255', ' rule deny udp source-port eq 0', '#'].join('\n');
    lab.applyVrpConfig(node, config);
    assert.deepEqual(Array.from(node.acls[3300].rules, rule => rule.seq), [10, 15, 20, 25]);
    assert.ok(lab.buildConfig(node).includes(partial.raw));
    const numeric = copy(node);
    numeric.acls[3300].rules.at(-1).sourcePort = 0;
    assert.match(Policy.displayAclText(numeric), /source-port eq 0/);
    assertQuiet(monitor(lab, () => {
      for (const device of [source, node, numeric]) {
        assert.equal(action(device, { protocol: 'tcp', destinationPort: 80 }), 'deny');
        assert.equal(action(device, { protocol: 'tcp', destinationPort: 81 }), 'permit');
      }
      for (const device of [node, numeric]) {
        assert.equal(action(device, { protocol: 'icmp', icmpType: 'echo' }), 'deny');
        assert.equal(action(device, { protocol: 'icmp', icmpType: 0 }), 'permit');
        assert.equal(action(device, { protocol: 'icmp', icmpType: 255 }), 'deny');
        assert.equal(action(device, { protocol: 'udp', sourcePort: 0 }), 'deny');
        assert.equal(action(device, { protocol: 'udp', sourcePort: '0' }), 'deny');
        assert.equal(action(device, { protocol: 'udp' }), 'permit');
        assert.equal(action(device, { protocol: 'udp', sourcePort: 1 }), 'permit');
      }
    }));
    assert.deepEqual(source, before);
  });

  test(page + ' QA100 | 数字池与两张 ACL 绑定可按目标删除、重建、撤销和回读', () => {
    const lab = fresh(), { node, bottom, popup } = natCase(lab, 'pool');
    const group = node.natAddressGroups[0], port = node.interfaces[1], other = port.natOutbound[1];
    assert.equal(group.id, 0);
    assert.match(popup('int g0/0/1'), /executed successfully/i);
    const badPools = ['undo nat address-group 0', 'nat address-group 1 192.0.2.9 192.0.2.12',
      'nat address-group 255 192.0.2.20 192.0.2.12', 'nat address-group 256 192.0.2.20 192.0.2.21',
      'nat address-group 2 126.0.0.1 128.0.0.1', 'nat address-group 00 192.0.2.1 192.0.2.9',
      'nat address-group 9 127.0.0.1 127.0.0.1', 'nat address-group 1 224.0.0.1 224.0.0.2'];
    const badBindings = ['nat outbound 1999', 'nat outbound 4000', 'nat outbound 3000 address-group 256',
      'nat outbound 3000 address-group 00', 'nat outbound 3000 address-group 1',
      'undo nat outbound 3000 address-group 255', 'undo nat outbound 3000 extra'];
    assertQuiet(monitor(lab, () => {
      for (const command of badPools) assert.equal(bottom(command).result.ok, false, command);
      for (const command of badBindings) assert.match(popup(command), /Error:/, command);
      assert.equal(bottom(pool).result.mutated, false);
      assert.match(popup(binding), /executed successfully/i);
      assert.equal(node.natAddressGroups[0], group);
      assert.equal(port.natOutbound[1], other);
      assert.equal(port.natOutbound.length, 2);
    }));
    const measure = startMeter(lab);
    assert.match(popup('undo ' + binding), /executed successfully/i);
    assert.equal(port.natOutbound[0], other);
    assert.equal(bottom('undo nat address-group 0').result.mutated, true);
    assert.equal(node.natAddressGroups.length, 0);
    assert.equal(node.protocols.NAT, true);
    assert.equal(bottom('nat address-group 255 192.0.2.9 192.0.2.9').result.mutated, true);
    assert.match(popup('nat outbound 3000 address-group 255'), /executed successfully/i);
    assert.equal(port.natOutbound[0], other);
    assert.equal(bottom('undo acl 3000').result.mutated, true);
    assert.match(popup('dis nat outbound'), /ACL 3000 is missing/);
    assert.equal(bottom('acl 3000').result.ok, true);
    assert.equal(bottom('rule 5 permit ip').result.mutated, true);
    assert.doesNotMatch(popup('dis nat outbound'), /inactive/);
    lab.clock.tick(700);
    assert.ok(measure().writes > 0 && measure().history > 0);
    lab.undoTopology();
    assert.match(lab.displayNatText(lab.getNode(node.id), 'display nat outbound'), /ACL 3000 is missing/);
    lab.redoTopology();
    const restored = lab.getNode(node.id);
    lab.applyVrpConfig(restored, lab.buildConfig(restored));
    assert.deepEqual(copy(restored.interfaces[1].natOutbound), [{ acl: '3100', group: '' }, { acl: '3000', group: '255' }]);
    assert.equal(restored.natAddressGroups[0].id, '255');
    assert.doesNotMatch(lab.displayNatText(restored, 'display nat outbound'), /inactive/);
  });

  test(page + ' QA100 | 数值 ACL 与池 0 保留原类型，切换 Easy IP 后可释放并重新占用同一区间', () => {
    const lab = fresh(), { node, bottom, popup } = natCase(lab, 'binding');
    const port = node.interfaces[1], original = port.natOutbound[0], other = port.natOutbound[1];
    assert.equal(bottom(binding).result.mutated, false);
    assert.equal(port.natOutbound[0], original);
    assert.equal(original.acl, 3000);
    assert.equal(original.group, 0);
    assert.equal(bottom('nat outbound 3000').result.mutated, true);
    assert.equal(port.natOutbound.length, 2);
    assert.equal(port.natOutbound[1], other);
    assert.doesNotMatch(popup('dis nat outbound'), /address-group 0/);
    popup('quit');
    assert.match(popup('undo nat address-group 0'), /executed successfully/i);
    assert.match(popup(pool), /executed successfully/i);
    assert.equal(bottom(binding).result.mutated, true);
    assert.equal(bottom('nat outbound 2000').result.ok, true);
    assert.equal(bottom('nat outbound 3999 address-group 0').result.ok, true);
    assert.match(popup('dis nat outbound'), /ACL 3999 is missing/);
    assert.equal(bottom('undo ' + binding).result.ok, true);
    assert.match(popup('undo nat address-group 0'), /in use/);
    assert.equal(bottom('undo nat outbound 3999').result.ok, true);
    assert.match(popup('undo nat address-group 0'), /executed successfully/i);
    assert.equal(port.natOutbound[0], other);
    assert.equal(bottom('undo nat outbound 3100').result.ok, true);
    assert.equal(bottom('undo nat outbound 2000').result.ok, true);
    assert.equal(node.protocols.NAT, false);
  });
}
