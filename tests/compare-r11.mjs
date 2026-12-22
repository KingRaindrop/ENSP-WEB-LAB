// node tests/compare-r11.mjs <b2332a0:cf_ver/public> [--json] [--check-zip]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLab } from './lab.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';
import { readFrozenAssets, verifiedRelease } from './release-assets.mjs';
import { copy, points, quiet } from './gates-r9.mjs';
import { measureRouteSearch } from './cascade-probes.mjs';
import { maskCase, boundsCase, nicCase, folderPickCase, changedFolderCase, renewCase, sourceCase, ripCase, ttlCase,
  macCase, vlanCase, queryCase, partialCase, clientCase, restoredSaveCase, lateBackupCase } from './boundaries-r11.mjs';

const historical = ['v1.1.2', ...Array.from({ length: 10 }, (_, i) => `r${i + 1}`)];
const versions = [...historical, 'root', 'cf'];
const samples = {}, results = {}, earliest = {}, symptoms = {};
const probes = {
  mask: [maskCase], ip: [maskCase, true], bounds: [boundsCase],
  folder: [folderPickCase], http: [folderPickCase, 'http', '80'],
  changedHttp: [changedFolderCase], changedFtp: [changedFolderCase, 'ftp'],
  card: [nicCase], different: [nicCase, 'different'], same: [nicCase, 'same'],
  renew: [renewCase], button: [renewCase, true],
  link: [ripCase], peer: [ripCase, 'peer'], local: [ripCase, 'local'], direct: [ripCase, 'up'],
  off: [sourceCase], forced: [sourceCase, 'forced'], cut: [sourceCase, 'cut'], up: [sourceCase, 'healthy'], unknown: [sourceCase, 'unknown'],
  l2: [ttlCase], l3: [ttlCase, true],
  alternating: [macCase], last: [macCase, false], padded: [vlanCase], canonical: [vlanCase, '10'],
  alias: [queryCase], full: [queryCase, 'display ip interface brief'], retry: [partialCase],
  client: [clientCase], console: [clientCase, 'console'], restored: [restoredSaveCase], plain: [restoredSaveCase, false],
  late: [lateBackupCase], valid: [lateBackupCase, 'valid']
};
const silent = row => Object.entries(quiet).every(([key, expected]) => row[key] === null || row[key] === expected);
const every = (rows, fn) => rows.every((row, i) => fn(row, points[i]));
const verdict = ok => ok ? 'PASS' : 'FAIL';

