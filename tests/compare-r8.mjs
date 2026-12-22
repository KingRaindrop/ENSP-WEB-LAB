// 指定固定包做因果对照。不用运行耗时判定复杂度；计数路径查找、有效记录、历史和副作用。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { readFrozenAssets } from './release-assets.mjs';
import { cycles, measureRouteSearch, readDeviceZip } from './cascade-probes.mjs';

const old = {};
for (const tag of ['r4', 'r5', 'r6', 'r7']) old[tag] = createLab({ readAsset: await readFrozenAssets(tag) });
const beforeRecursion = createLab({readAsset:await readFrozenAssets('r20')});
const entries = [createLab(), createLab({ cloud: true })];
const copy = value => JSON.parse(JSON.stringify(value));

test('固定路由和故障，仅更换中继。旧版逐层扩张，对照组和当前入口不随分支数翻倍', () => {
  const series = (lab, relay, depths) => depths.map(depth => {
    const result = measureRouteSearch(lab, depth, 'no-route', 0, relay);
    assert.ok(result.physical > 0 && result.path.length === 0);
    return result.lookups;
  });
  const snapshots = {};
  for (const [tag, lab] of Object.entries({ ...old, root: entries[0], cf: entries[1] })) {
    snapshots[tag] = Object.fromEntries(['switch', 'l3switch', 'managed'].map(relay => [relay, series(lab, relay, [2, 4, 6, 8])]));
  }
  console.log('history', JSON.stringify(snapshots));
  assert.deepEqual(snapshots.r4.switch, snapshots.r4.l3switch);
  assert.deepEqual(snapshots.r5, snapshots.r6);
  assert.deepEqual(snapshots.r6, snapshots.r7);
  // r21 先判断同网段再检查链路。保留 r7 到 r20 的精确旧口径，并独立检查新曲线。
  assert.deepEqual(snapshots.r7.switch, series(beforeRecursion, 'switch', [2,4,6,8]));
  assert.deepEqual(snapshots.root.switch, [22,38,54,70]);
  assert.deepEqual(snapshots.root, snapshots.cf);
  const depths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const previous = series(old.r7, 'l3switch', depths);
  const control = series(old.r7, 'switch', depths);
  const current = series(entries[0], 'l3switch', depths);
  assert.deepEqual(previous, series(old.r7, 'managed', depths));
  assert.deepEqual(series(beforeRecursion,'l3switch',depths),control);
  assert.ok(current.every((n,i)=>n>0&&n<=control[i]));
  const growth=[1,2,4,8,16,32];
  assert.deepEqual(series(beforeRecursion,'managed',growth),[14,32,72,152,312,632]);
  for(const lab of entries) for(const relay of ['switch','l3switch','managed']) {
    assert.deepEqual(series(lab,relay,growth),[12,22,38,70,134,262]);
  }
  assert.ok(previous.slice(5).every((value, i) => value >= 1.95 * previous[i + 4]));
  const larger = [12, 16, 24];
  const extended = series(entries[0], 'managed', larger);
  for (const entry of entries) for (const relay of ['switch', 'l3switch', 'managed']) {
    assert.deepEqual(series(entry, relay, larger), extended);
  }
  console.log('lookups', JSON.stringify({ depths, previous, control, current, larger, extended }));
});

test('逐跳等价：3 种中继 × 3 个出口状态 × 64 种链路组合，逐一对照 r7', () => {
  let count = 0, reached = 0;
  for (const relay of ['switch', 'l3switch', 'managed']) {
    for (const exit of ['no-route', 'both', 'second']) for (let mask = 0; mask < 64; mask++) {
      const reference = measureRouteSearch(old.r7, 3, exit, mask, relay);
      for (const lab of entries) {
        const sample = measureRouteSearch(lab, 3, exit, mask, relay);
        assert.equal(sample.physical, reference.physical);
        assert.deepEqual(sample.path, reference.path, `${relay}/${exit}/${mask}`);
      }
      count++;
      reached += Number(reference.path.length > 0);
    }
  }
  assert.equal(count, 576);
  assert.ok(reached > 0 && reached < count);
  console.log('equivalent per entry', JSON.stringify({ count, reached, unreachable: count - reached }));
});

