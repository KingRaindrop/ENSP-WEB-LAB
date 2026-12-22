import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

// 每个测试独立加载页面原始脚本。不运行浏览器、不连接网络，不改写应用业务函数。
function makeEvent(type, target, extra = {}) {
  const ev = {
    type,
    target,
    currentTarget: target,
    defaultPrevented: false,
    _stopped: false,
    _stoppedImmediate: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this._stopped = true; },
    stopImmediatePropagation() {
      this._stoppedImmediate = true;
      this._stopped = true;
    },
    ...extra
  };
  return ev;
}

export function createMockElement(tagName = 'div') {
  const listeners = new Map();
  const classes = new Set();
  let htmlValue = '';
  const el = {
    tagName: String(tagName || 'div').toUpperCase(),
    id: '',
    value: '',
    textContent: '',
    get innerHTML() { return htmlValue; },
    set innerHTML(v) {
      htmlValue = String(v ?? '');
      this.children.forEach((child) => { if (child) child.parentElement = null; });
      this.children.length = 0;
    },
    className: '',
    dataset: {},
    attributes: new Map(),
    children: [],
    parentElement: null,
    style: { setProperty(k, v) { this[k] = v; } },
    selectionStart: 0,
    selectionEnd: 0,
    hidden: false,
    checked: false,
    focused: false,
    classList: {
      add(...names) { names.forEach((n) => classes.add(n)); },
      remove(...names) { names.forEach((n) => classes.delete(n)); },
      toggle(name, force) {
        const next = force === undefined ? !classes.has(name) : Boolean(force);
        if (next) classes.add(name); else classes.delete(name);
        return next;
      },
      contains: (name) => classes.has(name)
    },
    addEventListener(type, callback) {
      if (typeof callback !== 'function') return;
      if (!listeners.has(type)) listeners.set(type, []);
      const list = listeners.get(type);
      if (!list.includes(callback)) list.push(callback);
    },
    removeEventListener(type, callback) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(callback);
      if (idx >= 0) list.splice(idx, 1);
    },
    listenerCount(type) {
      return type ? (listeners.get(type)?.length || 0) : Array.from(listeners.values()).reduce((s, l) => s + l.length, 0);
    },
    dispatchEvent(event) {
      const ev = typeof event === 'string' ? makeEvent(event, this) : event;
      if (!ev.target) {
        try { Object.defineProperty(ev, 'target', { value: this, configurable: true }); } catch {}
      }
      if (!ev.currentTarget) {
        try { Object.defineProperty(ev, 'currentTarget', { value: this, configurable: true }); } catch {}
      }
      if (typeof ev.stopImmediatePropagation !== 'function') {
        ev.stopImmediatePropagation = () => { ev._stoppedImmediate = true; ev._stopped = true; };
      } else {
        const orig = ev.stopImmediatePropagation.bind(ev);
        ev.stopImmediatePropagation = () => { ev._stoppedImmediate = true; ev._stopped = true; orig(); };
      }
      const list = [...(listeners.get(ev.type) || [])];
      let lastResult;
      const promises = [];
      for (const fn of list) {
        if (ev._stoppedImmediate) break;
        const res = fn.call(this, ev);
        lastResult = res;
        if (res && typeof res.then === 'function') promises.push(res);
      }
      if (promises.length === 1) return promises[0];
      if (promises.length > 1) return Promise.all(promises);
      return lastResult;
    },
    emit(type, extra = {}) {
      return this.dispatchEvent(makeEvent(type, this, extra));
    },
    click() {
      return this.emit('click');
    },
    setAttribute(name, value) { this.attributes.set(name, String(value)); },
    getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; },
    focus() {
      this.focused = true;
      if (this._ownerDocument) this._ownerDocument.activeElement = this;
    },
    blur() {
      this.focused = false;
      if (this._ownerDocument && this._ownerDocument.activeElement === this) this._ownerDocument.activeElement = null;
    },
    setSelectionRange(start, end) {
      this.selectionStart = Number(start) || 0;
      this.selectionEnd = Number(end ?? start) || 0;
    },
    append(...nodes) { nodes.forEach((n) => this.appendChild(n)); },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentElement = this;
        this.children.push(child);
      }
      return child;
    },
    remove() {
      if (this.parentElement && Array.isArray(this.parentElement.children)) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
      this.parentElement = null;
    },
    closest: () => null,
    scrollIntoView() {},
    scrollTo() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    getBoundingClientRect: () => ({ height: 190, width: 1024, left: 0, top: 0 }),
    scrollLeft: 0,
    scrollTop: 0,
    scrollWidth: 0,
    scrollHeight: 0,
    clientWidth: 1024,
    clientHeight: 768
  };
  return el;
}

