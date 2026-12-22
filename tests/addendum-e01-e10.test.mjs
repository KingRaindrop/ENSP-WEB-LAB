import test from 'node:test';
import assert from 'node:assert/strict';
import { createLab } from './lab.mjs';

function unescapeXml(str) {
  return String(str || '').replace(/&(lt|gt|amp|quot|apos);/g, (_, k) => ({
    lt: '<', gt: '>', amp: '&', quot: '"', apos: "'"
  })[k]);
}

function createStrictDomParser() {
  function makeElement(tagName, attrsObj = {}) {
    return {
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
  }
  return class StrictDomParser {
    parseFromString(raw) {
      const text = String(raw || '').trim();
      const rootDoc = makeElement('#document');
      const fail = () => { const e = makeElement('#document'); e.children.push(makeElement('parsererror')); return e; };
      if (!text.startsWith('<')) return fail();
      const body = text.replace(/^<\?xml[^>]*\?>\s*/i, '');
      const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*="[^"]*")*)\s*(\/?)>|([^<]+)/g;
      const stack = [rootDoc];
      let matched = 0;
      let m;
      while ((m = re.exec(body)) !== null) {
        if (m.index !== matched) return fail();
        matched = re.lastIndex;
        if (m[5] !== undefined) { stack[stack.length - 1]._textParts.push(unescapeXml(m[5])); continue; }
        const [, close, tag, attrStr, selfClose] = m;
        if (close) {
          if (stack.length <= 1 || stack[stack.length - 1].tagName !== tag) return fail();
          stack.pop();
          continue;
        }
        const attrs = {};
        for (const am of attrStr.matchAll(/([A-Za-z_][\w:.-]*)="([^"]*)"/g)) attrs[am[1]] = unescapeXml(am[2]);
        const el = makeElement(tag, attrs);
        stack[stack.length - 1].children.push(el);
        if (!selfClose) stack.push(el);
      }
      if (matched !== body.length || stack.length !== 1 || rootDoc.children.length !== 1) return fail();
      rootDoc.documentElement = rootDoc.children[0];
      return rootDoc;
    }
  };
}

async function exportVirtual(lab, options = {}) {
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
  await lab.exportEnsPFolder(options);
  return files;
}

