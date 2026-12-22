import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { copy, points, quiet, startMeter, valuesAt } from './gates-r9.mjs';
import { config, folderFiles, pendingRedo, probes, TransferXml } from './transfer-r12.mjs';

const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const bytes = async blob => new Uint8Array(await blob.arrayBuffer());

async function load(lab, entries, zip) {
  lab.DOMParser = TransferXml;
  if (!zip) return lab.importEnspFolder({ target: { files: folderFiles(entries) } });
  return lab.importProject({ target: { files: [new File([lab.createStoredZip(entries)], 'project.zip')] } });
}

function cardFiles(lab) {
  lab.loadTemplate('empty');
  const client = lab.addDevice('client', null, { name: 'Source', enspId: first });
  const server = lab.addDevice('server', null, { name: 'Web', enspId: second });
  Object.assign(client.interfaces[0], { ip: '192.168.3.1', mask: '24' });
  Object.assign(lab.ensureInterface(server, 'Ethernet0/0/3'), { ip: '192.168.3.2', mask: '24', status: 'down' });
  Object.assign(server.services.http, { enabled: true, index: 'Third card & HTTP', port: 8080 });
  const plan = lab.buildEnspExportPlan(lab.serialize());
  return [{ name: 'Lab/third.topo', content: plan.topoXml }, ...plan.deviceFiles.map(file =>
    ({ name: `Lab/${file.dirId}/${file.fileName}`, content: file.content }))];
}

