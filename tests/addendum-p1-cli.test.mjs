import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

test('M3.9: Registry 结构完整性（无重复 ID、同视图无重复命令/冲突别名、处理器全存在、无占位符混入补全文本）', () => {
  const lab = createLab();
  const Registry = lab.EnspLab.CLI.Registry;
  const HANDLERS = lab.EnspLab.CLI.HANDLERS;

  const ids = new Set();
  for (const entry of Registry.COMMANDS) {
    assert.ok(entry.id && !ids.has(entry.id), `重复或缺失命令 ID: ${entry.id}`);
    ids.add(entry.id);
    assert.equal(typeof HANDLERS[entry.handler], 'function', `命令 ${entry.id} 指向不存在的 handler: ${entry.handler}`);
    assert.ok(entry.command && !/[<>[\]|]/.test(entry.command), `命令 ${entry.id} 的 command 不得包含占位符: ${entry.command}`);
    assert.ok(Array.isArray(entry.views) && entry.views.length > 0, `命令 ${entry.id} 必须声明 views`);
  }

  // 每个视图下不得有重复 command 或同视图冲突别名（不同视图允许同名如 rip/ospf/ip-pool 的 network）
  for (const view of Registry.ALL_VIEWS) {
    const seenCmd = new Map();
    for (const entry of Registry.getCommandsForView(view)) {
      const key = entry.command.toLowerCase();
      assert.ok(!seenCmd.has(key), `视图 ${view} 存在重复命令 ${entry.command} (${seenCmd.get(key)} vs ${entry.id})`);
      seenCmd.set(key, entry.id);
      for (const alias of entry.aliases || []) {
        const aKey = alias.toLowerCase();
        assert.ok(!seenCmd.has(aKey), `视图 ${view} 存在冲突别名 ${alias} (${seenCmd.get(aKey)} vs ${entry.id})`);
        seenCmd.set(aKey, entry.id);
      }
    }
  }

  // 同名 network 在 rip / ospf / ip-pool 视图下准确分流到不同注册条目
  assert.equal(Registry.matchCommand('network 10.0.0.0', 'rip').entry.id, 'rip.network');
  assert.equal(Registry.matchCommand('network 10.0.0.0 0.0.0.255', 'ospf').entry.id, 'ospf.network');
  assert.equal(Registry.matchCommand('network 10.0.0.0 0.0.0.255', 'ospf-area').entry.id, 'ospf.network');
  assert.equal(Registry.matchCommand('network 192.168.1.0 mask 255.255.255.0', 'ip-pool').entry.id, 'pool.network');
});

