import { points, quiet, startMeter } from './gates-r9.mjs';
import { config, folderFiles, pendingRedo, TransferXml } from './transfer-r12.mjs';
import { pcXml, topology } from './transfer-r13.mjs';

const blocked = reason => ({ verdict: 'PRE', reason, rows: null });
const parse = (lab, text) => lab.parseImportedTopology(text, 'lab.txt');
export const importText = (lab, text) => lab.importProject({ target: { files: [new File([text], 'lab.txt')] } });

function prepare(lab) {
  lab.DOMParser = TransferXml;
  lab.loadTemplate('empty');
  lab.addDevice('pc', null, { running: true });
  lab.addDevice('router', null, { running: true });
  lab.startSimulation();
  return pendingRedo(lab);
}

async function sample(lab, redo, step) {
  const meter = startMeter(lab), active = [...lab.state.nodes], before = JSON.stringify(active);
  const running = lab.state.running, rows = [], totals = {};
  for (let i = 1; i <= points.at(-1); i++) {
    const checks = await step();
    lab.clock.tick(700);
    for (const [key, ok] of Object.entries(checks)) totals[key] = (totals[key] ?? 0) + Number(ok);
    if (points.includes(i)) rows.push({ ...meter(), ...totals,
      kept: !!redo && lab.state.redoHistory[0] === redo && lab.state.running === running &&
        active.every((node, j) => node === lab.state.nodes[j]) && JSON.stringify(lab.state.nodes) === before });
  }
  const pass = rows.every((row, i) => row.kept && Object.keys(totals).every(key => row[key] === points[i]) &&
    Object.entries(quiet).every(([key, value]) => row[key] === null || row[key] === value));
  return { verdict: pass ? 'PASS' : 'FAIL', rows };
}

const declaration = 'device,A,router,120,220,10.0.0.1/24';
const declared = n => n?.type === 'router' && n.x === 120 && n.y === 220 && n.ip === '10.0.0.1/24';
const pair = result => result.nodes.length === 2 && result.links.length === 1 &&
  result.links[0].source === 'PC1' && result.links[0].target === 'SW';

function textCases(lab, kind) {
  const redo = prepare(lab);
  const read = text => parse(lab, text);
  if (!pair(read('PC1 --> SW'))) return blocked('单条文本连线前置失败');
  if (kind === 'declaration' && !declared(read(declaration).nodes[0])) return blocked('CSV 声明未保留类型、地址或坐标');
  return sample(lab, redo, () => {
    if (kind === 'declaration') {
      const node = raw => read(raw).nodes.find(n => n.id === 'A');
      return {
        before: declared(node(declaration + '\nA --> PC1')),
        after: declared(node('PC1 --> A\n' + declaration)),
        csv: declared(node(declaration + '\nlink,PC1,A')),
        explicit: node('A[switch] --> PC1\nPC2 --> A').type === 'switch',
        laterType: node('PC1 --> A\nA(router) --> PC2').type === 'router'
      };
    }
    if (kind === 'chain') {
      const chain = raw => {
        const { nodes, links } = read(raw);
        return nodes.length === 3 && links.length === 2 && links[0].source === 'PC1' && links[0].target === 'SW' &&
          links[1].source === 'SW' && links[1].target === 'PC2';
      };
      return { directed: chain('PC1 --> SW --> PC2'), mixed: chain('PC1 --- SW <-> PC2'),
        dot: chain('PC1 -> SW -> PC2;'), separate: chain('PC1 -- SW\nSW -- PC2') };
    }
    if (kind === 'invalid') {
      const rejected = raw => {
        try { read(raw); } catch (error) { return /ID|端点/.test(error.message); }
        return false;
      };
      return { missingId: rejected('node,,router'), truncated: rejected('edge,PC1'),
        missingLeft: rejected('connection,,PC1'), missingRight: rejected('link,PC1,'),
        bare: rejected('PC1 -->'), middle: rejected('PC1 --> --> SW'), valid: pair(read('link,PC1,SW')) };
    }
    if (kind === 'braces') {
      const typed = (text, id, type) => {
        const { nodes, links } = read(text);
        return nodes.length === 2 && nodes[0].id === id && nodes[0].type === type && nodes[1].id === 'PC1' &&
          links.length === 1 && links[0].source === id && links[0].target === 'PC1';
      };
      return {
        single: read('graph{router}').nodes[0].id === 'graph',
        singleSpaced: read('graph {switch}').nodes[0].id === 'graph',
        graph: typed('graph{router} --> PC1', 'graph', 'router'),
        spaced: typed('graph {switch} --> PC1', 'graph', 'switch'),
        directed: typed('digraph{router} --> PC1', 'digraph', 'router'),
        both: typed('graph{router} --> PC1{pc}', 'graph', 'router'),
        bracket: typed('graph[router] --> PC1', 'graph', 'router')
      };
    }
    return {
      mermaid: pair(read('graph LR\nPC1 --> SW')), flowchart: pair(read('flowchart TD;\nPC1 --> SW;')),
      dot: pair(read('digraph G {\n PC1 -> SW;\n}')), undirected: pair(read('graph G { PC1 -- SW; }')),
      regular: read('graph[switch] --> PC1').nodes[0].id === 'graph'
    };
  });
}