for (const cloud of [false, true]) {
  const tag = cloud ? 'CF副本' : '根目录';

  test(`E01 [${tag}]: 兼容旧版 v1.1.2 风格 .topo（无 srcPort/indexScheme），S5700/S7700 端口不错位且业务保持互通`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('lab-trunk-stick');
    lab.clearSelection();
    lab.startSimulation();
    const files = await exportVirtual(lab);
    // 剥离新版属性（srcPort/tarPort/indexScheme），把 srcIndex/tarIndex 改为旧版末位数字（S5700 的 GE0/0/1->1, 2->2, 3->3）
    const origLinks = lab.state.links.map((l) => [lab.getNode(l.a).name, l.aPort, lab.getNode(l.b).name, l.bPort]);
    const legacyFiles = files.map((item) => {
      if (!item.path.endsWith('.topo')) return item.file;
      const xml = new TextDecoder().decode(item.bytes);
      const legacyXml = xml.replace(/<interfacePair\b[^>]*>/g, (tagStr) => {
        const sp = tagStr.match(/srcPort="([^"]*)"/)?.[1] || '';
        const tp = tagStr.match(/tarPort="([^"]*)"/)?.[1] || '';
        const sNum = sp.startsWith('Ethernet') ? '0' : (sp.match(/(\d+)$/)?.[1] || '0');
        const tNum = tp.startsWith('Ethernet') ? '0' : (tp.match(/(\d+)$/)?.[1] || '0');
        return tagStr
          .replace(/\s+indexScheme="[^"]*"/g, '')
          .replace(/\s+srcPort="[^"]*"/g, '')
          .replace(/\s+tarPort="[^"]*"/g, '')
          .replace(/srcIndex="[^"]*"/, `srcIndex="${sNum}"`)
          .replace(/tarIndex="[^"]*"/, `tarIndex="${tNum}"`);
      });
      const f = new File([legacyXml], item.file.name);
      Object.defineProperty(f, 'webkitRelativePath', { value: item.path });
      return f;
    });

    const imported = createLab({ cloud });
    imported.window.DOMParser = createStrictDomParser();
    imported.DOMParser = imported.window.DOMParser;
    await imported.importEnsPFolder({ target: { files: legacyFiles } });
    imported.clearSelection();
    imported.startSimulation();

    const gotLinks = imported.state.links.map((l) => [imported.getNode(l.a).name, l.aPort, imported.getNode(l.b).name, l.bPort]);
    assert.deepEqual(JSON.parse(JSON.stringify(gotLinks)), JSON.parse(JSON.stringify(origLinks)), '旧版 v1.1.2 .topo 导入不得产生 S5700 端口 +1 错位');
    const [pc10, pc20] = imported.state.nodes;
    assert.equal(imported.runPing(pc10.id, pc20.id).result, 'Success');
  });

  test(`E02, E06 & E09 [${tag}]: 双网卡首口留空 Server + 自定义 HTTP/FTP 文件 + DNS 往返无损、不重复 IP 且支持密码脱敏与提示`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const cl = lab.addDevice('client', { x: 120, y: 200 }, { name: 'Client1' });
    const sv = lab.addDevice('server', { x: 420, y: 200 }, { name: 'Srv1' });
    Object.assign(cl.interfaces[0], { ip: '10.1.0.1', mask: '24' });
    cl.dns = '10.1.0.2';
    // 首网卡留空，仅配置第二网卡
    sv.interfaces[0].ip = '';
    sv.interfaces[0].mask = '';
    Object.assign(sv.interfaces[1], { ip: '10.1.0.2', mask: '24' });
    const svc = lab.ensureServerServices(sv);
    const sampleFile = { name: 'note.txt', path: 'note.txt', content: 'WEB_TEST_42', type: 'text/plain', size: 11 };
    Object.assign(svc.http, { enabled: true, port: 8080, folderName: 'site', files: [sampleFile] });
    Object.assign(svc.ftp, { enabled: true, port: 2121, folderName: 'pub', password: 'Synthetic-Test-Only-42', files: [sampleFile] });
    Object.assign(svc.dns, { enabled: true, records: { 'sim.test': '10.1.0.2' } });
    lab.addLink(cl.id, sv.id, { bPort: sv.interfaces[1].name });
    lab.clearSelection();
    lab.startSimulation();

    // 1) 标准导出：保留全部文件、首口仍为空、第二口为 10.1.0.2，且导出提示包含明文密码与扩展字段告警
    const files = await exportVirtual(lab);
    assert.match(lab.document.lastToast, /明文 FTP 密码/);
    assert.match(lab.document.lastToast, /Server 服务配置/);

    const imported = createLab({ cloud });
    imported.window.DOMParser = createStrictDomParser();
    imported.DOMParser = imported.window.DOMParser;
    await imported.importEnsPFolder({ target: { files: files.map((x) => x.file) } });
    imported.clearSelection();
    imported.startSimulation();

    const [cl2, sv2] = imported.state.nodes;
    assert.equal(sv2.interfaces[0].ip, '', '首网卡不得被第二网卡 IP 污染');
    assert.equal(sv2.interfaces[1].ip, '10.1.0.2');
    assert.equal(sv2.services.http.files.length, 1);
    assert.equal(sv2.services.ftp.files.length, 1);
    assert.equal(sv2.services.ftp.port, 2121);
    assert.equal(imported.resolveDnsName('sim.test', cl2), '10.1.0.2');
    const resp = imported.simulateHttpRequest(cl2, '10.1.0.2', 8080, '/note.txt');
    assert.match(resp, /HTTP\/1\.1 200 OK/);
    assert.match(resp, /WEB_TEST_42/);

    // 2) 脱敏导出（redactPasswords: true）：Server 的 PC.xml 中不得出现明文密码
    const redactedFiles = await exportVirtual(lab, { redactPasswords: true });
    const pcXml = new TextDecoder().decode(redactedFiles.find((x) => x.path.includes(sv.enspId) && x.path.endsWith('PC.xml')).bytes);
    assert.doesNotMatch(pcXml, /Synthetic-Test-Only-42/);
    assert.match(pcXml, /passwordRedacted="1"/);
  });

  test(`E03 [${tag}]: 链路 Down/带宽/时延/丢包参数经 eNSP 工程往返完整保留，故障排查实验不失真`, async () => {
    const lab = createLab({ cloud });
    lab.loadTemplate('lab-static');
    Object.assign(lab.state.links[1], { status: 'down', bandwidth: 15, latency: 57, loss: 100 });
    lab.clearSelection();
    lab.startSimulation();
    assert.equal(lab.runPing(lab.state.nodes[0].id, lab.state.nodes[3].id).result, 'Failed');

    const files = await exportVirtual(lab);
    assert.match(lab.document.lastToast, /链路故障\/时延\/丢包\/带宽/);

    const imported = createLab({ cloud });
    imported.window.DOMParser = createStrictDomParser();
    imported.DOMParser = imported.window.DOMParser;
    await imported.importEnsPFolder({ target: { files: files.map((x) => x.file) } });
    imported.clearSelection();
    imported.startSimulation();

    const l2 = imported.state.links[1];
    assert.equal(l2.status, 'down');
    assert.equal(l2.bandwidth, 15);
    assert.equal(l2.latency, 57);
    assert.equal(l2.loss, 100);
    assert.equal(imported.runPing(imported.state.nodes[0].id, imported.state.nodes[3].id).result, 'Failed');
  });

  test(`E04 [${tag}]: 接口族与线缆双向兼容矩阵（STA 无线口接 Copper/Fiber/Ethernet 及 STA 直连均阻断）`, () => {
    const blockedCases = [
      ['STA', 'STA', 'Copper'],
      ['STA', 'PC', 'Copper'],
      ['STA', 'PC', 'Fiber'],
      ['STA', 'PC', 'Ethernet'],
      ['STA', 'STA', 'Wireless'],
      ['PC', 'PC', 'Serial'],
      ['PC', 'PC', 'Wireless'],
      ['PC', 'PC', 'Console']
    ];
    for (const [mA, mB, cable] of blockedCases) {
      const lab = createLab({ cloud });
      lab.loadTemplate('empty');
      const a = lab.addDevice('pc', null, { model: mA });
      const b = lab.addDevice('pc', null, { model: mB });
      Object.assign(a.interfaces[0], { ip: '10.9.0.1', mask: '24' });
      Object.assign(b.interfaces[0], { ip: '10.9.0.2', mask: '24' });
      const link = lab.addLink(a.id, b.id, { cable });
      lab.clearSelection();
      lab.startSimulation();
      assert.equal(lab.linkDiagnostic(link).traffic, 'blocked', `${mA}-${mB} ${cable} 应阻断`);
      assert.equal(lab.runPing(a.id, b.id).result, 'Failed', `${mA}-${mB} ${cable} Ping 应失败`);
      assert.equal(lab.runTracert(a.id, b.id).result, 'Failed', `${mA}-${mB} ${cable} Tracert 应失败`);
    }
  });

  test(`E05 [${tag}]: 全部 8 条新增非法 VRP 命令在底部与弹窗均被严格拒绝且 0 配置变更、0 写盘`, () => {
    const lab = createLab({ cloud });
    const r = lab.startLab('lab-static').find((n) => n.type === 'router');
    lab.saveProject();
    lab.handleNodeClick(r.id);
    const ses = lab.EnspLab.CLI.createSession({ nodeId: r.id, projectId: lab.state.project.id });
    const out = { textContent: '' };
    const runPop = (c) => lab.runVrpWindowCommand({ querySelector: () => out }, r, ses, c);

    const cases = [
      ['sys', 'stp mode bogus'],
      ['sys', 'stp priority -1'],
      ['sys', 'stp priority 1000'],
      ['sys', 'stp root leader'],
      ['sys', 'acl 3000 trailing'],
      ['sys', 'user-interface vty 10 2'],
      ['int g0/0/0', 'ospf enable 1 xyz 0'],
      ['int g0/0/0', 'eth-trunk abc'],
      ['int g0/0/0', 'traffic-filter outbound acl 3000 extra'],
      ['aaa', 'local-user STUDENT privilege level 999']
    ];

    for (const [setup, badCmd] of cases) {
      lab.runCommand('return');
      runPop('return');
      lab.runCommand('sys');
      runPop('sys');
      if (setup !== 'sys') {
        lab.runCommand(setup);
        runPop(setup);
      }
      lab.clock.flushTimeouts();
      lab.storageStats.reset();
      const snapBefore = JSON.stringify(r);
      const revBefore = lab.EnspLab.appStore.revisions.projectRev;

      const bRes = lab.runCommand(badCmd);
      const pRes = runPop(badCmd);
      lab.clock.tick(800);

      assert.equal(bRes.ok, false, `底部应拒绝: ${badCmd}`);
      assert.equal(pRes.ok, false, `弹窗应拒绝: ${badCmd}`);
      assert.equal(JSON.stringify(r), snapBefore, `${badCmd} 不得修改设备对象`);
      assert.equal(lab.EnspLab.appStore.revisions.projectRev, revBefore, `${badCmd} 不得递增 projectRev`);
      assert.equal(lab.storageStats.sets, 0, `${badCmd} 不得触发写盘`);
    }
  });

  test(`E07 & E08 [${tag}]: 未知型号导入给出明确提示；切换确认等待期间发生新编辑时自动取消过期切换`, async () => {
    // E07: 未知型号不再静默转换无提示
    const lab1 = createLab({ cloud });
    await lab1.importProject({
      target: { files: [new File([JSON.stringify({ devices: [{ id: 'm1', model: 'UNKNOWN-XYZ-999' }], edges: [] })], 'unknown.json')] }
    });
    assert.equal(lab1.state.nodes[0].type, 'pc');
    assert.match(lab1.document.lastToast, /未知设备型号.*UNKNOWN-XYZ-999/);

    // E08: 确认等待期间发生新编辑，即使返回 discard 也不得覆盖最新编辑
    const lab2 = createLab({ cloud });
    lab2.loadTemplate('empty');
    lab2.saveProject();
    lab2.addDevice('pc', { x: 100, y: 100 }, { name: 'InitialPC' });
    const idA = lab2.state.project.id;
    let resolveDialog;
    lab2.window.EnspEnhancements.showProjectSwitchDialog = () => new Promise((resolve) => { resolveDialog = resolve; });

    const pendingSwitch = lab2.document.getElementById('resetBtn').emit('click');
    lab2.addDevice('router', { x: 260, y: 200 }, { name: 'EditedWhileDialogOpen' });
    resolveDialog('discard');
    await pendingSwitch;
    lab2.clock.tick(800);

    assert.equal(lab2.state.project.id, idA, '确认期间发生新编辑后必须取消过期切换');
    assert.ok(lab2.state.nodes.some((n) => n.name === 'EditedWhileDialogOpen'));
  });

  test(`多维复查补充 [${tag}]: 删除当前历史基线、UI 配额降级、ATM 线缆阻断、RIP/ACL/AAA 参数边界与单 ZIP 工程导入`, async () => {
    // 1) 删除当前打开项目的历史条目后，必须重新触发切换保护
    const l1 = createLab({ cloud });
    l1.loadTemplate('empty');
    l1.addDevice('router', null, { name: 'R_Hist' });
    l1.saveProject();
    assert.equal(l1.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, false);
    l1.document.getElementById('projectSelect').value = l1.state.project.id;
    l1.deleteSelectedProject();
    assert.equal(l1.EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm, true);

    // 2) localStorage 配额满时 saveUiState() 降级不抛异常
    l1.storageStats.setWriteHook(() => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; });
    assert.doesNotThrow(() => l1.saveUiState());
    l1.storageStats.setWriteHook(null);

    // 3) ATM 接口与以太网口 Copper 互联阻断
    const l2 = createLab({ cloud });
    l2.loadTemplate('empty');
    const atm = l2.addDevice('cloud', null, { model: 'ATM', name: 'ATM1' });
    const r = l2.addDevice('router', null, { name: 'R1' });
    const link = l2.addLink(r.id, atm.id, { aPort: 'GE0/0/0', bPort: 'ATM0', cable: 'Copper' });
    l2.clearSelection();
    l2.startSimulation();
    assert.equal(l2.linkDiagnostic(link).traffic, 'blocked');

    // 4) RIP undo network 多余参数、ACL 非法 IPv4、AAA 非法 service-type 均严格拒绝
    const l3 = createLab({ cloud });
    const r3 = l3.startLab('lab-static').find((n) => n.type === 'router');
    l3.handleNodeClick(r3.id);
    l3.runCommand('sys');
    l3.runCommand('rip 1');
    assert.equal(l3.runCommand('undo network 10.0.0.0 extra').ok, false);
    l3.runCommand('q');
    l3.runCommand('acl 3000');
    assert.equal(l3.runCommand('rule 5 permit ip source 999.999.999.999 destination any').ok, false);
    l3.runCommand('q');
    l3.runCommand('aaa');
    assert.equal(l3.runCommand('local-user u1 service-type bogus-svc').ok, false);

    // 5) 单 ZIP 包（含 .topo + PC.xml + 嵌套 vrpcfg.zip）端到端导入后仿真互通
    const zSrc = createLab({ cloud });
    zSrc.loadTemplate('lab-static');
    zSrc.clearSelection();
    zSrc.startSimulation();
    const plan = zSrc.EnspLab.IO.Ensp.buildEnsPExportPlan(zSrc.serialize());
    const entries = [{ name: `${plan.baseName}/${plan.topoFileName}`, content: plan.topoXml }];
    for (const df of plan.deviceFiles) {
      entries.push({
        name: `${plan.baseName}/${df.dirId}/${df.fileName}`,
        content: df.kind === 'text' ? df.content : new Uint8Array(await df.content.arrayBuffer())
      });
    }
    const zipBlob = zSrc.createStoredZip(entries);
    const zDst = createLab({ cloud });
    zDst.window.DOMParser = createStrictDomParser();
    zDst.DOMParser = zDst.window.DOMParser;
    await zDst.importProject({ target: { files: [new File([zipBlob], 'bundle.zip')] } });
    zDst.clearSelection();
    zDst.startSimulation();
    assert.equal(zDst.state.nodes.length, 4);
    assert.equal(zDst.state.links.length, 3);
    assert.equal(zDst.runPing(zDst.state.nodes[0].id, zDst.state.nodes[3].id).result, 'Success');

    // 6) 二轮深度复查：路由器干净 VRP 配置（无默认二层 port link-type access）、复制粘贴去重 GUID/MAC、BOM JSON 与截断 ZIP 拒绝
    const rCleanLab = createLab({ cloud });
    rCleanLab.loadTemplate('lab-ospf');
    const ar = rCleanLab.state.nodes.find((n) => n.type === 'router');
    assert.doesNotMatch(rCleanLab.buildConfig(ar), /port link-type access|port default vlan 1/i, '路由器三层接口默认不应输出交换机二层语句');

    const cpLab = createLab({ cloud });
    cpLab.loadTemplate('lab-static');
    const pcOrig = cpLab.state.nodes[0];
    pcOrig.enspId = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
    cpLab.state.multiSelected = [pcOrig.id];
    cpLab.copySelection();
    cpLab.pasteSelection();
    const pcPasted = cpLab.state.nodes[cpLab.state.nodes.length - 1];
    assert.notEqual(pcPasted.enspId, pcOrig.enspId, '粘贴设备不得复用原 enspId');
    assert.notEqual(pcPasted.mac, pcOrig.mac, '粘贴终端不得复用原 MAC');

    const bomParsed = rCleanLab.parseImportedTopology('\uFEFF' + JSON.stringify(rCleanLab.serialize()), 'bom.json');
    assert.equal(bomParsed.mode, 'native');
    for (const badJson of ['null', '123', '[]', '{}']) {
      assert.throws(() => rCleanLab.parseImportedTopology(badJson, 'bad.txt'));
    }
    await assert.rejects(() => rCleanLab.readZipEntries(new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])])));

    // 7) 三轮内核复查：tracert 未知目标 IP（含静态路由环路）不崩溃、拒绝前导零 IPv4、DNS 支持 FQDN 尾点
    assert.equal(rCleanLab.EnspLab.Utils.validIpv4('192.168.01.1'), false);
    assert.equal(rCleanLab.EnspLab.Utils.validIpv4('192.168.0.1'), true);
    const loopLab = createLab({ cloud });
    loopLab.loadTemplate('empty');
    const lp = loopLab.addDevice('pc', null, { name: 'LP1' });
    const lr1 = loopLab.addDevice('router', null, { name: 'LR1' });
    const lr2 = loopLab.addDevice('router', null, { name: 'LR2' });
    Object.assign(lp.interfaces[0], { ip: '192.168.1.10', mask: '24' }); lp.gateway = '192.168.1.1';
    Object.assign(lr1.interfaces[0], { ip: '192.168.1.1', mask: '24' });
    Object.assign(lr1.interfaces[1], { ip: '10.0.12.1', mask: '30' });
    Object.assign(lr2.interfaces[0], { ip: '10.0.12.2', mask: '30' });
    lr1.routes.push({ dest: '0.0.0.0', mask: '0.0.0.0', nextHop: '10.0.12.2' });
    lr2.routes.push({ dest: '0.0.0.0', mask: '0.0.0.0', nextHop: '10.0.12.1' });
    loopLab.addLink(lp.id, lr1.id);
    loopLab.addLink(lr1.id, lr2.id);
    loopLab.clearSelection();
    loopLab.startSimulation();
    const trUnknown = loopLab.runTracert(lp.id, '8.8.8.8');
    assert.equal(trUnknown.result, 'Failed');
    assert.ok(trUnknown.hops.length >= 2, 'tracert 未知目标 IP 应逐跳输出已达路由器而非崩溃');

    const dnsLab = createLab({ cloud });
    dnsLab.loadTemplate('empty');
    const dc = dnsLab.addDevice('client', null, { name: 'DC' });
    const ds = dnsLab.addDevice('server', null, { name: 'DS' });
    Object.assign(dc.interfaces[0], { ip: '10.70.0.1', mask: '24' }); dc.dns = '10.70.0.2';
    Object.assign(ds.interfaces[0], { ip: '10.70.0.2', mask: '24' });
    Object.assign(dnsLab.ensureServerServices(ds).dns, { enabled: true, records: { 'www.lab.local': '10.70.0.2' } });
    dnsLab.addLink(dc.id, ds.id);
    dnsLab.clearSelection();
    dnsLab.startSimulation();
    assert.equal(dnsLab.resolveDnsName('WWW.LAB.LOCAL.', dc), '10.70.0.2');

    // 8) 四轮边界复查：畸形 UI_STATE_KEY / PROJECTS_KEY 不导致 NaN 缩放或启动崩溃
    const uKey = rCleanLab.EnspLab.Constants.UI_STATE_KEY;
    const pKey = rCleanLab.EnspLab.Constants.PROJECTS_KEY;
    const badUiLab = createLab({ cloud, initialStorage: { [uKey]: '{"zoom":"NaN","consoleHeight":"bad","openWindows":"x"}', [pKey]: '{}' } });
    assert.ok(Number.isFinite(badUiLab.state.zoom) && badUiLab.state.zoom > 0);
    assert.ok(Array.isArray(badUiLab.savedProjects()));

    // 9) 五轮交互与浮窗复查：畸形 openWindows 数组项不崩溃、select 焦点下按 Backspace 不误删画布设备
    const badWinLab = createLab({ cloud, initialStorage: { [uKey]: '{"openWindows":[null,123,{"kind":"vrp","id":"n1","left":"bad","top":"NaN"}]}' } });
    assert.ok(badWinLab.state.nodes.length > 0);
    const nCountBefore = badWinLab.state.nodes.length;
    badWinLab.handleNodeClick(badWinLab.state.nodes[0].id);
    badWinLab.EnspLab.canvasController.handleGlobalHotkeys({
      key: 'Backspace',
      target: { tagName: 'SELECT' },
      preventDefault() {}
    });
    assert.equal(badWinLab.state.nodes.length, nCountBefore, '焦点在 select 下拉框内按 Backspace 不得删除画布设备');
  });
}

