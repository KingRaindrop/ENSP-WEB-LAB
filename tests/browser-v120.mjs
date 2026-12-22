// Node 22+，无需 npm 包。只加载本地测试页；每套入口独享新建的临时用户目录。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { points } from './gates-r9.mjs';

const usage = 'node tests/browser-v120.mjs [--browser=chrome|edge] [--http] [--compare-r5] [--compare-r6] [--compare-r7] [--compare-r8] [--compare-r9] [--compare-r10] [--compare-r11] [--compare-r12] [--compare-r13] [--compare-r14] [--compare-r15] [--compare-r16] [--compare-r17] [--compare-r18] [--compare-r19] [--compare-r20] [--compare-r21]  (可设置 CHROME_PATH / EDGE_PATH)';

// 不暴露仓库或工作目录；仅在进程内存中提供本次入口声明的静态资源。
async function withLocalPage(entry, http, run, asset = name => readFileSync(new URL(name, entry), 'utf8')) {
  if (!http) return run(entry.href);
  const html = asset('index.html').replace(/<!--[^]*?-->/g, '');
  const assets = new Map([['/index.html', ['text/html', html]]]);
  for (const [, rel] of html.matchAll(/(?:src|href)="\.\/([a-zA-Z0-9_/-]+\.(?:js|css))"/g)) {
    assets.set('/' + rel, [rel.endsWith('.js') ? 'text/javascript' : 'text/css', asset(rel)]);
  }
  const server = createServer((req, res) => {
    const asset = assets.get(req.url);
    if (!asset || req.method !== 'GET') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': `${asset[0]}; charset=utf-8` }).end(asset[1]);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}/index.html`); }
  finally { server.close(); server.closeAllConnections(); }
}
function browserPath(name) {
  const edge = name === 'edge';
  const override = process.env[edge ? 'EDGE_PATH' : 'CHROME_PATH'];
  const suffix = edge ? 'Microsoft/Edge/Application/msedge.exe' : 'Google/Chrome/Application/chrome.exe';
  const candidates = override ? [override] : [
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).map(base => join(base, suffix)),
    edge ? '/usr/bin/microsoft-edge' : '/usr/bin/google-chrome',
    edge ? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  const exe = candidates.find(existsSync);
  if (!exe) throw new Error(`找不到 ${name}。${usage}`);
  return exe;
}

async function until(label, probe, timeout = 5000) {
  const end = Date.now() + timeout;
  do {
    const result = await probe();
    if (result) return result;
    await delay(40);
  } while (Date.now() < end);
  throw new Error(`超时：${label}`);
}

// 只与本次临时目录中公布的本机 CDP 端口通信；断线、崩溃或页面异常不能算通过。
async function withBrowser(exe, run) {
  const profile = mkdtempSync(join(tmpdir(), 'ensp-v120-'));
  console.log(`临时浏览器目录（保留供手动清理）：${profile}`);
  const portFile = join(profile, 'DevToolsActivePort');
  const edgeLauncher = process.platform === 'win32' && /msedge\.exe$/i.test(exe);
  const child = spawn(exe, ['--headless=new', '--window-size=1680,1080', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-sync', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const pending = new Map();
  let socket, seq = 0, failure, closing = false;
  let resolveDisconnect;
  const disconnected = new Promise(resolve => { resolveDisconnect = resolve; });
  function fail(error) {
    if (closing) return;
    failure ??= error;
    for (const done of [...pending.values()]) done(failure);
  }
  const exited = new Promise(resolve => child.once('close', (code, signal) => {
    // Windows Edge 可能由子进程接管新配置目录。启动器成功退出不等于页面成功或失败。
    if (!edgeLauncher || code !== 0 || signal) fail(new Error(`浏览器意外退出 (${signal ?? code})，请检查浏览器权限和沙箱策略。`));
    resolve(true);
  }));
  child.on('error', fail);
  const interrupt = () => fail(new Error('测试中断'));
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  function call(method, params = {}, sessionId) {
    if (failure) throw failure;
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error(`CDP 无响应：${method}`)), 8000);
      pending.set(id, (error, value) => {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(error); else resolve(value);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  try {
    const debuggerUrl = await until('临时浏览器没有可用的本机调试端口', async () => {
      if (failure) throw failure;
      if (!existsSync(portFile)) return;
      const [port, endpoint] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      if (!/^\d+$/.test(port) || !/^\/devtools\/browser\/[\da-f-]+$/i.test(endpoint)) return;
      // 端口文件可能早于侦听器就绪，且启动器交接时会更新。只认同一独立目录的浏览器 ID。
      for (const host of ['127.0.0.1', '[::1]']) {
        const base = `${host}:${port}`;
        try {
          const response = await fetch(`http://${base}/json/version`, { redirect: 'error', signal: AbortSignal.timeout(500) });
          const info = await response.json();
          if (new URL(info.webSocketDebuggerUrl).pathname === endpoint) return `ws://${base}${endpoint}`;
        } catch { /* 尚未就绪，仅在握手前等待，不重复执行任何页面动作。 */ }
      }
    }, 15000);
    socket = new WebSocket(debuggerUrl);
    socket.onerror = () => fail(new Error('CDP 连接失败'));
    socket.onclose = () => { resolveDisconnect(true); fail(new Error('CDP 连接中断')); };
    socket.onmessage = ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data);
      if (id) return pending.get(id)?.(error && new Error(error.message), result);
      if (method === 'Runtime.exceptionThrown') {
        const e = params.exceptionDetails;
        fail(new Error(e.exception?.description || e.text));
      }
      if (['Inspector.targetCrashed', 'Target.targetCrashed', 'Target.detachedFromTarget', 'Page.javascriptDialogOpening'].includes(method)) {
        fail(new Error(`${method}: ${JSON.stringify(params)}`));
      }
    };
    await until('CDP 未就绪', () => { if (failure) throw failure; return socket.readyState === WebSocket.OPEN; });
    const version = await call('Browser.getVersion');
    console.log(`已连接隔离浏览器：${version.product}`);
    await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
    await run(call, profile);
    await call('Browser.getVersion'); // 全部断言执行完毕后，确认同一浏览器仍可应答。
    if (failure) throw failure;
  } finally {
    closing = true;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: ++seq, method: 'Browser.close' }));
      if (edgeLauncher) await Promise.race([disconnected, delay(3000, false, { ref: false })]);
    }
    if (!await Promise.race([exited, delay(3000, false, { ref: false })])) {
      child.kill('SIGKILL');
      await exited;
    }
    socket?.close();
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
}

async function page(call, url, setup) {
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => call(method, params, sessionId);
  for (const name of ['Page', 'Runtime', 'Network', 'Inspector']) await send(`${name}.enable`);
  const urls = ['https://*', 'ws://*', 'wss://*'];
  if (url.startsWith('file:')) urls.push('http://*');
  await send('Network.setBlockedURLs', { urls });
  if (setup) await send('Page.addScriptToEvaluateOnNewDocument', { source: setup });
  const { errorText } = await send('Page.navigate', { url });
  if (errorText) throw new Error(`${url}: ${errorText}`);
  async function read(expression) {
    const { exceptionDetails, result } = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  const wait = expr => until(expr, () => read(`Boolean(${expr})`));
  await wait(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && document.querySelector('#terminal')?.textContent.includes('Lab ready')`);
  const isCandidate=await read("window.EnspLab?.Constants?.VERSION==='1.2.0-rc.1'");
  assert.equal(await read('document.title'),isCandidate?'eNSP Web Lab v1.2.0 RC1':'eNSP Web Lab v1.2.0');
  await wait(`document.querySelectorAll('#deviceLayer .device').length === 7 && document.querySelectorAll('#linkLayer .link').length === 6`);
  async function click(selector, count = 1, drag = 0, holdMs = 0, beforeRelease = null, modifiers = 0) {
    const point = await until(`不可点击：${selector}`, () => read(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el || (el.closest('#inspectorBody') && uiRenderer.hasPendingFrame())) return;
      el.scrollIntoView({ block:'nearest', inline:'nearest' });
      const rect = el.getBoundingClientRect(), x = rect.left + rect.width/2, y = rect.top + rect.height/2;
      return el.contains(document.elementFromPoint(x,y)) && { x, y };
    })()`));
    for (let i = 1; i <= count; i++) {
      const event = { ...point, button: 'left', clickCount: i, modifiers };
      await send('Input.dispatchMouseEvent', { ...event, type: 'mousePressed', buttons: 1 });
      try {
        if (holdMs) await delay(holdMs); // 鼠标按下触发输入框失焦；在松开前给浏览器足够的绘制时间。
        event.x += drag;
        if (drag) await send('Input.dispatchMouseEvent', { ...event, type: 'mouseMoved', buttons: 1 });
        if (beforeRelease) await beforeRelease();
      } finally {
        await send('Input.dispatchMouseEvent', { ...event, type: 'mouseReleased' });
      }
    }
  }
  async function press(key) {
    const vk = { Enter: 13, Backspace: 8, Delete: 46, Escape: 27, '?': 191 }[key];
    const event = { key, code: key === '?' ? 'Slash' : vk ? key : `Key${key.toUpperCase()}`, modifiers: key === '?' ? 8 : vk ? 0 : 2,
      windowsVirtualKeyCode: vk || key.toUpperCase().charCodeAt(0) };
    await send('Input.dispatchKeyEvent', key === 'Enter' ? { ...event, type: 'keyDown', text: '\r' } : { ...event, type: 'rawKeyDown' });
    await send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
  }
  const type = text => send('Input.insertText', { text });
  return { read, wait, click, press, type, send };
}

