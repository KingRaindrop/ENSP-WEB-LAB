import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { points, quiet, startMeter, valuesAt } from './gates-r9.mjs';
import { pendingRedo, TransferXml } from './transfer-r12.mjs';
import { importFolder, importZip } from './transfer-r13.mjs';
import { importText, probes, projectEntries } from './transfer-r14.mjs';

const stored = lab => JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));

function exercise(lab, saved) {
  lab.hydrate(saved);
  lab.startSimulation();
  const nodeId = type => lab.state.nodes.find(node => node.type === type).id;
  assert.equal(lab.runPing(nodeId('pc'), nodeId('router')).result, 'Success');
}

async function exportAndRead(lab, cloud) {
  const plan = lab.buildEnspExportPlan(lab.serialize());
  const entries = [{ name: plan.topoFileName, content: plan.topoXml }];
  for (const file of plan.deviceFiles) entries.push({ name: file.dirId + '/' + file.fileName,
    content: file.kind === 'blob' ? new Uint8Array(await file.content.arrayBuffer()) : file.content });
  const next = createLab({ cloud });
  next.DOMParser = TransferXml;
  await importZip(next, next.createStoredZip(entries));
  next.clock.tick(700);
  const saved = stored(next);
  exercise(next, saved);
  return saved;
}

for (const cloud of [false, true]) {
  const label = cloud ? 'CF' : 'root';
  for (const [key, probe] of Object.entries(probes)) {
    test('QA' + key + ' [' + label + '] | 六点正反检查，保持重做、运行对象、历史和存储', async () => {
      const { verdict, rows } = await probe(createLab({ cloud }));
      assert.equal(verdict, 'PASS');
      const metrics = Object.keys(rows[0]).filter(k => !(k in quiet) && k !== 'kept');
      assert.deepEqual(rows, valuesAt(n => ({ ...quiet, kept: true, ...Object.fromEntries(metrics.map(k => [k, n])) })));
    });
  }

  for (const kind of ['text', 'folder', 'zip']) {
    test((kind === 'text' ? 'QA74' : 'QA75') + ' [' + label + '] | ' + kind + ' 真实替换、持久化、恢复、再导出和连通性', async () => {
      const lab = createLab({ cloud });
      lab.DOMParser = TransferXml;
      lab.loadTemplate('empty');
      lab.addDevice('server', null, { running: true });
      lab.startSimulation();
      pendingRedo(lab);
      const meter = startMeter(lab), rows = [];
      let prompts = 0;
      lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
      for (let i = 1; i <= points.at(-1); i++) {
        const ip = '192.0.2.' + (10 + i);
        if (kind === 'text') {
          const raw = 'device,A,router,120,220,192.0.2.1/24\nnode,PC1,pc,440,220,' + ip + '/24\nPC1 --> SW --> A';
          await importText(lab, i % 2 ? raw : 'flowchart LR\n' + raw);
        } else {
          const { topo, real, backups } = await projectEntries(lab, i % 2 === 0, i % 2 ? 'Lab/' : 'Outer/Lab/');
          real[0].content = real[0].content.replace('192.0.2.2', ip);
          real[1].name = real[1].name.replaceAll('/', '\\');
          const entries = i % 2 ? [topo, ...real, ...backups] : [...backups, ...real, topo];
          if (kind === 'folder') await importFolder(lab, entries);
          else await importZip(lab, lab.createStoredZip(entries));
          assert.match(lab.document.lastToast, /1 份终端配置，1 份 VRP 配置/);
        }
        lab.clock.tick(700);
        const saved = stored(lab);
        const pc = saved.nodes.find(n => n.type === 'pc'), router = saved.nodes.find(n => n.type === 'router');
        assert.equal(pc.interfaces[0].ip, ip);
        assert.equal(router.interfaces[0].ip, '192.0.2.1');
        if (kind === 'text') {
          assert.deepEqual([router.x, router.y, pc.x, pc.y], [120, 220, 440, 220]);
          const sw = saved.nodes.find(n => n.type === 'switch');
          assert.deepEqual(saved.links.map(l => [l.a, l.b]), [[pc.id, sw.id], [sw.id, router.id]]);
        } else {
          assert.deepEqual([pc.dns, pc.gateway, router.name, saved.links.length], ['192.0.2.1', '192.0.2.1', 'Active', 1]);
          assert.match(router.rawConfig, /sysname Active/);
        }
        if (points.includes(i)) rows.push({ ...meter(), prompts, running: lab.state.running });
      }
      assert.deepEqual(rows, valuesAt(n => ({ history: -1, redo: -1, writes: n, events: -2, edits: n,
        network: n, runtime: 0, unchanged: false, prompts: n, running: true })));
      const before = stored(lab);
      exercise(lab, before);
      const next = await exportAndRead(lab, cloud);
      const fields = data => data.nodes.map(n => [n.type, n.interfaces[0].ip, n.dns]);
      assert.deepEqual(fields(next), fields(before));
      assert.equal(next.links.length, before.links.length);
    });
  }

  test('QA74 [' + label + '] | 表头不抢占普通设备，链接参数、显式类型、空行及反向声明仍可用', () => {
    const lab = createLab({ cloud });
    const parse = raw => lab.parseImportedTopology(raw, 'test.txt');
    const result = parse('node,graph,pc,125,245,192.0.2.1/24\ngraph[router] --> PC1\nPC1 --> SW');
    assert.deepEqual([result.nodes[0].type, result.nodes[0].x, result.nodes[0].ip], ['router', 125, '192.0.2.1/24']);
    assert.equal(parse('graph').nodes[0].id, 'graph');
    const link = parse('connection,0,SW,Ethernet0/0/1,GE0/0/1,Fiber\nnode,0,pc').links[0];
    assert.deepEqual([link.source, link.target, link.aPort, link.bPort, link.cable], ['0', 'SW', 'Ethernet0/0/1', 'GE0/0/1', 'Fiber']);
    assert.equal(parse('# comment\nstrict digraph "Demo Lab" { PC1 -> SW; SW -> PC2; }').nodes.length, 3);
    assert.equal(parse('graph { PC1 }').nodes[0].id, 'PC1');
    assert.equal(parse('graph {switch}').nodes[0].type, 'switch');
    assert.equal(parse('digraph{AR2220}').nodes[0].id, 'digraph');
    assert.equal(parse('graph Lab { router }').nodes[0].id, 'router');
    for (const raw of ['graph { PC1 -- SW }', 'digraph { PC1 -> SW; }', 'graph G {\n PC1 -- SW\n}']) {
      const { candidate } = lab.buildImportedTopologyCandidate(parse(raw), 'test.txt');
      assert.deepEqual(Array.from(candidate.nodes, n => n.name), ['PC1', 'SW']);
      assert.equal(candidate.links.length, 1);
    }
    const { candidate } = lab.buildImportedTopologyCandidate(parse('graph{router} --> PC1{pc}'), 'test.txt');
    assert.deepEqual(Array.from(candidate.nodes, n => [n.name, n.type]), [['graph', 'router'], ['PC1', 'pc']]);
    assert.deepEqual([candidate.links[0].a, candidate.links[0].b], Array.from(candidate.nodes, n => n.id));
    assert.throws(() => parse('graph LR\n%% no data'), /empty/);
    assert.throws(() => lab.buildImportedTopologyCandidate(parse('PC1 -- SW -- SW'), 'test.txt'), /自环/);
  });
}