async function propagation(lab) {
  const [source, , , router, target] = lab.startLab('lab-acl');
  lab.saveProject();
  lab.cli(router, 'sys', 'sysname TEMP');
  lab.undoTopology();
  lab.clock.tick(800);
  lab.handleNodeClick(router.id);
  const start = lab.state.history.length;
  lab.storageStats.reset();
  for (let i = 0; i < 16; i++) {
    assert.equal(lab.runPing(source.id, target.id).result, 'Success');
    lab.applyConfig();
  }
  lab.clock.tick(800);
  const effects = [lab.state.history.length - start, lab.state.redoHistory.length,
    lab.getNode(router.id).acls[3000].rules[0].matches, lab.storageStats.sets];

  const [a, b, , gateway, server] = lab.startLab('lab-acl');
  lab.state.links[2].loss = 100;
  const dropped = [];
  for (let i = 1; i <= 16; i++) {
    for (const pc of [a, b]) assert.equal(lab.runPing(pc.id, server.id).result, 'Failed');
    if (cycles.includes(i)) dropped.push(Array.from(gateway.acls[3000].rules, rule => rule.matches));
  }
  server.services.dns = { enabled: false, records: { 'old.lab': '10.10.10.10' } };
  const text = lab.buildConfig(server);
  const records = [];
  for (let i = 1; i <= 16; i++) {
    lab.applyVrpConfig(server, text.replace('old.lab', `x${i}.lab`));
    if (cycles.includes(i)) {
      const n = Object.keys(server.services.dns.records).length;
      assert.equal(n, (lab.buildPcXml(server).match(/<Record /g) || []).length);
      records.push(n);
    }
  }
  const [p, q, sw] = lab.startLab('lab-trunk-stick');
  const mac = lab.formatVrpMac(lab.nodeMac(p));
  lab.applyVrpConfig(sw, lab.buildConfig(sw).replace(/^vlan 10$/m, 'vlan 10\n undo mac-vlan mac-address all'));
  lab.cli(sw, 'sys', 'int g0/0/1', 'port link-type hybrid', 'port hybrid pvid vlan 1', 'port hybrid untagged vlan 10', 'mac-vlan enable');
  const ping = () => Number(lab.runPing(p.id, q.id).result === 'Success');
  assert.equal(ping(), 0);
  let before = 0, after = 0;
  for (let i = 0; i < 16; i++) {
    lab.cli(sw, 'sys', 'vlan 10', `mac-vlan mac-address ${mac}`);
    before += ping();
    await readDeviceZip(lab, sw);
    after += ping();
  }
  return { effects, dropped, records, dns: server.services.dns.enabled, before, after };
}

test('跨模块传播：16 次未改应用、全丢误命中、DNS 表增长与 Hybrid 读回', async () => {
  const prior = await propagation(old.r7);
  const current = await propagation(entries[0]);
  console.log('propagation', JSON.stringify({ cycles, prior, current }));
  assert.deepEqual(prior, { effects: [1, 0, 0, 1], dropped: cycles.map(n => [n, n]), records: [2, 3, 5, 9, 17], dns: true, before: 16, after: 0 });
  assert.deepEqual(current, { effects: [0, 1, 16, 0], dropped: cycles.map(() => [0, 0]), records: [1, 1, 1, 1, 1], dns: false, before: 16, after: 16 });
  assert.deepEqual(await propagation(entries[1]), current);
});

test('r7 ↔ 两个当前入口，8 个模板各双向导入，整份项目同电源比较', () => {
  let count = 0;
  for (const lab of entries) for (const template of ALL_TEMPLATES) {
    for (const [from, to] of [[old.r7, lab], [lab, old.r7]]) {
      from.startLab(template);
      const original = copy(from.serialize());
      const incoming = to.parseImportedTopology(JSON.stringify(original), 'transfer.json');
      assert.equal(incoming.mode, 'native');
      assert.ok(to.hydrate(incoming.data));
      assert.equal(to.state.running, false);
      to.startSimulation();
      const actual = copy(to.serialize());
      for (const key of ['project', 'nodes', 'links', 'annotations', 'stage']) assert.deepEqual(actual[key], original[key], `${template}/${key}`);
      count++;
    }
  }
  assert.equal(count, 32);
});