for (const cloud of [false, true]) {
  const tag = cloud ? 'CF副本' : '根目录';

  test(`C1 & C2 [${tag}]: 帮助、自动补全与命令执行严格一致（支持项可补全，未支持项不再误推）`, () => {
    const lab = createLab({ cloud });
    const r = lab.startLab('lab-static').find((n) => n.type === 'router');
    lab.handleNodeClick(r.id);

    // C1: display version 在 user 视图下有补全、在 help 中存在且可执行
    const dispVerHints = lab.CommandAutocomplete.getSuggestions('display ver', 'user').map((s) => s.text);
    assert.ok(dispVerHints.includes('display version'), `应提示 display version，实际: ${dispVerHints}`);
    const userHelp = lab.runCommand('help').outputs.map((o) => o.text).join('\n');
    assert.match(userHelp, /display version/);
    assert.equal(lab.runCommand('display version').ok, true);

    // C1: nat address-group 在 system 视图下有补全、在 help 中存在且可执行
    lab.runCommand('sys');
    const natSysHints = lab.CommandAutocomplete.getSuggestions('nat', 'system').map((s) => s.text);
    assert.ok(natSysHints.includes('nat address-group'), `system 视图应提示 nat address-group，实际: ${natSysHints}`);
    assert.ok(!natSysHints.includes('nat outbound'), 'system 视图不应提示仅属 interface 视图的 nat outbound');
    const sysHelp = lab.runCommand('help').outputs.map((o) => o.text).join('\n');
    assert.match(sysHelp, /nat address-group/);
    assert.equal(lab.runCommand('nat address-group 2 203.0.113.10 203.0.113.15').ok, true);

    // C1: nat outbound 在 interface 视图下有补全且可执行
    lab.runCommand('int g0/0/0');
    const natIfHints = lab.CommandAutocomplete.getSuggestions('nat', 'interface').map((s) => s.text);
    assert.ok(natIfHints.includes('nat outbound'));
    assert.ok(!natIfHints.includes('nat address-group'));

    // C2: user 视图不得再推荐未实现的 reboot / reset saved-configuration
    assert.equal(lab.CommandAutocomplete.getSuggestions('reb', 'user').length, 0);
    assert.equal(lab.CommandAutocomplete.getSuggestions('reset saved', 'user').length, 0);
    // C2: interface 视图不得再推荐未实现的 speed / duplex / mtu / arp-proxy enable
    assert.equal(lab.CommandAutocomplete.getSuggestions('spe', 'interface').length, 0);
    assert.equal(lab.CommandAutocomplete.getSuggestions('dup', 'interface').length, 0);
    assert.equal(lab.CommandAutocomplete.getSuggestions('mtu', 'interface').length, 0);
    assert.equal(lab.CommandAutocomplete.getSuggestions('arp-proxy', 'interface').length, 0);

    // 任意视图补全出的每条命令都必须是注册表中该视图合法可执行的命令，且不含占位符
    const Registry = lab.EnspLab.CLI.Registry;
    for (const view of Registry.ALL_VIEWS) {
      const cmds = lab.CommandAutocomplete.commands[view];
      assert.ok(Array.isArray(cmds) && cmds.length > 0);
      for (const cmd of cmds) {
        assert.ok(!/[<>[\]|]/.test(cmd), `${view} 补全文本含占位符: ${cmd}`);
        const matched = Registry.matchCommand(cmd, view);
        assert.ok(matched.entry && !matched.illegalView, `${view} 补全项 ${cmd} 在注册表中不可执行`);
      }
    }
  });

  test(`C3 [${tag}]: 切到已有接口仅改变会话（mutated=false, 0 修订增量, 0 历史, 0 写盘）；首次新建逻辑口仍算编辑`, () => {
    const lab = createLab({ cloud });
    const r = lab.startLab('lab-static').find((n) => n.type === 'router');
    lab.saveProject();
    lab.handleNodeClick(r.id);
    lab.clock.flushTimeouts();
    lab.storageStats.reset();

    lab.runCommand('sys');
    lab.runCommand('int g0/0/0');

    const projRev0 = lab.EnspLab.appStore.revisions.projectRev;
    const editRev0 = lab.EnspLab.appStore.revisions.editRev;
    const netRev0 = lab.EnspLab.appStore.revisions.networkRev;
    const hist0 = lab.state.history.length;
    const writes0 = lab.storageStats.sets;

    // 切到已存在的物理口 GE0/0/1
    const switchRes = lab.runCommand('int g0/0/1');
    lab.clock.tick(1000);
    assert.equal(switchRes.ok, true);
    assert.equal(switchRes.mutated, false);
    assert.equal(switchRes.effect, 'session');
    assert.equal(switchRes.viewChanged, true);
    assert.equal(lab.promptText(), `[${r.name}-GE0/0/1]`);
    assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRev0);
    assert.equal(lab.EnspLab.appStore.revisions.editRev, editRev0);
    assert.equal(lab.EnspLab.appStore.revisions.networkRev, netRev0);
    assert.equal(lab.state.history.length, hist0);
    assert.equal(lab.storageStats.sets, writes0);

    // 首次创建新逻辑口 LoopBack0：真正新增了接口，必须算有效项目编辑
    const createRes = lab.runCommand('int LoopBack0');
    assert.equal(createRes.ok, true);
    assert.equal(createRes.mutated, true);
    assert.equal(createRes.effect, 'project');
    assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRev0 + 1);
    assert.equal(lab.EnspLab.appStore.revisions.editRev, editRev0 + 1);
    assert.equal(lab.state.history.length, hist0 + 1);

    // 再次进入已存在的 LoopBack0：仅会话切换，不再算修改
    const reenterRes = lab.runCommand('int LoopBack0');
    assert.equal(reenterRes.ok, true);
    assert.equal(reenterRes.mutated, false);
    assert.equal(reenterRes.effect, 'session');
    assert.equal(lab.EnspLab.appStore.revisions.projectRev, projRev0 + 1);
  });
}

test('M3.9: 底部 CLI 与弹窗 VRP Console 对非法视图、缺参、有效命令产生完全一致的错误级别、effect 与配置', () => {
  const seq = [
    'help',
    'display version',
    'sys',
    'nat outbound 3000', // 非法视图：在 system 下用 nat outbound
    'nat address-group 1 203.0.113.10 203.0.113.12',
    'int g0/0/0',
    'nat address-group 2 203.0.113.20 203.0.113.22', // 非法视图：在 interface 下用 nat address-group
    'int g0/0/1', // 已有接口，纯会话切换
    'ip address 10.9.9.1 24',
    'q',
    'ip pool TESTPOOL',
    'network 10.9.9.0 mask 255.255.255.0',
    'gateway-list 10.9.9.1',
    'ret'
  ];

  const labA = createLab();
  const rA = labA.startLab('lab-static').find((n) => n.type === 'router');
  labA.handleNodeClick(rA.id);
  const outA = seq.map((cmd) => {
    const res = labA.runCommand(cmd);
    return { ok: res.ok, effect: res.effect, mutated: res.mutated, error: res.error, mode: res.nextView.mode, iface: res.nextView.iface };
  });

  const labB = createLab();
  const rB = labB.startLab('lab-static').find((n) => n.type === 'router');
  const winOut = { textContent: '', scrollTop: 0, scrollHeight: 0 };
  const win = { querySelector: () => winOut };
  const sess = labB.EnspLab.CLI.createSession({ projectId: labB.state.project.id, nodeId: rB.id, terminalId: 'p1' });
  const outB = seq.map((cmd) => {
    const res = labB.runVrpWindowCommand(win, rB, sess, cmd);
    return { ok: res.ok, effect: res.effect, mutated: res.mutated, error: res.error, mode: res.nextView.mode, iface: res.nextView.iface };
  });

  assert.deepEqual(JSON.parse(JSON.stringify(outA)), JSON.parse(JSON.stringify(outB)));
  assert.equal(labA.buildConfig(rA), labB.buildConfig(rB));
});
