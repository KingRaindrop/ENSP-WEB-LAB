import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

// 每个测试独立加载页面原始脚本。不运行浏览器、不连接网络，不改写应用业务函数。
function element() {
  const listeners = new Map();
  return {
    value: '', textContent: '', dataset: {}, style: { setProperty() {} },
    classList: { toggle() {}, contains: () => false, add() {}, remove() {} },
    addEventListener(type, callback) { listeners.set(type, callback); },
    emit(type) { return listeners.get(type)?.({ target: this, preventDefault() {} }); },
    setAttribute() {}, append() {}, appendChild() {}, remove() {},
    querySelectorAll: () => [], querySelector: () => null,
    getBoundingClientRect: () => ({ height: 190 }),
    scrollLeft: 0, scrollTop: 0, clientWidth: 1024, clientHeight: 768
  };
}

export function createLab({ cloud = false, cloudSync = false } = {}) {
  const elements = new Map();
  const storage = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const document = {
    ...element(), documentElement: element(), head: element(), body: element(), readyState: 'complete',
    getElementById: (id) => id === 'cfFab' && !elements.has(id) ? null : get(id),
    querySelector: (selector) => selector === '.toast' ? null : get(selector),
    createElement: element, createElementNS: element
  };
  document.body.appendChild = (el) => {
    if (el.id) elements.set(el.id, el);
    if (el.className === 'toast') document.lastToast = el.textContent;
  };
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key)
  };
  const context = vm.createContext({
    console, document, localStorage, sessionStorage: localStorage, crypto: webcrypto,
    TextEncoder, TextDecoder, Blob, Response, DecompressionStream, structuredClone,
    innerHeight: 900, innerWidth: 1440, addEventListener() {},
    getComputedStyle: () => ({ getPropertyValue: () => '190' }),
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: (fn) => fn()
  });
  context.window = context;
  const root = new URL(cloud ? '../cf_ver/public/' : '../', import.meta.url);
  const html = readFileSync(new URL('index.html', root), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, file] of html.matchAll(/<script src="\.\/(.*?)"/g)) {
    vm.runInContext(readFileSync(new URL(file, root), 'utf8'), context, { filename: file, timeout: 4000 });
  }
  if (cloud && cloudSync && !html.includes('./cf-sync.js')) {
    vm.runInContext(readFileSync(new URL('cf-sync.js', root), 'utf8'), context, { filename: 'cf-sync.js', timeout: 4000 });
  }
  context.state = vm.runInContext('state', context);
  context.startLab = (name) => {
    context.loadTemplate(name);
    context.startSimulation();
    return context.state.nodes;
  };
  context.cli = (node, ...commands) => {
    context.handleNodeClick(node.id);
    for (const cmd of commands) context.runCommand(cmd);
  };
  return context;
}