// 只在本次隔离页面计数。写入仍由原生 Storage 完成，探针不读取或打印存储内容。
async function measureUnchanged({ click, read, wait }, selector, legacy, action = () => click(selector)) {
  await wait('!uiRenderer.hasPendingFrame()');
  await delay(750);
  const stats = '[state.history.length,state.events.length,EnspLab.appStore.revisions.networkRev,state.redoHistory.length,EnspLab.appStore.revisions.runtimeRev,EnspLab.appStore.revisions.editRev]';
  const before = await read(stats);
  await read(`(() => {
    const original = Storage.prototype.setItem;
    window.__qaWriteCount = 0;
    window.__qaRestore = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      const result = original.call(this, key, value);
      if (this === localStorage && String(key).startsWith('ensp-web-lab-')) window.__qaWriteCount++;
      return result;
    };
  })()`);
  const samples = [];
  try {
    for (let n = 1; n <= points.at(-1); n++) {
      await action();
      // 点分掩码与数字前缀来回切换，两次快速输入可能回到原值。逐次越过防抖，不能只等采样点。
      if (selector === 'QA41-mask' && !points.includes(n)) await delay(750);
      if (!points.includes(n)) continue;
      await wait('!uiRenderer.hasPendingFrame()');
      if (n === 1 || n === points.at(-1) || selector === 'QA77-cancel' || selector === 'QA92-port' || selector === 'QA101-views' || /^QA[456]/.test(selector)) await delay(750);
      const [history, events, network, redo, runtime, edits, writes] = await read(`[...${stats},window.__qaWriteCount]`);
      const diff = [history - before[0], events - before[1], network - before[2], writes];
      samples.push(diff);
      if (!legacy) {
        assert.deepEqual(diff, [0, 0, 0, 0], `${selector} 第 ${n} 次不应产生副作用`);
        assert.deepEqual([redo, runtime, edits], before.slice(3), `${selector} 第 ${n} 次不能截断重做或改变运行修订`);
      } else if (legacy === 'r13') {
        if (selector === 'QA66-return') assert.deepEqual(diff,[1,0,0,1]);
        else if (selector === 'QA68-restore') assert.deepEqual(diff,[0,0,0,3*n]);
        else throw Error(selector);
      } else if (legacy === 'r12') {
        if (selector === 'QA59-clear') assert.deepEqual(diff, [1,1,1,1]);
        else if (selector === 'QA56-first') assert.deepEqual(diff, [0,1,0,2]);
        else throw Error(`未知 r12 场景：${selector}`);
      } else if (legacy === 'r11') {
        if (selector === 'QA46-bulk') assert.deepEqual(diff, [0,n,n,0]);
        else if (selector === 'QA55-fill') assert.deepEqual(diff, [1,1,1,1]);
        else if (selector === 'QA49-save') assert.deepEqual(diff, [0,1,0,2]);
        else throw Error(`未知 r11 场景：${selector}`);
      } else if (legacy === 'r10') {
        if (selector === 'QA41-mask') {
          assert.deepEqual(diff, [n, 0, n, n], `r10 掩码第 ${n} 次（每次越过防抖）`);
        } else if (selector === 'QA42-renew') assert.deepEqual(diff, [0, n, n, 0]);
        else if (selector === 'QA45-retry') assert.deepEqual(diff, [0, n, 0, n]);
        else throw Error(`未知 r10 场景：${selector}`);
      } else {
        assert.equal(diff[1], n);
        if (selector === '#saveBtn' || selector === 'VRP-save') assert.equal(writes, n * 2);
      }
    }
  } finally {
    await read('window.__qaRestore()');
  }
  console.log(`${legacy ? 'BASELINE ' + (legacy === true ? 'r8' : legacy) : 'PASS 六点'} ${selector}: ${JSON.stringify(samples)}`);
}

async function exerciseEndpointClear(client, legacy = false) {
  const { read, wait, click, type, press } = client;
  await read(`(() => {
    loadTemplate('lab-static');
    startSimulation();
    addAnnotationAt({ x: 270, y: 120 });
    undoTopology();
    openEndpointWindow(state.nodes[0].id);
  })()`);
  await wait('state.running && state.redoHistory.length === 1 && !uiRenderer.hasPendingFrame()');
  await click('[data-endpoint-window] [data-window-tab="cmd"]');
  await wait('document.activeElement === document.querySelector("[data-pc-form] input")');
  await delay(800);
  const output = 'document.querySelector("[data-pc-output]").textContent';
  const stats = '[state.history.length,state.redoHistory.length,EnspLab.appStore.revisions.editRev,EnspLab.appStore.revisions.networkRev,EnspLab.appStore.revisions.runtimeRev,state.packets.length]';
  const before = await read(stats);
  const send = async text => {
    await type(text);
    await press('Enter');
  };
  await read(`(() => {
    const original = Storage.prototype.setItem;
    window.__qa91Writes = 0;
    window.__qa91Restore = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && String(key).startsWith('ensp-web-lab-')) window.__qa91Writes++;
      return original.call(this, key, value);
    };
  })()`);
  try {
    await send('ping 192.168.2.10');
    await wait(output + '.includes("Reply from 192.168.2.10")');
    assert.equal(await read(output + '.includes("Ping statistics")'), false);
    await send('clear');
    assert.equal(await read(output), '', 'QA91 清屏应立即生效');
    await delay(3100);
    const late = await read(output);
    if (legacy) assert.match(late, /Reply from 192\.168\.2\.10[\s\S]*Ping statistics for/, 'QA91 r15 应复现旧回显');
    else assert.equal(late, '', 'QA91 清屏后旧 Ping 不得重新出现');
    await send('clear');
    await send('ping 192.168.2.10');
    await wait(output + '.includes("Average =")');
    const complete = await read(output);
    assert.equal((complete.match(/Reply from 192\.168\.2\.10/g) || []).length, 4);
    assert.match(complete, /Received = 4, Lost = 0/);
    const after = await read(stats);
    assert.deepEqual(after.map((value, i) => value - before[i]), [0, 0, 0, 0, 2, 2]);
    assert.equal(await read('window.__qa91Writes'), 0);
    return { lateReplies: (late.match(/Reply from/g) || []).length, replies: 4 };
  } finally {
    await read('window.__qa91Restore()');
  }
}

function managementTerminal(client,popup) {
  const {read,wait,click,press,type}=client;
  const input=popup?'[data-vrp-form] input':'#cliInput';
  const output=popup?'[data-vrp-output]':'#terminal';
  const prompt=popup?'[data-vrp-prompt]':'#prompt';
  const select=async i=>{
    await read(`(() => {const n=state.nodes[${i}];handleNodeClick(n.id);if(${popup})openNetworkDeviceWindow(n.id)})()`);
    await wait(`document.querySelector('${input}') && !uiRenderer.hasPendingFrame()`);
  };
  const enter=async(command,reject=false)=>{
    await click(input);
    const start=await read(`document.querySelector('${output}').textContent.length`);
    await type(command);
    await press('Enter');
    const text=await read(`document.querySelector('${output}').textContent.slice(${start})`);
    assert.equal(await read(`document.querySelector('${input}').value`),'',command);
    assert.equal(/Error:|Unrecognized display/i.test(text),reject,command+' '+text);
    return text;
  };
  return {select,enter,prompt};
}

async function exerciseBranchTransfer(client,legacy=false) {
  const {officeConfig}=await import('./handover-r22.mjs');
  const {read,wait,click}=client;
  for(const popup of [false,true]){
    await read(`(() => {
      windowManager.closeAllWindows();
      loadTemplate('lab-static');
      applyVrpConfig(state.nodes[1],${JSON.stringify(officeConfig('ip pool HQ x'))});
      startSimulation();
      setTab('cli');
    })()`);
    await wait('state.nodes.length===4 && !uiRenderer.hasPendingFrame()');
    const {select,enter}=managementTerminal(client,popup);
    await select(1);
    const pools=await enter('display dhcp');
    assert.equal(pools.includes('Pool HQ x'),legacy);
    assert.match(pools,/Pool HQ-1/);
    await enter('sys');
    await enter('ip pool HQ x',true);
    await enter('acl 3000');
    await enter('rule 5 deny ip');
    await enter('quit');
    await enter('int g0/0/0');
    await enter('traffic-filter inbound acl 3000');
    await enter('traffic-filter inbound acl number',!legacy);
    assert.match(await enter('display this'),legacy?/traffic-filter inbound acl number/:/traffic-filter inbound acl 3000/);
    await enter('return');
    if(popup)await click('[data-vrp-window] [data-close-window]');
    console.log(legacy?'BASELINE r21':'PASS','QA152 QA154',popup?'popup':'bottom','ACL, DHCP');
  }
}

async function exerciseOptions(client,legacy=false) {
  const {read,wait,click}=client;
  for(const popup of [false,true]) {
    await read(`(() => {
      windowManager.closeAllWindows();
      loadTemplate('lab-static');
      startSimulation();
      setTab('cli');
    })()`);
    await wait('state.nodes.length===4 && !uiRenderer.hasPendingFrame()');
    const {select,enter}=managementTerminal(client,popup);
    await select(1);
    await enter('sys');
    await enter('vlan batch 11 - 13');
    await enter('int g0/0/2');
    await enter('description West - desk');
    await enter('port-security enable');
    await enter('port-security max-mac-num 1024');
    const config=await enter('display this');
    assert.equal(config.includes('port-security enable'),!legacy);
    assert.match(config,/port-security max-mac-num 1024/);
    assert.match(config,legacy?/description West-desk/:/description West - desk/);
    await enter('port-security max-mac-num 1025',!legacy);
    if(!legacy)assert.match(await enter('display this'),/max-mac-num 1024/);
    await enter('return');
    if(popup)await click('[data-vrp-window] [data-close-window]');
    console.log(legacy?'BASELINE r20':'PASS','QA144 QA145',popup?'popup':'bottom','description, VLAN, port-security');
  }
}

async function exerciseHandoff(client,legacy=false) {
  const {read,wait,click}=client;
  for(const popup of [false,true]) {
    await read(`(() => {
      windowManager.closeAllWindows();
      loadTemplate('lab-static');
      startSimulation();
      setTab('cli');
    })()`);
    await wait('state.nodes.length===4 && !uiRenderer.hasPendingFrame()');
    const {select,enter}=managementTerminal(client,popup);
    await select(1);
    await enter('sys');
    await enter('aaa');
    await enter('local-user Demo service-type ssh ftp');
    await enter('local-user Demo service-type ftp ssh');
    assert.match(await enter('display this'),legacy?/service-type ftp ssh/i:/service-type ssh ftp/i);
    await enter('user-interface vty 0 4');
    await enter('authentication-mode aaa');
    await enter('user-interface vty 2');
    assert.equal((await enter('display this')).includes('authentication-mode aaa'),!legacy);
    await enter('authentication-mode password');
    assert.match(await enter('display this'),/authentication-mode password/);
    await enter('int g0/0/1');
    await enter('ospf enable 7 area 0');
    assert.match(await enter('display ospf peer'),legacy?/OSPF Process 1 /:/OSPF Process 7 /);
    if(!legacy) {
      assert.match(await enter('display ospf 7 interface brief'),/GE0\/0\/1.*Peers 0/);
      assert.match(await enter('dis ospf peer brief'),/Total peers: 0/);
      await enter('display ospf 1 peer',true);
    }
    await enter('return');
    if(popup)await click('[data-vrp-window] [data-close-window]');
    console.log(legacy?'BASELINE r19':'PASS','QA134 QA135',popup?'popup':'bottom','AAA VTY OSPF');
  }
}

