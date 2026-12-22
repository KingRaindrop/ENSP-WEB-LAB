import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createLab } from './lab.mjs';

function loadHeadlessIo() {
  const ctx = vm.createContext({
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Date,
    RegExp,
    JSON,
    Error,
    TypeError,
    RangeError,
    Uint8Array,
    DataView,
    TextEncoder,
    TextDecoder,
    Blob,
    Response,
    DecompressionStream,
    structuredClone,
    parseInt,
    parseFloat,
    isNaN,
    isFinite
  });
  ctx.globalThis = ctx;
  const files = [
    'src/core/constants.js',
    'src/core/utils.js',
    'src/topology/graph.js',
    'src/engine/l2.js',
    'src/engine/policy.js',
    'src/engine/routing.js',
    'src/engine/diagnostics.js',
    'src/services/services.js',
    'src/config/config.js',
    'src/cli/registry.js',
    'src/project/snapshot.js',
    'src/io/codec.js',
    'src/io/archive.js',
    'src/io/ensp.js',
    'src/io/config-bundle.js',
    'src/io/topology.js'
  ];
  for (const file of files) {
    vm.runInContext(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ctx, { filename: file });
  }
  return ctx.EnspLab;
}

test('M1.7 & M1.8: EnspLab.IO 模块群可在零 DOM 环境下独立加载并完成编码、ZIP、JSON/文本/注入 XML 解析', async () => {
  const api = loadHeadlessIo();

  // UTF-8 / GBK / UTF-16LE 编解码
  assert.equal(api.IO.Codec.decodeSmartText(new TextEncoder().encode('园区网络测试')), '园区网络测试');
  assert.equal(api.IO.Codec.decodeSmartText(Uint8Array.from([0xd6, 0xd0, 0xce, 0xc4])), '中文');
  assert.equal(api.IO.Codec.decodeSmartText(Uint8Array.from([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00])), 'AB');

  // ZIP 往返与坏包拒绝
  const zipBlob = api.IO.Archive.createStoredZip([
    { name: 'vrpcfg.cfg', content: 'sysname R_Headless\n#\nreturn' }
  ]);
  const bytes = new Uint8Array(await zipBlob.arrayBuffer());
  const extracted = await api.IO.Archive.readZipEntryTextFromBytes(bytes, 'vrpcfg.cfg');
  assert.match(extracted, /sysname R_Headless/);
  await assert.rejects(() => api.IO.Archive.readZipEntriesFromBytes(Uint8Array.from([0x00, 0x01, 0x02, 0x03])), /ZIP 文件头无效/);
  await assert.rejects(() => api.IO.Archive.readZipEntriesFromBytes(bytes.slice(0, 35)), /损坏或被截断/);

  // 通用 JSON / 文本拓扑解析 + 注入 DOMParser 解析 XML
  const parsedJson = api.IO.Topology.parseImportedTopology(JSON.stringify({
    nodes: [{ id: 'R1', type: 'router' }, { id: 'PC1', type: 'pc' }],
    links: [{ source: 'R1', target: 'PC1' }]
  }), 'generic.json');
  assert.equal(parsedJson.mode, 'topology');
  assert.equal(parsedJson.nodes.length, 2);
  assert.equal(parsedJson.links.length, 1);

  assert.throws(
    () => api.IO.Topology.parseImportedTopology('{"nodes":[{', 'broken.json'),
    /broken\.json: JSON 解析失败/
  );

  // 注入最小 DOMParser 验证无浏览器 DOM 时也可解析 XML
  const fakeXmlParser = class {
    parseFromString() {
      const makeEl = (tag, attrs) => ({
        tagName: tag,
        attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        getElementsByTagName: () => []
      });
      const devs = [makeEl('node', { id: 'R1', name: 'R1', type: 'router' }), makeEl('node', { id: 'PC1', name: 'PC1', type: 'pc' })];
      const links = [makeEl('link', { source: 'R1', target: 'PC1' })];
      return {
        getElementsByTagName: (tag) => tag === 'parsererror' ? [] : tag === 'dev' ? [] : tag === '*' ? [...devs, ...links] : []
      };
    }
  };
  const parsedXml = api.IO.Topology.parseXmlTopology('<topo/>', 'custom.xml', { DOMParser: fakeXmlParser });
  assert.equal(parsedXml.nodes.length, 2);
  assert.equal(parsedXml.links.length, 1);
});