for (const version of versions) {
  const readAsset = version === 'v1.1.2' ? verifiedRelease(process.argv[2]) : historical.includes(version) ? await readFrozenAssets(version) : undefined;
  const data = samples[version] = {};
  for (const [key, [fn, ...args]] of Object.entries(probes)) {
    const run = () => fn(createLab({ cloud: version === 'cf', readAsset }), ...args);
    // b2332a0 仅能跟踪现有设备；补充对照在第一包即因访问 dest.id 失败。主场景 off 则有目标设备。
    if (version === 'v1.1.2' && key === 'unknown') {
      assert.throws(run, /Cannot read properties of undefined \(reading 'id'\)/);
      data[key] = null;
      continue;
    }
    const result = await run();
    data[key] = result?.rows ?? null;
    if (result) assert.equal(result.rows.length, points.length, `${version} ${key}`);
  }
  const check = results[version] = {};
  const checkAll = (keys, fn) => keys.some(k => !data[k]) ? 'PRE' : verdict(keys.every(k => every(data[k], fn)));
  check['41-1'] = checkAll(['mask', 'ip'], r => silent(r) && r.lease && r.ip === '192.168.55.2');
  check['41-2'] = checkAll(['bounds'], (r, n) => !r.outside && r.kept === n && r.restored === n);
  check['42-1'] = checkAll(['folder', 'http'], r => silent(r) && r.same && r.port === 80 && r.notes);
  check['42-2'] = !data.card ? 'N/A' : checkAll(['card'], (r, n) => r.shown === n && !r.wrong && !r.oldMask && !r.writes);
  check['42-3'] = checkAll(['renew', 'button'], r => silent(r) && r.same && r.draft && r.ip === '192.168.55.2');
  const backup = (r, n) => !r.direct && r.sent === n && r.rip === n && r.via === n;
  check['43-1'] = checkAll(['link', 'peer'], backup);
  const routed = (r, n) => r.source === n && r.first === n && !r.success;
  check['43-2'] = checkAll(['off'], routed);
  check['43-3'] = !data.l2.every(r => r.ok) || !data.l3.every(r => r.ok) ? 'PRE'
    : verdict(every(data.l2, r => r.ttl === 128) && every(data.l3, (r, depth) => r.ttl === 255 - depth));
  check['44-1'] = checkAll(['alternating'], r => silent(r) && r.count === 2 && r.sameText && r.first === '3');
  check['44-2'] = checkAll(['padded'], (r, n) => r.removed === n && !r.alive && !r.mac && r.kept === n);
  check['44-3'] = checkAll(['alias'], (r, n) => silent(r) && !r.lost && !r.stopped && r.refused === n);
  check['45-1'] = checkAll(['retry'], (r, n) => silent(r) && r.failed === n && r.sameCopy && r.count === 3 && r.active && r.other && r.source);
  check['45-2'] = data.client[0].warned == null ? 'N/A' : checkAll(['client'], (r, n) => silent(r) && r.ok === n && !r.warned);
  check['45-3'] = checkAll(['restored'], r => silent(r) && r.power);
  check['45-4'] = checkAll(['late'], (r, n) => !r.overwritten && !r.writes && r.protected && r.retained === n);
  assert.ok(every(data.valid, (r, n) => r.overwritten === n && r.retained === n && r.writes === n && !r.protected), `${version}: 正常自动存档`);
  assert.ok(every(data.local, backup), `${version}: 本端关口对照`);
  assert.ok(every(data.direct, (r, n) => r.direct === n && r.sent === n && !r.via), `${version}: 直连对照`);
  assert.ok(every(data.forced, routed), `${version}: 明确出接口源地址`);
  for (const key of ['changedHttp', 'changedFtp']) {
    assert.ok(every(data[key], (r, n) => r.served === n && r.persisted === n), `${version}: 已有原文后真实换目录 ${key}`);
  }
  if (!historical.includes(version)) {
    for (const id of Object.keys(check)) assert.equal(check[id], 'PASS', `${version}/${id}`);
    assert.ok(every(data.changedHttp, (r, n) => r.text === n && r.writes === n && r.history === n));
    assert.ok(every(data.changedFtp, (r, n) => r.text === 0 && r.writes === n && r.history === n));
    assert.ok(every(data.same, (r, n) => r.shown === n && r.retained === n && r.edits === n && !r.wrong));
    assert.ok(every(data.different, (r, n) => r.shown === n && !r.wrong && !r.writes));
    for (const key of ['off', 'forced', 'cut', 'up', 'unknown']) assert.ok(every(data[key], (r, n) =>
      r.source === n && r.first === n && r.hits === n && r.success === (key === 'up' ? n : 0)), key);
    for (const key of ['last', 'console', 'full', 'plain']) assert.ok(every(data[key], silent), key);
    assert.ok(every(data.canonical, (r, n) => r.kept === n && !r.alive && r.removed === n));
  }
}

for (const id of Object.keys(results.root)) {
  earliest[id] = historical.find(tag => results[tag][id] === 'FAIL');
  const earlier = { '42-2': 'N/A', '45-1': 'PRE', '45-2': 'N/A', '45-3': 'PRE' }[id];
  assert.equal(results['v1.1.2'][id], earlier || 'FAIL', `早期样本 ${id}`);
  for (const tag of historical.slice(1)) assert.equal(results[tag][id], 'FAIL', `${tag} 对照 ${id}`);
}
const first = (key, predicate) => historical.find(tag => samples[tag][key]?.some(predicate));
symptoms.mixedCard = first('card', r => r.shown && r.wrong);
symptoms.renewConsoleLostDraft = first('renew', r => !r.draft);
symptoms.tracertCounterAvailable = first('forced', r => r.hits > 0);
symptoms.fullQueryProtected = first('full', r => r.refused > 0);
symptoms.originalCopyProtected = first('retry', r => r.failed === 32 && r.source);
symptoms.ordinarySaveQuiet = first('plain', r => r.writes === 0);
assert.deepEqual(symptoms, { mixedCard: 'r8', renewConsoleLostDraft: 'r3', tracertCounterAvailable: 'r6',
  fullQueryProtected: 'r8', originalCopyProtected: 'r7', ordinarySaveQuiet: 'r9' });
