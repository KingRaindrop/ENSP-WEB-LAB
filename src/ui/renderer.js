(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils) throw new Error("EnspLab.UI.Renderer 依赖 EnspLab.Utils。");

  const ALL_DOMAINS = [
    "links",
    "devices",
    "annotations",
    "inspector",
    "config",
    "packets",
    "events",
    "labs",
    "protocols",
    "ipList",
    "windows",
    "meters"
  ];

  // M4.1 只读分区渲染器：按脏域在单帧 rAF 内合并刷新，保留输入焦点、选区与滚动位置
  function createRenderer(dependencies) {
    const dirty = new Set();
    const dirtyNodes = new Set();
    const dirtyLinks = new Set();
    let forceFullPending = false;
    let rafId = 0;
    let projectGen = 0;
    const projectTimers = new Set();

    // 输入框在按钮按下时失焦，change 可能触发重绘。如果在松开前替换按钮，浏览器不会发出 click。
    let inspectorPointer = null;
    let inspectorPending = false;
    function releaseInspector(event) {
      if (inspectorPointer === null || (event?.pointerId != null && event.pointerId !== inspectorPointer)) return;
      inspectorPointer = null;
      document.removeEventListener("pointerup", releaseInspector, true);
      document.removeEventListener("pointercancel", releaseInspector, true);
      window.removeEventListener("blur", releaseInspector);
      const refresh = inspectorPending;
      inspectorPending = false;
      if (event && refresh) schedule("inspector");
    }
    dependencies.inspectorBody?.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.isPrimary === false || !event.target?.closest?.("button")) return;
      inspectorPointer = event.pointerId;
      document.addEventListener("pointerup", releaseInspector, true);
      document.addEventListener("pointercancel", releaseInspector, true);
      window.addEventListener("blur", releaseInspector);
    }, true);

    // DOM 元素索引，用于局部坐标、状态灯、选中态与相邻链路 O(k) 更新
    const deviceEls = new Map();
    const linkEls = new Map();
    const annotationEls = new Map();

    const stats = {
      fullRenderCount: 0,
      partialFlushCount: 0,
      scheduledCount: 0,
      adjacentLinkUpdates: 0,
      domainCounts: Object.fromEntries(ALL_DOMAINS.map((d) => [d, 0]))
    };

    function resetStats() {
      stats.fullRenderCount = 0;
      stats.partialFlushCount = 0;
      stats.scheduledCount = 0;
      stats.adjacentLinkUpdates = 0;
      ALL_DOMAINS.forEach((d) => { stats.domainCounts[d] = 0; });
    }

    function registerDeviceElement(id, element) {
      if (id && element) deviceEls.set(id, element);
    }

    function clearDeviceElements() {
      deviceEls.clear();
    }

    function registerLinkElements(id, entry) {
      if (id && entry) linkEls.set(id, entry);
    }

    function clearLinkElements() {
      linkEls.clear();
    }

    function registerAnnotationElement(id, element) {
      if (id && element) annotationEls.set(id, element);
    }

    function clearAnnotationElements() {
      annotationEls.clear();
    }

    function getDeviceElement(id) {
      return deviceEls.get(id) || null;
    }

    function getAnnotationElement(id) {
      return annotationEls.get(id) || null;
    }

    function scheduleProjectTimeout(callback, delay) {
      const gen = projectGen;
      const id = setTimeout(() => {
        projectTimers.delete(id);
        if (gen !== projectGen) return;
        callback();
      }, delay);
      projectTimers.add(id);
      return id;
    }

    function cancelProjectTimeout(id) {
      if (projectTimers.delete(id)) clearTimeout(id);
    }

    function cancelProjectTimers() {
      projectGen += 1;
      for (const id of projectTimers) clearTimeout(id);
      projectTimers.clear();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      dirty.clear();
      dirtyNodes.clear();
      dirtyLinks.clear();
      forceFullPending = false;
    }

    // 仅更新指定设备及其相邻 SVG 连线的端点坐标（用于拖动预览，零全量重绘）
    function updateDevicePreview(nodeId, x, y) {
      const element = deviceEls.get(nodeId);
      if (element) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
      }
      updateAdjacentLinks([nodeId]);
    }

    function updateAnnotationPreview(noteId, x, y) {
      const element = annotationEls.get(noteId);
      if (element) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
      }
    }

    function updateAdjacentLinks(nodeIds, coordOverrides = null) {
      if (!nodeIds || !nodeIds.length) return false;
      const seen = new Set();
      let updatedAny = false;
      for (let i = 0; i < nodeIds.length; i += 1) {
        const adj = dependencies.linksAt(nodeIds[i]) || [];
        for (let j = 0; j < adj.length; j += 1) {
          const link = adj[j];
          if (seen.has(link.id)) continue;
          seen.add(link.id);
          const entry = linkEls.get(link.id);
          if (!entry) return false;
          const a = dependencies.getNode(link.a);
          const b = dependencies.getNode(link.b);
          if (!a || !b) continue;
          const posA = coordOverrides?.get(a.id) || a;
          const posB = coordOverrides?.get(b.id) || b;
          const x1 = posA.x + 48;
          const y1 = posA.y + 37;
          const x2 = posB.x + 48;
          const y2 = posB.y + 37;
          entry.hit.setAttribute("x1", x1);
          entry.hit.setAttribute("y1", y1);
          entry.hit.setAttribute("x2", x2);
          entry.hit.setAttribute("y2", y2);
          entry.line.setAttribute("x1", x1);
          entry.line.setAttribute("y1", y1);
          entry.line.setAttribute("x2", x2);
          entry.line.setAttribute("y2", y2);
          entry.label.setAttribute("x", (x1 + x2) / 2 + 8);
          entry.label.setAttribute("y", (y1 + y2) / 2 - 8);
          if (entry.start) {
            entry.start.setAttribute("cx", x1);
            entry.start.setAttribute("cy", y1);
          }
          if (entry.end) {
            entry.end.setAttribute("cx", x2);
            entry.end.setAttribute("cy", y2);
          }
          updatedAny = true;
          stats.adjacentLinkUpdates += 1;
        }
      }
      return updatedAny;
    }

    // 仅刷新闪动链路样式，无需重建整张 SVG
    function updateLinkFlash(linkIds, flashingSet) {
      let allFound = true;
      for (let i = 0; i < linkIds.length; i += 1) {
        const entry = linkEls.get(linkIds[i]);
        if (!entry) {
          allFound = false;
          continue;
        }
        const cur = entry.line.getAttribute("class") || "";
        const has = /\bflash\b/.test(cur);
        const want = flashingSet.has(linkIds[i]);
        if (want && !has) entry.line.setAttribute("class", `${cur} flash`.replace(/\s+/g, " ").trim());
        else if (!want && has) entry.line.setAttribute("class", cur.replace(/\bflash\b/g, "").replace(/\s+/g, " ").trim());
      }
      if (!allFound) dependencies.renderLinks();
    }

    // 尝试原地更新设备 DOM（坐标、选中态、状态灯、标题）；若节点集合变化则回退完整重建
    function patchDevicesInPlace(nodes, isSelectedNode) {
      const layer = dependencies.getDeviceLayer?.();
      if (!layer || deviceEls.size !== nodes.length || !nodes.length) return false;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const element = deviceEls.get(node.id);
        if (!element || element.parentElement !== layer) return false;
      }
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        if (dirtyNodes.size && !dirtyNodes.has(node.id)) continue;
        const element = deviceEls.get(node.id);
        const dot = element.querySelector?.(".status-dot");
        const label = element.querySelector?.("strong");
        const wantRunning = String(Boolean(node.running));
        const wantName = String(node.name || "");
        if ((!dot && element.dataset?.running !== wantRunning) || (!label && element.dataset?.name !== wantName)) {
          return false;
        }
        const selected = Boolean(isSelectedNode(node.id));
        element.className = `device ${selected ? "selected" : ""}`;
        element.classList?.toggle?.("selected", selected);
        element.style.left = `${node.x}px`;
        element.style.top = `${node.y}px`;
        if (element.dataset) {
          element.dataset.running = wantRunning;
          element.dataset.name = wantName;
        }
        if (dot) dot.className = `status-dot ${node.running ? "running" : ""}`;
        if (label) {
          label.textContent = wantName;
          label.setAttribute?.("title", wantName);
        }
      }
      return true;
    }

    function captureFocusState() {
      const active = typeof document !== "undefined" ? document.activeElement : null;
      if (!active || !active.id) return null;
      return {
        id: active.id,
        selectionStart: typeof active.selectionStart === "number" ? active.selectionStart : null,
        selectionEnd: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
        scrollTop: typeof active.scrollTop === "number" ? active.scrollTop : null
      };
    }

    function restoreFocusState(snapshot) {
      if (!snapshot || typeof document === "undefined") return;
      const element = document.getElementById(snapshot.id);
      if (!element || document.activeElement === element) return;
      try {
        element.focus?.();
        if (snapshot.selectionStart !== null && typeof element.setSelectionRange === "function") {
          const length = String(element.value || "").length;
          element.setSelectionRange(Math.min(snapshot.selectionStart, length), Math.min(snapshot.selectionEnd ?? snapshot.selectionStart, length));
        }
        if (snapshot.scrollTop !== null) element.scrollTop = snapshot.scrollTop;
      } catch {
        // 忽略只读或非文本元素的选区恢复异常
      }
    }

    function runDomain(domain, options = {}) {
      if (domain === "inspector" && inspectorPointer !== null) {
        if (!options.full) {
          inspectorPending = true;
          return;
        }
        // 新项目和历史恢复必须立即解绑旧控件，不能把原来的点击交给新对象。
        releaseInspector();
      }
      const focusBefore = (domain === "inspector") ? captureFocusState() : null;
      stats.domainCounts[domain] = (stats.domainCounts[domain] || 0) + 1;
      if (domain === "devices") {
        if (!options.full && dependencies.canPatchDevices?.() && patchDevicesInPlace(dependencies.getNodes(), dependencies.isNodeSelected)) {
          return;
        }
        dependencies.renderDevices();
        return;
      }
      if (domain === "links") {
        if (!options.full && dirtyNodes.size && !dirtyLinks.size && !options.rebuildLinks) {
          if (updateAdjacentLinks([...dirtyNodes])) return;
        }
        dependencies.renderLinks();
        return;
      }
      if (domain === "annotations") { dependencies.renderAnnotations(); return; }
      if (domain === "inspector") {
        dependencies.renderInspector();
        restoreFocusState(focusBefore);
        return;
      }
      if (domain === "config") {
        dependencies.renderConfig({ preserveEditing: !options.full });
        return;
      }
      if (domain === "packets") { dependencies.renderPackets(); return; }
      if (domain === "events") { dependencies.renderEvents(); return; }
      if (domain === "labs") { dependencies.renderLabs(); return; }
      if (domain === "protocols") { dependencies.renderProtocols(); return; }
      if (domain === "ipList") { dependencies.renderIpAddressList(); return; }
      if (domain === "windows") { dependencies.syncOpenWindows(); return; }
      if (domain === "meters") { dependencies.updateMeters(); }
    }

    function flush() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (dependencies.isBatching?.()) return false;
      if (!forceFullPending && dirty.size === 0) return false;
      const isFull = forceFullPending;
      const domainsToRun = isFull ? ALL_DOMAINS : ALL_DOMAINS.filter((d) => dirty.has(d));
      const runOptions = { full: isFull, rebuildLinks: dirty.has("links") && dirtyNodes.size === 0 };
      forceFullPending = false;
      dirty.clear();
      if (isFull) stats.fullRenderCount += 1;
      else stats.partialFlushCount += 1;
      try {
        for (let i = 0; i < domainsToRun.length; i += 1) {
          runDomain(domainsToRun[i], runOptions);
        }
      } finally {
        dirtyNodes.clear();
        dirtyLinks.clear();
      }
      return true;
    }

    function schedule(domains, options = {}) {
      if (dependencies.isBatching?.()) {
        dependencies.markBatchDirty?.();
        return;
      }
      stats.scheduledCount += 1;
      if (options.full || domains === "all") {
        forceFullPending = true;
      } else {
        const list = Array.isArray(domains) ? domains : [domains];
        list.forEach((d) => { if (ALL_DOMAINS.includes(d)) dirty.add(d); });
      }
      if (Array.isArray(options.nodeIds)) {
        options.nodeIds.forEach((id) => dirtyNodes.add(id));
      }
      if (Array.isArray(options.linkIds)) {
        options.linkIds.forEach((id) => dirtyLinks.add(id));
      }
      if (options.immediate) {
        flush();
        return;
      }
      if (!rafId) {
        let ranSync = false;
        const id = requestAnimationFrame(() => {
          ranSync = true;
          rafId = 0;
          flush();
        });
        if (!ranSync) rafId = id;
      }
    }

    function renderFull() {
      if (dependencies.isBatching?.()) {
        dependencies.markBatchDirty?.();
        return false;
      }
      forceFullPending = true;
      return flush();
    }

    return {
      ALL_DOMAINS,
      stats,
      resetStats,
      registerDeviceElement,
      clearDeviceElements,
      registerLinkElements,
      clearLinkElements,
      registerAnnotationElement,
      clearAnnotationElements,
      getDeviceElement,
      getAnnotationElement,
      scheduleProjectTimeout,
      cancelProjectTimeout,
      cancelProjectTimers,
      updateDevicePreview,
      updateAnnotationPreview,
      updateAdjacentLinks,
      updateLinkFlash,
      schedule,
      flush,
      renderFull,
      hasPendingFrame: () => Boolean(rafId || dirty.size || forceFullPending)
    };
  }

  ns.UI = ns.UI || {};
  ns.UI.Renderer = { createRenderer, ALL_DOMAINS };
})(typeof globalThis !== "undefined" ? globalThis : window);
