import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

const STORAGE_KEY = 'ensp-web-lab-autosave-v2';

// 轻量严格 XML DOMParser（仅用于 Node 端真实回读导出的 .topo 与 PC.xml，严禁手动重建拓扑）
function unescapeXml(str) {
  return String(str || '').replace(/&(lt|gt|amp|quot|apos);/g, (_, k) => ({
    lt: '<', gt: '>', amp: '&', quot: '"', apos: "'"
  })[k]);
}

function createNodeXmlDomParser() {
  function makeElement(tagName, attrsObj = {}) {
    const el = {
      tagName,
      attributes: Object.entries(attrsObj).map(([name, value]) => ({ name, value })),
      children: [],
      _textParts: [],
      get textContent() {
        return this._textParts.join('') + this.children.map((c) => c.textContent).join('');
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(attrsObj, name) ? attrsObj[name] : null;
      },
      getElementsByTagName(tag) {
        const out = [];
        const walk = (node) => {
          for (const child of node.children) {
            if (tag === '*' || child.tagName === tag) out.push(child);
            walk(child);
          }
        };
        walk(this);
        return out;
      }
    };
    return el;
  }

  return class NodeXmlDomParser {
    parseFromString(raw) {
      const text = String(raw || '').trim();
      const rootDoc = makeElement('#document');
      const makeErrorDoc = () => {
        const errDoc = makeElement('#document');
        errDoc.children.push(makeElement('parsererror'));
        return errDoc;
      };
      if (!text.startsWith('<')) return makeErrorDoc();
      const body = text.replace(/^<\?xml[^>]*\?>\s*/i, '');
      const tokenRe = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"]*")*)\s*(\/?)>|([^<]+)/g;
      const stack = [rootDoc];
      let matchedLen = 0;
      let m;
      while ((m = tokenRe.exec(body)) !== null) {
        if (m.index !== matchedLen) return makeErrorDoc();
        matchedLen = tokenRe.lastIndex;
        if (m[5] !== undefined) {
          stack[stack.length - 1]._textParts.push(unescapeXml(m[5]));
          continue;
        }
        const [, closing, tag, attrStr, selfClose] = m;
        if (closing) {
          if (stack.length <= 1 || stack[stack.length - 1].tagName !== tag) return makeErrorDoc();
          stack.pop();
          continue;
        }
        const attrs = {};
        for (const am of attrStr.matchAll(/([A-Za-z_][\w:.-]*)="([^"]*)"/g)) {
          attrs[am[1]] = unescapeXml(am[2]);
        }
        const el = makeElement(tag, attrs);
        stack[stack.length - 1].children.push(el);
        if (!selfClose) stack.push(el);
      }
      if (matchedLen !== body.length || stack.length !== 1 || rootDoc.children.length !== 1) {
        return makeErrorDoc();
      }
      rootDoc.documentElement = rootDoc.children[0];
      return rootDoc;
    }
  };
}

// 真实导出为虚拟目录并打包成 File[] 供 importEnsPFolder 直接读取
async function exportToVirtualFiles(lab) {
  const files = [];
  function makeDir(name, prefix = '') {
    return {
      name,
      async *keys() {},
      async getDirectoryHandle(sub) { return makeDir(sub, `${prefix}${sub}/`); },
      async getFileHandle(fileName) {
        return {
          createWritable: async () => ({
            async write(blob) {
              const bytes = new Uint8Array(await blob.arrayBuffer());
              const f = new File([bytes], fileName);
              Object.defineProperty(f, 'webkitRelativePath', { value: `${prefix}${fileName}` });
              files.push({ path: `${prefix}${fileName}`, file: f, bytes });
            },
            close() {}
          })
        };
      }
    };
  }
  lab.window.showDirectoryPicker = async () => makeDir('export-root');
  await lab.exportEnsPFolder();
  return files;
}