async function exerciseOperations(client,legacy=false) {
  const {read,wait,click,press,type}=client;
  await read(`(() => {
    windowManager.closeAllWindows();
    loadTemplate('lab-trunk-stick');
    startSimulation();
    runPing(state.nodes[0].id,state.nodes[1].id);
    setTab('cli');
  })()`);
  await wait('state.nodes.length===4 && !uiRenderer.hasPendingFrame()');
  for(const popup of [false,true]) {
    const {select,enter,prompt}=managementTerminal(client,popup);
    await select(2);
    assert.match(await enter('display mac-address'),/PC_VLAN20/);
    const mac=await enter('display mac-address vlan 10',legacy);
    const vlan=await enter('display vlan 10',legacy);
    if(!legacy) {
      assert.match(mac,/VLAN 10.*PC_VLAN10/);
      assert.doesNotMatch(mac,/VLAN 20/);
      assert.match(vlan,/UT: GE0\/0\/1\s+TG: GE0\/0\/3/);
    }
    await enter('display vlan 4095',true);
    if(popup) await click('[data-vrp-window] [data-close-window]');
    await select(3);
    assert.match(await enter('display arp'),/PC_VLAN10/);
    const rows=await enter('dis arp all',legacy);
    if(!legacy) assert.match(rows,/PC_VLAN20/);
    const port=await enter('display interface g0/0/0.1 0',!legacy);
    if(legacy) assert.match(port,/GE0\/0\/0\.10 current state/);
    await enter('sys');
    await enter('aaa');
    await enter('local-user Demo privilege level 0');
    const user=await enter('display this');
    assert.match(user,legacy?/Demo service-type -/:/Demo privilege level 0/);
    await enter('int g0/0/0');
    const current=await enter('display this');
    assert.equal(current.includes('port link-type access'),legacy);
    await enter('return');
    if(popup) await click('[data-vrp-window] [data-close-window]');
    console.log(legacy?'BASELINE r18':'PASS','QA124 QA125',popup?'popup':'bottom','AAA interface VLAN MAC ARP');
  }
}

async function exerciseVrpLab(client,legacy=false) {
  const {read,wait,click,press,type}=client;
  await read(`(() => {
    windowManager.closeAllWindows();
    loadTemplate('lab-static');
    startSimulation();
    const [,left,right]=state.nodes;
    applyVrpConfig(left,['sysname R1','interface GE0/0/0',' ip address 192.168.1.1 24','#','interface GE0/0/1',' ip address 10.0.0.1 24','#'].join('\\n'));
    applyVrpConfig(right,['sysname R2','interface GE0/0/0',' ip address 10.0.0.2 24','#','interface GE0/0/1',' ip address 192.168.2.1 24','#',
      'rip 1',' version 2',' network 10.0.0.0',' network 192.168.2.0','#'].join('\\n'));
    addDevice('switch',{x:380,y:160},{running:true});
    setTab('cli');
  })()`);
  await wait('state.nodes.length===5 && !uiRenderer.hasPendingFrame()');
  for(const popup of [false,true]) {
    const input=popup?'[data-vrp-form] input':'#cliInput';
    const output=popup?'[data-vrp-output]':'#terminal';
    const prompt=popup?'[data-vrp-prompt]':'#prompt';
    const select=async i=>{
      await read(`(() => {const n=state.nodes[${i}];handleNodeClick(n.id);if(${popup})openNetworkDeviceWindow(n.id)})()`);
      await wait(`document.querySelector('${input}') && !uiRenderer.hasPendingFrame()`);
    };
    const enter=async(command,reject=false)=>{
      await click(input);
      const start=await read(`document.querySelector('${output}').textContent.length`);
      await type(command);
      await press('Enter');
      const text=await read(`document.querySelector('${output}').textContent.slice(${start})`);
      assert.equal(await read(`document.querySelector('${input}').value`),'',command);
      assert.equal(/Error:|Unrecognized display/i.test(text),reject,command+' '+text);
      return text;
    };
    await select(4);
    for(const command of ['system-view','vlan batch 10 20','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 3','quit',
      'interface GigabitEthernet 0/0/1','port link-type hybrid','port hybrid pvid vlan 20','port hybrid untagged vlan 10 20','mac-vlan enable']) await enter(command);
    const current=await enter('display this');
    assert.match(current,/port hybrid pvid vlan 20/);
    assert.match(current,/port hybrid untagged vlan .*10 20/);
    assert.match(current,/mac-vlan enable/);
    await enter('port hybrid pvid vlan',true);
    await enter('port hybrid untagged vlan',true);
    assert.match(await enter('mac-vlan',true),legacy?/incomplete or unknown/:/Usage: mac-vlan enable/);
    assert.match(await enter('display mac-vlan'),/5489-9801-0001\s+10\s+3/);
    assert.match(await enter('display mac-vlan mac-address all',legacy),legacy?/unexpected extra/:/5489-9801-0001\s+10\s+3/);
    if(popup) await click('[data-vrp-window] [data-close-window]');
    await select(1);
    for(const command of ['system-view','interface GE0/0/0']) await enter(command);
    await enter('rip 1',true);
    await enter('quit');
    await enter('rip 1');
    await wait(`document.querySelector('${prompt}').textContent==='[R1-rip-1]'`);
    for(const command of ['version 2','network 10.0.0.0','network 192.168.1.0','return']) await enter(command);
    assert.match(await enter('display rip 1 route'),/192\.168\.2\.0\/24.*10\.0\.0\.2/);
    assert.match(await enter('tracert 192.168.2.10'),/1 10\.0\.0\.2[\s\S]*2 192\.168\.2\.10/);
    if(popup) await click('[data-vrp-window] [data-close-window]');
    console.log(legacy?'BASELINE r17':'PASS','QA115',popup?'popup':'bottom','Hybrid MAC-VLAN RIP v2 tracert');
  }
}

async function exerciseViews(client, legacy = false) {
  const {read,wait}=client;
  const actual=await read(`(() => {
    loadTemplate('lab-static');
    startSimulation();
    const router=state.nodes[1];
    handleNodeClick(router.id);
    for (const command of ['system-view','user-interface vty 02 02','authentication-mode aaa']) {
      if(!runCommand(command).ok) throw Error(command);
    }
    applyVrpConfig(router, ['user-interface vty 2',' authentication-mode aaa','#','aaa',
      ' local-user Lab privilege level 15',' local-user Lab privilege level 16','#','ip pool LAN',
      ' dns-list 192.168.2.10',' dns-list 127.0.0.1','#'].join('\\n'));
    const view=runCommand('display this').outputs[0].text;
    const edit=runCommand('authentication-mode password');
    return [view.includes('authentication-mode aaa'),edit.ok,router.userInterfaces[0].authenticationMode,
      router.users[0].privilege,router.dhcpPools[0].dns];
  })()`);
  assert.deepEqual(actual,legacy?[false,false,'aaa','16','127.0.0.1']:[true,true,'password','15','192.168.2.10']);
  console.log(legacy?'BASELINE r16':'PASS','QA101 / QA102 VTY + AAA + DHCP',actual);
  if (legacy) return;
  await read(`(() => {
    addAnnotationAt({x:180,y:100});
    undoTopology();
    handleNodeClick(state.nodes[1].id);
    runCommand('system-view');
  })()`);
  await wait('state.running && state.redoHistory.length===1 && !uiRenderer.hasPendingFrame()');
  await measureUnchanged(client,'QA101-views',false,async()=>{
    const answers=await read(`['aaa','local-user Lab privilege level 015','local-user Lab privilege level -1',
      'ip pool LAN','dns-list 192.168.2.10','dns-list 127.0.0.1','user-interface vty 02 02',
      'authentication-mode password','authentication-mode aaa extra','quit'].map(c=>runCommand(c).ok)`);
    assert.deepEqual(answers,[true,true,false,true,true,false,true,true,false,true]);
  });
}

async function exerciseCommands(client,legacy=false) {
  const {read,wait}=client;
  const ping=await exerciseEndpointClear(client,legacy);
  console.log(legacy?'BASELINE r15':'PASS','QA91 clear + Ping',ping);
  await read(`(() => {
    document.querySelector('[data-endpoint-window] [data-close-window]')?.click();
    handleNodeClick(state.nodes[1].id);
    for(const text of ['system-view','acl Lab','rule permit ip','acl lab','rule deny tcp']) {
      if(!runCommand(text).ok) throw Error(text);
    }
  })()`);
  const answers=await read(`(() => {
    const tables=state.nodes[1].acls;
    tables.Lab.rules[0].matches=9;
    tables.lab.rules[0].matches=7;
    const display=runCommand('display acl Lab');
    const reset=runCommand('reset acl counter Lab');
    const missing=runCommand('reset acl counter Missing');
    return [display.outputs[0].text.includes('Advanced ACL Lab'),reset.ok,tables.Lab.rules[0].matches,tables.lab.rules[0].matches,missing.ok];
  })()`);
  assert.deepEqual(answers,legacy?[false,true,9,0,true]:[true,true,0,7,false]);
  console.log(legacy?'BASELINE r15':'PASS','QA89 / QA93 ACL Lab, lab',answers);
  if (legacy) return;
  await read(`(() => {
    for(const text of ['interface GE0/0/2','port-security enable']) {
      if (!runCommand(text).ok) throw Error(text);
    }
    addAnnotationAt({x:200,y:200});
    undoTopology();
    handleNodeClick(state.nodes[1].id);
    runCommand('system-view');
    runCommand('interface GE0/0/2');
  })()`);
  await wait('state.running && state.redoHistory.length===1 && !uiRenderer.hasPendingFrame()');
  await measureUnchanged(client,'QA92-port',false,async()=>{
    assert.deepEqual(await read(`[runCommand('PORT-SECURITY ENABLE').ok,runCommand('port-securityX invalid').ok,
      runCommand('display acl Lab').ok,runCommand('undo ospf cost').ok,runCommand('undo dhcp select global').ok,
      runCommand('undo arp broadcast enable').ok,runCommand('display ip interface brief').ok]`),
      [true,false,true,true,true,true,true]);
  });
}

