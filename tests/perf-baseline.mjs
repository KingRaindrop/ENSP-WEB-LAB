// B0.1 & B0.4 基线快照、资源同步核对与离线性能/渲染/写盘计数基准脚本。
// 运行：node tests/perf-baseline.mjs [--check-sync]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createLab } from './lab.mjs';

const SHARED_FILES = [
  'app.js',
  'app-improvements.js',
  'command-autocomplete.js',
  'styles.css',
  'styles-improvements.css',
  'sample-topology.txt'
];

function sha256(fileUrl) {
  return createHash('sha256').update(readFileSync(fileUrl)).digest('hex');
}

function extractScripts(htmlPath) {
  const html = readFileSync(htmlPath, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  return Array.from(html.matchAll(/<script src="\.\/(.*?)"/g), (m) => m[1]);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(3));
}

function measure(fn, { warmup = 5, runs = 30 } = {}) {
  for (let i = 0; i < warmup; i += 1) fn();
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return { medianMs: percentile(samples, 50), p95Ms: percentile(samples, 95) };
}

function buildSyntheticTopology(lab, nodeCount) {
  lab.loadTemplate('empty');
  const nodes = [];
  for (let i = 0; i < nodeCount; i += 1) {
    const type = i % 5 === 0 ? 'router' : i % 5 === 1 ? 'switch' : 'pc';
    const n = lab.addDevice(type, { x: 80 + (i % 10) * 140, y: 80 + Math.floor(i / 10) * 120 }, { running: true });
    if (n.interfaces[0]) Object.assign(n.interfaces[0], { ip: `10.${Math.floor(i / 250)}.${(i % 250) + 1}.1`, mask: '24' });
    nodes.push(n);
  }
  for (let i = 1; i < nodes.length; i += 1) {
    const parent = nodes[Math.floor((i - 1) / 3)];
    lab.addLink(parent.id, nodes[i].id);
  }
  return nodes;
}

const rootDir = new URL('../', import.meta.url);
const cfDir = new URL('../cf_ver/public/', import.meta.url);

const syncResults = SHARED_FILES.map((file) => {
  const hRoot = sha256(new URL(file, rootDir));
  const hCf = sha256(new URL(file, cfDir));
  return { file, identical: hRoot === hCf, hash: hRoot.slice(0, 12) };
});

const rootScripts = extractScripts(new URL('index.html', rootDir));
const cfScripts = extractScripts(new URL('index.html', cfDir));
const scriptsMatch = JSON.stringify(rootScripts) === JSON.stringify(cfScripts);

if (process.argv.includes('--check-sync')) {
  const drifted = syncResults.filter((r) => !r.identical);
  console.log(JSON.stringify({ node: process.version, scriptsMatch, rootScripts, syncResults }, null, 2));
  if (drifted.length || !scriptsMatch) process.exit(1);
  process.exit(0);
}

const summary = {
  node: process.version,
  scriptsMatch,
  rootScripts,
  sharedSynced: syncResults.every((r) => r.identical),
  benchmarks: {}
};

for (const name of ['campus', 'datacenter']) {
  const lab = createLab();
  lab.clock.flushTimeouts();
  lab.storageStats.reset();
  const beforeHist = lab.state.history.length;
  const t0 = performance.now();
  lab.loadTemplate(name);
  const loadMs = Number((performance.now() - t0).toFixed(3));
  const histDelta = lab.state.history.length - beforeHist;
  lab.startSimulation();
  lab.clock.flushTimeouts();
  lab.storageStats.reset();
  const firstId = lab.state.nodes[0].id;
  const selectStat = measure(() => {
    lab.handleNodeClick(firstId);
    lab.clock.tick(700);
  });
  const selectWrites = lab.storageStats.sets;
  const selectHist = lab.state.history.length;
  summary.benchmarks[name] = {
    nodes: lab.state.nodes.length,
    links: lab.state.links.length,
    templateLoadMs: loadMs,
    templateHistoryDelta: histDelta,
    selectTiming: selectStat,
    selectStorageWrites: selectWrites,
    historyTotalAfterSelect: selectHist
  };
}

for (const count of [50, 100]) {
  const lab = createLab();
  const nodes = buildSyntheticTopology(lab, count);
  lab.clock.flushTimeouts();
  lab.storageStats.reset();
  const snap = JSON.stringify(lab.serialize());
  const selectStat = measure(() => {
    lab.handleNodeClick(nodes[0].id);
    lab.handleNodeClick(nodes[Math.min(1, nodes.length - 1)].id);
  }, { warmup: 5, runs: 30 });
  const serializeStat = measure(() => JSON.stringify(lab.serialize()), { warmup: 3, runs: 15 });
  summary.benchmarks[`synthetic_${count}`] = {
    nodes: lab.state.nodes.length,
    links: lab.state.links.length,
    snapshotBytes: snap.length,
    selectPairTiming: selectStat,
    serializeTiming: serializeStat,
    storageWritesDuringSelect: lab.storageStats.sets
  };
}

{
  const lab = createLab();
  lab.loadTemplate('empty');
  const router = lab.addDevice('router');
  const t0 = performance.now();
  for (let i = 1; i <= 80; i += 1) {
    router.name = `AR_Step_${i}`;
    lab.commitProjectEdit({ network: false });
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(3));
  const historyBytes = lab.state.history.reduce((s, item) => s + String(item).length, 0);
  summary.benchmarks.edit80 = {
    elapsedMs,
    historyLength: lab.state.history.length,
    historyBytes
  };
}

console.log(JSON.stringify(summary, null, 2));