function probeMatrix(lab, name) {
  let eps = lab.state.nodes.filter((n) => lab.isEndpointNode(n) && n.interfaces.some((p) => p.ip));
  if (name === 'datacenter') eps = [lab.state.nodes[0], ...eps];
  if (name === 'Serial31') eps = lab.state.nodes;
  const rows = [];
  for (const a of eps) {
    for (const b of eps) {
      if (a === b) continue;
      const p = lab.runPing(a.id, b.id);
      const t = lab.runTracert(a.id, b.id);
      rows.push([a.name, b.name, p.result, p.path, p.reason, t.result, t.hops.map((h) => h.ip)]);
    }
  }
  return JSON.parse(JSON.stringify(rows));
}

for (const cloud of [false, true]) {
  const tag = cloud ? 'CF副本' : '根目录';

  test(`D01 [${tag}]: 刷新恢复后按历史内容比对未保存状态（旧历史/缺历史均须确认，内容一致不误提示）`, async () => {
    // 1) 历史较旧（历史 0 台，自动保存 1 台）
    const s1 = createLab({ cloud });
    s1.loadTemplate('empty');
    s1.saveProject();
    const idA = s1.state.project.id;
    s1.addDevice('router', { x: 200, y: 200 }, { name: 'R_AfterSave' });
    s1.clock.tick(750);

    const reloaded = createLab({ cloud, initialStorage: Object.fromEntries(s1.rawStorage) });
    assert.equal(reloaded.state.project.id, idA);
    assert.equal(reloaded.state.nodes.length, 1);
    assert.equal(reloaded.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true, '刷新后自动存档比历史新，必须提示保存');

    // 取消 -> 保留 1 台并保持自动存档为 A
    let dialogCount = 0;
    reloaded.window.EnspEnhancements.showProjectSwitchDialog = async () => { dialogCount += 1; return 'cancel'; };
    await reloaded.document.getElementById('resetBtn').emit('click');
    reloaded.clock.tick(750);
    assert.equal(dialogCount, 1);
    assert.equal(reloaded.state.project.id, idA);
    assert.equal(JSON.parse(reloaded.localStorage.getItem(STORAGE_KEY)).project.id, idA);

    // 保存并继续 -> 历史 A 更新为 1 台，随后切换成功
    reloaded.window.EnspEnhancements.showProjectSwitchDialog = async () => 'save';
    await reloaded.document.getElementById('resetBtn').emit('click');
    assert.notEqual(reloaded.state.project.id, idA);
    assert.equal(reloaded.savedProjects().find((p) => p.id === idA).data.nodes.length, 1);

    // 2) 历史缺失（仅存在自动存档，从未手动保存）
    const s2 = createLab({ cloud });
    s2.loadTemplate('empty');
    s2.addDevice('switch', { x: 240, y: 240 }, { name: 'SW_AutoOnly' });
    s2.clock.tick(750);
    const reloadedNoHist = createLab({ cloud, initialStorage: Object.fromEntries(s2.rawStorage) });
    assert.equal(reloadedNoHist.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true, '缺历史记录的恢复项目不得视为未编辑模板');

    // 3) 历史内容与自动存档一致（即便运行态电源/ACL 计数不同）-> 不误提示
    const s3 = createLab({ cloud });
    s3.loadTemplate('lab-acl');
    s3.saveProject();
    s3.startSimulation();
    const pcBlock = s3.state.nodes.find((n) => n.name === 'PC_Block');
    const web = s3.state.nodes.find((n) => n.name === 'Web_Server');
    s3.runPing(pcBlock.id, web.id); // 触发 ACL matches +1
    s3.clock.tick(750);
    const reloadedSame = createLab({ cloud, initialStorage: Object.fromEntries(s3.rawStorage) });
    assert.equal(reloadedSame.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false, '内容相同仅运行态差异不应误提示');
  });

  test(`D02 [${tag}]: 统一物理接口与线缆规则（PC 以太网口用 Serial/Wireless/Console 均阻断，合法 Serial/Wireless 仍畅通）`, () => {
    for (const [cable, expectOk] of [['Copper', true], ['Serial', false], ['Wireless', false], ['Console', false]]) {
      const lab = createLab({ cloud });
      lab.loadTemplate('empty');
      const p1 = lab.addDevice('pc', null, { name: 'P1' });
      const p2 = lab.addDevice('pc', null, { name: 'P2' });
      Object.assign(p1.interfaces[0], { ip: '10.0.0.1', mask: '24' });
      Object.assign(p2.interfaces[0], { ip: '10.0.0.2', mask: '24' });
      const link = lab.addLink(p1.id, p2.id, { cable });
      lab.startSimulation();

      const graphDiag = lab.EnspLab.Graph.linkDiagnostic(link, lab.getNode);
      const engineDiag = lab.linkDiagnostic(link);
      const pingRes = lab.runPing(p1.id, p2.id);
      const traceRes = lab.runTracert(p1.id, p2.id);

      assert.equal(graphDiag.traffic, expectOk ? 'up' : 'blocked', `${cable} Graph 判定`);
      assert.equal(engineDiag.traffic, expectOk ? 'up' : 'blocked', `${cable} Engine 判定应与 Graph 一致`);
      assert.equal(pingRes.result, expectOk ? 'Success' : 'Failed', `${cable} Ping`);
      assert.equal(traceRes.result, expectOk ? 'Success' : 'Failed', `${cable} Tracert`);
      if (!expectOk) {
        // 旧项目不兼容连线在健康检查中可定位，不静默删除
        assert.equal(lab.state.links.length, 1);
        const health = lab.topologyHealthItems();
        assert.ok(health.some((h) => h.kind === 'link' && h.id === link.id));
      }
    }
  });

  test(`D03 & D05 [${tag}]: 全部 31 种设备目录物理端口映射无碰撞且严格可逆，eNSP 文件夹真实往返不改变型号与接口`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const catalog = lab.EnspLab.Constants.catalog;
    assert.equal(catalog.length, 31);

    for (const spec of catalog) {
      const d = lab.addDevice(spec.type, { x: 200, y: 200 }, { model: spec.model, name: spec.model });
      const phys = spec.ports.filter((name) => lab.isPhysicalPort({ name }));
      const idxSet = new Set();
      for (const portName of phys) {
        const idx = lab.EnspLab.IO.Ensp.enspPortIndex(d, portName);
        assert.ok(!idxSet.has(idx), `${spec.model} 端口索引碰撞: ${portName} -> ${idx}`);
        idxSet.add(idx);
        const back = lab.EnspLab.IO.Ensp.enspPortName(d, idx);
        assert.equal(back, portName, `${spec.model} 端口 ${portName} 不可逆还原为 ${back}`);
      }
    }

    const exportedFiles = await exportToVirtualFiles(lab);
    const reimport = createLab({ cloud });
    reimport.window.DOMParser = createNodeXmlDomParser();
    reimport.DOMParser = reimport.window.DOMParser;
    await reimport.importEnsPFolder({ target: { files: exportedFiles.map((x) => x.file) } });

    assert.equal(reimport.state.nodes.length, 31);
    for (let i = 0; i < catalog.length; i += 1) {
      const expected = catalog[i];
      const actual = reimport.state.nodes[i];
      assert.equal(actual.model, expected.model, `第 ${i} 个元件 model 不一致`);
      assert.equal(actual.type, expected.type, `${expected.model} 回读 type 应为 ${expected.type}，实际 ${actual.type}`);
      const expectedPhys = expected.ports.filter((p) => reimport.isPhysicalPort({ name: p }));
      const actualPhys = actual.interfaces.filter((p) => reimport.isPhysicalPort(p)).map((p) => p.name);
      assert.deepEqual([...actualPhys], [...expectedPhys], `${expected.model} 专属物理接口应完整恢复`);
    }
  });

  test(`D06 [${tag}]: 底部与弹窗 VRP 均严格拒绝多余参数与非法 DHCP 地址，且零修订/零历史/零写盘副作用`, () => {
    const badCommands = [
      { view: 'interface', cmd: 'shutdown nonsense' },
      { view: 'interface', cmd: 'undo shutdown extra' },
      { view: 'system', cmd: 'sysname two words' },
      { view: 'ip-pool', cmd: 'network abc' },
      { view: 'ip-pool', cmd: 'network 192.168.1.0' },
      { view: 'ip-pool', cmd: 'gateway-list 999.999.999.999' },
      { view: 'ip-pool', cmd: 'dns-list not-an-ip' },
      { view: 'user-interface', cmd: 'authentication-mode bogus' },
      { view: 'aaa', cmd: 'local-user admin unknown-field 123' }
    ];

    const lab = createLab({ cloud });
    const r = lab.startLab('lab-static').find((n) => n.type === 'router');
    lab.saveProject();
    lab.handleNodeClick(r.id);
    lab.runCommand('sys');
    lab.runCommand('ip pool POOL1');
    lab.runCommand('q');
    lab.runCommand('aaa');
    lab.runCommand('q');
    lab.runCommand('user-interface vty 0 4');
    lab.runCommand('q');

    const winOut = { textContent: '', scrollTop: 0, scrollHeight: 0 };
    const win = { querySelector: () => winOut };
    const popupSess = lab.EnspLab.CLI.createSession({ projectId: lab.state.project.id, nodeId: r.id, terminalId: 'pop' });

    for (const item of badCommands) {
      // 切到目标视图
      lab.runCommand('return');
      lab.runCommand('sys');
      lab.runVrpWindowCommand(win, r, popupSess, 'return');
      lab.runVrpWindowCommand(win, r, popupSess, 'sys');
      if (item.view === 'interface') {
        lab.runCommand('int g0/0/0');
        lab.runVrpWindowCommand(win, r, popupSess, 'int g0/0/0');
      } else if (item.view === 'ip-pool') {
        lab.runCommand('ip pool POOL1');
        lab.runVrpWindowCommand(win, r, popupSess, 'ip pool POOL1');
      } else if (item.view === 'user-interface') {
        lab.runCommand('user-interface vty 0 4');
        lab.runVrpWindowCommand(win, r, popupSess, 'user-interface vty 0 4');
      } else if (item.view === 'aaa') {
        lab.runCommand('aaa');
        lab.runVrpWindowCommand(win, r, popupSess, 'aaa');
      }

      lab.clock.flushTimeouts();
      lab.storageStats.reset();
      const cfgBefore = lab.buildConfig(r);
      const revBefore = lab.EnspLab.appStore.revisions.projectRev;
      const histBefore = lab.state.history.length;

      const resBottom = lab.runCommand(item.cmd);
      const resPopup = lab.runVrpWindowCommand(win, r, popupSess, item.cmd);
      lab.clock.tick(800);

      assert.equal(resBottom.ok, false, `底部应拒绝: ${item.cmd}`);
      assert.equal(resPopup.ok, false, `弹窗应拒绝: ${item.cmd}`);
      assert.equal(resBottom.mutated, false);
      assert.equal(resPopup.mutated, false);
      assert.equal(lab.buildConfig(r), cfgBefore, `${item.cmd} 失败后配置不得改变`);
      assert.equal(lab.EnspLab.appStore.revisions.projectRev, revBefore);
      assert.equal(lab.state.history.length, histBefore);
      assert.equal(lab.storageStats.sets, 0);
    }

    assert.equal(r.interfaces[0].status, 'up');
    const pool = r.dhcpPools.find((p) => p.name === 'POOL1');
    assert.equal(pool.network, '');
    assert.equal(pool.gateway, '');
    assert.equal(pool.dns, '');
  });

  test(`D04, D07, D08, D09, D10 [${tag}]: 全部 8 套内置模板 + Serial/31 + Console + 双网卡 Laptop 真实 eNSP 导出回读全通过`, async () => {
    const scenarios = [
      'campus', 'datacenter', 'wlan', 'lab-ospf', 'lab-acl', 'lab-trunk-stick', 'lab-static', 'empty',
      'Serial31', 'Console', 'DualNicLaptop'
    ];

    for (const name of scenarios) {
      const lab = createLab({ cloud });
      if (['Serial31', 'Console', 'DualNicLaptop'].includes(name)) {
        lab.loadTemplate('empty');
        if (name === 'Serial31') {
          const r1 = lab.addDevice('router', { x: 120, y: 200 }, { name: 'R1' });
          const r2 = lab.addDevice('router', { x: 420, y: 200 }, { name: 'R2' });
          Object.assign(lab.findInterfaceByName(r1, 'Serial0/0/0'), { ip: '10.0.0.0', mask: '31' });
          Object.assign(lab.findInterfaceByName(r2, 'Serial0/0/0'), { ip: '10.0.0.1', mask: '31' });
          lab.addLink(r1.id, r2.id, { aPort: 'Serial0/0/0', bPort: 'Serial0/0/0', cable: 'Serial' });
        } else if (name === 'Console') {
          const p1 = lab.addDevice('pc', { x: 120, y: 200 }, { name: 'P1' });
          const p2 = lab.addDevice('pc', { x: 420, y: 200 }, { name: 'P2' });
          Object.assign(p1.interfaces[0], { ip: '10.0.0.1', mask: '24' });
          Object.assign(p2.interfaces[0], { ip: '10.0.0.2', mask: '24' });
          lab.addLink(p1.id, p2.id, { cable: 'Console' });
        } else {
          const nb = lab.addDevice('pc', { x: 120, y: 200 }, { model: 'Laptop', name: 'NB1' });
          Object.assign(lab.findInterfaceByName(nb, 'Ethernet0/0/1'), { ip: '192.168.1.11', mask: '24' });
          Object.assign(lab.findInterfaceByName(nb, 'WLAN0'), { ip: '192.168.50.11', mask: '24' });
        }
      } else {
        lab.loadTemplate(name);
      }

      lab.clearSelection();
      lab.startSimulation();
      const origNodes = lab.state.nodes.length;
      const origLinks = lab.state.links.length;
      const origMatrix = probeMatrix(lab, name);
      const origSrv = lab.state.nodes.find((n) => n.type === 'server' && n.interfaces[0]?.ip);
      const origClient = origSrv ? lab.state.nodes.find((n) => lab.isEndpointNode(n) && n !== origSrv && n.interfaces.some((p) => p.ip)) : null;
      const origHttp = origSrv && origClient ? lab.simulateHttpRequest(origClient, origSrv.interfaces[0].ip, 80, '/') : null;

      // 真实调用 exportEnsPFolder 产出虚拟文件
      const files = await exportToVirtualFiles(lab);
      const topoEntry = files.find((f) => f.path.endsWith('.topo'));
      assert.ok(topoEntry, `${name} 应生成 .topo`);
      const topoText = new TextDecoder('utf-8', { fatal: true }).decode(topoEntry.bytes);
      assert.match(topoText, /^<\?xml version="1\.0" encoding="UTF-8"\?>/, `${name} .topo 必须声明 UTF-8 编码`);

      if (name === 'lab-trunk-stick') {
        // D08: AR_Stick 物理槽位为 3 GE + 1 Serial（sztype="Serial"），不包含 2 个子接口
        assert.match(topoText, /sztype="Ethernet" interfacename="GE" count="3"/);
        assert.match(topoText, /sztype="Serial" interfacename="Serial" count="1"/);
      }

      // 真实调用 importEnsPFolder 回读到全新实例（绝不手动重建任何设备或链路）
      const imported = createLab({ cloud });
      imported.window.DOMParser = createNodeXmlDomParser();
      imported.DOMParser = imported.window.DOMParser;
      const idBefore = imported.state.project.id;
      await imported.importEnsPFolder({ target: { files: files.map((x) => x.file) } });
      assert.notEqual(imported.state.project.id, idBefore, `${name} 工程文件夹必须成功回读: ${imported.document.lastToast}`);
      assert.equal(imported.state.nodes.length, origNodes, `${name} 节点数应一致`);
      assert.equal(imported.state.links.length, origLinks, `${name} 链路数应一致`);

      // 核对每条链路端口与线缆
      for (let i = 0; i < origLinks; i += 1) {
        assert.equal(imported.state.links[i].aPort, lab.state.links[i].aPort, `${name} links[${i}].aPort`);
        assert.equal(imported.state.links[i].bPort, lab.state.links[i].bPort, `${name} links[${i}].bPort`);
        if (['Serial', 'Wireless', 'Console'].includes(lab.state.links[i].cable)) {
          assert.equal(imported.state.links[i].cable, lab.state.links[i].cable, `${name} links[${i}].cable`);
        }
      }

      if (name === 'DualNicLaptop') {
        const nb2 = imported.state.nodes[0];
        assert.equal(nb2.model, 'Laptop');
        assert.equal(imported.findInterfaceByName(nb2, 'Ethernet0/0/1').ip, '192.168.1.11');
        assert.equal(imported.findInterfaceByName(nb2, 'WLAN0').ip, '192.168.50.11');
      }

      imported.clearSelection();
      imported.startSimulation();
      const afterMatrix = probeMatrix(imported, name);
      assert.deepEqual(afterMatrix, origMatrix, `${name} 回读后双向 Ping / Tracert / ACL 拒绝原因必须严格一致`);

      if (origHttp !== null) {
        const srv2 = imported.state.nodes.find((n) => n.name === origSrv.name);
        const cli2 = imported.state.nodes.find((n) => n.name === origClient.name);
        const afterHttp = imported.simulateHttpRequest(cli2, srv2.interfaces[0].ip, 80, '/');
        assert.equal(afterHttp, origHttp, `${name} 回读后 Server HTTP 服务应严格一致`);
      }
    }

    // D09 反例：非 <topo> 坏 XML 仍被严格拒绝，不会误判为空工程
    const badXmlLab = createLab({ cloud });
    badXmlLab.window.DOMParser = createNodeXmlDomParser();
    badXmlLab.DOMParser = badXmlLab.window.DOMParser;
    assert.throws(
      () => badXmlLab.parseImportedTopology('<foo><bar/></foo>', 'junk.xml'),
      /XML 中未找到可识别设备/
    );
  });
}