async function exerciseTransientControls(client, legacy = false) {
  const {read,wait,press,click,type}=client;
  await read(`(() => {
    document.activeElement.blur();
    loadTemplate('campus');
    const data = JSON.parse(JSON.stringify(serialize()));
    data.nodes[0].rawConfig = 'SYSNAME    PC1\\r\\n! keep\\r\\nreturn';
    hydrate(data);
    startSimulation();
    addAnnotationAt({x:100,y:120});
    showContextMenu(new MouseEvent('contextmenu'), 'node', 'n1');
  })()`);
  await press('z');
  await wait('state.redoHistory.length===1 && !uiRenderer.hasPendingFrame()');
  assert.equal(await read('!!document.querySelector(".context-menu")'), legacy);
  await read("hideContextMenu(); handleNodeClick('n1')");
  await wait("!!$('nodeName') && !uiRenderer.hasPendingFrame()");
  const original = await read("getNode('n1').rawConfig");
  await click('#nodeName');
  await press('a');
  await type('PREVIEW');
  assert.deepEqual(await read(`[getNode('n1').name, document.querySelector('.device[data-id="n1"] strong').textContent]`),[legacy?'PREVIEW':'PC1','PREVIEW']);
  await press('a');
  await type('PC1');
  await read('document.activeElement.blur()');
  assert.equal(await read("getNode('n1').rawConfig")===original,!legacy);
  await read("showContextMenu(new MouseEvent('contextmenu'), 'node', 'n1')");
  await press('Escape');
  assert.deepEqual(await read("[!!document.querySelector('.context-menu'),state.selected?.id??null]"),[legacy,legacy?null:'n1']);
  await read('hideContextMenu()');
  // 注入原生取消事件，不打开操作系统目录或读取用户文件。
  const samples=[];
  const cancel = async () => {
    const pending = await read(`(() => {
      const originalClick=HTMLInputElement.prototype.click;
      try {
        HTMLInputElement.prototype.click=function(){this.dispatchEvent(new Event('cancel'))};
        pickServerFolder({},getNode('n7'),'http');
      } finally { HTMLInputElement.prototype.click=originalClick; }
      return document.querySelectorAll('body > input[webkitdirectory]').length;
    })()`);
    samples.push(pending);
    assert.equal(pending,legacy?samples.length:0);
  };
  if (legacy) for(let i=1;i<=points.at(-1);i++) await cancel();
  else await measureUnchanged(client,'QA77-cancel',false,cancel);
  console.log(legacy?'BASELINE r14':'PASS','QA76–78 名称预览、撤销和 Esc、目录取消后残留',points.map(n=>samples[n-1]));
  const queries = await read(`(() => {
    handleNodeClick('n1');
    const ipv4 = runCommand('display ip routing-table');
    const ipv6 = runCommand('display ipv6 routing-table');
    return [ipv4.ok,ipv6.ok,ipv4.outputs[0].text===ipv6.outputs[0].text];
  })()`);
  assert.deepEqual(queries,[true,legacy,legacy]);
  console.log(legacy?'BASELINE r14':'PASS','QA82-3 IPv4、IPv6 查询返回状态及同文比较',queries);
  if (legacy) return;
  await measureUnchanged(client,'QA84-xml',false,async()=>{
    const result=await read(`(() => {
      const xml = '<graph id="Lab"><nodes><node uuid="a"><interface uuid="i"/><graphics uuid="style"/></node><node id="b"/></nodes><links><link source="a" target="b" status="down" latency="0"/></links></graph>';
      const data = parseImportedTopology(xml,'demo.xml');
      const server=structuredClone(getNode('n7'));
      const address=server.interfaces[0].ip;
      applyPcConfig(server, parsePcXml('<PC><ServerServices><Http enabled="1" port="8080"><Index/></Http></ServerServices></PC>'));
      const rejected = value => {
        try { prepareProjectCandidate({version:1,nodes:[{...server,services:{http:{port:value}}}]}); return false; }
        catch(error) { return error.message.includes('http.port'); }
      };
      return [data.nodes.map(node=>node.id),data.links.length,data.links[0].status,data.links[0].latency,
        !!address && address===server.interfaces[0].ip, server.services.http.index,server.services.http.port,rejected(65536)];
    })()`);
    assert.deepEqual(result,[['a','b'],1,'down',0,true,'',8080,true]);
  });
}

async function exerciseLayout(client, legacy, call, url) {
  const {read, wait, send, click} = client;
  const baseline = legacy ? 'r13' : false;
  await read(`(() => {
    loadTemplate('campus');
    const data = JSON.parse(JSON.stringify(serialize()));
    Object.assign(data.nodes[0], {x:0, y:90});
    hydrate(data);
    startSimulation();
    addAnnotationAt({x:200,y:200});
    undoTopology();
    clearSelection();
    setZoom(1);
    $('stageViewport').scrollTo({left:0,top:0,behavior:'instant'});
  })()`);
  await wait("!uiRenderer.hasPendingFrame() && getNode('n1').x === 0 && state.redoHistory.length === 1");
  const selector = '.device[data-id="n1"]';
  const target = await read(`(() => {
    const el = document.querySelector('${selector}');
    el.scrollIntoView({block:'nearest',inline:'nearest'});
    const rect=el.getBoundingClientRect(), x=Math.round(rect.left+rect.width/2), y=Math.round(rect.top+rect.height/2);
    return el.contains(document.elementFromPoint(x,y)) && {x,y};
  })()`);
  assert.ok(target);
  const dragBack = async () => {
    const event = {...target, button:'left', buttons:1, clickCount:1};
    await send('Input.dispatchMouseEvent',{...event,type:'mousePressed'});
    await send('Input.dispatchMouseEvent',{...event,x:event.x+90,type:'mouseMoved'});
    await send('Input.dispatchMouseEvent',{...event,type:'mouseMoved'});
    await send('Input.dispatchMouseEvent',{...event,type:'mouseReleased',buttons:0});
  };
  await measureUnchanged(client,'QA66-return',baseline,dragBack);
  assert.deepEqual(await read("[getNode('n1').x,state.redoHistory.length]"),legacy ? [16,0] : [0,1]);
  await click(selector,1,75);
  await wait("getNode('n1').x >= 70 && !uiRenderer.hasPendingFrame()");
  await read("setZoom(1.25); $('stageViewport').scrollTo({left:83,top:57,behavior:'instant'})");
  await delay(850);
  await read(`(() => {
    openEndpointWindow('n1');
    openNetworkDeviceWindow(state.nodes.find(n=>n.type==='router').id);
    document.querySelectorAll('.device-window').forEach((el,i)=>windowManager.positionWindow(el,51+i*40,75+i*35));
    saveUiState();
    state.pendingOpenWindows=collectOpenWindows();
  })()`);
  const expected = await read('collectOpenWindows()');
  assert.equal(expected.length,2);
  await measureUnchanged(client,'QA68-restore',baseline,()=>read('windowManager.closeAllWindows(); restoreOpenWindows()'));
  assert.deepEqual(await read('collectOpenWindows()'),expected);
  const layout = "JSON.parse(localStorage.getItem('ensp-web-lab-ui-v1'))";
  const current = await read(layout);
  assert.deepEqual([current.stageScrollLeft,current.stageScrollTop],[83,57]);
  const reopened = await page(call,url,`
    const write = Storage.prototype.setItem;
    window.__qaLayoutWrites = 0;
    Storage.prototype.setItem = function(key,value) {
      const result = write.call(this,key,value);
      if (this === localStorage && key === 'ensp-web-lab-ui-v1') window.__qaLayoutWrites++;
      return result;
    };
  `);
  await reopened.wait("!uiRenderer.hasPendingFrame() && collectOpenWindows().length === 2");
  await delay(850);
  assert.deepEqual(await reopened.read('collectOpenWindows()'),expected);
  assert.deepEqual(await reopened.read(layout),current);
  const writes = await reopened.read('window.__qaLayoutWrites');
  if (legacy) assert.ok(writes>=3);
  else assert.equal(writes,0);
  console.log(`${legacy ? 'BASELINE r13' : 'PASS'} QA68 reload writes=${writes}`);
  await send('Page.bringToFront');
  await read("windowManager.closeAllWindows(); saveUiState()");
  if (legacy) return;
  await click('#fitBtn');
  await wait(`${layout}.stageScrollLeft === 0 && ${layout}.stageScrollTop === 0 && state.zoom !== 1.25`);
  await measureUnchanged(client,'QA69-fit',false,()=>click('#fitBtn'));
  await read('setZoom(1)');
  const parsed = await read(`['graph{router}', 'graph { PC1 }', 'graph{router} --> PC1{pc}'].map(raw=>
    parseImportedTopology(raw,'sample.txt').nodes.map(n=>n.id))`);
  assert.deepEqual(parsed,[['graph'],['PC1'],['graph','PC1']]);
  await read(`(() => {
    const sw = state.nodes.find(n=>n.type==='switch');
    handleNodeClick(sw.id);
    for (const cmd of ['sys','vlan 10','mac-vlan mac-address 5489-9801-0001 priority 3']) {
      if (!runCommand(cmd).ok) throw Error(cmd);
    }
  })()`);
  await measureUnchanged(client,'QA72-mac',false,async()=>{
    assert.ok(await read("runCommand('mac-vlan mac-address 5489-9801-0001 priority 03').ok"));
  });
}

async function exerciseFirstSave(client, legacy, call, url) {
  const { read, wait, click, press, type, send } = client;
  const baseline = legacy ? 'r12' : false;
  await read("loadTemplate('campus'); startSimulation()");
  await wait('!uiRenderer.hasPendingFrame()');
  await click('.device[data-id="n1"]',2);
  await click('[data-clear-pc]');
  await wait("!getNode('n1').interfaces[0].ip && !uiRenderer.hasPendingFrame()");
  const mac = await read("getNode('n1').mac");
  const draft = '02-11-22-33-44-55';
  await click('#pcMac-n1');
  await press('a');
  await type(draft);
  await measureUnchanged(client, 'QA59-clear', baseline, () => click('[data-clear-pc]'));
  assert.equal(await read("document.querySelector('#pcMac-n1').value"),draft);
  assert.equal(await read("getNode('n1').mac"),legacy ? draft : mac);
  await click('[data-apply-pc]');
  await wait(`getNode('n1').mac === '${draft}' && !uiRenderer.hasPendingFrame()`);
  await click('[data-close-window]');
  await read("loadTemplate('campus'); addAnnotationAt({x:160,y:140}); clearSelection()");
  await wait("!uiRenderer.hasPendingFrame() && EnspLab.lifecycleManager.getUnsavedState().autosaveMatches");
  const source = await read('state.project.id');
  const lookup = `savedProjects().find(item=>item.id===${JSON.stringify(source)})?.data.nodes[0].name`;
  assert.equal(await read(lookup),undefined);
  const other = await page(call,url);
  assert.equal(await other.read('state.project.id'),source);
  await other.click('.device[data-id="n1"]');
  await other.click('#nodeName');
  await other.press('a');
  await other.type('FIRST_WRITER');
  await other.read('document.activeElement.blur()');
  await other.wait('!uiRenderer.hasPendingFrame()');
  await other.click('#saveBtn');
  await other.wait(`${lookup} === 'FIRST_WRITER'`);
  await delay(800);
  await send('Page.bringToFront');
  await measureUnchanged(client,'QA56-first',baseline,()=>click('#saveBtn'));
  assert.equal(await read(lookup),legacy ? 'PC1' : 'FIRST_WRITER');
  if (!legacy) {
    assert.equal(await read('EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning'),true);
    await click('#saveProjectCopy');
    await wait(`state.project.id !== ${JSON.stringify(source)}`);
    assert.equal(await read(lookup),'FIRST_WRITER');
    assert.equal(await read('savedProjects()[0].data.nodes[0].name'),'PC1');
  }
}

