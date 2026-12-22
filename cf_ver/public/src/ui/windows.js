(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils) throw new Error("EnspLab.UI.Windows 依赖 EnspLab.Utils。");
  const { clamp, isEndpointNode } = ns.Utils;

  // M4.2 浮窗生命周期与定时器管理：确保关窗/切项目时彻底解绑监听并取消延迟回调
  function createWindowManager(dependencies) {
    let windowDrag = null;
    const windowTimers = new WeakMap();
    const windowProjects = new WeakMap();
    const activeWindows = new Set();

    // 长服务表单在窗口内部滚动，避免「应用服务」落到可视区之外。
    function positionWindow(deviceWindow, left, top) {
      const x = clamp(ns.Utils.finiteNumber(left, 160), 0, Math.max(0, window.innerWidth - 520));
      const y = clamp(ns.Utils.finiteNumber(top, 120), 0, Math.max(0, window.innerHeight - 360));
      deviceWindow.style.left = `${x}px`;
      deviceWindow.style.top = `${y}px`;
      deviceWindow.style.setProperty("--window-top", `${y}px`);
    }

    function fitOpenWindows() {
      activeWindows.forEach(deviceWindow => positionWindow(deviceWindow,
        Number.parseFloat(deviceWindow.style.left), Number.parseFloat(deviceWindow.style.top)));
    }

    function trackWindow(deviceWindow, cleanup) {
      if (!deviceWindow) return;
      activeWindows.add(deviceWindow);
      windowProjects.set(deviceWindow, dependencies.getProjectId?.());
      const origCleanup = cleanup || deviceWindow._cleanup;
      deviceWindow._cleanup = () => {
        clearWindowTimers(deviceWindow);
        if (windowDrag?.element === deviceWindow) stopWindowDrag(false);
        activeWindows.delete(deviceWindow);
        if (typeof origCleanup === "function") origCleanup();
      };
    }

    function scheduleWindowTimeout(deviceWindow, callback, delay, owner = null) {
      if (!deviceWindow) return 0;
      let timers = windowTimers.get(deviceWindow);
      if (!timers) {
        timers = new Map();
        windowTimers.set(deviceWindow, timers);
      }
      const id = setTimeout(() => {
        timers.delete(id);
        if (!activeWindows.has(deviceWindow)) return;
        callback();
      }, delay);
      timers.set(id, owner);
      return id;
    }

    // 清屏只取消对应输出区的延迟回显，保留焦点等其他回调。关窗时仍全部回收。
    function clearWindowTimers(deviceWindow, owner = null) {
      const timers = windowTimers.get(deviceWindow);
      if (!timers) return;
      for (const [id, target] of timers) {
        if (owner !== null && target !== owner) continue;
        clearTimeout(id);
        timers.delete(id);
      }
      if (!timers.size) windowTimers.delete(deviceWindow);
    }

    function startWindowDrag(event, deviceWindow) {
      event.preventDefault();
      const rect = deviceWindow.getBoundingClientRect();
      windowDrag = {
        element: deviceWindow,
        dx: event.clientX - rect.left,
        dy: event.clientY - rect.top,
        startLeft: rect.left,
        startTop: rect.top,
        nextLeft: rect.left,
        nextTop: rect.top,
        raf: 0
      };
      deviceWindow.classList.add("dragging");
      document.body.classList.add("window-dragging");
    }

    function onWindowDrag(event) {
      if (!windowDrag) return;
      windowDrag.nextLeft = clamp(event.clientX - windowDrag.dx, 0, Math.max(0, window.innerWidth - 520));
      windowDrag.nextTop = clamp(event.clientY - windowDrag.dy, 0, Math.max(0, window.innerHeight - 360));
      if (windowDrag.raf) return;
      let ranSync = false;
      const id = requestAnimationFrame(() => {
        ranSync = true;
        if (!windowDrag) return;
        const x = windowDrag.nextLeft - windowDrag.startLeft;
        const y = windowDrag.nextTop - windowDrag.startTop;
        windowDrag.element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        windowDrag.raf = 0;
      });
      if (!ranSync && windowDrag) windowDrag.raf = id;
    }

    function stopWindowDrag(save = true) {
      if (windowDrag) {
        if (windowDrag.raf) cancelAnimationFrame(windowDrag.raf);
        positionWindow(windowDrag.element, windowDrag.nextLeft, windowDrag.nextTop);
        windowDrag.element.style.transform = "";
        windowDrag.element.classList.remove("dragging");
        if (save) dependencies.saveUiState?.();
      }
      document.body.classList.remove("window-dragging");
      windowDrag = null;
    }

    function activateWindowTab(deviceWindow, tabName) {
      deviceWindow.querySelectorAll("[data-window-tab]").forEach((tab) => tab.classList.toggle("active", tab.dataset.windowTab === tabName));
      deviceWindow.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tabName));
    }

    function allWindowElements() {
      const found = new Set(activeWindows);
      if (typeof document !== "undefined") {
        document.querySelectorAll("[data-endpoint-window], [data-vrp-window]").forEach((deviceWindow) => found.add(deviceWindow));
      }
      return [...found];
    }

    function collectOpenWindows() {
      return allWindowElements().map((deviceWindow) => ({
        projectId: windowProjects.get(deviceWindow) ?? dependencies.getProjectId?.(),
        kind: deviceWindow.dataset.endpointWindow ? "endpoint" : "vrp",
        id: deviceWindow.dataset.endpointWindow || deviceWindow.dataset.vrpWindow,
        left: ns.Utils.finiteNumber(Number.parseFloat(deviceWindow.style.left), 160),
        top: ns.Utils.finiteNumber(Number.parseFloat(deviceWindow.style.top), 120)
      }));
    }

    function restoreOpenWindows(pendingList) {
      const restored = new Set();
      const projectId = dependencies.getProjectId?.();
      (pendingList || []).forEach((item) => {
        if (!item || typeof item !== "object" || !item.id || restored.has(item.id)) return;
        // 旧布局没有 projectId，仍需核对设备类型；新布局还必须属于当前项目。
        if (item.projectId != null && item.projectId !== projectId) return;
        const node = dependencies.getNode(item.id);
        if (!node || item.kind !== (isEndpointNode(node) ? "endpoint" : "vrp")) return;
        restored.add(item.id);
        if (item.kind === "endpoint") dependencies.openEndpointWindow(item.id, { save: false });
        else dependencies.openNetworkDeviceWindow(item.id, { save: false });
        const safeId = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(String(item.id)) : String(item.id);
        const selector = item.kind === "endpoint" ? `[data-endpoint-window="${safeId}"]` : `[data-vrp-window="${safeId}"]`;
        const deviceWindow = document.querySelector(selector);
        if (deviceWindow) positionWindow(deviceWindow, Number(item.left), Number(item.top));
      });
      // 视口滚动位置也在首帧恢复，等它就位后再核对最终布局。
      requestAnimationFrame(() => {
        if (projectId === dependencies.getProjectId?.()) dependencies.saveUiState?.();
      });
    }

    function syncOpenWindows() {
      let removed = false;
      allWindowElements().forEach((deviceWindow) => {
        const id = deviceWindow.dataset.endpointWindow || deviceWindow.dataset.vrpWindow;
        const node = dependencies.getNode(id);
        if (!node) {
          deviceWindow._cleanup?.();
          deviceWindow.remove();
          removed = true;
          return;
        }
        deviceWindow._refreshEndpoint?.(node);
        deviceWindow._refreshPortSummary?.(node);
        const title = deviceWindow.querySelector(".window-titlebar strong");
        if (title) {
          title.textContent = deviceWindow.dataset.endpointWindow ? `${node.name} - ${node.model} 配置` : `${node.name} - VRP Console`;
        }
        const activeTab = deviceWindow.querySelector("[data-window-tab].active")?.dataset.windowTab;
        if (!node.running && deviceWindow.dataset.vrpWindow && activeTab === "console") activateWindowTab(deviceWindow, "summary");
        if (!node.running && deviceWindow.dataset.endpointWindow && ["cmd", "client"].includes(activeTab)) activateWindowTab(deviceWindow, "config");
      });
      if (removed) dependencies.saveUiState?.();
    }

    function closeNodeWindows(id) {
      const targets = new Set((Array.isArray(id) ? id : [id]).map(String));
      let removed = false;
      allWindowElements().forEach((deviceWindow) => {
        if (targets.has(String(deviceWindow.dataset.endpointWindow || deviceWindow.dataset.vrpWindow))) {
          deviceWindow._cleanup?.();
          deviceWindow.remove();
          removed = true;
        }
      });
      if (removed) dependencies.saveUiState?.();
    }

    function closeAllWindows() {
      allWindowElements().forEach((deviceWindow) => {
        deviceWindow._cleanup?.();
        deviceWindow.remove();
      });
      activeWindows.clear();
    }

    return {
      positionWindow,
      fitOpenWindows,
      trackWindow,
      scheduleWindowTimeout,
      clearWindowTimers,
      startWindowDrag,
      onWindowDrag,
      stopWindowDrag,
      activateWindowTab,
      collectOpenWindows,
      restoreOpenWindows,
      syncOpenWindows,
      closeNodeWindows,
      closeAllWindows,
      activeWindowCount: () => activeWindows.size
    };
  }

  ns.UI = ns.UI || {};
  ns.UI.Windows = { createWindowManager };
})(typeof globalThis !== "undefined" ? globalThis : window);