test('D11: 协议能力边界元数据、界面徽标提示与 CLI Help 明确区分已验证业务转发、简化模拟与仅配置/展示', () => {
  const lab = createLab();
  const caps = lab.EnspLab.Constants.PROTOCOL_CAPABILITIES;
  for (const p of ['VLAN', 'Static', 'OSPF', 'RIP', 'ACL', 'ICMP', 'DHCP', 'DNS', 'HTTP', 'FTP']) {
    assert.equal(caps[p]?.level, '已验证业务转发', `${p} 应标为已验证业务转发`);
  }
  assert.equal(caps.WLAN?.level, '简化模拟');
  for (const p of ['NAT', 'STP', 'VRRP', 'BGP', 'ISIS', 'IPSec', 'Security-Zone']) {
    assert.equal(caps[p]?.level, '仅配置或展示', `${p} 应标为仅配置或展示`);
  }
  lab.loadTemplate('campus');
  const badgesHtml = lab.document.getElementById('protocolBadges').innerHTML;
  assert.match(badgesHtml, /data-cap-level="已验证业务转发"/);
  assert.match(badgesHtml, /data-cap-level="仅配置或展示"/);
  assert.match(badgesHtml, /NAT（仅配置或展示）/);
  const helpText = lab.runCommand('help').outputs.map((o) => o.text).join('\n');
  assert.match(helpText, /\[已验证业务转发\]/);
  assert.match(helpText, /\[仅配置或展示\]/);
});
