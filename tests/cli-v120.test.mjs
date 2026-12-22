import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

const plain = value => JSON.parse(JSON.stringify(value));

function routerLab(cloud) {
  const lab = createLab({ cloud });
  lab.loadTemplate('empty');
  const node = lab.addDevice('router', null, { name: 'R1', running: true });
  lab.handleNodeClick(node.id);
  const session = lab.EnspLab.CLI.createSession({ nodeId: node.id, projectId: lab.state.project.id });
  const output = { textContent: '' };
  const win = { querySelector: () => output };
  return {
    lab, node,
    bottom: cmd => lab.runCommand(cmd),
    popup: cmd => lab.runVrpWindowCommand(win, node, session, cmd)
  };
}

for (const cloud of [false, true]) {
  const tag = cloud ? 'CF副本' : 'root';

  test(`BUG-04 [${tag}] 合法 STP/VTY/ACL/接口命令在两套终端与文本导入生成相同字段`, () => {
    const blocks = [
      ['stp mode mstp', 'stp priority 61440', 'stp root secondary'],
      ['user-interface vty 0 20', 'authentication-mode AAA'],
      ['user-interface console 0', 'authentication-mode password'],
      ['acl number 3000', 'rule 5 permit ip source 192.0.2.0 0.0.0.255', 'rule deny ip'],
      ['interface GigabitEthernet 0/0/0', 'ip address 192.0.2.1 24', 'ospf enable 65535 area 0.0.0.1',
        'ospf cost 65535', 'traffic-filter outbound acl 3000', 'stp edged-port enable', 'eth-trunk 1023'],
      ['interface Vlanif4094', 'ip address 198.51.100.1 24']
    ];
    const { lab, node } = routerLab(cloud);
    const input = blocks.map(block => block.join('\n ')).join('\n#\n');
    lab.applyVrpConfig(node, input);
    assert.equal(node.stp.priority, '61440');
    assert.equal(node.userInterfaces[0].authenticationMode, 'aaa');
    assert.deepEqual(plain(node.acls['3000'].rules.map(r => r.seq)), [5, 10]);
    assert.equal(node.interfaces[0].ospf.process, '65535');
    assert.equal(node.interfaces[0].trafficFilters.outbound, '3000');
    assert.equal(node.interfaces.at(-1).name, 'Vlanif4094');
    const fields = n => plain([n.stp, n.userInterfaces, n.acls, n.interfaces.map(i => [
      i.name, i.ip, i.mask, i.ospf, i.ospfCost, i.trafficFilters, !!i.stpEdged, i.ethTrunk || ''
    ])]);
    for (const terminal of ['bottom', 'popup']) {
      const entry = routerLab(cloud);
      for (const block of blocks) {
        entry[terminal]('sys');
        for (const cmd of block) assert.equal(entry[terminal](cmd).ok, true, `${terminal}: ${cmd}`);
      }
      assert.deepEqual(fields(entry.node), fields(node), terminal);
    }
  });

  test(`BUG-04 [${tag}] 拒绝非法参数与段头，不串写前段、不凭空创建接口，并保留未识别原文`, () => {
    const { lab, node, bottom, popup } = routerLab(cloud);
    const bad = [
      ['sys', 'stp mode bogus', 'stp priority 1000', 'stp priority -1', 'stp root leader',
        'acl number', 'acl 3001 trailing', 'user-interface vty 10 2', 'user-interface vty 21',
        'interface Vlanif4095', 'interface GE0/0/0 extra', 'ospf 0 router-id 1.1.1.1'],
      ['user-interface vty 0 4', 'authentication-mode aaa trailing', 'authentication-mode bogus'],
      ['interface GE0/0/0', 'traffic-filter outbound acl 3999 extra', 'ospf enable 1 xyz 0',
        'ospf enable 0 area 1', 'ospf enable 1 area 0 extra', 'ospf cost 0', 'ip address 203.0.113.1', 'eth-trunk 1024']
    ];
    for (const [setup, ...commands] of bad) {
      for (const run of [bottom, popup]) {
        run('sys');
        assert.equal(run(setup).ok, true);
      }
      lab.clock.flushTimeouts();
      lab.storageStats.reset();
      const rev = lab.EnspLab.appStore.revisions.projectRev;
      const before = JSON.stringify(node);
      for (const cmd of commands) {
        for (const run of [bottom, popup]) {
          const result = run(cmd);
          assert.equal(result.ok, false, cmd);
          assert.equal(result.mutated, false, cmd);
          assert.equal(result.viewChanged, false, cmd);
          assert.equal(JSON.stringify(node), before, cmd);
        }
      }
      lab.clock.tick(900);
      assert.equal(lab.EnspLab.appStore.revisions.projectRev, rev);
      assert.equal(lab.storageStats.sets, 0);
    }
    const raw = [
      'stp mode rstp', 'stp mode bogus', 'stp priority 1000', 'stp root leader',
      'acl 3000', ' rule 5 permit ip', 'acl 3001 trailing', ' rule 10 deny ip', 'acl number', ' rule 15 deny ip',
      'user-interface vty 0 4', ' authentication-mode aaa', ' authentication-mode none trailing',
      'user-interface vty 10 2', ' authentication-mode none', '#', 'authentication-mode invalid',
      'interface GE0/0/0', ' mtu 1400', ' ip address 192.0.2.1 24', ' ip address 203.0.113.1',
      ' traffic-filter outbound acl 3999 extra', ' ospf enable 1 xyz 0', ' ospf enable 0 area 1',
      'interface Vlanif4095', ' ip address 198.51.100.1 24', 'interface GE0/0/0 extra', ' shutdown',
      '#', 'ospf 0 router-id 1.1.1.1', ' area 0', ' network 10.0.0.0 0.0.0.255', '#', 'return'
    ].join('\r\n');
    const ports = node.interfaces.length;
    lab.applyVrpConfig(node, raw);
    assert.equal(lab.buildConfig(node), raw);
    assert.deepEqual(plain(node.stp), { enabled: true, mode: 'rstp', priority: '', root: '' });
    assert.deepEqual(plain(node.userInterfaces), [{ name: 'vty 0 4', authenticationMode: 'aaa' }]);
    assert.deepEqual(Object.keys(node.acls), ['3000']);
    assert.equal(node.acls['3000'].rules.length, 1);
    assert.equal(node.interfaces.length, ports);
    assert.equal(node.interfaces[0].ip, '192.0.2.1');
    assert.equal(node.interfaces[0].status, 'up');
    assert.deepEqual(plain(node.interfaces[0].trafficFilters), {});
    assert.equal(node.interfaces[0].ospf, null);
    assert.equal(node.protocols.OSPF, false);
    assert.equal(node.ospf.networks.length, 0);
    bottom('sys');
    bottom('interface GE0/0/0');
    assert.equal(bottom('description uplink').ok, true);
    assert.match(lab.buildConfig(node), / mtu 1400\r\n/);
    assert.match(lab.buildConfig(node), / description uplink/);
  });

  test(`BUG-04 [${tag}] 旧设备校验失败不补写默认字段，双会话中无效规则不复活已删 ACL`, () => {
    const { lab, node, bottom, popup } = routerLab(cloud);
    bottom('sys');
    popup('sys');
    const legacy = { id: 'legacy', type: 'router', running: true, name: 'Old', protocols: {}, interfaces: [] };
    const { CLI } = lab.EnspLab;
    const session = CLI.createSession({ nodeId: legacy.id, mode: 'system' });
    const before = JSON.stringify(legacy);
    for (const cmd of ['acl 3000 trailing', 'ospf 70000', 'stp priority -1', 'nat outbound 3000']) {
      const res = CLI.execute({ snapshot: { nodes: [legacy] } }, session, cmd);
      assert.equal(res.ok, false, cmd);
      assert.equal(JSON.stringify(legacy), before, cmd);
    }
    assert.equal(bottom('acl 3000').ok, true);
    assert.equal(popup('undo acl 3000').ok, true);
    assert.equal(node.acls['3000'], undefined);
    for (const cmd of ['rule 5 invalid', 'undo rule extra']) {
      assert.equal(bottom(cmd).ok, false);
      assert.equal(node.acls['3000'], undefined, cmd);
      assert.equal(node.protocols.ACL, false);
    }
  });
}
