/* cf-sync.js - eNSP Web Lab 云端项目同步（可选增强）
 * 依赖 app.js 暴露的全局函数：serialize()、hydrate()、state、toast()
 * 不改动现有 localStorage 持久化逻辑，云端为额外增补。
 */
(function () {
  "use strict";
  const TOKEN_KEY = "cf_admin_token";
  const PROJECTS_API_PATH = "/api/projects";

  const getToken = () => sessionStorage.getItem(TOKEN_KEY) || "";
  const setToken = (value) => (value ? sessionStorage.setItem(TOKEN_KEY, value) : sessionStorage.removeItem(TOKEN_KEY));
  const escapeHtml = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function requestProjects(method, path, body, retried = false) {
    const requestOptions = { method, headers: {} };
    const token = getToken();
    if (token) requestOptions.headers["Authorization"] = "Bearer " + token;
    if (body !== undefined) { requestOptions.headers["Content-Type"] = "application/json"; requestOptions.body = JSON.stringify(body); }
    let response;
    try { response = await fetch(path, requestOptions); }
    catch (error) { throw new Error("无法连接云端 API：" + error.message); }
    if (response.status === 401) {
      setToken("");
      if (retried) throw new Error("令牌无效");
      const enteredToken = prompt("此部署启用了管理员令牌 (ADMIN_TOKEN)，请输入：");
      if (!enteredToken) throw new Error("未授权");
      setToken(enteredToken.trim());
      return requestProjects(method, path, body, true);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || ("HTTP " + response.status));
    return data;
  }

  // 读取当前快照（深拷贝），采用 app.js 的 serialize
  function createCloudSnapshot() {
    // 若鉴权后重试，仍保存点击时的内容，而不是此后编辑过的实时对象。
    if (typeof serialize === "function") return structuredClone(serialize());
    if (typeof window.serialize === "function") return structuredClone(window.serialize());
    throw new Error("serialize 不可用，请确保 app.js 已加载");
  }

  function getProjectIdentity() {
    const appState = (typeof state !== "undefined") ? state : window.state;
    const project = appState?.project || {};
    const name = project.name || "Untitled";
    // 与 worker 的 ID_PATTERN 保持一致：/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
    let id = String(project.id || ("ensp-" + name.toLowerCase())).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").slice(0, 128);
    if (!id) id = "ensp-project";
    return { id, name };
  }

  async function saveCloudProject() {
    setBusy(true);
    try {
      const { id, name } = getProjectIdentity();
      const { appStore, lifecycleManager } = window.EnspLab || {};
      const stamp = appStore?.captureEdit?.();
      const savedProbe = lifecycleManager?.editProbe?.();
      const data = createCloudSnapshot();
      const cloudResult = await requestProjects("POST", PROJECTS_API_PATH, { id, name, data });
      if (typeof toast === "function") toast(`已保存到云端：${name}`);
      // 回执仅确认发起时的那次编辑；即便同一 ID 重新打开也不能覆盖新的保存基线。
      if ((!stamp || appStore.isEditCurrent(stamp)) && savedProbe === lifecycleManager?.editProbe?.()) {
        lifecycleManager?.markSavedToHistory?.(savedProbe);
      }
      refreshCloudProjects();
      return cloudResult;
    } catch (error) { toast("云端保存失败：" + error.message); }
    finally { setBusy(false); }
  }

  async function listCloudProjects() {
    return (await requestProjects("GET", PROJECTS_API_PATH)).projects || [];
  }

  async function loadCloudProject(id) {
    setBusy(true);
    const loadGuard = window.EnspLab?.appStore?.createLoadGuard?.() || null;
    try {
      const cloudResult = await requestProjects("GET", PROJECTS_API_PATH + "/" + encodeURIComponent(id));
      if (!cloudResult || !cloudResult.data) throw new Error("云端项目为空");
      if (loadGuard && !window.EnspLab?.appStore?.isLoadGuardValid?.(loadGuard)) return;
      // 旧版快照可能缺失项目 ID 或与云端键不一致，重新保存应始终写回选中的项目。
      const data = { ...cloudResult.data, project: { ...cloudResult.data.project, id } };
      const prepare = typeof prepareProjectCandidate === "function" ? prepareProjectCandidate : window.prepareProjectCandidate;
      const candidate = typeof prepare === "function" ? prepare(data) : null;
      if (typeof window.requestProjectSwitch === "function") {
        const switched = await window.requestProjectSwitch((effectiveGuard) => {
          const activeGuard = effectiveGuard || loadGuard;
          if (activeGuard && !window.EnspLab?.appStore?.isLoadGuardValid?.(activeGuard)) return false;
          if (candidate && typeof commitProjectCandidate === "function") {
            return commitProjectCandidate(candidate, { loadGuard: activeGuard, savedToHistory: true });
          }
          if (typeof hydrate === "function") return hydrate(data, { loadGuard: activeGuard, savedToHistory: true });
          if (typeof window.hydrate === "function") return window.hydrate(data, { loadGuard: activeGuard, savedToHistory: true });
          throw new Error("hydrate 不可用");
        }, { actionLabel: "加载云端项目", loadGuard });
        if (!switched) return;
      } else {
        if (typeof hydrate === "function") hydrate(data, { loadGuard, savedToHistory: true });
        else if (typeof window.hydrate === "function") window.hydrate(data, { loadGuard, savedToHistory: true });
        else throw new Error("hydrate 不可用");
      }
      closePanel();
      if (typeof toast === "function") toast(`已从云端加载：${cloudResult.name || id}`);
    } catch (error) { toast("云端加载失败：" + error.message); }
    finally { setBusy(false); }
  }

  async function deleteCloudProject(id) {
    if (!confirm("确定删除这个云端项目？")) return;
    setBusy(true);
    try {
      await requestProjects("DELETE", PROJECTS_API_PATH + "/" + encodeURIComponent(id));
      if (typeof toast === "function") toast("已删除云端项目");
      refreshCloudProjects();
    } catch (error) { toast("删除失败：" + error.message); }
    finally { setBusy(false); }
  }

  // ---------- UI ----------
  function ensureCloudPanel() {
    if (document.getElementById("cfFab")) return;
    const style = document.createElement("style");
    style.textContent = `
#cfPanel{position:fixed;right:18px;bottom:64px;width:320px;max-height:62vh;display:none;flex-direction:column;background:#1f2530;color:#e6e8eb;border:1px solid #36404f;border-radius:10px;box-shadow:0 8px 28px rgba(0,0,0,.4);z-index:100000;font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
#cfPanel.open{display:flex}
#cfPanel .cf-head{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #2c3441;font-weight:600}
#cfPanel .cf-body{padding:10px 14px;overflow:auto}
#cfPanel .cf-actions{display:flex;gap:8px;padding:10px 14px;border-top:1px solid #2c3441}
#cfPanel .cf-actions button{flex:1;padding:7px 10px;border-radius:6px;border:1px solid #3a4556;background:#2b3442;color:#e6e8eb;cursor:pointer}
#cfPanel .cf-actions button:hover{background:#3a4556}
#cfPanel .cf-actions .cf-primary{background:#2f7d6b;border-color:#2f7d6b;color:#fff}
#cfList{list-style:none;margin:0;padding:0}
#cfList li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid #262d39}
#cfList .cf-meta{display:flex;flex-direction:column;min-width:0}
#cfList .cf-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
#cfList .cf-date{font-size:11px;color:#9aa3ad}
#cfList .cf-ops button{border:0;background:transparent;color:#9aa3ad;cursor:pointer;padding:2px 6px;border-radius:4px}
#cfList .cf-ops button:hover{background:#2c3441;color:#fff}
#cfFab{position:fixed;right:18px;bottom:18px;width:48px;height:48px;border-radius:50%;background:#2f7d6b;color:#fff;border:0;font-size:20px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35);z-index:100000}
#cfFab:hover{background:#34917c}
#cfFab.cf-busy{opacity:.6;pointer-events:none}
.cf-empty{color:#9aa3ad;text-align:center;padding:14px 0}
`;
    document.head.appendChild(style);

    const panelButton = document.createElement("button");
    panelButton.id = "cfFab";
    panelButton.title = "云端项目";
    panelButton.textContent = "☁";
    panelButton.addEventListener("click", togglePanel);
    document.body.appendChild(panelButton);

    const panel = document.createElement("div");
    panel.id = "cfPanel";
    panel.innerHTML = `
      <div class="cf-head"><span>云端项目</span><button id="cfClose" style="border:0;background:transparent;color:#9aa3ad;font-size:16px;cursor:pointer">×</button></div>
      <div class="cf-body"><ul id="cfList"></ul></div>
      <div class="cf-actions">
        <button id="cfSaveBtn" class="cf-primary">保存到云端</button>
        <button id="cfRefreshBtn">刷新</button>
      </div>`;
    document.body.appendChild(panel);

    document.getElementById("cfClose").addEventListener("click", closePanel);
    document.getElementById("cfSaveBtn").addEventListener("click", saveCloudProject);
    document.getElementById("cfRefreshBtn").addEventListener("click", refreshCloudProjects);
  }

  function openPanel() { ensureCloudPanel(); document.getElementById("cfPanel").classList.add("open"); refreshCloudProjects(); }
  function closePanel() { const panel = document.getElementById("cfPanel"); if (panel) panel.classList.remove("open"); }
  function togglePanel() { const panel = document.getElementById("cfPanel"); if (panel && panel.classList.contains("open")) closePanel(); else openPanel(); }

  function setBusy(busy) {
    // 只切换 class/disabled，不改 id，否则下次就再也找不到按钮
    const panelButton = document.getElementById("cfFab");
    if (!panelButton) return;
    panelButton.classList.toggle("cf-busy", busy);
    panelButton.disabled = busy;
  }

  async function refreshCloudProjects() {
    const projectList = document.getElementById("cfList");
    if (!projectList) return;
    projectList.innerHTML = `<li class="cf-empty">加载中…</li>`;
    try {
      const items = await listCloudProjects();
      if (!items.length) { projectList.innerHTML = `<li class="cf-empty">云端暂无项目</li>`; return; }
      projectList.innerHTML = items.map((project) => `
        <li>
          <div class="cf-meta">
            <span class="cf-name" title="${escapeHtml(project.name)}">${escapeHtml(project.name)}</span>
            <span class="cf-date">${escapeHtml(project.updatedAt ? new Date(project.updatedAt).toLocaleString() : "")}</span>
          </div>
          <div class="cf-ops">
            <button data-act="load" data-id="${escapeHtml(project.id)}" title="加载">↧</button>
            <button data-act="del" data-id="${escapeHtml(project.id)}" title="删除">×</button>
          </div>
        </li>`).join("");
      projectList.querySelectorAll("button[data-act]").forEach((button) => {
        const action = button.getAttribute("data-act");
        const id = button.getAttribute("data-id");
        button.addEventListener("click", () => (action === "load" ? loadCloudProject(id) : deleteCloudProject(id)));
      });
    } catch (error) { projectList.innerHTML = `<li class="cf-empty">${escapeHtml(error.message)}</li>`; }
  }

  function init() { ensureCloudPanel(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