async function exerciseOwnership(client, legacy = false, call, url) {
  const { read, click, wait, type, press, send } = client;
  const baseline = legacy ? 'r11' : false;
  await read(`loadTemplate('campus'); startSimulation(); selectAllDevices()`);
  await wait(`document.querySelector('#bulkStart') && state.nodes.every(n => n.running) && !uiRenderer.hasPendingFrame()`);
  await measureUnchanged(client, 'QA46-bulk', baseline, () => click('#bulkStart'));
  await click('#bulkStop');
  await wait(`state.nodes.every(n=>!n.running) && !uiRenderer.hasPendingFrame()`);
  await click('#bulkStart');
  await wait(`state.nodes.every(n=>n.running) && !uiRenderer.hasPendingFrame()`);
  await click('#bulkClear');
  await click('.device[data-id="n7"]', 2);
  await click('[data-window-tab="services"]');
  const editPort = async value => {
    await click('#srvHttpPort-n7');
    await press('a');
    await type(value);
  };
  await editPort('8099');
  await measureUnchanged(client, 'QA55-fill', baseline, () => click('[data-fill-services]'));
  assert.deepEqual(await read(`[getNode('n7').services.http.port,document.querySelector('#srvHttpPort-n7').value,document.querySelector('#srvDnsRecords-n7').value.includes('www.lab.local')]`), [legacy ? 8099 : 80,'8099',true]);
  await click('[data-apply-services]');
  await wait(`getNode('n7').services.http.port === 8099 && !uiRenderer.hasPendingFrame()`);
  let retained = 0;
  const counts = [];
  for (let i=1;i<=points.at(-1);i++) {
    await editPort('8123');
    await read(`document.activeElement.blur(); addAnnotationAt({x:180,y:200}); undoTopology()`);
    await wait('!uiRenderer.hasPendingFrame()');
    retained += Number(await read(`document.querySelector('#srvHttpPort-n7').value === '8123'`));
    if (points.includes(i)) {
      counts.push(retained);
      assert.equal(retained,legacy ? 0 : i);
      assert.equal(await read(`getNode('n7').services.http.port`),8099);
    }
  }
  console.log(`${legacy?'BASELINE r11':'PASS'} QA46-draft ${counts.join('/')}`);
  await click('[data-close-window]');
  await press('Escape');
  await wait('!state.selected && !uiRenderer.hasPendingFrame()');
  await click('#saveBtn');
  await delay(800);
  const source = await read('state.project.id');
  // 另一标签实际加载、编辑并保存相同项目。旧页没有新的编辑，不能以“保存”回滚另一页。
  const other = await page(call,url);
  assert.equal(await other.read('state.project.id'),source);
  await other.click('.device[data-id="n1"]');
  await other.click('#nodeName');
  await other.press('a');
  await other.type('NEWER_PAGE');
  await other.read('document.activeElement.blur()');
  await other.wait('!uiRenderer.hasPendingFrame()');
  await other.click('#saveBtn');
  const lookup = `savedProjects().find(item=>item.id===${JSON.stringify(source)}).data.nodes[0].name`;
  await other.wait(`${lookup} === 'NEWER_PAGE'`);
  await delay(800);
  await send('Page.bringToFront');
  await measureUnchanged(client,'QA49-save',baseline,()=>click('#saveBtn'));
  assert.equal(await read(lookup),legacy?'PC1':'NEWER_PAGE');
  if (!legacy) {
    assert.equal(await read('EnspLab.lifecycleManager.getUnsavedState().needsUnloadWarning'),true);
    await click('#saveProjectCopy');
    await wait(`state.project.id !== ${JSON.stringify(source)}`);
    assert.equal(await read(lookup),'NEWER_PAGE');
    assert.equal(await read('savedProjects()[0].data.nodes[0].name'),'PC1');
  }
  console.log(`${legacy?'BASELINE r11':'PASS'} QA49 同一项目双标签、重复保存与另存保留版本`);
}

async function exerciseBoundaries(client, legacy = false) {
  const { click, read, wait, press, type } = client;
  const baseline = legacy ? 'r10' : false;
  // 只在本次临时配置的隔离页组装教学拓扑，操作使用真实输入框、按钮与 Storage。
  await read(`(() => {
    loadTemplate('empty');
    const pc = addDevice('pc',{x:110,y:130},{running:true});
    const router = addDevice('router',{x:370,y:130},{running:true});
    addLink(pc.id,router.id);
    applyVrpConfig(router, 'sysname DHCP\\ndhcp enable\\nip pool LAN\\n network 192.168.55.0 mask 255.255.255.0\\n#\\ninterface GE0/0/0\\n ip address 192.168.55.1 24\\n dhcp select global\\n#\\nreturn');
    startSimulation();
    saveProjectCopy();
    renderAll();
  })()`);
  await wait(`state.nodes.length === 2 && !uiRenderer.hasPendingFrame()`);
  await click('.device[data-id="n1"]', 2);
  await click('[data-dhcp-pc]');
  await wait(`getNode('n1').dhcpLease?.ip === '192.168.55.2'`);
  await click('#pcDns-n1');
  await press('a');
  await type('192.168.55.100');
  await measureUnchanged(client, 'QA42-renew', baseline, () => click('[data-dhcp-pc]'));
  assert.equal(await read(`document.querySelector('#pcDns-n1').value`), legacy ? '' : '192.168.55.100');
  await click('[data-close-window]');
  await click('.device[data-id="n1"]');
  await wait(`document.querySelector('#nodeMask')?.value === '255.255.255.0'`);
  const setMask = async value => {
    await click('#nodeMask');
    await press('a');
    await type(value);
    await read(`document.activeElement.blur()`);
    await wait('!uiRenderer.hasPendingFrame()');
  };
  await measureUnchanged(client, 'QA41-mask', baseline, async () => {
    const mask = await read(`document.querySelector('#nodeMask').value`);
    await setMask(mask === '24' ? '255.255.255.0' : '24');
  });
  assert.equal(await read(`!!getNode('n1').dhcpLease`), !legacy);
  await setMask('25');
  assert.deepEqual(await read(`[getNode('n1').interfaces[0].mask, !!getNode('n1').dhcpLease]`), ['25',false]);
  await press('Escape');
  await wait(`!state.selected && document.querySelector('#saveProjectCopy') && !uiRenderer.hasPendingFrame()`);
  await click('#saveBtn');
  await delay(800);
  const source = await read('state.project.id');
  await read(`(() => {
    const original = Storage.prototype.setItem;
    window.__qaResume = () => { Storage.prototype.setItem = original; };
    window.__qaFailures = 0;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && key === 'ensp-web-lab-autosave-v2') {
        window.__qaFailures++;
        throw new DOMException('Synthetic limit', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  })()`);
  let id;
  try {
    await click('#saveProjectCopy');
    await wait('window.__qaFailures === 1');
    id = await read('savedProjects()[0].id');
    assert.notEqual(id, source);
    await measureUnchanged(client, 'QA45-retry', baseline, () => click('#saveProjectCopy'));
    assert.deepEqual(await read(`[window.__qaFailures,state.project.id,savedProjects()[0].id === ${JSON.stringify(id)}]`), [33,source,!legacy]);
  } finally {
    await read('window.__qaResume()');
  }
  await click('#saveProjectCopy');
  await wait(`state.project.id !== ${JSON.stringify(source)}`);
  assert.equal(await read(`state.project.id === ${JSON.stringify(id)}`), !legacy);
  assert.ok(await read(`JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2')).project.id === state.project.id`));
  console.log(`${legacy ? 'BASELINE r10' : 'PASS'} DHCP 草稿、等价掩码与实际换址、32 次部分失败及恢复`);
  if (!legacy) await exerciseFolderUpdates(client);
}

async function exerciseFolderUpdates(client) {
  const { read, click, wait, type, press } = client;
  await read(`(() => {
    loadTemplate('empty');
    const server = addDevice('server', {x:110,y:130}, {running:true});
    applyVrpConfig(server, 'sysname S\\nhttp server enable port 80 root wwwroot\\n#\\nreturn');
    renderAll();
  })()`);
  await wait(`state.nodes.length === 1 && !uiRenderer.hasPendingFrame()`);
  await click('.device[data-id="n1"]', 2);
  await click('[data-window-tab="services"]');
  await click('#srvHttpPort-n1');
  await press('a');
  await type('8099');
  // 只替代原生目录对话框：真实文件输入、change 监听、异步读取和保存均在隔离页面执行。
  await read(`(() => {
    const open = HTMLInputElement.prototype.click;
    window.__qaRestorePicker = () => { HTMLInputElement.prototype.click = open; };
    HTMLInputElement.prototype.click = function() {
      if (this.type !== 'file' || !this.webkitdirectory || this.id) return open.call(this);
      const data = new DataTransfer();
      const file = new File([window.__qaBody], 'index.html', { type: 'text/html', lastModified: 100 });
      Object.defineProperty(file, 'webkitRelativePath', { value: 'demo/index.html' });
      data.items.add(file);
      this.files = data.files;
      window.__qaPicker = this;
      this.dispatchEvent(new Event('change'));
    };
  })()`);
  const choose = async body => {
    await read(`window.__qaPicker = null; window.__qaBody = ${JSON.stringify(body)}`);
    await click('[data-pick-server-folder="http"]');
    await wait(`window.__qaPicker && !window.__qaPicker.isConnected && !uiRenderer.hasPendingFrame()`);
  };
  try {
    await choose('AB');
    await wait(`getNode('n1').services.http.files[0]?.content === 'AB'`);
    await measureUnchanged(client, 'QA42-folder', false, () => choose('AB'));
    await choose('CD');
    await wait(`JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2')).nodes[0].services.http.files[0]?.content === 'CD'`);
    assert.deepEqual(await read(`[getNode('n1').services.http.port,document.querySelector('#srvHttpPort-n1').value,getNode('n1').services.http.index]`), [80,'8099','CD']);
    await click('[data-apply-services]');
    await wait(`getNode('n1').services.http.port === 8099 && JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2')).nodes[0].services.http.port === 8099`);
    console.log('PASS 合成目录 change、同值重选、带原文换内容落盘及显式端口提交');
  } finally {
    await read('window.__qaRestorePicker()');
  }
}

