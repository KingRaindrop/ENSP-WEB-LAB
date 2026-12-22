import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';
import { copy, points, quiet, startMeter, valuesAt } from './gates-r9.mjs';
import { directory } from './state-r12.mjs';
import { pendingRedo, TransferXml } from './transfer-r12.mjs';
import { importFolder, importZip } from './transfer-r13.mjs';
import { probes, serverXml } from './transfer-r15.mjs';

const importFile = (lab, data, name = 'lab.xml') => lab.importProject({ target: { files: [new File([data], name)] } });
const stored = lab => JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY));
const pair = '<node uuid="a" type="pc" ip="192.0.2.1/24"/><node id="b" type="pc" ip="192.0.2.2/24"/>';
const project = '<topo><devices><dev id="server" name="Web" model="Server" settings="-ipaddr 192.0.2.2 -ipmask 255.255.255.0"/>' +
  '<dev id="c" name="Client" model="Client" settings="-ipaddr 192.0.2.1 -ipmask 255.255.255.0"/></devices>' +
  '<lines><line srcDeviceID="c" destDeviceID="server"><interfacePair srcIndex="0" tarIndex="0"/></line></lines></topo>';
const folder = xml => [{ name: 'lab/demo.topo', content: project }, { name: 'lab/server/PC.xml', content: xml }];

function setup(cloud) {
  const lab = createLab({ cloud });
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('server', null, { running: true });
  lab.startSimulation();
  const redo = pendingRedo(lab);
  let prompts = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
  const meter = startMeter(lab);
  return { lab, redo, sample: () => ({ ...meter(), prompts, running: lab.state.running }) };
}

