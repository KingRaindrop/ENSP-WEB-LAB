// 固定输入，分别执行已校验的 r4、r5 和当前两入口，区分旧缺陷、r5 回归及修复副作用。
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { readFrozenAssets } from './release-assets.mjs';
import { ALL_TEMPLATES } from './fixtures.mjs';

const versions = {
  r4: createLab({ readAsset: await readFrozenAssets('r4') }),
  r5: createLab({ readAsset: await readFrozenAssets('r5') }),
  root: createLab(),
  cloud: createLab({ cloud: true })
};

function measure(lab) {
  lab.loadTemplate('empty');
  const sw = lab.addDevice('switch', null, { running: true });
  const extension = 'port link-type dot1q-tunnel';
  lab.applyVrpConfig(sw, `#\nsysname SW\n#\nvlan batch 10 20\nundo vlan 10\n#\ninterface GE0/0/3\n ${extension}\n#\nreturn`);
  lab.cli(sw, 'sys', 'vlan batch 77');
  const extensionKept = lab.buildConfig(sw).includes(extension);

  const afterUndo = command => {
    const [, router] = lab.startLab('lab-static');
    lab.cli(router, 'sys', 'acl 3011');
    lab.undoTopology();
    return lab.runCommand(command).ok;
  };
  const explicitTarget = afterUndo('acl 3012');
  const staleRejected = !afterUndo('rule 5 deny ip');

  const [src, dst, ospf] = lab.startLab('lab-ospf');
  lab.toggleProtocol(ospf, 'OSPF');
  lab.saveProjectCopy();
  lab.cli(ospf, 'sys', 'sysname BRANCH');
  lab.undoTopology();
  lab.clock.tick(800);
  const ping = () => lab.runPing(src.id, dst.id).result;
  assert.equal(ping(), 'Failed');
  lab.runCommand('sys');
  const enabled = lab.runCommand('ospf 1');
  assert.ok(enabled.ok);
  assert.equal(ping(), 'Success');
  lab.clock.tick(800);
  const saved = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
  const restartRecorded = enabled.mutated && lab.state.redoHistory.length === 0 && saved.nodes[2].protocols.OSPF;

  const [a, left, , b] = lab.startLab('lab-static');
  lab.cli(left, 'sys', 'acl 3001', 'rule deny icmp source 10.0.0.2 0 icmp-type time-exceeded',
    'quit', 'int g0/0/0', 'traffic-filter outbound acl 3001');
  const trace = lab.runTracert(a.id, b.id);
  assert.equal(trace.result, 'Success');
  const intermediateTimeout = Boolean(trace.hops[1].timeout);

  const [allowed, blocked, , router, server] = lab.startLab('lab-acl');
  lab.applyVrpConfig(router, lab.buildConfig(router).replace('acl number 3000', '$&\n rule 1 permit ip\n undo rule 1'));
  const aclReverted = lab.runPing(blocked.id, server.id).result === 'Failed';
  const xml = lab.buildPcXml(allowed);
  lab.cli(allowed, 'sys', 'int e0/0/1', 'shutdown');
  assert.equal(allowed.interfaces[0].status, 'down');
  const shutdownExported = lab.buildPcXml(allowed) !== xml;
  return { extensionKept, explicitTarget, staleRejected, restartRecorded, intermediateTimeout, aclReverted, shutdownExported };
}

const results = Object.fromEntries(Object.entries(versions).map(([name, lab]) => [name, measure(lab)]));
console.table(results);
const expected = [
  [true, true, false, false, false, false, false],
  [false, false, true, false, false, false, false],
  [true, true, true, true, true, true, true]
];
assert.deepEqual(Object.values(results.r4), expected[0]);
assert.deepEqual(Object.values(results.r5), expected[1]);
assert.deepEqual(Object.values(results.root), expected[2]);
assert.deepEqual(results.cloud, results.root);

const plain = value => JSON.parse(JSON.stringify(value));
let count = 0;
for (const candidate of [versions.root, versions.cloud]) {
  for (const name of ALL_TEMPLATES) {
    for (const [from, to] of [[versions.r5, candidate], [candidate, versions.r5]]) {
      from.startLab(name);
      const original = plain(from.serialize());
      const imported = to.parseImportedTopology(JSON.stringify(original), 'sample.json');
      assert.equal(imported.mode, 'native');
      assert.ok(to.hydrate(imported.data));
      assert.equal(to.state.running, false);
      to.startSimulation();
      const actual = plain(to.serialize());
      for (const field of ['project', 'nodes', 'links', 'annotations', 'stage']) {
        assert.deepEqual(actual[field], original[field], `${name}: ${field}`);
      }
      count++;
    }
  }
}
assert.equal(count, 32);
console.log(`r5 ↔ root/CF: ${count}/32 PASS; 7 behavioral probes × 4 versions/entries PASS`);
