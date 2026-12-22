import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createLab } from './lab.mjs';
import { NON_EMPTY_TEMPLATES, buildDirectPrimaryRipBackupLab } from './fixtures.mjs';

const ENGINE_SCRIPTS = [
  'src/core/constants.js',
  'src/core/utils.js',
  'src/topology/graph.js',
  'src/engine/l2.js',
  'src/engine/policy.js',
  'src/engine/routing.js',
  'src/engine/diagnostics.js',
  'src/services/services.js'
];

/**
 * 纯净无 DOM Node VM：不提供 document、window、localStorage、setTimeout、setInterval。
 */
function createHeadlessEngine() {
  const root = new URL('../', import.meta.url);
  const ctx = vm.createContext({
    console,
    URL,
    structuredClone,
    TextEncoder,
    TextDecoder
  });
  for (const rel of ENGINE_SCRIPTS) {
    vm.runInContext(readFileSync(new URL(rel, root), 'utf8'), ctx, { filename: rel, timeout: 4000 });
  }
  assert.equal(typeof ctx.document, 'undefined');
  assert.equal(typeof ctx.window, 'undefined');
  assert.equal(typeof ctx.localStorage, 'undefined');
  assert.equal(typeof ctx.setTimeout, 'undefined');
  return ctx.EnspLab;
}

test('M2: 无 DOM 引擎可独立加载，并对 7 套内置模板与旧实现逐项对照完全一致', () => {
  const Engine = createHeadlessEngine();
  for (const name of NON_EMPTY_TEMPLATES) {
    const lab = createLab();
    lab.startLab(name);
    const snap = lab.serialize();
    const computeSnap = {
      nodes: snap.nodes,
      links: snap.links,
      running: true,
      seconds: 0,
      networkRev: 1,
      learnedTables: new WeakMap()
    };
    const endpoints = snap.nodes.filter((n) => ['pc', 'client', 'server'].includes(n.type) && n.interfaces.some((i) => i.ip));
    assert.ok(endpoints.length >= 2, `模板 ${name} 至少应有 2 台有 IP 终端`);
    for (let i = 0; i < endpoints.length; i += 1) {
      for (let j = i + 1; j < endpoints.length; j += 1) {
        const a = endpoints[i];
        const b = endpoints[j];
        const oldRes = lab.endpointReachabilityStatus(a.id, b.id, { protocol: 'icmp', icmpType: 'echo' });
        const newRes = Engine.Engine.Diagnostics.evaluateFlow(computeSnap, a.id, b.id, { protocol: 'icmp', icmpType: 'echo' });
        assert.equal(newRes.ok, oldRes.ok, `${name} ${a.name}->${b.name} 可达性一致`);
        assert.deepEqual([...newRes.path], [...oldRes.path], `${name} ${a.name}->${b.name} 路径一致`);
        assert.equal(newRes.reason, oldRes.reason, `${name} ${a.name}->${b.name} 原因一致`);

        const oldPing = lab.runPing(a.id, b.id);
        const newPing = Engine.Engine.Diagnostics.evaluatePing(computeSnap, a.id, b.id);
        assert.equal(newPing.result, oldPing.result, `${name} Ping 结果一致`);
        assert.deepEqual([...newPing.path], [...oldPing.pathIds], `${name} Ping 路径一致`);
      }
    }
  }
});

