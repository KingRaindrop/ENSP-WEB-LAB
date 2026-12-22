(function (root) {
  "use strict";
  const ns = root.EnspLab;
  if (!ns?.Snapshot || !ns.CLI || !ns.Lifecycle) throw new Error("工作区服务需要快照、CLI 和项目生命周期模块。");

  /** 应用层只接收已验证的候选或编辑结果。视图负责交互，不负责决定何时建历史和写盘。 */
  function createWorkspace({ store, history, lifecycle, storage, onSaveStatus }) {
    const { project, runtime, ui } = store.domains;

    function commitProjectEdit(options = {}) {
      if (!history.record()) return false;
      store.commit("project", null, { network: options.network !== false });
      if (!options.skipAutosave) storage.scheduleAutosave(Boolean(options.immediateAutosave), onSaveStatus);
      return true;
    }

    function commitRuntimeChange(network = false) {
      if (network) history.updateTopPower();
      store.commit("runtime", null, { network });
    }

    function retainSelection(next) {
      const ids = items => new Set(items.map(item => item.id));
      const valid = { node: ids(next.nodes), link: ids(next.links), annotation: ids(next.annotations) };
      if (ui.selected && !valid[ui.selected.kind]?.has(ui.selected.id)) ui.selected = null;
      ui.multiSelected = ui.multiSelected.filter(id => valid.node.has(id));
      ui.multiAnnotations = ui.multiAnnotations.filter(id => valid.annotation.has(id));
      for (const key of ["pendingLink", "pendingPing", "contextPingSource"]) {
        if (!valid.node.has(ui[key])) ui[key] = null;
      }
    }

    /** @param {object} candidate 独立、已迁移的项目；提交前不取消现有计时器，也不改动运行中的对象。 */
    function commitProjectCandidate(candidate, options = {}) {
      const guard = options.loadGuard ?? options.loadToken;
      if (!store.isLoadGuardValid(guard)) return false;
      const restore = options.intent === "history-restore";
      if ((restore || options.preserveHistory) && candidate.project.id !== project.meta.id) {
        throw new Error("不能跨项目合并或恢复编辑历史。");
      }
      const next = {
        meta: restore ? { ...candidate.project, updatedAt: project.meta.updatedAt } : candidate.project,
        stage: candidate.stage, nodes: candidate.nodes, links: candidate.links, annotations: candidate.annotations,
        counters: restore ? { ...candidate.counters, packet: project.counters.packet } : candidate.counters
      };
      const probe = JSON.stringify(ns.Snapshot.createEditSnapshot(next));
      if (!restore && !options.keepRunning) next.nodes.forEach(n => { n.running = false; });
      const kind = restore ? "history-restore" : options.preserveHistory ? "project" : "project-replace";
      store.commit(kind, () => {
        Object.assign(project, next);
        runtime.running = next.nodes.some(n => n.running);
        if (restore) {
          retainSelection(next);
        } else {
          store.bumpLoadSeq();
          storage.cancelPendingAutosave();
          Object.assign(runtime, { packets: candidate.packets, events: candidate.events, seconds: candidate.seconds });
          Object.assign(ui, { selected: null, multiSelected: [], multiAnnotations: [], pendingLink: null, pendingPing: null, contextPingSource: null });
          if (options.preserveHistory) history.record(probe);
          else {
            history.resetBaseline(probe);
            lifecycle.onProjectLoaded(options, probe);
          }
        }
      }, { network: true });
      if (!options.skipAutosave && !storage.isCorruptBackupActive()) storage.scheduleAutosave(false, onSaveStatus);
      return true;
    }

    function saveProjectCopy(meta) {
      const result = storage.saveProjectWithMeta(meta);
      if (!result.ok) return result;
      storage.cancelPendingAutosave();
      store.commit("project-replace", () => {
        store.bumpLoadSeq();
        project.meta = result.meta;
        // 另存只改变项目身份，编辑器里未应用的草稿仍属于这份内容。
        lifecycle.onProjectLoaded({ savedToHistory: true, preserveConfigBaseline: true }, history.resetBaseline());
      }, { network: false });
      return result;
    }

    // 底部和弹窗共享副作用与失败语义，不能把解析到了 save 当作写入成功。
    function executeCommand(context, session, rawCommand, saveProject) {
      const result = ns.CLI.executeCommand({ ...context, projectId: project.meta.id }, session, rawCommand);
      if (result.action !== "save") return result;
      const saved = saveProject();
      if (saved.ok) return result;
      const error = saved.conflict ? "Error: project updated in another tab. Save a copy or reload."
        : saved.partial ? "Error: history saved, but autosave failed." : "Error: configuration save failed.";
      return { ...result, ok: false, error, outputs: [{ text: error, level: "bad" }] };
    }

    const { requestProjectSwitch } = lifecycle;
    return {
      commitProjectEdit, commitRuntimeChange, commitProjectCandidate, saveProjectCopy, executeCommand, requestProjectSwitch,
      // 早期开发版的工作区调用名；别名指向同一个实现。
      edited: commitProjectEdit, runtimeChanged: commitRuntimeChange, replace: commitProjectCandidate,
      saveCopy: saveProjectCopy, requestSwitch: requestProjectSwitch
    };
  }

  ns.Application = { createWorkspace };
})(globalThis);