// 复用上方同一个虚拟工程目录和 XML 读取器；不能手工给目标实例补设备、IP 或端口状态。
async function importVirtualProject(lab, files, zip) {
  lab.DOMParser = createStrictDomParser();
  if (!zip) return lab.importEnspFolder({ target: { files: files.map(entry => entry.file) } });
  const archive = lab.createStoredZip(files.map(item => ({ name: item.path, content: item.bytes })));
  return lab.importProject({ target: { files: [new File([archive], 'round-trip.zip')] } });
}

test('QA19 | 终端网卡关口经目录和整包 ZIP 三次重读仍断网，解除关口后才恢复', async () => {
  for (const cloud of [false, true]) for (const zip of [false, true]) {
    let lab = createLab({ cloud });
    const [pc] = lab.startLab('lab-static');
    lab.cli(pc, 'sys', 'int e0/0/1', 'shutdown');
    const check = (context, expected) => {
      const [source, , , dest] = context.state.nodes;
      assert.equal(context.state.nodes.length, 4);
      assert.equal(context.state.links[0].status, 'up', '端口停用不是断开链路');
      assert.equal(source.interfaces[0].status, expected);
      assert.equal(context.runPing(source.id, dest.id).result, expected === 'down' ? 'Failed' : 'Success');
    };
    check(lab, 'down');
    for (let i = 0; i < 4; i++) {
      if (i === 3) lab.cli(lab.state.nodes[0], 'sys', 'int e0/0/1', 'undo shutdown');
      const files = await exportVirtual(lab);
      const next = createLab({ cloud: i % 2 === 0 ? !cloud : cloud });
      await importVirtualProject(next, files, zip);
      next.clearSelection();
      next.startSimulation();
      check(next, i === 3 ? 'up' : 'down');
      lab = next;
    }
  }
});

