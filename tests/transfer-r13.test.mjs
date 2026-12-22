import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { copy, quiet, valuesAt } from './gates-r9.mjs';
import { TransferXml } from './transfer-r12.mjs';
import { archives, importFolder, importZip, pcXml, probes, streamedConfig, topology } from './transfer-r13.mjs';

const stored = lab => JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));

for (const cloud of [false, true]) {
  const label = cloud ? 'CF' : 'root';
  for (const [key, probe] of Object.entries(probes)) {
    if (key.endsWith(':commit')) continue;
    test(`QA${key} [${label}] | 读取候选保留历史、重做、存储、运行对象，正反六点均符合预期`, async () => {
      const { verdict, rows } = await probe(createLab({ cloud }));
      assert.equal(verdict, 'PASS');
      const metrics = Object.keys(rows[0]).filter(k => !(k in quiet) && k !== 'kept');
      assert.deepEqual(rows, valuesAt(n => ({ ...quiet, kept: true, ...Object.fromEntries(metrics.map(k => [k, n])) })));
    });
  }

  test(`QA64 [${label}] | 单个 .topo、目录、ZIP 的终端优先级、原点、重载、再导出与真实解析行为`, async () => {
    for (const [mode, address] of [['direct'], ['folder'], ['zip', '0.0.0.0'], ['folder', '192.0.2.8']]) {
      const lab = createLab({ cloud });
      lab.DOMParser = TransferXml;
      const entries = [{ name: 'Lab/test.topo', content: topology }, { name: 'Lab/pc/PC.xml', content: pcXml(address) }];
      if (mode === 'direct') await lab.importProject({ target: { files: [new File([topology], 'lab.topo')] } });
      if (mode === 'folder') await importFolder(lab, entries);
      if (mode === 'zip') await importZip(lab, lab.createStoredZip(entries));
      lab.clock.tick(700);
      const saved = stored(lab);
      const dns = address === '0.0.0.0' ? '' : address || '192.0.2.9';
      const gateway = address === '0.0.0.0' ? '' : address || '192.0.2.1';
      assert.deepEqual([saved.nodes[0].dns, saved.nodes[0].gateway, saved.nodes[0].mac], [dns, gateway, '0000-0000-ff01']);
      assert.deepEqual(saved.annotations.map(note => [note.x, note.y]), [[0, 51], [48, 0], [0, 0], [80, 80]]);
      lab.hydrate(saved);
      const plan = lab.buildEnspExportPlan(lab.serialize());
      const next = lab.buildImportedTopologyCandidate(lab.parseImportedTopology(plan.topoXml, plan.topoFileName), plan.topoFileName).candidate;
      assert.deepEqual(copy(next.annotations), saved.annotations);
      assert.deepEqual([next.nodes[0].dns, next.nodes[0].gateway, next.nodes[0].mac], [dns, gateway, '0000-0000-ff01']);
      const pc = lab.state.nodes[0], server = lab.addDevice('server');
      Object.assign(server.interfaces[0], { ip: '192.0.2.8', mask: '24' });
      Object.assign(lab.ensureServerServices(server).dns, { enabled: true, records: { 'a.test': '192.0.2.8' } });
      lab.addLink(pc.id, server.id);
      lab.startSimulation();
      assert.equal(lab.resolveDnsName('a.test', pc), dns === '192.0.2.9' ? '' : '192.0.2.8');
    }
  });

  test(`QA64 [${label}] | 非终端不套用终端设置，标注缺省、非法值、边界与普通小数仍按原规则导入`, () => {
    const lab = createLab({ cloud });
    lab.DOMParser = TransferXml;
    const imported = lab.parseImportedTopology(topology.replace('model="PC"', 'model="AR2220"')
      .replace('left="0" top="51"', 'left="-30" top="99999"')
      .replace('left="48" top="0"', 'left="1.25" top="2.5"')
      .replace('content="Default"', 'left="  " top="invalid" content="Default"'), 'bounds.topo');
    const { candidate } = lab.buildImportedTopologyCandidate(imported, 'bounds.topo');
    assert.deepEqual([candidate.nodes[0].type, candidate.nodes[0].dns, candidate.nodes[0].mac], ['router', '', '']);
    assert.deepEqual(copy(candidate.annotations.map(note => [note.x, note.y])), [[0, candidate.stage.height - 24], [1.25, 2.5], [0, 0], [80, 80]]);
  });

  for (const key of ['65-1:commit', '65-2:commit']) test(`QA${key} [${label}] | 外层与设备 ZIP 校验先于切换，恢复正本才确认、保存、重载并互通`, async () => {
    const lab = createLab({ cloud });
    const result = await probes[key](lab);
    assert.equal(result.verdict, 'PASS');
    const { rows, raw, valid, entries, read, prompts } = result;
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, rejected: 2 * n, prompts: 0, kept: true })));
    await importZip(lab, lab.createStoredZip(entries(valid)));
    lab.clock.tick(700);
    assert.deepEqual([prompts(), read().writes], [1, 1]);
    const saved = stored(lab);
    assert.equal(saved.nodes[1].rawConfig, raw);
    lab.hydrate(saved);
    lab.startSimulation();
    const [pc, router] = lab.state.nodes;
    assert.equal(lab.runPing(pc.id, router.id).result, 'Success');
  });

  test(`QA65 [${label}] | 流式压缩与普通压缩校验，支持可选描述符签名、注释和非零字节偏移`, async () => {
    const lab = createLab({ cloud }), text = 'sysname Router\n# 中文配置\nreturn';
    for (const signed of [true, false]) {
      const bytes = await streamedConfig(lab, text, signed);
      const offset = Buffer.concat([Buffer.alloc(17), bytes]).subarray(17);
      assert.equal(await lab.readZipEntryTextFromBytes(offset, 'vrpcfg.cfg'), text);
      const start = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
      const invalid = Buffer.from(bytes);
      invalid[start - 1] ^= 1;
      await assert.rejects(lab.readZipEntriesFromBytes(invalid), /ZIP/);
      const altered = Buffer.from(bytes);
      altered[start - 12] ^= 1;
      altered[start + 16] ^= 1;
      await assert.rejects(lab.readZipEntriesFromBytes(altered), /校验失败/);
    }
    const { complete } = await archives(lab);
    const start = new DataView(complete.buffer).getUint32(complete.length - 6, true);
    for (const index of [14, 22, 30, start, start + 42, start + 46, complete.length - 12]) {
      const broken = complete.slice();
      broken[index] ^= 1;
      await assert.rejects(lab.readZipEntriesFromBytes(broken), /ZIP/);
    }
  });
}
