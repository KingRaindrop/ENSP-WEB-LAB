(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Utils) throw new Error("EnspLab.Store 依赖 Constants 与 Utils。");

  function createStore() {
    const project = {
      meta: {
        id: "enterprise-campus",
        name: "EnterpriseCampus.lab",
        createdAt: new Date().toISOString(),
        updatedAt: ""
      },
      stage: { width: 1800, height: 1100 },
      nodes: [],
      links: [],
      annotations: [],
      counters: { node: 1, link: 1, packet: 1, text: 1 }
    };

    const runtime = {
      running: false,
      seconds: 0,
      packets: [],
      events: [],
      corruptedSavedRaw: ""
    };

    const ui = {
      deviceCategory: "router",
      selected: null,
      multiSelected: [],
      multiAnnotations: [],
      clipboard: null,
      pendingOpenWindows: [],
      tool: "select",
      pendingLink: null,
      pendingPing: null,
      contextPingSource: null,
      zoom: 1
    };

    const history = {
      stack: [],
      redoStack: [],
      restoring: false,
      lastJson: ""
    };

    const bottomSession = {
      nodeId: undefined,
      mode: "user",
      iface: null,
      vlan: null,
      ospf: null,
      area: null,
      acl: null,
      pool: null,
      userInterface: null,
      rip: null,
      history: [],
      index: 0
    };

    const revisions = {
      projectRev: 0,
      editRev: 0,
      networkRev: 0,
      runtimeRev: 0,
      uiRev: 0,
      loadSeq: 0
    };

    const listeners = new Set();
    let batchDepth = 0;
    let pendingChanges = [];

    function emit(change) {
      if (batchDepth > 0) {
        pendingChanges.push(change);
        return;
      }
      listeners.forEach((callback) => callback(change));
    }

    function commit(kind, mutator, meta = {}) {
      const result = typeof mutator === "function" ? mutator({ project, runtime, ui, history, bottomSession, revisions }) : undefined;
      if (kind === "project" || kind === "project-replace" || kind === "history-restore") {
        revisions.projectRev += 1;
        if (meta.effectiveEdit !== false) revisions.editRev += 1;
        if (meta.network !== false) revisions.networkRev += 1;
      } else if (kind === "runtime") {
        revisions.runtimeRev += 1;
        if (meta.network) revisions.networkRev += 1;
      } else if (kind === "ui") {
        revisions.uiRev += 1;
      }
      emit({ kind, meta, revisions: { ...revisions } });
      return result;
    }

    // 普通异步操作只捕获当前身份，不打断同一项目中已在读取的文件。
    function captureEdit() {
      return { projectId: project.meta.id, editRev: revisions.editRev };
    }

    function isEditCurrent(stamp) {
      return stamp.projectId === project.meta.id && stamp.editRev === revisions.editRev;
    }

    // F01.7 异步加载凭证：同时绑定加载序号、当前项目身份与有效编辑修订号
    function createLoadGuard() {
      const loadSeq = ++revisions.loadSeq;
      return { loadSeq, ...captureEdit() };
    }

    function isLoadGuardValid(guard) {
      if (!guard) return true;
      if (typeof guard === "number") return guard === revisions.loadSeq;
      return guard.loadSeq === revisions.loadSeq && isEditCurrent(guard);
    }

    function batch(callback, flushMeta = {}) {
      batchDepth += 1;
      try {
        return callback();
      } finally {
        batchDepth -= 1;
        if (batchDepth === 0) {
          const drained = pendingChanges;
          pendingChanges = [];
          if (drained.length || flushMeta.force) {
            emit({ kind: flushMeta.kind || "batch", changes: drained, meta: flushMeta, revisions: { ...revisions } });
          }
        }
      }
    }

    function subscribe(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    }

    // 兼容层：向既有代码与测试暴露分域支撑的 state 门面，确保同一字段仅有一个真实来源。
    const legacyState = {};
    const bind = (prop, target, key = prop) => {
      Object.defineProperty(legacyState, prop, {
        enumerable: true,
        configurable: true,
        get() { return target[key]; },
        set(v) { target[key] = v; }
      });
    };

    bind("project", project, "meta");
    bind("stage", project, "stage");
    bind("nodes", project, "nodes");
    bind("links", project, "links");
    bind("annotations", project, "annotations");
    bind("counters", project, "counters");

    bind("running", runtime, "running");
    bind("seconds", runtime, "seconds");
    bind("packets", runtime, "packets");
    bind("events", runtime, "events");
    bind("corruptedSavedRaw", runtime, "corruptedSavedRaw");

    bind("deviceCategory", ui, "deviceCategory");
    bind("selected", ui, "selected");
    bind("multiSelected", ui, "multiSelected");
    bind("multiAnnotations", ui, "multiAnnotations");
    bind("clipboard", ui, "clipboard");
    bind("pendingOpenWindows", ui, "pendingOpenWindows");
    bind("tool", ui, "tool");
    bind("pendingLink", ui, "pendingLink");
    bind("pendingPing", ui, "pendingPing");
    bind("contextPingSource", ui, "contextPingSource");
    bind("zoom", ui, "zoom");

    bind("history", history, "stack");
    bind("redoHistory", history, "redoStack");
    bind("historyRestoring", history, "restoring");
    bind("lastHistoryJson", history, "lastJson");

    bind("cliNodeId", bottomSession, "nodeId");
    bind("cliMode", bottomSession, "mode");
    bind("cliInterface", bottomSession, "iface");
    bind("cliVlan", bottomSession, "vlan");
    bind("cliOspf", bottomSession, "ospf");
    bind("cliArea", bottomSession, "area");
    bind("cliAcl", bottomSession, "acl");
    bind("cliPool", bottomSession, "pool");
    bind("cliUserInterface", bottomSession, "userInterface");
    bind("cliRip", bottomSession, "rip");
    bind("cliHistory", bottomSession, "history");
    bind("cliIndex", bottomSession, "index");

    return {
      domains: { project, runtime, ui, history, bottomSession },
      revisions,
      legacyState,
      commit,
      batch,
      subscribe,
      isBatching: () => batchDepth > 0,
      bumpLoadSeq: () => ++revisions.loadSeq,
      getLoadSeq: () => revisions.loadSeq,
      captureEdit,
      isEditCurrent,
      createLoadGuard,
      isLoadGuardValid,
      bumpNetworkRev: () => ++revisions.networkRev
    };
  }

  ns.Store = { createStore };
})(typeof globalThis !== "undefined" ? globalThis : window);