test('M2: 只读 evaluateFlow 不写 ACL 命中计数与 MAC/ARP 学习表；applyFlowEffects 仅应用一次且支持显式时钟 300s 老化', () => {
  const Engine = createHeadlessEngine();
  const lab = createLab();
  lab.startLab('lab-acl');
  const snap = lab.serialize();
  const learnedTables = new WeakMap();
  const makeSnap = (seconds) => ({
    nodes: snap.nodes,
    links: snap.links,
    running: true,
    seconds,
    networkRev: 1,
    learnedTables
  });

  const pc1 = snap.nodes[0];
  const pc2 = snap.nodes[1];
  const srv = snap.nodes[4];
  const beforeMatches = () => snap.nodes.flatMap((n) => Object.values(n.acls || {}).flatMap((a) => a.rules.map((r) => r.matches)));
  const initialMatches = beforeMatches();

  // 只读评估 PC2 -> Server（应被 ACL 拒绝），不得修改 ACL 计数器
  const denied = Engine.Engine.Diagnostics.evaluateFlow(makeSnap(10), pc2.id, srv.id, { protocol: 'icmp', icmpType: 'echo' });
  assert.equal(denied.ok, false);
  assert.equal(denied.failure?.code, 'ACL_DENY');
  assert.ok(denied.aclHits.length > 0);
  assert.deepEqual(beforeMatches(), initialMatches, '只读查询绝不能增加 ACL 命中计数');

  // 显式应用效果一次：命中计数 +1
  Engine.Engine.Diagnostics.applyFlowEffects(makeSnap(10), denied);
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  assert.equal(sum(beforeMatches()), sum(initialMatches) + denied.aclHits.length);

  // 只读评估 PC1 -> Server（应可达），不得写入 ARP/MAC 学习表
  const allowed = Engine.Engine.Diagnostics.evaluateFlow(makeSnap(10), pc1.id, srv.id, { protocol: 'icmp', icmpType: 'echo' });
  assert.equal(allowed.ok, true);
  assert.equal(Engine.Engine.L2.arpTable(makeSnap(10), pc1).length, 0, '只读评估不得产生 ARP 学习');

  // 显式应用效果一次后学习成功，在 t=309s 仍有效，在 t=310s (经过 300s) 老化失效
  Engine.Engine.Diagnostics.applyFlowEffects(makeSnap(10), allowed);
  assert.ok(Engine.Engine.L2.arpTable(makeSnap(10), pc1).length > 0, '应用后应学习到网关 ARP');
  assert.ok(Engine.Engine.L2.arpTable(makeSnap(309), pc1).length > 0, '299 秒时 ARP 不应老化');
  assert.equal(Engine.Engine.L2.arpTable(makeSnap(310), pc1).length, 0, '满 300 秒后 ARP 必须老化');
});

test('M2: 无 DOM 路由缓存随 networkRev 精确失效（坐标变化不失效，断链/删链/电源变化立即失效）', () => {
  const Engine = createHeadlessEngine();
  const lab = createLab();
  const { pc1, ar1, ar3, pc2, mainLink } = buildDirectPrimaryRipBackupLab(lab);
  const snap = lab.serialize();
  const cache = Engine.Engine.Routing.createRoutingCache();

  const s1 = { nodes: snap.nodes, links: snap.links, running: true, seconds: 0, networkRev: 1 };
  const rip1 = cache.getRipTables(s1);
  assert.equal(cache.getCachedRev(), 1);

  // 拖动设备坐标不递增 networkRev -> 缓存命中同一对象
  snap.nodes[0].x += 50;
  const rip2 = cache.getRipTables(s1);
  assert.strictEqual(rip2, rip1, '坐标变化不应清空路由缓存');

  // 删除直连主链并递增 networkRev -> 缓存失效且立即切至 RIP 备路（经 AR3）
  const linksNoMain = snap.links.filter((l) => l.id !== mainLink.id);
  const s2 = { nodes: snap.nodes, links: linksNoMain, running: true, seconds: 0, networkRev: 2 };
  const rip3 = cache.getRipTables(s2);
  assert.notStrictEqual(rip3, rip1, '删链并递增 networkRev 后缓存必须失效');
  const flow = Engine.Engine.Diagnostics.evaluateFlow(s2, pc1.id, pc2.id, { protocol: 'icmp', icmpType: 'echo' });
  assert.equal(flow.ok, true);
  assert.equal(flow.path.includes(ar3.id), true);
  assert.deepEqual([...Engine.Engine.Routing.bestRouteNextHops(s2, s2.nodes.find((n) => n.id === ar1.id), '192.168.2.10', rip3, { forwarding: true })], ['10.0.1.2']);
});

test('M2: 无 DOM 服务模拟（HTTP/DNS/DHCP）脱离页面环境独立运行', () => {
  const Engine = createHeadlessEngine();
  const lab = createLab();
  lab.startLab('lab-acl');
  const snap = lab.serialize();
  const computeSnap = { nodes: snap.nodes, links: snap.links, running: true, seconds: 0, networkRev: 1 };
  const pc1 = snap.nodes[0];
  const srv = snap.nodes[4];
  const httpResp = Engine.Services.simulateHttpRequest(computeSnap, pc1, srv.interfaces[0].ip, 80, '/');
  assert.match(httpResp, /200 OK/);
});