test('M1.9 & M1.11: eNSP 目录导出基于单一冻结快照生成全部文件，导出中途修改或切项目不会混入两套版本', async () => {
  const lab = createLab();
  lab.loadTemplate('lab-static');
  const r1 = lab.state.nodes.find((n) => n.name === 'AR_Left');
  lab.startSimulation();
  lab.handleNodeClick(r1.id);
  lab.runCommand('sys');
  lab.runCommand('sysname AR_FrozenSnapshot');
  lab.runCommand('q');

  // 构造虚拟可写目录，在写入第一个设备目录时故意修改实时拓扑并切模板
  const written = new Map();
  let mutatedMidExport = false;
  function makeDir(name, targetMap) {
    return {
      name,
      async *keys() { for (const k of targetMap.keys()) yield k; },
      async getDirectoryHandle(sub) {
        if (!targetMap.has(sub)) targetMap.set(sub, new Map());
        if (!mutatedMidExport) {
          mutatedMidExport = true;
          // 导出中途修改当前设备名并切换为另一套模板！
          r1.name = 'AR_MutatedDuringExport';
          lab.loadTemplate('empty');
        }
        return makeDir(sub, targetMap.get(sub));
      },
      async getFileHandle(file) {
        return {
          createWritable: async () => ({
            write: async (blob) => targetMap.set(file, blob),
            close() {}
          })
        };
      }
    };
  }
  const rootEntries = new Map();
  lab.window.showDirectoryPicker = async () => makeDir('export-root', rootEntries);

  await lab.exportEnsPFolder();
  assert.equal(mutatedMidExport, true, '应已触发导出中途拓扑切换');

  const projFolder = rootEntries.get('静态路由实验');
  assert.ok(projFolder instanceof Map, '应以冻结快照的项目名创建导出目录');
  const topoBlob = projFolder.get('静态路由实验.topo');
  const topoXml = await lab.readFileTextSmart(topoBlob);
  assert.match(topoXml, /name="AR_FrozenSnapshot"/);
  assert.doesNotMatch(topoXml, /AR_MutatedDuringExport/);

  // 导出文件夹中必须包含全部 4 台设备的子目录，且路由器 vrpcfg.zip 中主机名仍为快照值
  const subDirs = [...projFolder.entries()].filter(([, v]) => v instanceof Map);
  assert.equal(subDirs.length, 4);
  let foundFrozenCfg = false;
  for (const [, sub] of subDirs) {
    if (sub.has('vrpcfg.zip')) {
      const cfg = await lab.readZipEntryText(sub.get('vrpcfg.zip'), 'vrpcfg.cfg');
      assert.doesNotMatch(cfg, /AR_MutatedDuringExport/);
      if (cfg.includes('sysname AR_FrozenSnapshot')) foundFrozenCfg = true;
    }
  }
  assert.equal(foundFrozenCfg, true, '导出的 vrpcfg.zip 必须保持冻结快照中的配置');
});

test('M1.10: 配置包合并基于独立候选副本，保留原文、单次记入历史且不直接污染原快照', () => {
  const lab = createLab();
  lab.loadTemplate('empty');
  lab.addDevice('router', { x: 200, y: 200 }, { name: 'R1' });
  const histBefore = lab.state.history.length;
  const transcript = [
    '<R1>system-view',
    '[R1]interface GE0/0/0',
    '[R1-GE0/0/0]ip address 10.77.1.1 24',
    '[R1-GE0/0/0]quit',
    'PC1 IP: 10.77.1.10 255.255.255.0 10.77.1.1'
  ].join('\n');

  const parsed = lab.EnspLab.IO.Topology.parseImportedTopology(transcript, 'bundle.txt');
  assert.equal(parsed.mode, 'config-bundle');
  const ok = lab.applyConfigBundle(parsed);
  assert.equal(ok, true);
  assert.equal(lab.state.history.length, histBefore + 1, '配置包合并应只记一次编辑历史');
  const r1 = lab.state.nodes.find((n) => n.name === 'R1');
  const pc1 = lab.state.nodes.find((n) => n.name === 'PC1');
  assert.equal(r1.interfaces[0].ip, '10.77.1.1');
  assert.equal(pc1.interfaces[0].ip, '10.77.1.10');
});