async function exercisePopupSaves(client, legacy = false) {
  const { click, wait, read, type, press } = client;
  await click('#startBtn');
  await wait(`getNode('n3').running && !uiRenderer.hasPendingFrame()`);
  await click('.device[data-id="n3"]', 2);
  const input = '[data-vrp-window="n3"] [data-vrp-form] input';
  const sendSave = async () => {
    await click(input);
    const before = await read(`document.querySelector('[data-vrp-output]').textContent.length`);
    await type('save');
    await press('Enter');
    assert.match(await read(`document.querySelector('[data-vrp-output]').textContent.slice(${before})`), /configuration saved/i);
  };
  await sendSave();
  await measureUnchanged(client, 'VRP-save', legacy ? 'r9' : false, sendSave);
  const repetitions = await read(`getNode('n3').vrpHistory.filter(command => command === 'save').length`);
  assert.equal(repetitions, legacy ? 33 : 1);
  await click('[data-vrp-window="n3"] [data-close-window]');
  await press('Escape');
  await wait('!state.selected && !uiRenderer.hasPendingFrame()');
}

async function exerciseEmptyActions(client, legacy = false) {
  const { click, read, wait, press, type } = client;
  const baseline = legacy ? 'r9' : false;
  await wait(`document.querySelector('#applyStageSize') && state.packets.length === 0`);
  await measureUnchanged(client, '#applyStageSize', baseline);
  await measureUnchanged(client, '#clearPackets', baseline);
  await click('.device[data-name="Server1"]', 2);
  await click('[data-window-tab="services"]');
  await click('#srvHttpPort-n7');
  await press('a');
  await type('8099');
  await measureUnchanged(client, '[data-clear-server-folder="ftp"]', baseline);
  assert.deepEqual(await read(`[getNode('n7').services.http.port, document.querySelector('#srvHttpPort-n7').value]`),
    [legacy ? 8099 : 80, '8099'], '清除空 FTP 目录不应提交或抹掉 HTTP 输入');
  await click('[data-close-window]');
  await press('Escape');
  await wait('!state.selected && !uiRenderer.hasPendingFrame()');
  if (legacy) await exercisePopupSaves(client, true);
}

async function exerciseNoChanges(client, legacy = false) {
  const { click, wait, press } = client;
  await click('.device[data-name="Server1"]', 2);
  await wait(`document.querySelector('[data-endpoint-window="n7"]') && !uiRenderer.hasPendingFrame()`);
  await measureUnchanged(client, '[data-apply-pc]', legacy);
  await click('[data-window-tab="services"]');
  await measureUnchanged(client, '[data-apply-services]', legacy);
  await click('[data-close-window]');
  await press('Escape');
  await wait('!state.selected && !uiRenderer.hasPendingFrame()');
  if (legacy) {
    await click('#saveBtn');
    await measureUnchanged(client, '#saveBtn', true);
  }
}

async function exerciseDrafts({ read, wait, click, press, type }, legacy = false) {
  const first = '.device[data-id="n1"]', second = '.device[data-id="n2"]';
  const select = async (selector, ctrl = false) => {
    await click(selector, 1, 0, 0, null, ctrl ? 2 : 0);
    await wait('!uiRenderer.hasPendingFrame()');
  };
  const selected = () => read(`Array.from(document.querySelectorAll('.device.selected'), item => item.dataset.id)`);
  const initial = await read('state.history.length');
  await select(first);
  const rounds = legacy ? 1 : points.at(-1);
  for (let i = 0; i < rounds; i++) {
    await select(second, true);
    assert.deepEqual(await selected(), legacy ? [] : ['n1', 'n2']);
    if (legacy) break;
    await select(second, true);
    assert.deepEqual(await selected(), ['n1']);
    if (points.includes(i + 1)) assert.equal(await read('state.history.length'), initial);
  }
  await select(first);
  await click('[data-tab="config"]');
  const edit = async value => {
    await click('#configEditor');
    await press('a');
    await type(value);
  };
  const editor = `document.querySelector('#configEditor').value`;
  const pending = 'EnspLab.lifecycleManager.getUnsavedState().hasDraft';
  await edit('sysname QA_DRAFT_ONE');
  await select(second);
  assert.match(await read(editor), /sysname PC2/);
  if (legacy) {
    assert.equal(await read(pending), false);
    await select(first);
    assert.doesNotMatch(await read(editor), /QA_DRAFT_ONE/);
    console.log('BASELINE r6：Ctrl 点击第二台后选区清空，换设备再返回丢失草稿');
    return;
  }
  assert.equal(await read(pending), true);
  await edit('sysname QA_DRAFT_TWO');
  await click('[data-template="empty"]');
  await wait(`document.activeElement.matches('[data-choice="review-drafts"]')`);
  await click('[data-choice="review-drafts"]');
  await wait(`!document.querySelector('.project-switch-dialog') && !uiRenderer.hasPendingFrame()`);
  assert.deepEqual(await selected(), ['n1']);
  assert.equal(await read(editor), 'sysname QA_DRAFT_ONE');
  const discard = async confirm => {
    await click('#discardConfigDraft');
    await wait(`document.activeElement.matches('.confirm-dialog-overlay .confirm-btn')`);
    if (confirm) await click('.confirm-dialog-overlay .confirm-btn'); else await press('Escape');
    await wait(`!document.querySelector('.confirm-dialog-overlay')`);
  };
  await discard(false);
  assert.equal(await read(editor), 'sysname QA_DRAFT_ONE');
  await discard(true);
  assert.match(await read(editor), /sysname PC1/);
  assert.equal(await read(pending), true);
  await select(second);
  assert.equal(await read(editor), 'sysname QA_DRAFT_TWO');
  await discard(true);
  assert.equal(await read(pending), false);
  assert.deepEqual(await read('[state.nodes[0].name,state.nodes[1].name,state.history.length]'), ['PC1', 'PC2', initial]);
  await click('[data-tab="cli"]');
  await press('Escape');
  await wait('!state.selected && !uiRenderer.hasPendingFrame()');
  console.log('PASS Ctrl 多选 32 次、设备草稿隔离、返回查看、取消与逐份放弃，零项目编辑');
}

async function exercisePortOwnership({ read, wait, click, press }, legacy = false) {
  await click('#startBtn');
  await wait(`document.querySelectorAll('.device .status-dot.running').length === 7`);
  await click('.device[data-name="Access_SW"]', 2);
  await click('[data-vrp-window="n3"] [data-window-tab="summary"]');
  const port = '[data-vrp-window="n3"] [data-window-panel="summary"] [data-port="0"]';
  const start = await read('state.history.length');
  for (let i = 1; i <= points.at(-1); i++) {
    await click('.device[data-name="AR_Border"]');
    await wait('state.selected?.id === "n5" && !uiRenderer.hasPendingFrame()');
    if (points.includes(i)) assert.equal(await read('state.history.length'), start);
  }
  const baseline = await read('state.history.length');
  const status = () => read(`[getNode('n3').interfaces[0].status, getNode('n5').interfaces[0].status,
    document.querySelector('${port}').textContent, state.history.length - ${baseline}]`);
  await click(port);
  await wait('!uiRenderer.hasPendingFrame()');
  const result = await status();
  if (legacy) {
    // 旧版的监听器数量取决于两个鼠标事件之间实际绘制了几帧，即便正反切换碰巧抵消也属于重复提交。
    assert.ok(result[3] > 1, `r5 未复现按钮串绑：${JSON.stringify(result)}`);
    console.log(`BASELINE r5：32 次选择后点击一次，新增 ${result[3]} 条历史，摘要口/选中设备首口 ${result[0]}/${result[1]}`);
    return;
  }
  assert.deepEqual(result, ['down', 'up', 'Down', 1], '摘要操作必须只改变所属设备一次');
  await press('z');
  await wait('!uiRenderer.hasPendingFrame()');
  assert.deepEqual(await status(), ['up', 'up', 'Up', 0]);
  await press('y');
  await wait('!uiRenderer.hasPendingFrame()');
  assert.deepEqual(await status(), ['down', 'up', 'Down', 1]);
  await click(port);
  await wait('!uiRenderer.hasPendingFrame()');
  assert.deepEqual(await status(), ['up', 'up', 'Up', 2]);
  await click('[data-vrp-window="n3"] [data-close-window]');
  console.log('PASS 32 次选择后摘要端口单击只记一条历史，撤销/重做和关闭同步');
}

async function exerciseInterleaving({ read, wait, click, press, type }, legacy = false) {
  const settled = () => wait('!uiRenderer.hasPendingFrame()');
  const history = () => read('state.history.length');
  const text = () => read(`document.querySelector('#configEditor').value`);
  const overwrite = async (selector, value) => {
    await click(selector);
    await press('a');
    await type(value);
  };
  const start = await history();
  await click('.device[data-name="Server1"]', 2);
  await wait(`state.selected?.id === 'n7' && !uiRenderer.hasPendingFrame() && document.querySelector('#pcIp-n7')`);
  await click('[data-tab="config"]');
  const original = await text();
  assert.match(original, /10\.10\.100\.10/);
  for (let i = 1; i <= points.at(-1); i++) {
    await click('#applyConfig');
    await settled();
    if (points.includes(i)) assert.equal((await history()) - start, legacy ? 1 : 0);
  }
  const extra = (await history()) - start;
  assert.equal(extra, legacy ? 1 : 0, '无编辑点击不应修改设备');
  const revised = original.replace('10.10.100.10', '10.10.100.15').replace('undo http server enable', 'http server enable port 8088 root wwwroot');
  await overwrite('#configEditor', revised);
  await click('#applyConfig');
  await settled();
  const actual = () => read(`[getNode('n7').interfaces[0].ip, getNode('n7').services.http.enabled, getNode('n7').services.http.port]`);
  const shown = () => read(`[document.querySelector('#pcIp-n7').value, document.querySelector('#srvHttpEnabled-n7').checked, Number(document.querySelector('#srvHttpPort-n7').value)]`);
  const fresh = ['10.10.100.15', true, 8088], stale = ['10.10.100.10', false, 80];
  assert.deepEqual(await actual(), fresh);
  assert.deepEqual(await shown(), legacy ? stale : fresh);
  if (legacy) {
    await click('[data-apply-pc]');
    await click('[data-window-tab="services"]');
    await click('[data-apply-services]');
    await settled();
    assert.deepEqual(await actual(), stale);
    console.log(`BASELINE r7：32 次未编辑应用新增 ${extra} 条历史；旧表单将新 IP 和 HTTP 端口写回原值`);
    return;
  }
  await click('[data-window-tab="services"]');
  await overwrite('#srvHttpPort-n7', '8099');
  await click('[data-apply-services]');
  await settled();
  assert.match(await text(), /http server enable port 8099/);
  assert.deepEqual(await actual(), await shown());
  await click('[data-close-window]');
  await press('z');
  await settled();
  assert.deepEqual(await actual(), fresh);
  await overwrite('#configEditor', revised + '\n! keep');
  await click('[data-tab="config"]');
  await press('z');
  await settled();
  assert.deepEqual(await actual(), stale);
  await overwrite('#configEditor', revised);
  assert.equal(await read('EnspLab.lifecycleManager.getUnsavedState().hasDraft'), true);
  await click('[data-template="empty"]');
  await wait(`document.querySelector('.project-switch-dialog [data-choice="apply-and-save"]')`);
  await press('Escape');
  await wait(`!document.querySelector('.project-switch-dialog')`);
  assert.equal(await text(), revised);
  await click('#discardConfigDraft');
  await click('.confirm-dialog-overlay .confirm-btn');
  await wait(`!document.querySelector('.confirm-dialog-overlay')`);
  assert.equal(await text(), original);
  assert.equal(await history(), start);
  await click('[data-tab="cli"]');
  await press('Escape');
  await settled();
  console.log('PASS 32 次无编辑应用零提交、文本和弹窗双向同步、跨撤销的草稿切换保护');
}

