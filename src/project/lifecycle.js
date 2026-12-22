(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Snapshot) throw new Error("EnspLab.Lifecycle 依赖 EnspLab.Snapshot。");
  const { createEditSnapshot } = ns.Snapshot;

  // F04.3 / F04.5 项目生命周期与切换保护：统一评估未保存修改、未应用草稿与三选一确认
  function createLifecycleManager(store, storageManager, dependencies = {}) {
    const { project } = store.domains;
    let initialProjectProbe = "";
    let savedHistoryProbe = "";
    let loadedFromTemplate = false;
    let lastSyncedConfigValue = "";
    let configBaselineReady = false;
    let editorOwner = null;
    const hiddenDrafts = new Map();

    function editProbe() {
      return JSON.stringify(createEditSnapshot(project));
    }

    function onProjectLoaded(options = {}, probe = editProbe()) {
      storageManager.beginProject?.();
      initialProjectProbe = probe;
      loadedFromTemplate = Boolean(options.isTemplate);
      if (typeof options.savedHistoryProbe === "string") {
        savedHistoryProbe = options.savedHistoryProbe;
      } else {
        savedHistoryProbe = options.savedToHistory ? probe : "";
      }
      if (!options.preserveConfigBaseline) clearConfigDrafts();
      return probe;
    }

    function markSavedToHistory(probe = editProbe()) {
      savedHistoryProbe = probe;
      loadedFromTemplate = false;
      return probe;
    }

    // 当用户删除了当前正在编辑项目的历史记录条目时，清除已保存基线，避免切换时误以为历史中仍有备份
    function clearSavedHistoryBaseline() {
      savedHistoryProbe = "";
      loadedFromTemplate = false;
    }

    function syncConfigBaseline(value) {
      lastSyncedConfigValue = String(value ?? "");
      configBaselineReady = true;
    }

    function hasCurrentConfigDraft() {
      if (!configBaselineReady) return false;
      const editor = dependencies.getConfigEditor?.();
      if (!editor) return false;
      return String(editor.value ?? "") !== lastSyncedConfigValue;
    }

    function hasUnappliedConfigDraft() {
      return hiddenDrafts.size > 0 || hasCurrentConfigDraft();
    }

    function clearConfigDrafts() {
      configBaselineReady = false;
      lastSyncedConfigValue = "";
      editorOwner = null;
      hiddenDrafts.clear();
    }

    // 只在提交或恢复时核对隐藏项，不在每次查询、渲染或弹框时改写用户输入。
    function reconcileHiddenDrafts() {
      for (const [id, value] of hiddenDrafts) {
        const current = dependencies.configTextFor?.(id);
        if (current != null && current.replace(/\r\n?/g, "\n") === value.replace(/\r\n?/g, "\n")) hiddenDrafts.delete(id);
      }
    }

    function isConfigTarget(nodeId) {
      return configBaselineReady && editorOwner === (nodeId ?? null);
    }

    // 草稿只在当前项目内存里保留。null 表示拓扑总览，不把 CLI 当前视图当作编辑器身份。
    function displayConfig(nodeId, text) {
      const editor = dependencies.getConfigEditor();
      if (hasCurrentConfigDraft()) hiddenDrafts.set(editorOwner, editor.value);
      editorOwner = nodeId ?? null;
      editor.value = text;
      syncConfigBaseline(editor.value);
      if (hiddenDrafts.has(editorOwner)) {
        editor.value = hiddenDrafts.get(editorOwner);
        hiddenDrafts.delete(editorOwner);
      }
    }

    function draftDeviceIds() {
      const ids = new Set(hiddenDrafts.keys());
      if (hasCurrentConfigDraft()) ids.add(editorOwner);
      ids.delete(null);
      return ids;
    }

    function getUnsavedState() {
      const current = editProbe();
      const hasDraft = hasUnappliedConfigDraft();
      const savedToHistory = savedHistoryProbe !== "" && current === savedHistoryProbe
        && !storageManager.historyChangedOutside?.(undefined, true);
      const untouchedTemplate = loadedFromTemplate && savedHistoryProbe === "" && initialProjectProbe !== "" && current === initialProjectProbe;
      const hasUnsavedProjectEdits = !savedToHistory && !untouchedTemplate;
      const autosaveMatches = storageManager.isAutosaveCurrent(current);
      const corruptBackupActive = storageManager.isCorruptBackupActive();
      const needsSwitchConfirm = hasUnsavedProjectEdits || hasDraft;
      const needsUnloadWarning = (!autosaveMatches && hasUnsavedProjectEdits) || hasDraft || corruptBackupActive;
      return {
        currentProbe: current,
        hasUnsavedProjectEdits,
        hasDraft,
        savedToHistory,
        untouchedTemplate,
        autosaveMatches,
        corruptBackupActive,
        needsSwitchConfirm,
        needsUnloadWarning
      };
    }

    async function confirmSwitch(options = {}) {
      const state = options.unsaved || getUnsavedState();
      if (!state.needsSwitchConfirm) {
        return { proceed: true, choice: "clean", state };
      }
      const showSwitchDialog = dependencies.showSwitchDialog;
      if (typeof showSwitchDialog !== "function") {
        return { proceed: false, choice: "cancel", state };
      }
      const stamp = store.captureEdit();
      const draft = dependencies.getConfigEditor?.()?.value;
      const owner = editorOwner;
      const pendingDrafts = new Map(hiddenDrafts);
      const otherDrafts = [...pendingDrafts.keys()];
      const choice = await showSwitchDialog({
        projectName: project.meta.name || "Untitled.lab",
        actionLabel: options.actionLabel || "切换实验",
        hasUnsavedProjectEdits: state.hasUnsavedProjectEdits,
        hasDraft: state.hasDraft,
        otherDraftNames: otherDrafts.map(id => id == null ? "拓扑总览" : project.nodes.find(node => node.id === id)?.name || id),
        corruptBackupActive: state.corruptBackupActive
      });
      // 必须在 apply/save 之前校验；只在切换后的回调校验会把旧确认写到新项目中。
      if (!store.isEditCurrent(stamp) || !store.isLoadGuardValid(options.loadGuard)
          || owner !== editorOwner || draft !== dependencies.getConfigEditor?.()?.value
          || pendingDrafts.size !== hiddenDrafts.size || otherDrafts.some(id => hiddenDrafts.get(id) !== pendingDrafts.get(id))) {
        return { proceed: false, choice: "stale", state };
      }
      if (choice === "discard") {
        return { proceed: true, choice: "discard", state };
      }
      if (choice === "review-drafts" && otherDrafts.length) {
        dependencies.reviewConfigDraft?.(otherDrafts[0]);
        return { proceed: false, choice, state };
      }
      if (choice === "apply-and-save") {
        if (hiddenDrafts.size) return { proceed: false, choice: "draft-unapplied", state };
        const applied = dependencies.applyConfigDraft?.();
        if (applied === false) {
          return { proceed: false, choice: "apply-failed", state };
        }
        const saveResult = dependencies.saveProject?.();
        if (saveResult?.ok) {
          return { proceed: true, choice: "apply-and-save", saveResult, state, appliedRev: store.revisions.editRev };
        }
        return { proceed: false, choice: "save-failed", saveResult, state };
      }
      if (choice === "save") {
        // 未应用草稿不得声称项目保存已包含草稿
        if (state.hasDraft) {
          return { proceed: false, choice: "draft-unapplied", state };
        }
        const saveResult = dependencies.saveProject?.();
        if (saveResult?.ok) {
          return { proceed: true, choice: "save", saveResult, state };
        }
        return { proceed: false, choice: "save-failed", saveResult, state };
      }
      return { proceed: false, choice: "cancel", state };
    }

    // 模板、历史项目、文件、云端共用同一套准入流程。无须确认时仍在当前事件内提交。
    async function requestProjectSwitch(action, options = {}) {
      const loadGuard = options.loadGuard ?? store.createLoadGuard();
      if (!store.isLoadGuardValid(loadGuard)) return false;
      const unsaved = getUnsavedState();
      if (!unsaved.needsSwitchConfirm) return (await action(loadGuard)) !== false;
      const decision = await confirmSwitch({ ...options, loadGuard, unsaved });
      const effective = decision.choice === "apply-and-save" && typeof loadGuard === "object"
        ? { ...loadGuard, editRev: decision.appliedRev } : loadGuard;
      if (decision.choice === "stale" || !store.isLoadGuardValid(effective)) {
        dependencies.onStale?.();
        return false;
      }
      return decision.proceed && (await action(effective)) !== false;
    }

    return {
      editProbe,
      onProjectLoaded,
      markSavedToHistory,
      clearSavedHistoryBaseline,
      syncConfigBaseline,
      displayConfig,
      isConfigTarget,
      draftDeviceIds,
      reconcileHiddenDrafts,
      clearConfigDrafts,
      hasCurrentConfigDraft,
      hasUnappliedConfigDraft,
      getUnsavedState,
      confirmSwitch,
      requestProjectSwitch,
      requestSwitch: requestProjectSwitch
    };
  }

  ns.Lifecycle = { createLifecycleManager };
})(typeof globalThis !== "undefined" ? globalThis : window);
