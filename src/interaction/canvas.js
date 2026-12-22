(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils) throw new Error("EnspLab.Interaction.Canvas 依赖 EnspLab.Utils。");
  const { clamp } = ns.Utils;

  // 导入的坐标可以在 16px 留白内。未移动的轴以及拖回起点的轴必须保留精确原值。
  function draggedCoordinate(origin, delta, limit) {
    return delta === 0 ? origin : clamp(origin + delta, 16, limit);
  }

  // M4.2 画布交互控制器：预览坐标拖拽、放手一次提交、Esc 撤销预览、框选、平移、缩放与全局快捷键
  function createCanvasController(dependencies) {
    let drag = null;
    let annotationDrag = null;
    let lasso = null;
    let stagePan = null;
    let consoleResize = null;
    let suppressStageClick = false;
    let suppressNodeClick = false;
    let suppressAnnotationClick = false;
    let attached = false;

    function stagePoint(event) {
      const rect = dependencies.getStage().getBoundingClientRect();
      const zoom = dependencies.getZoom();
      return {
        x: (event.clientX - rect.left) / zoom,
        y: (event.clientY - rect.top) / zoom
      };
    }

    function createSelectionDrag(point) {
      const multiNodes = dependencies.getMultiSelected();
      const multiNotes = dependencies.getMultiAnnotations();
      const nodeOriginals = Object.fromEntries(multiNodes.map((nodeId) => {
        const node = dependencies.getNode(nodeId);
        return node ? [nodeId, { x: node.x, y: node.y }] : [nodeId, { x: 0, y: 0 }];
      }));
      const annotationOriginals = Object.fromEntries(multiNotes.map((noteId) => {
        const note = dependencies.getAnnotation(noteId);
        return note ? [noteId, { x: note.x, y: note.y }] : [noteId, { x: 0, y: 0 }];
      }));
      return {
        group: true,
        startX: point.x,
        startY: point.y,
        nodes: [...multiNodes],
        annotations: [...multiNotes],
        nodeOriginals,
        annotationOriginals,
        nodePreview: new Map(Object.entries(nodeOriginals).map(([id, position]) => [id, { ...position }])),
        annotationPreview: new Map(Object.entries(annotationOriginals).map(([id, position]) => [id, { ...position }])),
        moved: false
      };
    }

    function previewSelectionDrag(selectionDrag, point) {
      const dx = point.x - selectionDrag.startX;
      const dy = point.y - selectionDrag.startY;
      const maxX = dependencies.maxNodeX();
      const maxY = dependencies.maxNodeY();
      selectionDrag.nodes.forEach((nodeId) => {
        const original = selectionDrag.nodeOriginals[nodeId];
        if (!original) return;
        const x = draggedCoordinate(original.x, dx, maxX);
        const y = draggedCoordinate(original.y, dy, maxY);
        selectionDrag.nodePreview.set(nodeId, { x, y });
        const element = dependencies.renderer.getDeviceElement(nodeId) || document.querySelector(`.device[data-id="${nodeId}"]`);
        if (element) {
          element.style.left = `${x}px`;
          element.style.top = `${y}px`;
        }
      });
      selectionDrag.annotations.forEach((noteId) => {
        const original = selectionDrag.annotationOriginals[noteId];
        if (!original) return;
        const x = draggedCoordinate(original.x, dx, maxX);
        const y = draggedCoordinate(original.y, dy, maxY);
        selectionDrag.annotationPreview.set(noteId, { x, y });
        const element = dependencies.renderer.getAnnotationElement(noteId) || document.querySelector(`.annotation[data-id="${noteId}"]`);
        if (element) {
          element.style.left = `${x}px`;
          element.style.top = `${y}px`;
        }
      });
      if (!dependencies.renderer.updateAdjacentLinks(selectionDrag.nodes, selectionDrag.nodePreview)) {
        dependencies.renderLinks();
      }
    }

    function restoreSelectionPreview(selectionDrag) {
      const origMap = new Map(Object.entries(selectionDrag.nodeOriginals));
      selectionDrag.nodes.forEach((nodeId) => {
        const original = selectionDrag.nodeOriginals[nodeId];
        const element = dependencies.renderer.getDeviceElement(nodeId) || document.querySelector(`.device[data-id="${nodeId}"]`);
        if (element && original) {
          element.style.left = `${original.x}px`;
          element.style.top = `${original.y}px`;
        }
      });
      selectionDrag.annotations.forEach((noteId) => {
        const original = selectionDrag.annotationOriginals[noteId];
        const element = dependencies.renderer.getAnnotationElement(noteId) || document.querySelector(`.annotation[data-id="${noteId}"]`);
        if (element && original) {
          element.style.left = `${original.x}px`;
          element.style.top = `${original.y}px`;
        }
      });
      if (!dependencies.renderer.updateAdjacentLinks(selectionDrag.nodes, origMap)) {
        dependencies.renderLinks();
      }
    }

    function startDrag(event, id) {
      if (dependencies.getTool() !== "select" || event.button !== 0) return;
      // 多选的增减由 click 完成，不能在 mousedown 先把原有选区改成单选。
      if (event.ctrlKey || event.metaKey) return;
      const node = dependencies.getNode(id);
      if (!node) return;
      const point = stagePoint(event);
      if (dependencies.getMultiSelected().includes(id) && dependencies.selectedItemCount() > 1) {
        drag = createSelectionDrag(point);
        dependencies.commitUiChange({ dirty: ["inspector"] });
        return;
      }
      drag = {
        id,
        startX: point.x,
        startY: point.y,
        originX: node.x,
        originY: node.y,
        previewX: node.x,
        previewY: node.y,
        element: event.currentTarget || dependencies.renderer.getDeviceElement(id),
        moved: false
      };
      dependencies.selectSingle("node", id);
      drag.element?.classList?.add?.("selected");
      dependencies.commitUiChange({ dirty: ["devices", "inspector", "config"] });
    }

    function onDragMove(event) {
      if (!drag) return;
      const point = stagePoint(event);
      if (drag.group) {
        previewSelectionDrag(drag, point);
        drag.moved = true;
        return;
      }
      const node = dependencies.getNode(drag.id);
      if (!node) return;
      drag.previewX = draggedCoordinate(drag.originX, point.x - drag.startX, dependencies.maxNodeX());
      drag.previewY = draggedCoordinate(drag.originY, point.y - drag.startY, dependencies.maxNodeY());
      drag.moved = true;
      if (drag.element) {
        drag.element.style.left = `${drag.previewX}px`;
        drag.element.style.top = `${drag.previewY}px`;
      }
      const previewMap = new Map([[drag.id, { x: drag.previewX, y: drag.previewY }]]);
      if (!dependencies.renderer.updateAdjacentLinks([drag.id], previewMap)) {
        dependencies.renderLinks();
      }
    }

    function stopDrag() {
      if (!drag) return;
      const current = drag;
      drag = null;
      if (!current.moved) return;
      if (current.group) {
        let changed = false;
        current.nodes.forEach((nodeId) => {
          const node = dependencies.getNode(nodeId);
          const next = current.nodePreview.get(nodeId);
          if (!node || !next) return;
          if (node.x !== next.x || node.y !== next.y) {
            node.x = next.x;
            node.y = next.y;
            changed = true;
          }
        });
        current.annotations.forEach((noteId) => {
          const note = dependencies.getAnnotation(noteId);
          const next = current.annotationPreview.get(noteId);
          if (!note || !next) return;
          if (note.x !== next.x || note.y !== next.y) {
            note.x = next.x;
            note.y = next.y;
            changed = true;
          }
        });
        suppressNodeClick = true;
        if (changed) {
          dependencies.commitProjectEdit({
            network: false,
            dirty: ["devices", "links", "annotations", "inspector"],
            nodeIds: current.nodes
          });
        }
        return;
      }
      const node = dependencies.getNode(current.id);
      if (!node) return;
      if (node.x !== current.previewX || node.y !== current.previewY) {
        node.x = current.previewX;
        node.y = current.previewY;
        dependencies.commitProjectEdit({
          network: false,
          dirty: ["devices", "links", "inspector"],
          nodeIds: [current.id]
        });
      }
    }

    function cancelDrag() {
      if (!drag) return false;
      const current = drag;
      drag = null;
      if (current.group) {
        restoreSelectionPreview(current);
      } else {
        if (current.element) {
          current.element.style.left = `${current.originX}px`;
          current.element.style.top = `${current.originY}px`;
        }
        const origMap = new Map([[current.id, { x: current.originX, y: current.originY }]]);
        if (!dependencies.renderer.updateAdjacentLinks([current.id], origMap)) {
          dependencies.renderLinks();
        }
      }
      return true;
    }

    function startAnnotationDrag(event, id) {
      if (dependencies.getTool() !== "select" || event.button !== 0) return;
      const note = dependencies.getAnnotation(id);
      if (!note) return;
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) return;
      const point = stagePoint(event);
      if (dependencies.getMultiAnnotations().includes(id) && dependencies.selectedItemCount() > 1) {
        annotationDrag = createSelectionDrag(point);
        dependencies.commitUiChange({ dirty: ["inspector"] });
        return;
      }
      annotationDrag = {
        id,
        startX: point.x,
        startY: point.y,
        originX: note.x,
        originY: note.y,
        previewX: note.x,
        previewY: note.y,
        moved: false
      };
      dependencies.selectSingle("annotation", id);
      dependencies.commitUiChange({ dirty: ["annotations", "inspector"] });
    }

    function onAnnotationDrag(event) {
      if (!annotationDrag) return;
      const point = stagePoint(event);
      if (annotationDrag.group) {
        previewSelectionDrag(annotationDrag, point);
        annotationDrag.moved = true;
        return;
      }
      const note = dependencies.getAnnotation(annotationDrag.id);
      if (!note) return;
      annotationDrag.previewX = draggedCoordinate(annotationDrag.originX, point.x - annotationDrag.startX, dependencies.maxNodeX());
      annotationDrag.previewY = draggedCoordinate(annotationDrag.originY, point.y - annotationDrag.startY, dependencies.maxNodeY());
      annotationDrag.moved = true;
      const element = dependencies.renderer.getAnnotationElement(annotationDrag.id) || document.querySelector(`.annotation[data-id="${annotationDrag.id}"]`);
      if (element) {
        element.style.left = `${annotationDrag.previewX}px`;
        element.style.top = `${annotationDrag.previewY}px`;
      }
    }

    function stopAnnotationDrag() {
      if (!annotationDrag) return;
      const current = annotationDrag;
      annotationDrag = null;
      if (!current.moved) return;
      if (current.group) {
        let changed = false;
        current.nodes.forEach((nodeId) => {
          const node = dependencies.getNode(nodeId);
          const next = current.nodePreview.get(nodeId);
          if (node && next && (node.x !== next.x || node.y !== next.y)) {
            node.x = next.x;
            node.y = next.y;
            changed = true;
          }
        });
        current.annotations.forEach((noteId) => {
          const note = dependencies.getAnnotation(noteId);
          const next = current.annotationPreview.get(noteId);
          if (note && next && (note.x !== next.x || note.y !== next.y)) {
            note.x = next.x;
            note.y = next.y;
            changed = true;
          }
        });
        suppressAnnotationClick = true;
        if (changed) {
          dependencies.commitProjectEdit({
            network: false,
            dirty: ["devices", "links", "annotations", "inspector"],
            nodeIds: current.nodes
          });
        }
        return;
      }
      const note = dependencies.getAnnotation(current.id);
      if (note && (note.x !== current.previewX || note.y !== current.previewY)) {
        note.x = current.previewX;
        note.y = current.previewY;
        dependencies.commitProjectEdit({
          network: false,
          dirty: ["annotations", "inspector"]
        });
      }
    }

    function cancelAnnotationDrag() {
      if (!annotationDrag) return false;
      const current = annotationDrag;
      annotationDrag = null;
      if (current.group) {
        restoreSelectionPreview(current);
      } else {
        const element = dependencies.renderer.getAnnotationElement(current.id) || document.querySelector(`.annotation[data-id="${current.id}"]`);
        if (element) {
          element.style.left = `${current.originX}px`;
          element.style.top = `${current.originY}px`;
        }
      }
      return true;
    }

    function lassoBox() {
      return {
        left: Math.min(lasso.startX, lasso.x),
        right: Math.max(lasso.startX, lasso.x),
        top: Math.min(lasso.startY, lasso.y),
        bottom: Math.max(lasso.startY, lasso.y)
      };
    }

    function updateLassoRect() {
      if (!lasso) return;
      const box = lassoBox();
      lasso.rect.style.left = `${box.left}px`;
      lasso.rect.style.top = `${box.top}px`;
      lasso.rect.style.width = `${box.right - box.left}px`;
      lasso.rect.style.height = `${box.bottom - box.top}px`;
    }

    function annotationIntersectsBox(note, box) {
      const element = dependencies.renderer.getAnnotationElement(note.id) || document.querySelector(`.annotation[data-id="${note.id}"]`);
      const width = element?.offsetWidth || 80;
      const height = element?.offsetHeight || 28;
      return note.x + width >= box.left && note.x <= box.right && note.y + height >= box.top && note.y <= box.bottom;
    }

    function startLasso(event) {
      if (dependencies.getTool() !== "select" || event.button !== 0) return;
      const classList = event.target?.classList;
      if (
        event.target?.closest?.(".device") ||
        event.target?.closest?.(".annotation") ||
        classList?.contains("link-hit") ||
        classList?.contains("link") ||
        classList?.contains("link-label") ||
        classList?.contains("link-endpoint")
      ) return;
      event.preventDefault();
      const point = stagePoint(event);
      const rect = document.createElement("div");
      rect.className = "selection-rect";
      dependencies.getStage().appendChild(rect);
      lasso = { startX: point.x, startY: point.y, x: point.x, y: point.y, rect, moved: false };
      updateLassoRect();
    }

    function onLassoMove(event) {
      if (!lasso) return;
      const point = stagePoint(event);
      lasso.x = point.x;
      lasso.y = point.y;
      lasso.moved = true;
      updateLassoRect();
    }

    function stopLasso() {
      if (!lasso) return;
      const box = lassoBox();
      lasso.rect.remove();
      const selectedIds = dependencies.getNodes()
        .filter((node) => {
          const cx = node.x + 48;
          const cy = node.y + 37;
          return cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
        })
        .map((node) => node.id);
      const selectedAnnotationIds = dependencies.getAnnotations()
        .filter((note) => annotationIntersectsBox(note, box))
        .map((note) => note.id);
      lasso = null;
      const total = selectedIds.length + selectedAnnotationIds.length;
      if (total > 1) {
        dependencies.setSelection(null, selectedIds, selectedAnnotationIds);
      } else if (selectedIds.length === 1) {
        dependencies.selectSingle("node", selectedIds[0]);
      } else if (selectedAnnotationIds.length === 1) {
        dependencies.selectSingle("annotation", selectedAnnotationIds[0]);
      }
      if (total) {
        suppressStageClick = true;
        dependencies.commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
      }
    }

    function cancelLasso() {
      if (!lasso) return false;
      lasso.rect?.remove?.();
      lasso = null;
      return true;
    }

    function zoomWithWheel(event) {
      const mostlyVertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX) * 1.35;
      const explicitZoom = event.ctrlKey || event.metaKey;
      if (!explicitZoom && (!mostlyVertical || event.shiftKey)) return;
      event.preventDefault();
      const viewport = dependencies.getViewport();
      const rect = viewport.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const step = explicitZoom ? 0.06 : 0.08;
      dependencies.zoomAtViewportPoint(dependencies.getZoom() + (event.deltaY > 0 ? -step : step), localX, localY);
    }

    function startStagePan(event) {
      if (event.button !== 1) return;
      event.preventDefault();
      const viewport = dependencies.getViewport();
      viewport.classList.add("panning");
      stagePan = {
        x: event.clientX,
        y: event.clientY,
        left: viewport.scrollLeft,
        top: viewport.scrollTop
      };
    }

    function onStagePan(event) {
      if (!stagePan) return;
      const viewport = dependencies.getViewport();
      viewport.scrollLeft = stagePan.left - (event.clientX - stagePan.x);
      viewport.scrollTop = stagePan.top - (event.clientY - stagePan.y);
    }

    function stopStagePan() {
      if (stagePan) dependencies.saveUiState?.();
      stagePan = null;
      dependencies.getViewport().classList.remove("panning");
    }

    function startBottomPanelResize(event) {
      if (event.button !== 0) return;
      const panel = event.currentTarget;
      const rect = panel.getBoundingClientRect();
      if (event.clientY - rect.top > 8) return;
      event.preventDefault();
      const shell = document.querySelector(".app-shell");
      if (shell.classList.contains("bottom-collapsed")) {
        shell.classList.remove("bottom-collapsed");
        dependencies.syncBottomPanelButton?.();
      }
      consoleResize = { y: event.clientY, height: rect.height };
      document.body.classList.add("panel-resizing");
    }

    function onBottomPanelResize(event) {
      if (!consoleResize) return;
      const max = Math.floor(window.innerHeight * 0.62);
      const next = clamp(consoleResize.height - (event.clientY - consoleResize.y), 130, max);
      document.documentElement.style.setProperty("--console-height", `${next}px`);
    }

    function stopBottomPanelResize() {
      if (!consoleResize) return;
      consoleResize = null;
      document.body.classList.remove("panel-resizing");
      dependencies.saveUiState?.();
    }

    function cancelCurrentAction() {
      // 若正在拖拽设备/标注或框选，按 Esc 立即恢复原始坐标，不产生任何提交或历史记录
      if (cancelDrag() || cancelAnnotationDrag() || cancelLasso()) return;
      document.querySelector(".link-dialog")?.remove();
      dependencies.clearPendingAndSelection();
    }

    function handleGlobalHotkeys(event) {
      // 模态确认框打开期间屏蔽底层画布快捷键，避免误删设备或穿透清除选区
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const helpKey = event.key === "?" || (event.key === "/" && event.shiftKey);
      const modalClasses = ["dialog-overlay", "confirm-dialog-overlay", "link-dialog", "shortcuts-panel-overlay", "loading-overlay", "progress-overlay"];
      const modal = Array.from(document.body?.children || []).find(element => element.dataset?.closing !== "true" &&
        modalClasses.some(name => element.classList?.contains(name) || String(element.className || "").split(/\s+/).includes(name)));
      if (modal) {
        // 确认对话框有自己的 Esc 监听；连线与帮助面板只关闭面板，保留选区。
        if ((event.key === "Escape" || helpKey) && /\bshortcuts-panel-overlay\b/.test(modal.className)) {
          event.preventDefault();
          window.EnspEnhancements?.hideShortcutsPanel?.();
        } else if (event.key === "Escape" && /\blink-dialog\b/.test(modal.className)) {
          event.preventDefault();
          modal.remove();
        }
        return;
      }
      const tag = event.target?.tagName?.toLowerCase();
      const editable = tag === "input" || tag === "textarea" || tag === "select" || event.target?.isContentEditable;
      if (!editable && helpKey) {
        event.preventDefault();
        window.EnspEnhancements?.showShortcutsPanel?.();
        return;
      }
      if (!editable && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        dependencies.deleteSelection();
        return;
      }
      if (!editable && event.key === "Escape") {
        event.preventDefault();
        const menu = document.querySelector(".context-menu");
        if (menu?.parentElement === document.body) return menu.remove();
        cancelCurrentAction();
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      if (editable) return;
      const key = event.key.toLowerCase();
      if (key === "a") { event.preventDefault(); dependencies.selectAllDevices(); }
      if (key === "c") { event.preventDefault(); dependencies.copySelection(); }
      if (key === "v") { event.preventDefault(); dependencies.pasteSelection(); }
      if (key === "z") { event.preventDefault(); event.shiftKey ? dependencies.redoTopology() : dependencies.undoTopology(); }
      if (key === "y") { event.preventDefault(); dependencies.redoTopology(); }
      if (key === "s") { event.preventDefault(); dependencies.saveProject(); }
      if (key === "+" || key === "=") { event.preventDefault(); dependencies.zoomAtViewportCenter(dependencies.getZoom() + 0.1); }
      if (key === "-" || key === "_") { event.preventDefault(); dependencies.zoomAtViewportCenter(dependencies.getZoom() - 0.1); }
      if (key === "0") { event.preventDefault(); dependencies.fitStage(); }
    }

    function onDocumentMouseMove(event) {
      onDragMove(event);
      onLassoMove(event);
      dependencies.windowManager.onWindowDrag(event);
      onStagePan(event);
      onAnnotationDrag(event);
      onBottomPanelResize(event);
    }

    function onDocumentMouseUp() {
      stopDrag();
      stopLasso();
      dependencies.windowManager.stopWindowDrag();
      stopStagePan();
      stopAnnotationDrag();
      stopBottomPanelResize();
    }

    function onResize() {
      dependencies.windowManager.fitOpenWindows();
      dependencies.renderer.schedule("all");
    }

    function attach() {
      if (attached) return;
      attached = true;
      dependencies.getStage().addEventListener("mousedown", startLasso);
      dependencies.getViewport().addEventListener("mousedown", startStagePan);
      dependencies.getViewport().addEventListener("wheel", zoomWithWheel, { passive: false });
      document.querySelector(".bottom-console")?.addEventListener("mousedown", startBottomPanelResize);
      document.addEventListener("mousemove", onDocumentMouseMove);
      document.addEventListener("mouseup", onDocumentMouseUp);
      document.addEventListener("keydown", handleGlobalHotkeys);
      window.addEventListener("resize", onResize);
    }

    function detach() {
      if (!attached) return;
      attached = false;
      cancelDrag();
      cancelAnnotationDrag();
      cancelLasso();
      stopStagePan();
      stopBottomPanelResize();
      dependencies.getStage().removeEventListener("mousedown", startLasso);
      dependencies.getViewport().removeEventListener("mousedown", startStagePan);
      dependencies.getViewport().removeEventListener("wheel", zoomWithWheel);
      document.querySelector(".bottom-console")?.removeEventListener("mousedown", startBottomPanelResize);
      document.removeEventListener("mousemove", onDocumentMouseMove);
      document.removeEventListener("mouseup", onDocumentMouseUp);
      document.removeEventListener("keydown", handleGlobalHotkeys);
      window.removeEventListener("resize", onResize);
    }

    return {
      stagePoint,
      startDrag,
      onDragMove,
      stopDrag,
      cancelDrag,
      startAnnotationDrag,
      onAnnotationDrag,
      stopAnnotationDrag,
      cancelAnnotationDrag,
      startLasso,
      onLassoMove,
      stopLasso,
      cancelLasso,
      zoomWithWheel,
      startStagePan,
      onStagePan,
      stopStagePan,
      startBottomPanelResize,
      onBottomPanelResize,
      stopBottomPanelResize,
      cancelCurrentAction,
      handleGlobalHotkeys,
      attach,
      detach,
      isAttached: () => attached,
      isDragging: () => Boolean(drag || annotationDrag),
      consumeSuppressStageClick: () => { const v = suppressStageClick; suppressStageClick = false; return v; },
      consumeSuppressNodeClick: () => { const v = suppressNodeClick; suppressNodeClick = false; return v; },
      consumeSuppressAnnotationClick: () => { const v = suppressAnnotationClick; suppressAnnotationClick = false; return v; }
    };
  }

  ns.Interaction = ns.Interaction || {};
  ns.Interaction.Canvas = { createCanvasController };
})(typeof globalThis !== "undefined" ? globalThis : window);