for (const cloud of [false, true]) {
  const label = cloud ? 'CF' : 'root';
  for (const [key, probe] of Object.entries(probes)) {
    test('QA' + key + ' [' + label + '] | 六点重放，检查运行对象、重做、历史和写盘', async () => {
      const { verdict, rows } = await probe(createLab({ cloud }));
      assert.equal(verdict, 'PASS');
      const metrics = Object.keys(rows[0]).filter(key => !(key in quiet) && key !== 'kept');
      assert.deepEqual(rows, valuesAt(n => ({ ...quiet, kept: true, ...Object.fromEntries(metrics.map(key => [key, n])) })));
    });
  }

  test('QA84 [' + label + '] | 空集合、真实端点、别名、重复或歧义引用、坐标和链路缺省值', () => {
    const lab = createLab({ cloud });
    lab.DOMParser = TransferXml;
    const parse = raw => lab.parseImportedTopology('<graph id="G">' + raw + '</graph>', 'graph.xml');
    const candidate = text => lab.buildImportedTopologyCandidate(parse(text), 'graph.xml').candidate;
    const first = candidate(pair + '<links/>');
    assert.equal(first.nodes.length, 2);
    assert.equal(first.links.length, 0);
    const second = candidate(pair + '<links src="a" dst="b"/>');
    assert.deepEqual([second.links[0].a, second.links[0].b, second.links[0].latency], ['n1', 'n2', 1]);
    assert.throws(() => parse(pair + '<edges source="a"/>'), /端点/);
    assert.throws(() => parse(pair + '<edges><edge target="b"/></edges>'), /端点/);
    assert.throws(() => candidate(pair + '<node id="a"/>'), /ID 重复/);
    assert.throws(() => candidate('<node uuid="p" name="P"/><node uuid="q" name="P"/><link source="p" target="P"/>'), /不唯一/);
    const alt = candidate('<device uuid="0" label="Zero" left="0" top="33"/><device id="1" x="22" y="0"/>' +
      '<connection from="Zero" to="1" cable="Fiber" latency="7" sourcePort="Ethernet0/0/1"/>');
    assert.deepEqual(Array.from(alt.nodes, n => [n.x, n.y]), [[0, 33], [22, 0]]);
    assert.deepEqual([alt.links[0].a, alt.links[0].b, alt.links[0].latency, alt.links[0].cable], ['n1', 'n2', 7, 'Fiber']);
    const radio = parse('<AP uuid="ap"><interface uuid="wireless"/><graphics id="color"/></AP>' +
      '<AC name="ac"/><AP6050 uuid="ap2"/><AC6005 id="ac2"/><AccessPoint name="wifi"/>');
    assert.deepEqual(Array.from(radio.nodes, node => [node.id, node.type]),
      [['ap', 'ap'], ['ac', 'ac'], ['ap2', 'ap'], ['ac2', 'ac'], ['wifi', 'ap']]);
    assert.throws(() => parse('<interface uuid="port"/><graphics name="layer"/>'), /未找到可识别设备/);
  });

  for (const source of ['xml', 'folder', 'zip']) {
    test('QA84/85 [' + label + '] | ' + source + ' 真实替换、存档重载、连通性和再导出', async () => {
      const { lab, sample } = setup(cloud);
      const rows = [];
      for (let i = 1; i <= points.at(-1); i++) {
        const status = i % 2 ? 'down' : 'up';
        const http = 8000 + i, index = i % 2 ? 'AB' : '';
        if (source === 'xml') {
          const raw = '<graph id="G"><nodes name="Group">' + pair.replace('/>', '><interface uuid="p1"/><graphics uuid="style"/></node>') + '</nodes><edges>' +
            '<edge source="a" target="b" bandwidth="100" latency="0" loss="0" status="' + status + '"/></edges></graph>';
          await importFile(lab, raw);
        } else {
          const full = serverXml(http, 21, index);
          const entries = folder(i % 2 ? full : full.replace(/<FrameCfg>.*<\/FrameCfg>/, ''));
          if (source === 'folder') await importFolder(lab, entries);
          else await importZip(lab, lab.createStoredZip(entries));
        }
        lab.clock.tick(700);
        const saved = stored(lab);
        assert.equal(saved.nodes.length, 2);
        assert.notEqual(saved.nodes[0].x, saved.nodes[1].x);
        assert.equal(saved.links.length, 1);
        if (source === 'xml') {
          const link = saved.links[0];
          assert.deepEqual([link.status, link.latency, link.bandwidth, link.loss], [status, 0, 100, 0]);
          const reachable = lab.endpointReachabilityStatus(link.a, link.b, { countAcl: false }).ok;
          assert.equal(reachable, status === 'up');
        } else {
          const services = saved.nodes[0].services;
          assert.equal(saved.nodes[0].interfaces[0].ip, '192.0.2.2');
          assert.deepEqual([services.http.port, services.http.index, services.ftp.files[0].content], [http, index, 'A']);
          assert.equal(services.dns.records['site.lab'], '192.0.2.2');
        }
        if (points.includes(i)) rows.push(sample());
      }
      assert.deepEqual(rows, valuesAt(n => ({ history: -1, redo: -1, writes: n, events: -2, edits: n,
        network: n, runtime: 0, unchanged: false, prompts: n, running: true })));
      const saved = stored(lab);
      lab.hydrate(saved);
      lab.startSimulation();
      const [first, second] = lab.state.nodes;
      assert.equal(lab.runPing(first.id, second.id).result, 'Success');
      const plan = lab.buildEnspExportPlan(lab.serialize());
      if (source === 'xml') {
        const imported = lab.parseImportedTopology(plan.topoXml, plan.topoFileName);
        assert.equal(imported.links[0].latency, 0);
        assert.equal(imported.links[0].bandwidth, 100);
      } else {
        const response = lab.simulateHttpRequest(second, '192.0.2.2', 8032, '/');
        assert.match(response, /200 OK/);
        assert.match(response, /\n\n$/);
        const pc = lab.parsePcXml(plan.deviceFiles[0].content);
        assert.deepEqual([pc.services.http.port, pc.services.http.index], [8032, '']);
      }
    });
  }

  test('QA85-5 [' + label + '] | 平铺局部字段不覆盖地址，完整网卡表或显式零地址仍可清空', () => {
    const { lab } = setup(cloud);
    for (const type of ['pc', 'client', 'server']) {
      const target = lab.addDevice(type);
      const iface = target.interfaces[0];
      Object.assign(iface, { ip: '192.0.2.7', mask: '24' });
      const apply = body => lab.applyPcConfig(target, lab.parsePcXml('<PC>' + body + '</PC>'));
      apply('<gateway>192.0.2.1</gateway><ipv4dns>192.0.2.53</ipv4dns>');
      assert.deepEqual([target.gateway, target.dns, iface.ip, iface.mask], ['192.0.2.1', '192.0.2.53', '192.0.2.7', '24']);
      apply('<ipaddr>0.0.0.0</ipaddr>');
      assert.deepEqual([iface.ip, iface.mask], ['', '']);
      apply('<ipaddr>192.0.2.8</ipaddr><ipmask>255.255.255.0</ipmask>');
      assert.deepEqual([iface.ip, iface.mask], ['192.0.2.8', '255.255.255.0']);
      apply('<FrameCfg><NetCardNode><portStatus>down</portStatus></NetCardNode></FrameCfg>');
      assert.equal(target.interfaces[0], iface);
      assert.deepEqual([iface.ip, iface.mask, iface.status], ['', '', 'down']);
    }
  });

  test('QA84-1/85-2 [' + label + '] | 缺少端点或服务端口非法，在确认前拒绝且不动当前实验', async () => {
    const { lab, sample, redo } = setup(cloud);
    lab.console = { ...lab.console, error: error => assert.match(error.message, /PC\.xml FTP 端口/) };
    const node = lab.state.nodes[0], existing = node.services, rows = [];
    const bad = folder(serverXml('81', '0'));
    const zip = lab.createStoredZip(bad);
    const data = copy(lab.serialize());
    data.nodes[0].services.http.port = 65536;
    for (let i = 1; i <= points.at(-1); i++) {
      await importFile(lab, '<graph>' + pair + '<links><link source="b"/></links></graph>');
      assert.match(lab.document.lastToast, /端点/);
      await importFile(lab, JSON.stringify(data), 'broken.json');
      assert.match(lab.document.lastToast, /http.port/);
      await importFolder(lab, bad);
      assert.match(lab.document.lastToast, /FTP 端口/);
      await importZip(lab, zip);
      assert.match(lab.document.lastToast, /FTP 端口/);
      lab.clock.tick(700);
      if (points.includes(i)) rows.push({ ...sample(), kept: lab.state.redoHistory[0] === redo &&
        lab.state.nodes[0] === node && existing === node.services });
    }
    assert.deepEqual(rows, valuesAt(() => ({ ...quiet, prompts: 0, running: true, kept: true })));
    const raw = JSON.stringify(data), key = lab.EnspLab.Constants.STORAGE_KEY;
    lab.localStorage.setItem(key, raw);
    assert.equal(lab.loadSaved(), false);
    lab.addAnnotationAt({ x: 50, y: 60 });
    lab.clock.tick(700);
    assert.equal(lab.localStorage.getItem(key), raw);
    assert.equal(lab.downloadCorruptBackup(), raw);
    data.nodes[0].services.http.port = 65535;
    await importFile(lab, JSON.stringify(data), 'fixed.json');
    assert.equal(lab.state.nodes[0].services.http.port, 65535);
    assert.equal(lab.localStorage.getItem(key), raw);
  });

  test('QA85 [' + label + '] | 端口边界、旧 XML 和 v2 缺省、真实修改及脱敏回读', async () => {
    const { lab, redo } = setup(cloud);
    const server = lab.state.nodes[0];
    const wrong = lab.parsePcXml(serverXml());
    wrong.services.ftp.port = 0;
    const before = copy(server);
    assert.throws(() => lab.applyPcConfig(server, wrong), /FTP 端口/);
    assert.deepEqual(copy(server), before);
    const old = copy(lab.serialize());
    delete old.nodes[0].services.http.port;
    assert.equal(lab.prepareProjectCandidate(old).nodes[0].services.http.port, 80);
    assert.equal(lab.parsePcXml('<PC><ServerServices><Http>legacy</Http></ServerServices></PC>').services.http.index, 'legacy');
    const target = copy(server);
    target.services.http.index = 'Keep';
    target.notes = 'note';
    lab.applyPcConfig(target, lab.parsePcXml('<PC><ServerServices><Http/></ServerServices></PC>'));
    assert.equal(target.services.http.index, 'Keep');
    assert.equal(target.notes, 'note');
    lab.applyPcConfig(target, lab.parsePcXml(serverXml('00080', '65535', 'new')));
    assert.deepEqual([target.services.http.index, target.services.ftp.port, target.protocols.HTTP], ['new', 65535, true]);
    server.services.ftp.password = 'TEST-ONLY-85';
    const meter = startMeter(lab), rows = [], services = server.services;
    let warned = 0, redacted = 0;
    for (let i = 1; i <= points.at(-1); i++) {
      const redactPasswords = i % 2 === 0;
      const files = new Map();
      lab.showDirectoryPicker = async () => directory('', files);
      await lab.exportEnspFolder({ redactPasswords });
      const file = [...files].find(([path]) => path.endsWith('/PC.xml'))[1];
      const xml = await file.text();
      assert.equal(xml.includes('TEST-ONLY-85'), !redactPasswords);
      assert.equal(lab.document.lastToast.includes('明文 FTP 密码'), !redactPasswords);
      target.services.ftp.password = 'KEEP';
      lab.applyPcConfig(target, lab.parsePcXml(xml));
      assert.equal(target.services.ftp.password, redactPasswords ? 'KEEP' : 'TEST-ONLY-85');
      if (redactPasswords) redacted++;
      else warned++;
      lab.clock.tick(700);
      if (points.includes(i)) rows.push({ ...meter(), warned, redacted, kept: lab.state.redoHistory[0] === redo &&
        lab.state.nodes[0].services === services });
    }
    assert.deepEqual(rows, valuesAt(n => ({ ...quiet, warned: Math.ceil(n / 2), redacted: Math.floor(n / 2), kept: true })));
    const blank = copy(server);
    blank.services.ftp.password = '';
    assert.ok(!lab.buildEnspExportPlan({ nodes: [blank] }).warnings.some(text => text.includes('明文 FTP 密码')));
  });
}