test('QA19 | 双网卡状态按名称而非 XML 顺序对应；没有扩展字段的旧工程维持默认启动', () => {
  const lab = createLab();
  lab.DOMParser = createStrictDomParser();
  const server = lab.addDevice('server');
  server.interfaces[1].status = 'down';
  const xml = lab.buildPcXml(server);
  const cards = lab.parsePcXml(xml);
  cards.cards.reverse();
  const imported = lab.addDevice('server');
  lab.applyPcConfig(imported, cards);
  assert.deepEqual(Array.from(imported.interfaces, port => port.status), ['up', 'down']);
  const legacy = xml.replace(/<portStatus>[^<]*<\/portStatus>/g, '');
  const another = lab.addDevice('server');
  lab.applyPcConfig(another, lab.parsePcXml(legacy));
  assert.deepEqual(Array.from(another.interfaces, port => port.status), ['up', 'up']);
});

test('QA19 | XML 子文件截断：目录和整包导入均在切换前拒绝，不以空网卡覆盖工作区', async () => {
  const source = createLab();
  source.loadTemplate('lab-static');
  const files = await exportVirtual(source);
  const broken = files.find(item => item.path.endsWith('/PC.xml'));
  broken.bytes = new TextEncoder().encode('<PC><FrameCfg><NetCardNode>');
  broken.file = new File([broken.bytes], 'PC.xml');
  Object.defineProperty(broken.file, 'webkitRelativePath', { value: broken.path });
  for (const cloud of [false, true]) for (const zip of [false, true]) {
    const lab = createLab({ cloud });
    lab.addDevice('pc');
    const before = lab.EnspLab.lifecycleManager.editProbe();
    let prompts = 0;
    const logged = [];
    lab.console = { ...lab.console, error: error => logged.push(error.message) };
    lab.EnspEnhancements.showProjectSwitchDialog = async () => { prompts++; return 'discard'; };
    await importVirtualProject(lab, files, zip);
    assert.equal(prompts, 0);
    assert.equal(lab.EnspLab.lifecycleManager.editProbe() === before, true);
    assert.match(lab.document.lastToast, /PC\.xml/);
    if (!zip) assert.match(logged[0], /PC\.xml/);
    lab.clock.tick(800);
    assert.equal(JSON.parse(lab.localStorage.getItem(lab.EnspLab.Constants.STORAGE_KEY)).nodes.length, 8);
  }
});

