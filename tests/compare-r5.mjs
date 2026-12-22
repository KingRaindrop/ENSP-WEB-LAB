// 显式本地对照，不从网络下载或解压到工作区。只执行内容指纹完全一致的 r4 包。
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { readFrozenAssets } from './release-assets.mjs';
import { cycles, measureConfigCycles, measureReplays, measureRouteSearch, measureVlanReplay, mutations } from './cascade-probes.mjs';

const reference = createLab({ readAsset: await readFrozenAssets('r4', process.argv[2]) });
const root = createLab(), cloud = createLab({ cloud: true });
const copy = value => JSON.parse(JSON.stringify(value));

async function measurements(lab, legacy = false) {
  const samples = {};
  for (const kind of Object.keys(mutations)) {
    const series = await measureConfigCycles(lab, kind);
    samples[kind] = {
      raw: series.map(sample => sample.length),
      jsonDelta: series.map(sample => sample.extraJson),
      history: series.map(sample => sample.historyChars)
    };
    const step = legacy && kind !== 'control' ? 6 : 0;
    assert.deepEqual(samples[kind].jsonDelta, cycles.map(n => n * step));
  }
  const portsFirst = await measureVlanReplay(lab, 'after');
  const portsLast = await measureVlanReplay(lab, 'before');
  assert.equal(portsFirst.before, 16);
  assert.equal(portsFirst.after, legacy ? 0 : 16);
  assert.equal(portsLast.after, 16);
  const replays = measureReplays(lab);
  assert.deepEqual(replays.counts, legacy ? cycles : cycles.map(() => 1));
  assert.equal(replays.recent.length, legacy ? 1 : 2);
  assert.equal(replays.pending, 0);
  const lookupCounts = [];
  // r4 在分层故障图上按前缀反复展开，限制到 8 层；不外推未实际跑过的值。
  for (const depth of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const fault = measureRouteSearch(lab, depth);
    assert.ok(fault.physical > 0 && fault.path.length === 0);
    lookupCounts.push(fault.lookups);
    for (const state of ['both', 'second']) {
      const reachable = measureRouteSearch(lab, depth, state);
      assert.equal(reachable.path.length, fault.physical);
      assert.equal(reachable.path.at(-3), `${state === 'both' ? 'a' : 'b'}${depth - 1}`);
    }
  }
  return { samples, portsFirst, portsLast, replays, lookupCounts };
}

const prior = await measurements(reference, true);
const current = await measurements(root);
const mirror = await measurements(cloud);
assert.deepEqual(current, mirror, '两个入口的指标不同');
assert.ok(current.lookupCounts.at(-1) < prior.lookupCounts.at(-1));
const deltas = prior.samples.vlan.history.map((value, index) => value - current.samples.vlan.history[index]);
console.log(JSON.stringify({ cycles, prior, current, extraHistoryChars: deltas }, null, 0));

// 80 条历史的上限只约束条数。跨过上限后，单条能否继续变大需要另测。
const checkpoints = [16, 32, 40, 64, 128];
const series = [];
for (const lab of [reference, root, cloud]) series.push(await measureConfigCycles(lab, 'vlan', '\n', checkpoints));
assert.deepEqual(series[1], series[2]);
for (const [index, old] of series[0].entries()) {
  const fixed = series[1][index];
  assert.equal(old.history, fixed.history);
  assert.equal(fixed.history, Math.min(80, 2 * fixed.i + 1));
  assert.ok(fixed.same && fixed.extraJson === 0);
  console.log(`History: cycles=${fixed.i}, entries=${fixed.history}, raw=${old.length}->${fixed.length}, excess=${old.historyChars - fixed.historyChars}`);
}

// 对同一小图的前六根链路穷举通断，比较整条路径（含等价时的先后顺序），而非只比可达性。
let paired = 0, success = 0;
for (const outcome of ['both', 'second']) {
  for (let mask = 0; mask < 64; mask++) {
    const expected = measureRouteSearch(reference, 3, outcome, mask);
    for (const candidate of [root, cloud]) {
      const result = measureRouteSearch(candidate, 3, outcome, mask);
      assert.deepEqual(result.path, expected.path, `分支 ${outcome}，故障组合 ${mask}`);
      assert.equal(result.physical, expected.physical);
    }
    success += Number(expected.path.length > 0);
    paired++;
  }
}
assert.ok(success > 0 && success < paired);
console.log(`Route equivalence: ${paired} fault cases x 2 entries; ${success} reachable, ${paired - success} unreachable per entry`);

// 不能只验证速度：按版本双向重读，排除以减少配置、丢弃设备换取更小体积的情况。
let comparisons = 0;
for (const candidate of [root, cloud]) {
  for (const template of Object.keys(reference.EnspLab.Templates.titles)) {
    for (const [from, to] of [[reference, candidate], [candidate, reference]]) {
      // 不能把前一道压力样本的电源状态当作存档差异。两端在相同运行条件下逐字段比较。
      from.startLab(template);
      const original = copy(from.serialize());
      const parsed = to.parseImportedTopology(JSON.stringify(original), 'snapshot.json');
      assert.equal(parsed.mode, 'native');
      assert.ok(to.hydrate(parsed.data));
      assert.equal(to.state.nodes.some(node => node.running), false, '导入应默认暂停');
      to.startSimulation();
      const restored = copy(to.serialize());
      for (const key of ['project', 'nodes', 'links', 'annotations', 'stage']) assert.deepEqual(restored[key], original[key], `${template}/${key}`);
      comparisons++;
    }
  }
}
assert.equal(comparisons, 32);
console.log(`r4 ↔ root/CF: ${comparisons}/32 PASS; paired metrics match`);