assert.deepEqual(samples.root, samples.cf, '两个本地入口轨迹逐字段一致');

const reference = createLab({ readAsset: await readFrozenAssets('r10') });
let transfers = 0;
const lookups = {};
for (const tag of ['root','cf']) {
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
    const before = copy(from.serialize());
    const imported = to.parseImportedTopology(JSON.stringify(before), 'transfer.json');
    assert.equal(imported.mode, 'native');
    assert.ok(to.hydrate(imported.data));
    assert.equal(to.state.running, false);
    to.startSimulation();
    const after = copy(to.serialize());
    for (const key of ['project','stage','nodes','links','annotations']) assert.deepEqual(after[key], before[key], `${tag}/${template}/${key}`);
    transfers++;
  }
}
assert.equal(transfers, 32);
assert.deepEqual(lookups.root, lookups.cf);
const trajectories = Object.values(samples).flatMap(Object.values).filter(Boolean).length;
const evidence = { points, versions, earliest, symptoms, results, transfers, lookups, trajectories, samples };
if (process.argv.includes('--check-zip')) {
  const dir = 'eNSP-Web-Lab-v1.2.0-r11';
  const files = readFileSync(new URL('../dist/eNSP-Web-Lab-v1.2.0-offline-r11.zip', import.meta.url));
  const entries = await createLab().readZipEntries(new File([files], 'candidate.zip'));
  const assets = new Map(entries.map(e => [e.name, Buffer.from(e.data)]));
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script src="\.\/(.*?)"/g)].map(m => m[1]);
  const manifest = ['index.html', ...scripts, 'styles.css', 'styles-improvements.css', 'sample-topology.txt', 'LICENSE', 'NOTICE',
    'docs/USAGE.md', 'docs/RELEASE-v1.2.0.md', 'docs/AUDIT-v1.2.0.md',
    ...Array.from({ length: 8 }, (_, i) => `docs/AUDIT-v1.2.0-r${i + 4}.md`),
    ...[9,10,11].map(i => `docs/AUDIT-v1.2.0-r${i}.samples.json`)];
  assert.equal(entries.length, manifest.length + 1);
  const readAsset = name => assets.get(`${dir}/${name}`).toString('utf8');
  // 在 VM 加载压缩包里的脚本之前先比较每一份资源；没有回退到工作区运行的分支。
  for (const name of manifest) {
    const expected = readFileSync(new URL('../' + name, import.meta.url));
    assert.ok(assets.get(`${dir}/${name}`)?.equals(expected), `${name} 与源码不一致`);
  }
  assert.match(readAsset('开始使用.txt'), /r11/);
  assert.deepEqual(JSON.parse(readAsset('docs/AUDIT-v1.2.0-r11.samples.json')), evidence);
  const zipped = createLab({ readAsset });
  for (const template of ALL_TEMPLATES) {
    zipped.startLab(template);
    assert.equal(zipped.state.nodes.length === 0, template === 'empty');
  }
  for (const [key, [fn, ...args]] of Object.entries(probes)) {
    assert.deepEqual((await fn(createLab({ readAsset }), ...args)).rows, samples.root[key], key);
  }
  console.error(`ZIP PASS: ${entries.length} files, ${scripts.length} scripts, ${ALL_TEMPLATES.length} templates, ${Object.keys(probes).length} six-point traces`);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(evidence));
else {
  console.table(results);
  console.log({ earliest, symptoms, transfers, lookups, trajectories });
  for (const tag of ['r10','root']) for (const [key, metric] of [['mask','writes'],['card','wrong'],['link','sent'],['off','hits'],
    ['l2','ttl'],['l3','ttl'],['alternating','history'],['padded','alive'],['alias','lost'],['retry','count'],['client','warned']]) {
    console.log(`${tag} ${key}/${metric}:`, samples[tag][key].map(row => row[metric]).join('/'));
  }
}