async function exercise(call, url, profile) {
  const client = await page(call, url);
  const { read, wait, click, press, type, send } = client;
  const pc = '.device[data-name="PC1"]', sw = '.device[data-name="Access_SW"]';
  await exerciseEmptyActions(client);
  await exerciseNoChanges(client);
  await exerciseInterleaving(client);
  await exerciseDrafts(client);
  await exercisePortOwnership(client);
  assert.deepEqual(await read(`(() => {
    const io = EnspLab.IO.Ensp, server = structuredClone(getNode('n7'));
    server.interfaces[1].status = 'down';
    const text = io.buildPcXml(server);
    const target = structuredClone(getNode('n7'));
    io.applyPcConfig(target, io.parsePcXml(text));
    let rejected = false;
    try { io.parsePcXml('<PC><FrameCfg>'); } catch (error) { rejected = error.message.includes('PC.xml'); }
    return [...target.interfaces.map(port => port.status), rejected];
  })()`), ['up', 'down', true], '真实 DOMParser 必须保留网卡故障并拒绝损坏的 XML');
  await click('#linkLayer .link');
  await wait(`document.getElementById('linkCable')`);
  await read(`document.getElementById('linkCable').focus()`); // 不弹出操作系统原生菜单
  for (const key of ['Backspace', 'Delete']) {
    assert.equal(await read('document.activeElement.id'), 'linkCable');
    await press(key);
    assert.ok(await read(`state.links.length === 6 && state.selected?.kind === 'link'`), `下拉框 ${key} 误删链路`);
  }
  console.log('PASS 启动、园区网、链路下拉框按键');

  const linkId = await read('state.selected.id');
  await click('#linkLatency');
  await press('a');
  await type('12');
  await click('#toggleLink', 1, 0, 100);
  await wait('!uiRenderer.hasPendingFrame()');
  assert.deepEqual(await read(`(() => {const link=getLink(${JSON.stringify(linkId)});return [link.latency,link.status]})()`),
    [12, 'down'], '修改时延后一次点击即可断开链路');
  await click('#toggleLink');
  await wait(`getLink(${JSON.stringify(linkId)}).status === 'up' && !uiRenderer.hasPendingFrame()`);

  await click(sw);
  for (const popup of [false, true]) {
    if (popup) {
      await click(sw, 2);
      await click('[data-window-tab="summary"]');
      await click('[data-window-tab="console"]');
    }
    const input = popup ? '[data-vrp-form] input' : '#cliInput';
    const output = `document.querySelector('${popup ? '[data-vrp-output]' : '#terminal'}').textContent`;
    const command = async text => {
      await click(input);
      const offset = await read(`${output}.length`);
      await type(text);
      await press('Enter');
      assert.equal(await read(`document.querySelector('${input}').value`), '', `${input} 未提交 ${text}`);
      return read(`${output}.slice(${offset})`);
    };
    assert.match(await command('sys'), /Enter system view/i);
    const before = await read('JSON.stringify(buildEditSnapshot())');
    for (const bad of ['stp mode bogus', 'stp priority -1', 'acl 3000 trailing']) {
      assert.match(await command(bad), /Error:/i, `${input} 未拒绝 ${bad}`);
      assert.ok(await read('JSON.stringify(buildEditSnapshot())') === before, `${bad} 污染配置`);
    }
    if (popup) {
      assert.doesNotMatch(await command('acl 3011'), /Error:/);
      await click('[data-window-tab="summary"]');
      await press('z');
      await wait(`!getNode('n3').acls['3011'] && state.redoHistory.length === 1`);
      await click('[data-window-tab="console"]');
      assert.match(await command('rule 5 deny ip'), /Error:.*no longer exists/i);
      assert.ok(await read(`!getNode('n3').acls['3011'] && state.redoHistory.length === 1`), '过期会话写回了已撤销的 ACL');
      await click('[data-close-window]');
    }
  }
  console.log('PASS 底部及弹窗 CLI、切换页签、Enter、拒绝非法 STP/ACL 且配置不变');

  await click(sw);
  await press('?');
  await wait(`document.querySelector('.shortcuts-panel-overlay')`);
  await press('Delete');
  await press('Escape');
  await wait(`!document.querySelector('.shortcuts-panel-overlay')`);
  assert.equal(await read('state.nodes.length'), 7);
  await press('?');
  const reopened = await read(`!!document.querySelector('.shortcuts-panel-overlay')`);
  if (reopened) await press('?');
  await delay(250);
  const toggledOff = await read(`!document.querySelector('.shortcuts-panel-overlay')`);
  if (!toggledOff) await press('Escape');

  await click('.device[data-name="Server1"]', 2);
  await click('[data-window-tab="services"]');
  assert.ok(await read(`document.querySelector('[data-endpoint-window="n7"]').getBoundingClientRect().bottom <= innerHeight + 1`),
    '服务窗口超出浏览器可视区');
  const serviceFields = () => read(`[document.querySelector('#srvHttpPort-n7').value, document.querySelector('#srvHttpEnabled-n7').checked]`);
  const changePort = async port => {
    await click('#srvHttpPort-n7');
    await press('a');
    await type(port);
    await click('[data-apply-services]');
  };
  assert.deepEqual(await serviceFields(), ['80', false]);
  await click('#srvHttpEnabled-n7');
  await changePort('8088');
  await wait(`getNode('n7').services.http.port === 8088`);
  await press('z');
  await wait(`getNode('n7').services.http.port === 80 && !uiRenderer.hasPendingFrame()`);
  const undone = await serviceFields();
  await press('y');
  await wait(`getNode('n7').services.http.port === 8088 && !uiRenderer.hasPendingFrame()`);
  const redone = await serviceFields();
  await changePort('70000');
  const port = await read(`getNode('n7').services.http.port`);
  await click('[data-close-window]');
  assert.deepEqual({ reopened, toggledOff, undone, redone, port },
    { reopened: true, toggledOff: true, undone: ['80', false], redone: ['8088', true], port: 8088 });
  console.log('PASS 帮助面板 Esc 后重开、问号切换，服务弹窗跟随撤销重做、拒绝非法端口');

  await click('.device[data-name="PC2"]');
  const powerResults = [];
  for (const [selector, value] of [['#nodeName', 'QA_PC2'], ['#nodeIp', '192.168.20.11']]) {
    await click(selector);
    await press('a');
    await type(value);
    await click('#nodePower', 1, 0, 100);
    await wait('!uiRenderer.hasPendingFrame()');
    const running = await read(`getNode('n2').running`);
    powerResults.push(running);
    if (!running) await click('#nodePower');
    await wait(`getNode('n2').running && !uiRenderer.hasPendingFrame()`);
  }
  assert.deepEqual(await read(`[getNode('n2').name,getNode('n2').interfaces[0].ip,getNode('n1').interfaces[0].ip]`),
    ['QA_PC2','192.168.20.11','192.168.10.10']);

  const oldX = await read('state.nodes[0].x');
  await click(pc, 1, 36);
  assert.ok(await read('state.nodes[0].x') > oldX, '拖动未提交');
  await click(pc, 2);
  await click('#pcMac-n1');
  await read(`document.activeElement.select()`);
  await type('00-11-22-33-44-55');
  await click('[data-apply-pc]');
  await click('[data-close-window]');
  await click(pc);
  await press('c');
  await press('v');
  await wait(`document.querySelectorAll('.device').length === 8`);
  assert.ok(await read(`state.selected?.id === state.nodes.at(-1).id && state.multiSelected.length === 0
    && document.querySelectorAll('.device.selected').length === 1 && document.querySelector('#nodeName')?.value === state.nodes.at(-1).name`),
    '单台粘贴后的选择、设备高亮和属性栏不同步');
  const macs = await read('state.nodes.map(nodeMac)');
  assert.equal(macs[0], '001122334455');
  assert.equal(new Set(macs).size, 8, '复制后 MAC 重复');
  const dragStart = await read('getNode("n1").x');
  await click(pc, 1, 27, 0, async () => {
    assert.ok(await read('EnspLab.canvasController.isDragging()'), '没有进入拖动状态');
    await press('z');
    await wait('state.nodes.length === 7 && state.redoHistory.length === 1');
  });
  await wait(`document.querySelectorAll('.device').length === 7`);
  assert.deepEqual(await read('[getNode("n1").x, state.redoHistory.length, EnspLab.canvasController.isDragging()]'), [dragStart, 1, false]);
  await press('y');
  await wait(`document.querySelectorAll('.device').length === 8`);
  assert.deepEqual(await read('state.nodes.map(nodeMac)'), macs);
  const editBaseline = await read('JSON.stringify(buildEditSnapshot())');
  for (let i = 1; i <= points.at(-1); i++) {
    await press('z');
    assert.equal(await read('state.nodes.length'), 7);
    await press('y');
    assert.equal(await read('state.nodes.length'), 8);
    if (points.includes(i)) {
      assert.ok(await read('JSON.stringify(buildEditSnapshot())') === editBaseline, `撤销重做第 ${i} 次漂移`);
      assert.equal(await read(`document.querySelectorAll('.device').length`), 8);
    }
  }
  console.log('PASS 过期 ACL 拦截、按住鼠标跨撤销、32 次撤销与重做闭环');
  console.log('PASS 拖动、配置显式 MAC、复制粘贴、撤销与重做');

  await click(pc);
  const id = await read('state.project.id');
  await wait(`JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2'))?.nodes.length === 8`);
  await click('#exportBtn');
  const download = join(profile, 'ensp-web-lab.json');
  await until('下载 JSON', () => existsSync(download));
  const exported = JSON.parse(readFileSync(download, 'utf8'));
  assert.deepEqual([exported.version, exported.project.id, exported.nodes.length], [2, id, 8]);
  for (const choice of ['escape', 'cancel', 'save']) {
    await click('[data-template="empty"]');
    await wait(`document.activeElement.matches('.project-switch-dialog [data-choice="save"]')`);
    assert.deepEqual(await read(`Array.from(document.querySelectorAll('.project-switch-dialog [data-choice]'), el => el.dataset.choice).sort()`), ['cancel','discard','save']);
    if (choice === 'escape') {
      await press('Delete');
      await press('Escape');
    } else await click(`.project-switch-dialog [data-choice="${choice}"]`);
    await wait(`!document.querySelector('.project-switch-dialog')`);
    if (choice !== 'save') {
      assert.deepEqual(await read('[state.project.id,state.nodes.length,state.links.length,state.selected?.id]'), [id,8,6,'n1'], `模态 ${choice} 改变画布`);
      assert.equal(await read(`JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2') || '[]').length`), 0);
    }
  }
  await wait(`state.nodes.length === 0 && !document.querySelector('.device')`);
  const saved = await read(`JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2'))[0]`);
  assert.deepEqual([saved.id, saved.data.nodes.length, saved.data.links.length], [id,8,6]);
  await wait(`JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2'))?.nodes.length === 0`);
  console.log('PASS 三选一弹窗、Delete 防穿透、Esc/取消保留原选区、保存切换与历史记录');

  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#importFile' });
  await send('DOM.setFileInputFiles', { nodeId, files: [download] });
  await wait(`state.project.id === ${JSON.stringify(id)} && state.nodes.length === 8`);
  assert.deepEqual(await read('state.nodes.map(nodeMac)'), macs);
  await wait(`JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2'))?.nodes.length === 8`);
  // Page.reload 返回时旧文档可能还在，先等导航提交，避免旧页面的 8 台设备造成假阳性。
  const loader = async () => (await send('Page.getFrameTree')).frameTree.frame.loaderId;
  const previous = await loader();
  await send('Page.reload');
  await until('刷新未切换到新文档', async () => (await loader()) !== previous);
  await wait(`document.readyState === 'complete' && document.querySelectorAll('.device').length === 8 && state.project.id === ${JSON.stringify(id)}`);
  assert.deepEqual(await read('state.nodes.map(nodeMac)'), macs);
  console.log('PASS JSON 真实下载、文件输入框导入、刷新后恢复身份和 MAC');

  await click('#saveBtn');
  await wait(`!uiRenderer.hasPendingFrame() && document.querySelector('#projectSelect')?.value === state.project.id`);
  await measureUnchanged(client, '#saveBtn', false);
  await exercisePopupSaves(client);
  const width = await read('state.stage.width');
  await click('#growStageSize');
  // 等待属性栏的下一帧重建完毕，避免在按下和松开之间替换加载按钮。
  await wait(`state.stage.width > ${width} && document.querySelector('#stageWidthInput')?.valueAsNumber === state.stage.width`);
  const changedWidth = await read('state.stage.width');
  assert.equal(await read(`document.querySelector('#projectSelect').value`), id);
  assert.equal(await read(`EnspLab.lifecycleManager.getUnsavedState().needsSwitchConfirm`), true);
  await click('#loadNamedProject');
  await wait(`document.activeElement.matches('.project-switch-dialog [data-choice="save"]')`);
  await click('.project-switch-dialog [data-choice="save"]');
  await wait(`!document.querySelector('.project-switch-dialog')`);
  await delay(750);
  assert.deepEqual(await read(`[state.stage.width, JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2'))[0].data.stage.width,
    JSON.parse(localStorage.getItem('ensp-web-lab-autosave-v2')).stage.width]`), [changedWidth, changedWidth, changedWidth]);
  await click('[data-tab="config"]');
  await click('#configEditor');
  await press('a');
  await type('# QA draft');
  await click('#projectNameInput');
  await press('a');
  await type('QA-copy.lab');
  await click('#saveProjectCopy', 1, 0, 100);
  await wait('!uiRenderer.hasPendingFrame()');
  const copied = await read(`state.project.id !== ${JSON.stringify(id)} && state.project.name === 'QA-copy.lab'`);
  assert.deepEqual({ powerResults, copied }, { powerResults: [false, false], copied: true }, '输入框失焦后的首次按钮点击不能丢失');
  assert.equal(await read(`JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2')).find(item => item.id === ${JSON.stringify(id)}).name`), saved.name);
  console.log('PASS 修改设备名/IP 后直接点电源，改项目名后直接另存；一次点击生效，原历史项目不变');
  await click('[data-template="empty"]');
  await wait(`document.querySelector('.project-switch-dialog [data-choice="apply-and-save"]')`);
  await press('Escape');
  await wait(`!document.querySelector('.project-switch-dialog')`);
  assert.equal(await read(`document.querySelector('#configEditor').value`), '# QA draft');
  console.log('PASS 保存并重开同一历史项目，画布/历史/自动存档一致，另存后草稿仍受保护');

  await exerciseVrpLab(client);
  await exerciseOperations(client);
  await exerciseHandoff(client);
  await exerciseOptions(client);
  await exerciseBranchTransfer(client);
  await exerciseViews(client);
  await exerciseCommands(client);
  await exerciseTransientControls(client);
  await exerciseLayout(client, false, call, url);
  await exerciseFirstSave(client, false, call, url);
  await exerciseOwnership(client, false, call, url);
  await exerciseBoundaries(client);

  // 先确认真实端口变更已落盘，再单独制造跨页竞争。B 写入截断原文，A 仍保留之前加载的有效工程。
  const recovery = await page(call, url, `
    localStorage.setItem('ensp-web-lab-autosave-v2', '{"damaged":');
    localStorage.setItem('ensp-web-lab-ui-v1', JSON.stringify({openWindows:[null,123,
      {kind:'endpoint',id:'n2',projectId:'other-project'},{kind:'vrp',id:'n2'},
      {kind:'endpoint',id:'n1',left:'bad',top:'NaN'},{kind:'endpoint',id:'n1'}]}));`);
  await recovery.wait(`document.querySelector('#corruptBackupBanner') && document.querySelector('[data-endpoint-window="n1"]')`);
  assert.equal(await recovery.read(`document.querySelectorAll('.device-window').length`), 1, '不恢复过期、类型错误或重复的窗口');
  await recovery.click('[data-close-window]');
  await recovery.click('#saveBtn');
  // 后台标签的计时器可能被节流，不能只读一次存储就声称已保护。
  for (let i = 1; i <= points.at(-1); i++) {
    await read(`addAnnotationAt({x:${120 + i},y:110})`);
    if (i === 1) await recovery.read(`localStorage.setItem('ensp-web-lab-autosave-v2', '{"damaged":')`);
    if (!points.includes(i)) continue;
    await delay(850);
    await wait(`EnspLab.storageManager.isCorruptBackupActive() && document.querySelector('#corruptBackupBanner')`);
    assert.equal(await read('state.annotations.length'), i);
    assert.ok(await recovery.read(`localStorage.getItem('ensp-web-lab-autosave-v2') === '{"damaged":'`), `跨页第 ${i} 次覆盖损坏原文`);
  }
  assert.equal(await recovery.read(`JSON.parse(localStorage.getItem('ensp-web-lab-projects-v2'))[0].data.nodes.length`), 7);
  console.log('PASS 损坏存档保护、同源双页六点原文保护、异常窗口列表跳过无效项并恢复正常窗口');
}