async function rejectBeforeSwitch(lab) {
  if (typeof lab.requestProjectSwitch !== 'function') {
    return { verdict: 'N/A', reason: '尚无工程替换对话框，解析拒绝另测', rows: null };
  }
  const redo = prepare(lab);
  let prompts = 0;
  lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
  return sample(lab, redo, async () => {
    await importText(lab, 'node,A,pc\nlink,A,');
    return { beforeDialog: prompts === 0, rejected: /端点/.test(lab.document.lastToast) };
  });
}

export const project = topology.replace('</devices>', '<dev id="r" model="AR2220" name="R1"/></devices><lines><line srcDeviceID="pc" destDeviceID="r"><interfacePair srcPort="Ethernet0/0/1" tarPort="GE0/0/0"/></line></lines>');

export async function projectEntries(lab, packed, root = 'Lab/') {
  const vrp = async (name, number) => {
    const content = config(name, number).replace('10.0.0.', '192.0.2.');
    if (!packed) return content;
    return new Uint8Array(await lab.createStoredZip([{ name: 'vrpcfg.cfg', content }]).arrayBuffer());
  };
  const cfg = packed ? 'vrpcfg.zip' : 'vrpcfg.cfg';
  const topo = { name: root + 'test.topo', content: project };
  const real = [{ name: root + 'pc/PC.xml', content: pcXml('192.0.2.1') },
    { name: root + 'r/' + cfg, content: await vrp('Active', 1) }];
  const backups = [{ name: root + 'backup/pc/PC.xml', content: pcXml('192.0.2.8') },
    { name: root + 'backup/r/' + cfg, content: await vrp('Stale', 8) },
    { name: 'Other/r/' + cfg, content: await vrp('Other', 9) }];
  return { topo, real, backups };
}

async function directory(lab, packed) {
  const redo = prepare(lab);
  const [pc, router] = lab.state.nodes;
  const ids = new Map([['pc', pc.id], ['r', router.id]]);
  const { topo, real, backups } = await projectEntries(lab, packed);
  const extract = entries => lab.readZipEntries(lab.createStoredZip(entries));
  const current = () => pc.dns === '192.0.2.1' && router.interfaces[0].ip === '192.0.2.1';
  const target = [topo, ...real];
  const folder = await lab.applyEnsPDeviceConfigs(folderFiles(target), ids);
  if (!current() || folder.pc !== 1 || folder.vrp !== 1) return blocked('正本文件夹应用前置失败');
  const archive = await lab.applyEnsPZipConfigs(await extract(target), ids);
  if (!current() || archive.pc !== 1 || archive.vrp !== 1) return blocked('正本归档应用前置失败');
  const archives = await extract([topo, ...backups]), files = folderFiles([topo, ...backups]);
  const skipped = count => count.pc === 0 && count.vrp === 0;
  return sample(lab, redo, async () => {
    const fromFolder = skipped(await lab.applyEnsPDeviceConfigs(files, ids));
    const fromZip = skipped(await lab.applyEnsPZipConfigs(archives, ids));
    return { fromFolder, fromZip, current: current() };
  });
}

export const probes = {
  '74-1': lab => textCases(lab, 'declaration'),
  '74-2': lab => textCases(lab, 'chain'),
  '74-3': lab => textCases(lab, 'invalid'),
  '74-3:commit': rejectBeforeSwitch,
  '74-4': lab => textCases(lab, 'header'),
  '74-4:braces': lab => textCases(lab, 'braces'),
  '75-1': lab => directory(lab, false),
  '75-1:packed': lab => directory(lab, true)
};
