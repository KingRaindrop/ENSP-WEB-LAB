// node tests/compare-r10.mjs <b2332a0 的 cf_ver/public> [--json]
// 用同一份业务输入回查每一版。不可用的命令和无法复现的前置条件分别记录。
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points, quiet } from './gates-r9.mjs';
import { measureRouteSearch } from './cascade-probes.mjs';
import { addresslessCase, clearCase, counterCase, duplicateCase, folderCase, literalCase,
  noteCase, popupCase, processCase, resizeCase, restoreCase } from './edges-r10.mjs';

const historical = ['v1.1.2', ...Array.from({ length: 9 }, (_, index) => `r${index + 1}`)];
const versions = [...historical, 'root', 'cf'];
const results = {}, samples = {}, earliest = {};
const silent = row => Object.entries(quiet).every(([key, expected]) => row[key] === null || row[key] === expected);
const everyPoint = (rows, predicate) => {
  assert.equal(rows.length, points.length);
  return rows.every((row, index) => predicate(row, points[index]));
};
const verdict = condition => condition ? 'PASS' : 'FAIL';
for (const version of versions) {
  const readAsset = version === 'v1.1.2' ? verifiedRelease(process.argv[2])
    : historical.includes(version) ? await readFrozenAssets(version) : undefined;
  const fresh = () => createLab({ cloud: version === 'cf', readAsset });
  const check = results[version] = {};
  const data = samples[version] = {};
  const run = async (key, fn, ...args) => {
    const result = await fn(fresh(), ...args);
    const rows = result?.rows ?? null;
    if (rows) assert.equal(rows.length, points.length);
    data[key] = rows;
    return rows;
  };
  const reset = await run('counter', counterCase);
  check['36-1'] = !reset ? 'N/A' : verdict(everyPoint(reset, row => silent(row) && row.hits === 0));
  const ftp = await run('ftpEmpty', folderCase, 'ftp', true);
  const http = await run('httpEmpty', folderCase, 'http', false);
  check['36-2'] = verdict([ftp, http].every(rows => everyPoint(rows, row => silent(row) && row.port === 80 && row.notes)));
  check['36-3'] = verdict(everyPoint(await run('clearPackets', clearCase), row => silent(row) && row.packets === 0));
  const save = await run('save', popupCase, false);
  const limited = await run('limitedSave', popupCase, true);
  const query = await run('queryThenSave', popupCase, false, 'display version');
  check['37-1'] = !save ? 'PRE' : verdict([save, limited, query].every(rows => everyPoint(rows, row => silent(row) && row.other && row.same)));
  const undo = await run('undo', restoreCase);
  const plain = await run('ping', restoreCase, false);
  const intact = (row, n) => row.sent === n && row.writes === 0 && [row.live, row.redo].every(([hits, mac, arp]) => hits === n && mac === 2 && arp === 1);
  if (plain) assert.ok(everyPoint(plain, intact), `${version}: 正常 Ping 对照`);
  check['37-2'] = !undo ? 'PRE' : verdict(everyPoint(undo, intact));
  const missing = await run('noAddress', addresslessCase);
  for (const mode of ['healthy', 'cut']) {
    const rows = await run(mode, addresslessCase, mode);
    assert.ok(everyPoint(rows, (row, n) => row.gateways === n && row.success === (mode === 'healthy' ? n : 0)), `${version}/${mode}`);
  }
  check['38-1'] = verdict(everyPoint(missing, row => !row.success && !row.gateways && !row.echo && !row.ttl));
  const collision = await run('collision', literalCase);
  const allowed = await run('permit', literalCase, 'permit');
  assert.ok(everyPoint(await run('byName', literalCase, 'name'), (r, n) => r.aliasPage === n), `${version}: 普通名称对照`);
  check['38-2'] = verdict(everyPoint(collision, (r, n) => r.blocked === n && r.correct === n && !r.aliasPage && r.b === n)
    && everyPoint(allowed, (r, n) => r.actualPage === n && r.correct === n && !r.a));
  const protocols = [];
  for (const kind of ['ospf', 'rip']) {
    const uninterrupted = await run(`${kind}Single`, processCase, false, false, kind);
    const split = await run(`${kind}Split`, processCase, true, false, kind);
    const baseline = (r, n) => r.initial === n && r.before === n && r.identity === n && r.kept;
    assert.ok(everyPoint(uninterrupted, (r, n) => baseline(r, n) && r.after === n && r.networks === 2), `${version}/${kind}: 连续段`);
    assert.ok(everyPoint(split, baseline), `${version}/${kind}: 修改前置条件`);
    protocols.push(everyPoint(split, (r, n) => r.after === n && r.networks === 2));
  }
  check['39-1'] = verdict(protocols.every(Boolean));
  const ppp = await run('ppp', duplicateCase, 'ppp');
  const trunk = await run('trunk', duplicateCase, 'trunk');
  check['39-2'] = verdict([ppp, trunk].every(rows => everyPoint(rows, row => silent(row) && row.raw === 0 && row.count === 1)));
  check['40-1'] = verdict(everyPoint(await run('resize', resizeCase), row => silent(row) && row.sameStage));
  const note = noteCase(fresh());
  data.annotation = note.rows;
  assert.deepEqual(note.initial, [140.45, 246.62]);
  check['40-2'] = verdict(everyPoint(note.rows, row => silent(row) && row.position[0] === 140.45 && row.position[1] === 246.62));
}