// 测试侧记录实际加载的资源入口，避免在浏览器命名空间中插入观测字段。
const labPages = new WeakMap();
export function labPage(context) { return labPages.get(context); }

export function createLab({ cloud = false, cloudSync = false, manualRaf = false, initialStorage = null, readAsset = null } = {}) {
  const elements = new Map();
  const storage = new Map();
  if (initialStorage && typeof initialStorage === 'object') {
    for (const [k, v] of Object.entries(initialStorage)) {
      if (v !== undefined && v !== null) storage.set(k, String(v));
    }
  }
  const get = (id) => {
    if (!elements.has(id)) {
      const el = createMockElement();
      el.id = id;
      el._ownerDocument = document;
      el.parentElement = createMockElement('div');
      elements.set(id, el);
    }
    return elements.get(id);
  };
  const body = createMockElement('body');
  const document = {
    ...createMockElement('document'),
    documentElement: createMockElement('html'),
    head: createMockElement('head'),
    body,
    activeElement: null,
    readyState: 'complete',
    getElementById: (id) => id === 'cfFab' && !elements.has(id) ? null : get(id),
    querySelector: (selector) => selector === '.toast' ? null : get(selector),
    querySelectorAll: () => [],
    createElement: (tag) => { const e = createMockElement(tag); e._ownerDocument = document; return e; },
    createElementNS: (_ns, tag) => { const e = createMockElement(tag); e._ownerDocument = document; return e; }
  };
  const origBodyAppend = body.appendChild.bind(body);
  document.body.appendChild = (el) => {
    origBodyAppend(el);
    if (el.id) elements.set(el.id, el);
    if (el.className === 'toast') document.lastToast = el.textContent;
    return el;
  };

  // 存储写入计数与故障注入钩子
  let writeHook = null;
  const storageStats = {
    sets: 0,
    removes: 0,
    byKey: Object.create(null),
    history: [],
    reset() {
      this.sets = 0;
      this.removes = 0;
      this.byKey = Object.create(null);
      this.history = [];
    },
    setWriteHook(fn) { writeHook = typeof fn === 'function' ? fn : null; }
  };
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => {
      const str = String(value);
      if (writeHook) writeHook(key, str);
      storage.set(key, str);
      storageStats.sets += 1;
      storageStats.byKey[key] = (storageStats.byKey[key] || 0) + 1;
      storageStats.history.push({ op: 'set', key, bytes: str.length });
    },
    removeItem: (key) => {
      storage.delete(key);
      storageStats.removes += 1;
      storageStats.history.push({ op: 'remove', key, bytes: 0 });
    },
    clear: () => { storage.clear(); }
  };

  // 可推进虚拟时钟与 rAF 队列（默认同步执行 rAF 以兼容现有单测）
  let now = 0;
  let nextTimerId = 1;
  let autoFlushRaf = !manualRaf;
  const timers = new Map();
  const rafs = new Map();
  const setTimeoutMock = (fn, delay = 0) => {
    const id = nextTimerId++;
    timers.set(id, { id, fn, type: 'timeout', runAt: now + Math.max(0, Number(delay) || 0) });
    return id;
  };
  const clearTimeoutMock = (id) => { timers.delete(id); };
  const setIntervalMock = (fn, interval = 0) => {
    const id = nextTimerId++;
    const step = Math.max(1, Number(interval) || 1);
    timers.set(id, { id, fn, type: 'interval', interval: step, runAt: now + step });
    return id;
  };
  const clearIntervalMock = (id) => { timers.delete(id); };
  const requestAnimationFrameMock = (fn) => {
    const id = nextTimerId++;
    if (autoFlushRaf) {
      fn(now);
      return id;
    }
    rafs.set(id, fn);
    return id;
  };
  const cancelAnimationFrameMock = (id) => { rafs.delete(id); };
  const clock = {
    now: () => now,
    setManualRaf(flag) { autoFlushRaf = !flag; },
    activeTimeouts: () => Array.from(timers.values()).filter((t) => t.type === 'timeout').length,
    activeIntervals: () => Array.from(timers.values()).filter((t) => t.type === 'interval').length,
    activeRafs: () => rafs.size,
    flushRaf() {
      const batch = Array.from(rafs.entries());
      rafs.clear();
      for (const [, fn] of batch) fn(now);
      return batch.length;
    },
    tick(ms) {
      const target = now + Math.max(0, Number(ms) || 0);
      let guard = 0;
      while (guard < 5000) {
        let due = null;
        for (const item of timers.values()) {
          if (item.runAt <= target && (!due || item.runAt < due.runAt || (item.runAt === due.runAt && item.id < due.id))) {
            due = item;
          }
        }
        if (!due) break;
        guard += 1;
        now = due.runAt;
        if (due.type === 'timeout') {
          timers.delete(due.id);
        } else {
          due.runAt = now + due.interval;
        }
        due.fn();
      }
      now = target;
      if (autoFlushRaf && rafs.size) clock.flushRaf();
    },
    flushTimeouts() {
      const pending = Array.from(timers.values()).filter((t) => t.type === 'timeout');
      if (!pending.length) return;
      const maxAt = Math.max(...pending.map((t) => t.runAt));
      if (maxAt >= now) clock.tick(maxAt - now);
    }
  };

  const windowTarget = createMockElement('window');
  const context = vm.createContext({
    console, document, localStorage, sessionStorage: localStorage, crypto: webcrypto,
    TextEncoder, TextDecoder, Blob, File, Response, DecompressionStream, structuredClone,
    Event, CustomEvent, URL,
    innerHeight: 900, innerWidth: 1440,
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
    dispatchEvent: windowTarget.dispatchEvent.bind(windowTarget),
    getComputedStyle: () => ({ getPropertyValue: () => '190' }),
    setInterval: setIntervalMock,
    clearInterval: clearIntervalMock,
    setTimeout: setTimeoutMock,
    clearTimeout: clearTimeoutMock,
    requestAnimationFrame: requestAnimationFrameMock,
    cancelAnimationFrame: cancelAnimationFrameMock
  });
  labPages.set(context, readAsset ? 'snapshot' : cloud ? 'cf' : 'root');
  context.window = context;
  context.clock = clock;
  context.storageStats = storageStats;
  context.rawStorage = storage;
  context.createMockElement = createMockElement;
  const root = new URL(cloud ? '../cf_ver/public/' : '../', import.meta.url);
  // 差异测试只执行预先校验过的历史资源快照，不在校验之后再次读取磁盘。
  const read = readAsset ?? ((file) => readFileSync(new URL(file, root), 'utf8'));
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, file] of html.matchAll(/<script src="\.\/(.*?)"/g)) {
    vm.runInContext(read(file), context, { filename: file, timeout: 4000 });
  }
  if (cloud && cloudSync && !html.includes('./cf-sync.js')) {
    vm.runInContext(read('cf-sync.js'), context, { filename: 'cf-sync.js', timeout: 4000 });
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
