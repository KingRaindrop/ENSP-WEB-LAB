// 固定基线的行为差异验证：旧入口先证实故障，当前两入口须满足同一组正、反断言。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { readFrozenAssets } from './release-assets.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { readDeviceZip } from './cascade-probes.mjs';

const r5 = await readFrozenAssets('r5');
const r6 = await readFrozenAssets('r6');
const copy = value => JSON.parse(JSON.stringify(value));

function replayAcl(options) {
  const lab = createLab(options);
  const [source, , , router, server] = lab.startLab('lab-acl');
  lab.saveProject();
  lab.cli(router, 'sys', 'sysname BRANCH');
  lab.undoTopology();
  lab.clock.tick(800);
  lab.runCommand('sys');
  lab.runCommand('acl 3000');
  assert.equal(lab.runPing(source.id, server.id).result, 'Success');
  const before = lab.state.history.length;
  lab.storageStats.reset();
  const series = [];
  for (let i = 1; i <= 16; i++) {
    const action = i % 2 ? 'permit' : 'PERMIT';
    assert.ok(lab.runCommand(`rule 5 ${action} ip source 192.168.10.10 0 destination 10.10.10.10 0`).ok);
    if ([1, 2, 4, 8, 16].includes(i)) series.push(lab.state.history.length - before);
  }
  lab.clock.tick(800);
  return { series, redo: lab.state.redoHistory.length, matches: lab.getNode(router.id).acls[3000].rules[0].matches, writes: lab.storageStats.sets };
}

test('ACL 同义重放：r5、r6 和当前双入口的 1/2/4/8/16 次历史增长', () => {
  const measurements = [replayAcl({ readAsset: r5 }), replayAcl({ readAsset: r6 }), replayAcl({}), replayAcl({ cloud: true })];
  console.log(JSON.stringify(measurements));
  assert.deepEqual(measurements[0], { series: [0, 0, 0, 0, 0], redo: 1, matches: 0, writes: 0 });
  assert.deepEqual(measurements[1], { series: [1, 2, 4, 8, 16], redo: 0, matches: 0, writes: 1 });
  for (const current of measurements.slice(2)) {
    assert.deepEqual(current, { series: [0, 0, 0, 0, 0], redo: 1, matches: 1, writes: 0 });
  }
});

async function continuity(options) {
  const lab = createLab(options);
  const [, left, right] = lab.startLab('lab-static');
  lab.handleNodeClick(left.id);
  lab.saveProject();
  const editor = lab.document.getElementById('configEditor');
  editor.value = 'sysname NOT_APPLIED';
  lab.handleNodeClick(right.id);
  lab.handleNodeClick(left.id);
  const draft = editor.value === 'sysname NOT_APPLIED';
  lab.loadTemplate('lab-static');
  const router = lab.state.nodes[1];
  lab.saveProject();
  lab.cli(router, 'sys', 'sysname SECOND');
  lab.storageStats.setWriteHook(key => {
    if (key === lab.EnspLab.Constants.STORAGE_KEY) throw Object.assign(Error('test'), { name: 'QuotaExceededError' });
  });
  assert.ok(lab.saveProject().partial);
  lab.storageStats.setWriteHook(null);
  lab.undoTopology();
  let prompts = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'cancel'; };
  const switched = await lab.requestProjectSwitch(() => lab.loadTemplate('empty'));

  const [a, b, sw, gateway] = lab.startLab('lab-acl');
  lab.cli(gateway, 'sys', 'acl 3001', 'rule 5 permit icmp icmp-type time-exceeded', 'quit', 'int g0/0/0', 'traffic-filter outbound acl 3001');
  lab.cli(sw, 'sys', 'int g0/0/2', 'shutdown');
  for (let i = 0; i < 16; i++) assert.equal(lab.runTracert(a.id, b.id).result, 'Failed');
  const spuriousHits = gateway.acls[3001].rules[0].matches;

  const [src, dest, ospf] = lab.startLab('lab-ospf');
  lab.toggleProtocol(ospf, 'OSPF');
  assert.equal(lab.runPing(src.id, dest.id).result, 'Failed');
  await readDeviceZip(lab, ospf);
  const stillPaused = lab.runPing(src.id, dest.id).result === 'Failed';

  lab.loadTemplate('empty');
  for (const name of ['R', 'R-A']) lab.addDevice('router', null, { name });
  const bundle = lab.parseVrpTranscriptBundle('<R-A>system-view\n[R-A]interface GE0/0/0\n[R-A-GE0/0/0]ip address 10.0.0.1 24', 'demo.txt');
  lab.applyConfigBundle(bundle);
  return { draft, prompts, switched, spuriousHits, stillPaused, ips: Array.from(lab.state.nodes, node => node.interfaces[0].ip) };
}

test('r6 复现与两入口正反对照：草稿、配额、Tracert、OSPF 和教程目标', async () => {
  const prior = await continuity({ readAsset: r6 });
  const current = await continuity({});
  console.log(JSON.stringify({ prior, current }));
  assert.deepEqual(prior, { draft: false, prompts: 0, switched: true, spuriousHits: 16, stillPaused: false, ips: ['10.0.0.1', ''] });
  assert.deepEqual(current, { draft: true, prompts: 1, switched: false, spuriousHits: 0, stillPaused: true, ips: ['', '10.0.0.1'] });
  assert.deepEqual(await continuity({ cloud: true }), current);
});

test('r6 与两个当前入口：8 套模板双向导出、重读及启动，共 32 次', () => {
  const prior = createLab({ readAsset: r6 });
  let count = 0;
  for (const cloud of [false, true]) {
    const current = createLab({ cloud });
    for (const name of ALL_TEMPLATES) for (const [from, to] of [[prior, current], [current, prior]]) {
      from.startLab(name);
      const original = copy(from.serialize());
      const parsed = to.parseImportedTopology(JSON.stringify(original), 'project.json');
      assert.equal(parsed.mode, 'native');
      assert.ok(to.hydrate(parsed.data));
      assert.equal(to.state.running, false);
      to.startSimulation();
      const restored = copy(to.serialize());
      for (const key of ['project', 'nodes', 'links', 'annotations', 'stage']) assert.deepEqual(restored[key], original[key], `${name}/${key}`);
      count++;
    }
  }
  assert.equal(count, 32);
});
