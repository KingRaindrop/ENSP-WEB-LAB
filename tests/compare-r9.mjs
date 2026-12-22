// node tests/compare-r9.mjs <b2332a0 的 cf_ver/public> [--json]
// 只有校验过的本地样本才可执行。首次失败按时间顺序取值，不能把功能缺失或更早的前置失败算作通过。
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { measureRouteSearch } from './cascade-probes.mjs';
import { bundleCase, copy, dnsCase, draftCase, endpointCase, layoutCase, natCase, points,
  powerCase, quiet, ripCase, saveCase, servicesCase, traceCase, zoomCase } from './gates-r9.mjs';

const historical = ['v1.1.2', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'];
const versions = [...historical, 'root', 'cf'];
const results = {}, samples = {}, earliest = {};
const isQuiet = row => Object.entries(quiet).every(([key, value]) => row[key] === value || row[key] === null);
const evaluate = (rows, expected) => {
  assert.equal(rows.length, points.length);
  return rows.every((item, i) => expected(item, points[i])) ? 'PASS' : 'FAIL';
};

for (const version of versions) {
  const historicalAsset = version === 'v1.1.2' ? verifiedRelease(process.argv[2])
    : historical.includes(version) ? await readFrozenAssets(version) : undefined;
  const fresh = () => createLab({ cloud: version === 'cf', readAsset: historicalAsset });
  const data = samples[version] = {};
  const check = results[version] = {};
  const run = async (name, fn, ...args) => {
    const result = await fn(fresh(), ...args);
    return data[name] = result?.rows ?? null;
  };
  check['31-1'] = evaluate(await run('lease', endpointCase), r => isQuiet(r) && r.lease && r.notes);
  check['31-2'] = evaluate(await run('services', servicesCase), r => isQuiet(r) && r.notes && r.port === 80);
  const powerOn = await run('start', powerCase, true), powerOff = await run('pause', powerCase, false);
  check['31-3'] = evaluate(powerOn, (row, n) => isQuiet(row) && row.power && isQuiet(powerOff[points.indexOf(n)]));
  check['32-1'] = evaluate(await run('bundle', bundleCase), r => isQuiet(r) && r.hits === 1 && r.selected && r.sameNode);
  const normalSave = await run('save', saveCase, false);
  const limitSave = await run('limitedSave', saveCase, true);
  assert.ok(normalSave.every(row => row.other));
  check['32-2'] = evaluate(limitSave, (row, n) => isQuiet(row) && row.other && row.same && isQuiet(normalSave[points.indexOf(n)]));
  const draft = await draftCase(fresh());
  data.draft = draft;
  check['32-3'] = !draft ? 'N/A' : evaluate(draft.rows, r => !r.warning && r.count === 0 && r.writes === 0 && draft.displayed);
  const control = await run('traceHealthy', traceCase, 'permit', 'up');
  assert.equal(evaluate(control, (row, n) => row.echo === n && row.arrived), 'PASS');
  const dropped = await run('traceDeny', traceCase, 'deny', 'down');
  check['33-1'] = evaluate(await run('tracePermit', traceCase), (row, n) => {
    const blocked = dropped[points.indexOf(n)];
    return row.echo === n && row.ttl === n && !row.arrived && row.first && blocked.echo === n && blocked.acl && !blocked.first;
  });
  assert.equal(evaluate(await run('dnsManual', dnsCase, 'good'), (r, n) => r.dns === n && r.web === n && r.ip === n), 'PASS');
  check['33-2'] = evaluate(await run('dnsAuto', dnsCase), (r, n) => r.dns === n && r.web === n && r.ip === n);
  const nat = await natCase(fresh());
  data.nat = nat.rows;
  assert.ok(nat.parsed);
  assert.equal(evaluate(await run('natSeparated', natCase, true), (r, n) => r.removed === n && !r.revived), 'PASS');
  check['34-1'] = evaluate(nat.rows, (r, n) => r.kept && r.removed === n && !r.revived);
  const rip = await run('rip2', ripCase, 2);
  const ripControl = await run('rip3', ripCase, 3);
  check['34-2'] = evaluate(rip, (r, n) => r.initial === n && r.before === n) !== 'PASS' ? 'PRE'
    : evaluate(rip, (r, n) => r.after === n && r.kept && ripControl[points.indexOf(n)].after === n);
  check['35-1'] = evaluate(await run('layout', layoutCase), isQuiet);
  check['35-2'] = evaluate(await run('zoom', zoomCase), (r, n) => r.writes === n && r.final && r.history === 0);
}

for (const id of Object.keys(results.root)) {
  const first = historical.find(tag => results[tag][id] === 'FAIL');
  earliest[id] = first;
  assert.equal(first, ['32-3', '34-2'].includes(id) ? 'r7' : 'v1.1.2', id);
  for (const tag of historical) {
    const pre = historical.indexOf(tag) < historical.indexOf(first);
    assert.equal(results[tag][id], pre ? id === '32-3' ? 'N/A' : 'PRE' : 'FAIL', `${tag}/${id}`);
  }
  for (const tag of ['root', 'cf']) assert.equal(results[tag][id], 'PASS', `${tag}/${id}`);
}
assert.deepEqual(samples.root, samples.cf, '两入口的六点结果有差异');

const old = createLab({ readAsset: await readFrozenAssets('r8') });
const paths = {};
let transfers = 0;
for (const tag of ['root', 'cf']) {
  const current = createLab({ cloud: tag === 'cf' });
  paths[tag] = points.map(depth => {
    const metrics = ['switch', 'l3switch', 'managed'].map(relay => measureRouteSearch(current, depth, 'no-route', 0, relay));
    assert.ok(metrics.every(sample => !sample.path.length && sample.physical && sample.lookups === metrics[0].lookups));
    return metrics[0].lookups;
  });
  for (const template of ALL_TEMPLATES) for (const [from, to] of [[old, current], [current, old]]) {
    from.startLab(template);
    const prior = copy(from.serialize());
    const parsed = to.parseImportedTopology(JSON.stringify(prior), 'test.json');
    assert.equal(parsed.mode, 'native');
    assert.ok(to.hydrate(parsed.data));
    assert.equal(to.state.running, false);
    to.startSimulation();
    const restored = copy(to.serialize());
    for (const key of ['project', 'nodes', 'links', 'annotations', 'stage']) assert.deepEqual(restored[key], prior[key], `${tag}/${template}/${key}`);
    transfers++;
  }
}
assert.equal(transfers, 32);
assert.deepEqual(paths.root, paths.cf);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ points, versions, earliest, results, transfers, paths, samples }));
} else {
  console.table(results);
  console.log({ earliest, transfers, paths });
  for (const tag of ['r8', 'root']) {
    const sample = samples[tag];
    for (const [name, key] of [['limitedSave', 'writes'], ['bundle', 'network'], ['tracePermit', 'echo'], ['dnsAuto', 'web'], ['nat', 'revived'], ['rip2', 'after'], ['zoom', 'writes']]) {
      console.log(`${tag} ${name}/${key}:`, sample[name].map(item => item[key]).join('/'));
    }
  }
}