for (const cloud of [false, true]) {
  const label = `QA54 [${cloud ? 'CF' : 'root'}]`;

  test(`${label} | 目录和 ZIP 逐次独立重读未接线第三口；跳过备份不改运行态、历史或重做`, async () => {
    const cards = await probes['54-1'](createLab({ cloud }));
    assert.equal(cards.verdict, 'PASS');
    assert.deepEqual(cards.rows, valuesAt(n => ({ ...quiet, fromFolder: n, fromZip: n, ordinary: n, exported: n, keptRedo: true })));
    const names = await probes['54-2'](createLab({ cloud }));
    assert.equal(names.verdict, 'PASS');
    assert.deepEqual(names.rows, valuesAt(n => ({ ...quiet, folderSkipped: n, zipSkipped: n, preserved: n, innerCorrect: n, keptRedo: true })));
  });

  test(`${label} | 显式网卡保留名称、无名旧卡只填余下物理口；逻辑口不参与 settings 或地址清零`, () => {
    const lab = createLab({ cloud });
    const server = lab.addDevice('server');
    const logical = { name: 'LoopBack0', ip: '192.0.2.9', mask: '32', status: 'up' };
    server.interfaces.unshift(logical);
    const original = copy(logical);
    const address = (n, portName = '') => ({ portName, ipaddr: `192.0.2.${n}`, ipmask: '255.255.255.0' });
    const cards = [address(3, 'Ethernet0/0/3'), address(1), address(2, 'Eth0/0/2')];
    lab.applyPcConfig(server, { cards });
    assert.deepEqual(Array.from(server.interfaces, p => p.ip), ['192.0.2.9', '192.0.2.1', '192.0.2.2', '192.0.2.3']);
    assert.match(lab.buildEnspTopologyXml({ nodes: [server] }), /-ipaddr 192\.0\.2\.1 /);
    lab.applyPcConfig(server, { cards: [address(8, 'E0/0/2'), address(7)] });
    assert.deepEqual(Array.from(server.interfaces, p => p.ip), ['192.0.2.9', '192.0.2.7', '192.0.2.8', '']);
    lab.applyPcConfig(server, address(6));
    assert.deepEqual(Array.from(server.interfaces, p => p.ip), ['192.0.2.9', '192.0.2.6', '192.0.2.8', '']);
    assert.deepEqual(logical, original);
    const before = copy(server);
    assert.throws(() => lab.applyPcConfig(server, { cards: [address(4, 'Ethernet0/0/4'), address(5, 'E0/0/4')] }), /网卡名称重复/);
    assert.deepEqual(copy(server), before);
  });

  test(`${label} | 模糊或逻辑卡拒绝切换；恢复后第三口确实落盘、关口不通，启用可访问原 HTTP 内容`, async () => {
    const entries = cardFiles(createLab({ cloud }));
    for (const zip of [false, true]) {
      const lab = createLab({ cloud });
      lab.addDevice('router');
      const redo = pendingRedo(lab);
      let prompts = 0, refused = 0;
      lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
      lab.console = { ...lab.console, error: error => assert.match(error.message, /PC\.xml/) };
      const read = startMeter(lab), rows = [];
      for (let i = 1; i <= points.at(-1); i++) {
        const last = entries.at(-1);
        const broken = { ...last, content: last.content.replace('Ethernet0/0/3', i % 2 ? 'Eth0/0/2' : 'LoopBack0') };
        await load(lab, [...entries.slice(0, -1), broken], zip);
        lab.clock.tick(700);
        refused += Number(/PC\.xml/.test(lab.document.lastToast));
        if (points.includes(i)) rows.push({ ...read(), refused, prompts, kept: !!redo && lab.state.redoHistory[0] === redo });
      }
      assert.deepEqual(rows, valuesAt(n => ({ ...quiet, refused: n, prompts: 0, kept: true })));
      await load(lab, entries, zip);
      lab.clock.tick(700);
      assert.equal(prompts, 1);
      assert.equal(read().writes, 1);
      const saved = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
      assert.equal(saved.nodes[1].interfaces[2].status, 'down');
      lab.hydrate(saved);
      const [client, server] = lab.state.nodes;
      const third = lab.findInterface(server, 'E0/0/3');
      assert.deepEqual([third.ip, third.mask, third.status], ['192.168.3.2', '255.255.255.0', 'down']);
      assert.ok(lab.addLink(client.id, server.id, { bPort: third.name }));
      lab.startSimulation();
      const http = () => lab.simulateHttpRequest(client, third.ip, 8080);
      assert.doesNotMatch(http(), /200 OK/);
      lab.cli(server, 'sys', 'int e0/0/3', 'undo shutdown');
      assert.match(http(), /200 OK[\s\S]*Third card & HTTP/);
      assert.equal(server.interfaces.length, 3);
    }
  });

  test(`${label} | 子目录、混合大小写与反斜线可用，外层三类备份不覆盖正本；真实改址可恢复通信`, async () => {
    const source = createLab({ cloud });
    source.loadTemplate('empty');
    const pc = source.addDevice('pc', null, { enspId: first });
    const router = source.addDevice('router', null, { enspId: second });
    Object.assign(pc.interfaces[0], { ip: '10.0.0.10', mask: '24' });
    source.addLink(pc.id, router.id);
    const plan = source.buildEnspExportPlan(source.serialize());
    const stale = config('Stale', 9);
    const pack = files => source.createStoredZip(files);
    const backup = pack([{ name: 'old-vrpcfg.cfg', content: stale }]);
    assert.equal(await source.readZipEntryText(backup, 'vrpcfg.cfg'), '');
    const direct = pack([{ name: 'bak/vrpcfg.cfg', content: stale }, { name: 'vrpcfg.cfg', content: 'active' }]);
    assert.equal(await source.readZipEntryText(direct, 'vrpcfg.cfg'), 'active');
    const active = config('Active', 1);
    const nested = pack([{ name: 'old-vrpcfg.cfg', content: stale }, { name: 'work\\VRPCFG.CFG', content: active }]);
    const entries = [
      { name: 'Lab/route.topo', content: plan.topoXml },
      { name: `Lab/${first}/PC.xml`, content: plan.deviceFiles[0].content },
      { name: `Lab/${first}/old-PC.xml`, content: plan.deviceFiles[0].content.replace('10.0.0.10', '10.0.1.10') },
      { name: `Lab\\${second}\\VRPCFG.ZIP`, content: await bytes(nested) },
      { name: `Lab/${second}/old-vrpcfg.cfg`, content: stale },
      { name: `Lab/${second}/copy-vrpcfg.zip`, content: 'not an archive' }
    ];
    for (const zip of [false, true]) {
      const lab = createLab({ cloud });
      await load(lab, entries, zip);
      assert.match(lab.document.lastToast, /1 份终端配置，1 份 VRP 配置/);
      lab.clock.tick(700);
      const stored = JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
      assert.deepEqual(stored.nodes.map(node => node.interfaces[0].ip), ['10.0.0.10', '10.0.0.1']);
      assert.equal(stored.nodes[1].rawConfig, active);
      lab.startSimulation();
      const ping = () => lab.runPing(lab.state.nodes[0].id, lab.state.nodes[1].id).result;
      assert.equal(ping(), 'Success');
      const raw = { name: `Lab/${second}/VRPCFG.CFG`, content: active.replace('10.0.0.1', '10.1.0.1') };
      lab.EnspEnhancements.showProjectSwitchDialog = async () => 'discard';
      await load(lab, [...entries.slice(0, 3), raw], zip);
      assert.equal(lab.state.nodes[1].interfaces[0].ip, '10.1.0.1');
      assert.equal(ping(), 'Failed');
      await load(lab, entries, zip);
      assert.equal(ping(), 'Success');
    }
  });
}
