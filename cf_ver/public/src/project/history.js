(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Snapshot) throw new Error("EnspLab.History 依赖 Constants 与 Snapshot。");
  const { MAX_HISTORY } = ns.Constants;
  const { createEditSnapshot } = ns.Snapshot;

  function createHistoryManager(store) {
    const { project, history } = store.domains;
    let powerStack = [];
    let redoPowerStack = [];

    function capturePowerMap() {
      const map = new Map();
      project.nodes.forEach((node) => map.set(node.id, Boolean(node.running)));
      return map;
    }

    function resetBaseline(json = JSON.stringify(createEditSnapshot(project))) {
      history.stack = [json];
      history.redoStack = [];
      powerStack = [capturePowerMap()];
      redoPowerStack = [];
      history.lastJson = json;
      return json;
    }

    function updateTopPower() {
      if (powerStack.length) {
        powerStack[powerStack.length - 1] = capturePowerMap();
      }
    }

    function record(json = JSON.stringify(createEditSnapshot(project))) {
      if (history.restoring) return false;
      if (json === history.lastJson) return false;
      history.stack.push(json);
      powerStack.push(capturePowerMap());
      if (history.stack.length > MAX_HISTORY) {
        history.stack.shift();
        powerStack.shift();
      }
      history.redoStack = [];
      redoPowerStack = [];
      history.lastJson = json;
      return true;
    }

    function undo(applySnapshot) {
      if (history.stack.length < 2) return { ok: false, empty: true };
      const targetJson = history.stack[history.stack.length - 2];
      const targetPower = powerStack[powerStack.length - 2];
      const currentPower = capturePowerMap();
      history.restoring = true;
      try {
        applySnapshot(targetJson, targetPower);
        const poppedJson = history.stack.pop();
        powerStack.pop();
        history.redoStack.push(poppedJson);
        redoPowerStack.push(currentPower);
        // 恢复时仍存在的设备沿用实时电源；随后删机再撤销时应以此刻为准。
        updateTopPower();
        history.lastJson = JSON.stringify(createEditSnapshot(project));
        return { ok: true };
      } catch (error) {
        return { ok: false, error };
      } finally {
        history.restoring = false;
      }
    }

    function redo(applySnapshot) {
      if (!history.redoStack.length) return { ok: false, empty: true };
      const nextJson = history.redoStack[history.redoStack.length - 1];
      const nextPower = redoPowerStack[redoPowerStack.length - 1];
      history.restoring = true;
      try {
        applySnapshot(nextJson, nextPower);
        history.stack.push(history.redoStack.pop());
        redoPowerStack.pop();
        powerStack.push(capturePowerMap());
        history.lastJson = JSON.stringify(createEditSnapshot(project));
        return { ok: true };
      } catch (error) {
        return { ok: false, error };
      } finally {
        history.restoring = false;
      }
    }

    return {
      capturePowerMap,
      resetBaseline,
      updateTopPower,
      record,
      undo,
      redo
    };
  }

  ns.History = { createHistoryManager };
})(typeof globalThis !== "undefined" ? globalThis : window);