for (const id of Object.keys(results.root)) {
  const first = historical.find(tag => results[tag][id] === 'FAIL');
  earliest[id] = first;
  assert.equal(first, ['36-1', '37-1', '37-2'].includes(id) ? 'r1' : 'v1.1.2', id);
  for (const tag of historical) {
    const earlier = historical.indexOf(tag) < historical.indexOf(first);
    assert.equal(results[tag][id], earlier ? id === '36-1' ? 'N/A' : 'PRE' : 'FAIL', `${tag}/${id}`);
  }
  for (const tag of ['root', 'cf']) assert.equal(results[tag][id], 'PASS', `${tag}/${id}`);
}
// 无地址的假应答一直存在；把假应答实际计入本条规则是另一项传播证据，而非新增一个根因。
const firstPhantomHit = historical.find(tag => samples[tag].noAddress.some(r => r.ttl > 0));
assert.equal(firstPhantomHit, 'r6');
assert.deepEqual(samples.root, samples.cf, '两入口的六点结果应逐字段相同');

const reference = createLab({ readAsset: await readFrozenAssets('r9') });
let transfers = 0;
const lookups = {};
for (const tag of ['root', 'cf']) {
  const current = createLab({ cloud: tag === 'cf' });
  lookups[tag] = points.map(depth => {
    const a = measureRouteSearch(current, depth, 'no-route', 0, 'switch');
    const b = measureRouteSearch(current, depth, 'no-route', 0, 'managed');
    assert.ok(a.physical && b.physical && !a.path.length && !b.path.length);
    assert.equal(a.lookups, b.lookups);
    return b.lookups;
  });
  for (const template of ALL_TEMPLATES) for (const [from, to] of [[reference, current], [current, reference]]) {
    from.startLab(template);
    const prior = copy(from.serialize());
    const imported = to.parseImportedTopology(JSON.stringify(prior), 'transfer.json');
    assert.equal(imported.mode, 'native');
    assert.ok(to.hydrate(imported.data));
    assert.equal(to.state.running, false);
    to.startSimulation();
    const restored = copy(to.serialize());
    for (const field of ['project', 'nodes', 'links', 'annotations', 'stage']) assert.deepEqual(restored[field], prior[field], `${tag}/${template}/${field}`);
    transfers++;
  }
}
assert.equal(transfers, 32);
assert.deepEqual(lookups.root, lookups.cf);
if (process.argv.includes('--json')) console.log(JSON.stringify({ points, versions, earliest, firstPhantomHit, results, transfers, lookups, samples }));
else {
  console.table(results);
  console.log({ earliest, firstPhantomHit, transfers, lookups });
  for (const tag of ['r9','root']) for (const [probe,metric] of [['limitedSave','writes'], ['noAddress','ttl'], ['collision','blocked'],
    ['ospfSplit','after'], ['ripSplit','after'], ['ppp','raw'], ['trunk','raw']]) {
    console.log(`${tag} ${probe}/${metric}:`, samples[tag][probe].map(row => row[metric]).join('/'));
  }
}
