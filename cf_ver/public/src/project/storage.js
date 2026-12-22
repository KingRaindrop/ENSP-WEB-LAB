(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Snapshot) throw new Error("EnspLab.Storage 依赖 Constants 与 Snapshot。");
  const { STORAGE_KEY, LEGACY_STORAGE_KEY, PROJECTS_KEY, UI_STATE_KEY, MAX_SAVED_PROJECTS } = ns.Constants;
  const { createEditSnapshot, createPersistenceSnapshot } = ns.Snapshot;

  function isQuotaError(error) {
    return Boolean(error) && (
      error.name === "QuotaExceededError"
      || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
      || error.code === 22
      || error.code === 1014
    );
  }

  function createStorageManager(store, storageApi, onCorruptBackup) {
    const { project, runtime } = store.domains;
    // 某些 file:// 或隐私策略在获取 localStorage 本身时就会抛错，推迟到受保护的读写边界。
    const storage = storageApi || {
      getItem: key => root.localStorage.getItem(key),
      setItem: (key, value) => root.localStorage.setItem(key, value)
    };
    let persistTimer = null;
    let lastAutosaveProbe = "";
    let lastWrittenAutosave = null;
    let corruptBackupActive = false;
    let pendingCopy = null;
    let historyBaseline = null;

    function probeString() {
      return JSON.stringify(createEditSnapshot(project));
    }

    // 另一个同源页面可能在本页启动后、甚至在防抖窗口内写入截断存档。
    // 写入前核对当前原文，只有此前本页成功写入的字节可以免于重新校验。
    function protectDamagedAutosave() {
      if (corruptBackupActive) return true;
      const raw = storage.getItem(STORAGE_KEY);
      if (raw == null || raw === lastWrittenAutosave) return false;
      try {
        ns.Snapshot.prepareProjectCandidate(JSON.parse(raw));
        return false;
      } catch {
        markCorruptBackup(raw);
        return true;
      }
    }

    function storeAutosave(data) {
      const raw = JSON.stringify(data);
      storage.setItem(STORAGE_KEY, raw);
      lastWrittenAutosave = raw;
    }

    function readHistory() {
      let raw = null;
      try {
        raw = storage.getItem(PROJECTS_KEY);
        const list = JSON.parse(raw ?? "[]");
        if (!Array.isArray(list)) throw new Error("期望历史项目数组");
        // 同 ID 的历史不能用 find 随意选一份，也不能在保存或删除时一并覆盖。复用损坏历史的原文保护。
        const counts = new Map();
        for (const item of list) counts.set(item?.id, (counts.get(item?.id) || 0) + 1);
        const entries = list.filter(p => typeof p?.id === "string" && p.id && counts.get(p.id) === 1 && Array.isArray(p.data?.nodes));
        return { entries, raw, protected: entries.length !== list.length };
      } catch (error) {
        return { entries: [], raw, protected: true, error };
      }
    }

    function savedProjects() { return readHistory().entries; }

    function assertHistoryWritable(history) {
      if (!history.protected) return;
      if (history.raw === null && history.error) throw history.error;
      throw Object.assign(new Error("历史项目列表损坏，原文未覆盖。请下载当前实验和历史原文。"), { code: "INVALID_HISTORY" });
    }

    // 不能只比较编辑快照：显式保存还应包含实际电源、报文、租约和规则计数。
    // 自己产生的保存回执、时间戳和计时器流逝不是新的业务变化。
    function saveContent(data) {
      if (!data?.project || !Array.isArray(data.events) || !Array.isArray(data.nodes)) return null;
      return JSON.stringify({ ...data, project: { ...data.project, updatedAt: undefined }, seconds: undefined,
        // 撤销时再附加的电源字段要比较实际值，而不是键的位置。回翻、请求框偏好随真实保存带出。
        nodes: data.nodes.map(node => ({ running: node?.running, ...node, vrpHistory: undefined, pcHistory: undefined,
          ...(node?.type === "client" ? { clientHost: undefined, clientPort: undefined, clientUrl: undefined } : {}) })),
        events: data.events.filter(event => event?.source !== "SAVE") });
    }

    // 按工作区换代，而非按 meta 对象引用。撤销会重建 meta，显式重载同 ID 则必须断开旧重试。
    function beginProject() {
      pendingCopy = null;
      const entry = savedProjects().find(item => item.id === project.meta.id);
      historyBaseline = entry ? saveContent(entry.data) : null;
    }

    function historyChangedOutside(history = readHistory(), includeMissing = false) {
      const entry = history.entries.find(item => item.id === project.meta.id);
      // 新项目或仅有自动存档时，另一页首次保存也会产生需要核对的同 ID 版本。
      if (historyBaseline == null) return Boolean(entry);
      return entry ? saveContent(entry.data) !== historyBaseline : includeMissing;
    }

    function writeSavedProjects(projects, sourceId = null) {
      assertHistoryWritable(readHistory());
      const list = projects.slice(0, MAX_SAVED_PROJECTS);
      // 另存可能在第二次写入时失败。即便原项目是最旧的一项，也不能用它换取副本空间。
      const source = sourceId && projects.find(item => item.id === sourceId);
      if (source && !list.includes(source)) list[list.length - 1] = source;
      let evicted = projects.length - list.length;
      while (list.length) {
        try {
          storage.setItem(PROJECTS_KEY, JSON.stringify(list));
          return evicted;
        } catch (error) {
          const oldest = list.length - (list.at(-1) === source ? 2 : 1);
          if (!isQuotaError(error) || oldest <= 0) throw error;
          list.splice(oldest, 1);
          evicted += 1;
        }
      }
      return evicted;
    }

    // 分别报告历史列表与自动保存两次写入的结果，部分失败时明确指出实际成功范围
    // F01.6: 当存在受保护的损坏自动存档时，默认不覆盖 STORAGE_KEY，仅写入历史项目列表
    function saveProjectWithMeta(targetMeta, options = {}) {
      const allowOverwriteCorrupt = Boolean(options.allowOverwriteCorrupt);
      const metaToSave = {
        ...targetMeta,
        updatedAt: new Date().toISOString()
      };
      const snapshotDomain = { ...project, meta: metaToSave };
      // 必须在 120 条持久化上限之前剔除保存反馈，否则每一次成功提示都会把一条旧业务事件挤出比较范围。
      const data = createPersistenceSnapshot(snapshotDomain, { ...runtime, events: runtime.events.filter(event => event?.source !== "SAVE") });
      const copying = targetMeta.id !== project.meta.id;
      let evicted = 0;
      let projectsWritten = false;
      let autosaveWritten = false;
      let historyCurrent = false;
      try {
        const history = readHistory();
        assertHistoryWritable(history);
        // 另存的第二次写入失败后，重试只补自动存档。不能按名称复用一般的历史项目，
        // 也不能用一次迟到的重试覆盖已被改写、删除或来自另一个工作区的副本。
        if (copying && pendingCopy?.sourceId === project.meta.id && pendingCopy.meta.name === targetMeta.name) {
          const previous = pendingCopy.meta;
          const entry = history.entries.find(item => item.id === previous.id);
          if (entry?.name === previous.name && entry.updatedAt === previous.updatedAt
              && saveContent(entry.data) === saveContent({ ...data, project: previous })) {
            Object.assign(metaToSave, previous);
            data.project = { ...metaToSave };
            historyCurrent = true;
          }
        }
        const existing = history.entries.find(item => item.id === metaToSave.id);
        if (!copying && historyChangedOutside(history) && saveContent(existing.data) !== saveContent(data)) {
          const error = Object.assign(new Error("其他页面已更新这份历史项目，未覆盖。请先下载当前实验、另存副本或重新加载历史。"), { code: "HISTORY_CONFLICT" });
          return { ok: false, conflict: true, partial: false, projectsWritten, autosaveWritten, evicted, meta: metaToSave, error };
        }
        if (existing && existing.name === targetMeta.name && metaToSave.id === project.meta.id) {
          const probe = saveContent(data);
          historyCurrent = probe === saveContent(existing.data);
          if (historyCurrent) historyBaseline = probe;
          if (historyCurrent && !allowOverwriteCorrupt) {
            let current = corruptBackupActive;
            if (!current) {
              try { current = probe === saveContent(JSON.parse(storage.getItem(STORAGE_KEY))); }
              catch { /* 缺失或上次只完成了历史保存，仍须尝试补写自动存档。 */ }
            }
            if (current) {
              if (!corruptBackupActive) lastAutosaveProbe = probeString();
              return { ok: true, unchanged: true, historyCurrent, partial: false, projectsWritten, autosaveWritten,
                corruptProtected: corruptBackupActive, evicted, meta: { ...targetMeta } };
            }
          }
        }
        if (!historyCurrent) {
          const projects = history.entries.filter(p => p.id !== metaToSave.id);
          projects.unshift({ ...metaToSave, data });
          evicted = writeSavedProjects(projects, metaToSave.id !== project.meta.id ? project.meta.id : null);
          projectsWritten = true;
          if (!copying) historyBaseline = saveContent(data);
        }
      } catch (error) {
        return { ok: false, partial: false, projectsWritten, autosaveWritten, corruptProtected: false, evicted, meta: metaToSave, error };
      }
      try {
        if (!allowOverwriteCorrupt && protectDamagedAutosave()) {
          return { ok: true, partial: false, historyCurrent, projectsWritten, autosaveWritten: false, corruptProtected: true, evicted, meta: metaToSave };
        }
        storeAutosave(data);
        autosaveWritten = true;
        if (copying) pendingCopy = null;
        if (allowOverwriteCorrupt) {
          corruptBackupActive = false;
          runtime.corruptedSavedRaw = "";
        }
        lastAutosaveProbe = JSON.stringify(createEditSnapshot(snapshotDomain));
      } catch (error) {
        if (copying) pendingCopy = { sourceId: project.meta.id, meta: { ...metaToSave } };
        return { ok: false, partial: true, historyCurrent, projectsWritten, autosaveWritten, corruptProtected: corruptBackupActive, evicted, meta: metaToSave, error };
      }
      return { ok: true, partial: false, historyCurrent, projectsWritten, autosaveWritten, corruptProtected: false, evicted, meta: metaToSave };
    }

    function saveCurrentProject(options = {}) {
      const result = saveProjectWithMeta(project.meta, options);
      if (result.projectsWritten || result.autosaveWritten) {
        project.meta.updatedAt = result.meta.updatedAt;
      }
      return result;
    }

    function writeAutosave(probe) {
      const meta = { ...project.meta, updatedAt: new Date().toISOString() };
      const data = createPersistenceSnapshot({ ...project, meta }, runtime);
      storeAutosave(data);
      project.meta.updatedAt = meta.updatedAt;
      lastAutosaveProbe = probe;
    }

    // 仅在用户显式确认替换损坏存档后调用；若写入失败仍保持保护状态
    function confirmReplaceCorruptBackup() {
      try {
        if (corruptBackupActive && readRawSaved() !== runtime.corruptedSavedRaw) {
          throw new Error("自动存档已在其他页面改变，请先下载备份并重新核对。");
        }
        writeAutosave(probeString());
        corruptBackupActive = false;
        runtime.corruptedSavedRaw = "";
        return { ok: true };
      } catch (error) {
        return { ok: false, error };
      }
    }

    function readRawSaved() {
      return storage.getItem(STORAGE_KEY) ?? storage.getItem(LEGACY_STORAGE_KEY);
    }

    function deleteHistoryEntry(id, displayed) {
      const history = readHistory();
      assertHistoryWritable(history);
      const current = history.entries.find(item => item.id === id);
      if (!current) return false;
      if ((id === project.meta.id && historyChangedOutside(history))
          || (displayed && (displayed.name !== current.name || saveContent(displayed.data) !== saveContent(current.data)))) {
        throw new Error("其他页面已更新这份历史项目，请重新加载并核对后再删除。");
      }
      const remaining = history.entries.filter(p => p.id !== id);
      storage.setItem(PROJECTS_KEY, JSON.stringify(remaining));
      if (project.meta.id === id) historyBaseline = null;
      return true;
    }

    function readLayout() {
      try {
        const data = JSON.parse(storage.getItem(UI_STATE_KEY) ?? "{}");
        return ns.Utils.isPlainObject(data) ? data : {};
      } catch { return {}; }
    }

    function writeLayout(data) {
      const text = JSON.stringify(data);
      // 比较实际存储，而非上次尝试写入的缓存；配额失败或布局被清除后仍可重试。
      if (storage.getItem(UI_STATE_KEY) !== text) storage.setItem(UI_STATE_KEY, text);
    }

    function markCorruptBackup(raw) {
      runtime.corruptedSavedRaw = raw;
      corruptBackupActive = true;
      onCorruptBackup?.();
    }

    function sealFallbackProbe() {
      if (corruptBackupActive) {
        clearTimeout(persistTimer);
        persistTimer = null;
        lastAutosaveProbe = probeString();
      }
    }

    function cancelPendingAutosave() {
      clearTimeout(persistTimer);
      persistTimer = null;
    }

    // 按项目 ID 与 projectRev 门控防抖任务，防止过期定时器写入切换后的新项目
    function scheduleAutosave(immediate = false, onStatus = null) {
      clearTimeout(persistTimer);
      if (corruptBackupActive) {
        persistTimer = null;
        onStatus?.("Backup protected");
        return;
      }
      const expectedId = project.meta.id;
      const expectedRevision = store.revisions.projectRev;
      persistTimer = setTimeout(() => {
        persistTimer = null;
        if (corruptBackupActive) {
          onStatus?.("Backup protected");
          return;
        }
        if (project.meta.id !== expectedId || store.revisions.projectRev !== expectedRevision) return;
        try {
          const probe = probeString();
          if (probe === lastAutosaveProbe) return;
          if (protectDamagedAutosave()) {
            onStatus?.("Backup protected");
            return;
          }
          if (historyChangedOutside()) {
            onStatus?.("历史项目已在其他页面更新，请另存副本");
            return;
          }
          writeAutosave(probe);
          onStatus?.("Auto-saved");
        } catch (error) {
          onStatus?.(isQuotaError(error) ? "Storage full" : "Save failed", error);
        }
      }, immediate ? 0 : 650);
    }

    function markClean(raw) {
      lastAutosaveProbe = probeString();
      if (typeof raw === "string") lastWrittenAutosave = raw;
    }

    function isAutosaveCurrent(probe = probeString()) {
      if (corruptBackupActive || !lastAutosaveProbe || probe !== lastAutosaveProbe) return false;
      try {
        const raw = readRawSaved();
        if (raw == null) return false;
        if (raw === lastWrittenAutosave) return true;
        // 另一页可能删除或替换了本页最后一份可恢复副本。时间戳和回翻记录不同不算内容冲突。
        const candidate = ns.Snapshot.prepareProjectCandidate(JSON.parse(raw));
        return JSON.stringify(createEditSnapshot({ ...candidate, meta: candidate.project })) === probe;
      } catch { return false; }
    }

    return {
      isQuotaError,
      probeString,
      readHistory,
      deleteHistoryEntry,
      readLayout,
      writeLayout,
      savedProjects,
      writeSavedProjects,
      saveProjectWithMeta,
      saveCurrentProject,
      beginProject,
      historyChangedOutside,
      confirmReplaceCorruptBackup,
      readRawSaved,
      markCorruptBackup,
      sealFallbackProbe,
      cancelPendingAutosave,
      scheduleAutosave,
      markClean,
      isAutosaveCurrent,
      isCorruptBackupActive: () => corruptBackupActive
    };
  }

  ns.Storage = { isQuotaError, createStorageManager };
})(typeof globalThis !== "undefined" ? globalThis : window);