async function main() {
  const { values } = parseArgs({ options: { browser: { type: 'string', default: 'chrome' }, http: { type: 'boolean' }, 'compare-r5': { type: 'boolean' }, 'compare-r6': { type: 'boolean' }, 'compare-r7': { type: 'boolean' }, 'compare-r8': { type: 'boolean' }, 'compare-r9': { type: 'boolean' }, 'compare-r10': { type: 'boolean' }, 'compare-r11': { type: 'boolean' }, 'compare-r12': { type: 'boolean' }, 'compare-r13': { type: 'boolean' }, 'compare-r14': { type: 'boolean' }, 'compare-r15': { type: 'boolean' }, 'compare-r16': { type: 'boolean' }, 'compare-r17': { type: 'boolean' }, 'compare-r18': { type: 'boolean' }, 'compare-r19': { type: 'boolean' }, 'compare-r20': { type: 'boolean' }, 'compare-r21': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) return console.log(usage);
  if (!['chrome','edge'].includes(values.browser)) throw new Error(usage);
  if (Number(process.versions.node.split('.')[0]) < 22 || typeof WebSocket === 'undefined') throw new Error('需要 Node 22+ 内置 WebSocket');
  const exe = browserPath(values.browser);
  for (const [tag, probe] of [['r5', exercisePortOwnership], ['r6', exerciseDrafts], ['r7', exerciseInterleaving], ['r8', exerciseNoChanges], ['r9', exerciseEmptyActions], ['r10', exerciseBoundaries], ['r11', exerciseOwnership], ['r12', exerciseFirstSave], ['r13', exerciseLayout], ['r14', exerciseTransientControls], ['r15', exerciseCommands], ['r16', exerciseViews], ['r17', exerciseVrpLab], ['r18', exerciseOperations], ['r19', exerciseHandoff], ['r20', exerciseOptions], ['r21', exerciseBranchTransfer]]) {
    if (!values[`compare-${tag}`]) continue;
    if (!values.http) throw Error('历史包对照只使用本机回环静态页，请加 --http');
    const { readFrozenAssets } = await import('./release-assets.mjs');
    const assets = await readFrozenAssets(tag);
    await withLocalPage(null, true, href => withBrowser(exe, async call => probe(await page(call, href), true, call, href)), assets);
  }
  for (const file of ['index.html', 'cf_ver/public/index.html']) {
    const url = new URL(`../${file}`, import.meta.url);
    console.log(`\n${values.browser} ${url}`);
    assert.ok(existsSync(url), `缺少 ${file}`);
    await withLocalPage(url, values.http, href => withBrowser(exe, (call, profile) => exercise(call, href, profile)));
  }
  console.log(`PASS ${values.browser} root + CF (${values.http ? 'loopback HTTP' : 'file://'})`);
}
export { withLocalPage, withBrowser, page, browserPath, delay, managementTerminal, until };
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error('FAIL', error.stack); process.exitCode = 1; });
}