test('QA29 | 同端口上 16 次 DNS 替换后，整包与目录跨入口重读只保留最后域名和明确的服务开关', async () => {
  for (const cloud of [false, true]) for (const enabled of [false, true]) {
    let lab = createLab({ cloud });
    lab.loadTemplate('empty');
    const client = lab.addDevice('client'), server = lab.addDevice('server');
    Object.assign(client.interfaces[0], { ip: '192.168.77.10', mask: '24' });
    client.dns = '192.168.77.20';
    Object.assign(server.interfaces[0], { ip: client.dns, mask: '24' });
    lab.addLink(client.id, server.id);
    const services = lab.ensureServerServices(server);
    Object.assign(services.http, { enabled: true, port: 8088 });
    Object.assign(services.dns, { enabled, records: { 'old.lab': client.dns } });
    const raw = lab.buildConfig(server);
    for (let i = 1; i <= 16; i++) lab.applyVrpConfig(server, raw.replace('old.lab', `x${i}.lab`));
    for (const zip of [true, false, true]) {
      const files = await exportVirtual(lab);
      const next = createLab({ cloud: zip ? !cloud : cloud });
      await importVirtualProject(next, files, zip);
      next.clearSelection();
      next.startSimulation();
      const pc = next.state.nodes.find(node => node.type === 'client');
      const host = next.state.nodes.find(node => node.type === 'server');
      assert.equal(next.state.nodes.length, 2);
      assert.equal(host.services.http.port, 8088);
      assert.equal(host.services.dns.enabled, enabled);
      assert.deepEqual(Object.keys(host.services.dns.records), ['x16.lab']);
      assert.equal(next.resolveDnsName('old.lab', pc), '');
      assert.equal(next.resolveDnsName('x16.lab', pc), enabled ? '192.168.77.20' : '');
      assert.equal(next.runPing(pc.id, host.id).result, 'Success');
      lab = next;
    }
  }
});
