// 校验核心模块加载顺序
const EnspLab = globalThis.EnspLab;
if (!EnspLab?.Constants || !EnspLab?.Utils || !EnspLab?.Graph || !EnspLab?.Engine?.L2 || !EnspLab?.Engine?.Policy || !EnspLab?.Engine?.Routing || !EnspLab?.Engine?.Diagnostics || !EnspLab?.Services || !EnspLab?.Config || !EnspLab?.CLI?.Registry || !EnspLab?.CLI || !EnspLab?.Store || !EnspLab?.Snapshot || !EnspLab?.History || !EnspLab?.Storage || !EnspLab?.Lifecycle || !EnspLab?.IO?.Codec || !EnspLab?.IO?.Archive || !EnspLab?.IO?.Ensp || !EnspLab?.IO?.ConfigBundle || !EnspLab?.IO?.Topology || !EnspLab?.UI?.Renderer || !EnspLab?.UI?.Windows || !EnspLab?.Interaction?.Canvas) {
  throw new Error("EnspLab 核心模块未按顺序加载，请检查 index.html 中的 ./src/ 脚本列表。");
}
if (!EnspLab.Devices || !EnspLab.Topology || !EnspLab.Templates) throw new Error("设备与拓扑编辑模块未加载。");
const { createDeviceObject, migrateSavedNode } = EnspLab.Devices;
const l2Engine = EnspLab.Engine.L2;
const policyEngine = EnspLab.Engine.Policy;
const routingEngine = EnspLab.Engine.Routing;
const diagnosticsEngine = EnspLab.Engine.Diagnostics;
const networkServices = EnspLab.Services;
const configModule = EnspLab.Config;
const cliModule = EnspLab.CLI;
const ioCodec = EnspLab.IO.Codec;
const ioArchive = EnspLab.IO.Archive;
const ioEnsp = EnspLab.IO.Ensp;
const ioConfigBundle = EnspLab.IO.ConfigBundle;
const ioTopology = EnspLab.IO.Topology;
const {
  decodeConfigText, decodeSmartText, readFileTextSmart,
  parentFolderNameFromPath, parentFolderName, attr
} = ioCodec;
const {
  crc32Table, crc32, createStoredZip, inflateDeflateRaw,
  readZipEntriesFromBytes, readZipEntries, readZipEntryTextFromBytes, readZipEntryText,
  requireEmptyExportDirectory, writeBlobFile, writeTextFile
} = ioArchive;
const {
  parseEnspSettings, getEnspPortName, getEnspPortIndex, normalizeCableName,
  getEnspInterfaceDisplayName, buildEnspDeviceSettings, buildEnspDeviceSlots, nodeAnchorPoint,
  buildPcXml, parsePcXml, applyPcConfig, parseEnspTopologyDocument,
  applyEnspZipConfigsToCandidate, applyEnspDeviceConfigsToCandidate
} = ioEnsp;
const {
  applyVrpConfig, parseEndpointConfigsFromText, parseDnsHintsFromText, parseVrpTranscriptBundle
} = ioConfigBundle;
const {
  normalizeDeviceType, normalizeCable, normalizeImportedNode, normalizeImportedLink,
  parseEndpoint, ensureTextNode, layoutImportedNodes,
  parseJsonTopology, parseXmlTopology, parseTextTopology, parseImportedTopology
} = ioTopology;
const {
  parseVlanId, vlanBounds, vlanIntervals, packVlanIntervals,
  formatVlanList, formatVlanBatch, mergeUniqueVlans, removeVlans,
  listAllowsVlan, parseVlanList, trunkVlanList, setTrunkVlanList,
  interfacePvid, trunkAllowsVlan, hybridAllowsVlan,
  switchEgressFrame, switchIngressVlan, sampleFramesFromPort, portAcceptsSampleFrame,
  interfaceAllowedVlans, formatAllowedVlans, adjacentInterfaces,
  txCandidatesFromLink, rxCandidatesOnLink, macPortAllowsVlan
} = l2Engine;
const {
  normalizeAclPort, parseAclPort, aclPortAdvance, parseAclNumber,
  parseAclRule, formatAclRule, ensureAclStore, getAcl,
  displayAclText, displayTrafficFilterText, parseAclCounterTarget, resetAclCounters,
  aclProtocolMatches, aclPortMatches, aclIcmpTypeMatches, aclRuleMatches,
  findAclMatch, evaluateAcl, formatAclBlockReason
} = policyEngine;
const {
  staticPreference, routeMaskKey, parseStaticRouteCommand,
  isRouteDisplayable, staticRouteConfigLine, routeMatchesIp,
  ripInterfaceSilent, ripCanReceiveFrom, ospfAreaId, ospfAreaFor, dynamicRouteAlongPath
} = routingEngine;
const {
  normalizeServerFiles, defaultServerServices, ensureServerServices,
  parseDnsRecords, formatDnsRecords, guessMimeType, formatBytes,
  findServerFile, dhcpPoolRange, releaseDhcpLease
} = networkServices;
const {
  cliInterface, getDhcpPool, setPoolNetwork, getLocalUser, getUserInterface, setOspfCost,
  natCommandHelp, isValidNatGroupId, isValidNatIp, isValidNatGroup, natGroupOverlaps,
  isValidNatAcl, refreshNatFlag, natInactiveReason, natAddressGroupConfig, natOutboundConfig,
  interfaceVlanConfigLines, setInterfaceLinkType, removeSwitchVlans,
  applyInterfaceCliCommand, applySwitchVlanCliCommand, applyRipCliCommand,
  applyNatCliCommand, applyAclCliCommand, applyLocalUserCommand, parseVrrpCommand,
  applyTutorialCommand, applyUndoConfigCommand, addStaticRoute, applyStaticRouteCliCommand,
  applyOspfCliCommand, applySharedCliCommand, normalizeConfigLine, applyServerConfigLine,
  interfaceConfigLines, stpConfigLines, ospfConfig, vlanConfig, ripConfig, aclConfig,
  serverServiceConfig, protocolConfig, buildStructuredConfig, buildConfig,
  indexConfigFields, syncEditedConfig, parseConfig
} = configModule;
const {
  vrpPrompt, classifyVrpConsoleLine, expandInterfaceAlias, expandCliCommand,
  inferRoutes, displayInterfaceQuery, displayInterfaceText, displayVlanText,
  displayMacVlanText, displayNatText, displayDhcpText, displayThisText,
  pcPingLines, formatPcPing, formatVrpPing, formatVrpTracert, formatPcTracert
} = cliModule;
const {
  catalog, deviceCategories, labTemplates,
  PROTOCOL_CAPABILITIES, protocolCapability,
  STORAGE_KEY, LEGACY_STORAGE_KEY, PROJECTS_KEY, UI_STATE_KEY,
  SERVER_FOLDER_MAX_FILES, SERVER_FILE_PREVIEW_LIMIT, SERVER_FOLDER_CONTENT_BUDGET,
  SAFE_ID_PATTERN, MAX_SAVED_PROJECTS,
  deviceInfo, defaultProtocols
} = EnspLab.Constants;
const {
  isPlainObject, cloneData, clamp, finiteNumber, formatClock,
  escapeHtml, escapeXml, safeFileName, cleanFileName,
  createEnspGuid, isEnspGuid, slugId, normalizeStageSize,
  ipToNumber, ipv4FromNumber, maskToPrefix, maskToDotted,
  isValidIpv4, isValidMask, isValidUnicastIpv4, isValidInterfaceAddress,
  ipInNetwork, sameSubnet, networkAddressOf, networkOf, classfulInfo, ipMatchesWildcard,
  fakeMac, normalizeMac, formatVrpMac, nodeMac,
  normalizeInterfaceName, isPhysicalPort, isActiveIpInterface, primaryIp,
  defaultRipState, ensureRipStore, ensureMacVlans, ensureInterfaceFields,
  isEndpointNode, isRoutingNode, isFrameRelayNode
} = EnspLab.Utils;

const appStore = EnspLab.Store.createStore();
const state = appStore.legacyState;
const topologyIndex = EnspLab.Graph.createTopologyIndex();
const historyManager = EnspLab.History.createHistoryManager(appStore);
const storageManager = EnspLab.Storage.createStorageManager(appStore, null, renderCorruptBackupBanner);
const lifecycleManager = EnspLab.Lifecycle.createLifecycleManager(appStore, storageManager, {
  getConfigEditor: () => $("configEditor"),
  configTextFor: id => {
    if (id == null) return configModule.buildTopologyConfig(EnspLab.Utils.cloneData(state.nodes));
    const node = getNode(id);
    return node ? buildConfig(EnspLab.Utils.cloneData(node)) : null;
  },
  showSwitchDialog: (options) => window.EnspEnhancements?.showProjectSwitchDialog
    ? window.EnspEnhancements.showProjectSwitchDialog(options)
    : Promise.resolve("cancel"),
  applyConfigDraft: () => applyConfig(),
  reviewConfigDraft: id => reviewConfigDraft(id),
  onStale: () => toast("确认期间实验发生了新修改，已取消切换以保护最新编辑。"),
  saveProject: () => saveProject()
});
EnspLab.appStore = appStore;
EnspLab.historyManager = historyManager;
EnspLab.storageManager = storageManager;
EnspLab.lifecycleManager = lifecycleManager;
const workspaceService = EnspLab.Application.createWorkspace({
  store: appStore, history: historyManager, lifecycle: lifecycleManager, storage: storageManager,
  onSaveStatus: status => updateProjectTitle(status)
});
EnspLab.workspace = workspaceService;
// M1.6 兼容桥接：向测试脚本与历史外部调用方暴露原全局工具函数
const { buildImportedTopologyCandidate: _ioBuildImportedTopologyCandidate, ...ioTopologyGlobals } = ioTopology;
Object.assign(globalThis, EnspLab.Utils, EnspLab.Config, ioCodec, ioArchive, ioEnsp, ioConfigBundle, ioTopologyGlobals, {
  // 旧全局入口只做名称映射；不要在业务路径中调用这些旧名。
  findExistingInterface: findInterface, findInterfaceByName: ensureInterface,
  routeDisplayable: isRouteDisplayable,
  exportEnsPFolder: exportEnspFolder, importEnsPFolder: importEnspFolder, importEnsPZip: importEnspZip,
  ensureEnsPExportIds: ensureEnspExportIds,
  applyEnsPZipConfigs: applyEnspZipConfigs, applyEnsPDeviceConfigs: applyEnspDeviceConfigs,
  deviceInfo, defaultProtocols, createDeviceObject, migrateSavedNode,
  parseVlanId, vlanBounds, vlanIntervals, packVlanIntervals, formatVlanList, formatVlanBatch,
  mergeUniqueVlans, removeVlans, listAllowsVlan, parseVlanList, trunkVlanList, setTrunkVlanList,
  interfacePvid, trunkAllowsVlan, hybridAllowsVlan, switchEgressFrame, switchIngressVlan,
  interfaceAllowedVlans, formatAllowedVlans,
  normalizeAclPort, parseAclNumber, parseAclRule, formatAclRule, ensureAclStore, getAcl,
  displayAclText, displayTrafficFilterText, parseAclCounterTarget, resetAclCounters,
  findAclMatch, evaluateAcl, formatAclBlockReason,
  staticPreference, routeMaskKey, parseStaticRouteCommand, isRouteDisplayable, staticRouteConfigLine, routeMatchesIp,
  normalizeServerFiles, defaultServerServices, ensureServerServices,
  parseDnsRecords, formatDnsRecords, guessMimeType, formatBytes, findServerFile, dhcpPoolRange, releaseDhcpLease,
  vrpPrompt, classifyVrpConsoleLine, expandInterfaceAlias, expandCliCommand,
  inferRoutes, displayInterfaceQuery, displayInterfaceText, displayVlanText,
  displayMacVlanText, displayNatText, displayDhcpText, displayThisText,
  pcPingLines, formatPcPing, formatVrpPing, formatVrpTracert, formatPcTracert
});

function currentComputeSnapshot() {
  return {
    ...EnspLab.Snapshot.createComputeSnapshot(appStore.domains.project, appStore.domains.runtime, appStore.revisions.networkRev, learnedTables),
    topoIndex: topologyIndex
  };
}

const labs = [
  { id: "devices", title: "搭建基础拓扑", desc: "放置不少于 4 台设备。", done: () => state.nodes.length >= 4 },
  { id: "links", title: "完成物理连接", desc: "建立不少于 3 条可用链路。", done: () => state.links.filter((l) => linkEffectiveStatus(l) === "up").length >= 3 },
  { id: "ip", title: "配置接口地址", desc: "至少 2 个接口拥有 IPv4 地址。", done: () => state.nodes.flatMap((n) => n.interfaces).filter((i) => i.ip).length >= 2 },
  { id: "run", title: "启动设备", desc: "全部设备处于运行状态。", done: () => state.nodes.length > 0 && state.nodes.every((n) => n.running) },
  { id: "protocol", title: "启用协议", desc: "启用 VLAN、OSPF、NAT、WLAN 等任意 2 类功能。", done: () => enabledProtocols().length >= 2 },
  { id: "ping", title: "业务验证", desc: "完成一次成功的 Ping 探测。", done: () => state.packets.some((p) => p.result === "Success") }
];

const $ = (id) => document.getElementById(id);

let ticker = null;
let uiStateTimer = null;
const flashingLinks = new Map();
// 学习表只属于当前运行中的设备，不写入拓扑、撤销记录或配置文件。
const learnedTables = new WeakMap();

// M4.1 / M4.2 只读分区渲染器、浮窗生命周期与画布交互控制器
const uiRenderer = EnspLab.UI.Renderer.createRenderer({
  inspectorBody: $("inspectorBody"),
  getNodes: () => state.nodes,
  getNode: (id) => getNode(id),
  linksAt: (id) => linksAt(id),
  getDeviceLayer: () => $("deviceLayer"),
  canPatchDevices: () => true,
  isNodeSelected: (id) => isSelected("node", id) || state.multiSelected.includes(id),
  renderLinks: () => renderLinks(),
  renderDevices: () => renderDevices(),
  renderAnnotations: () => renderAnnotations(),
  renderInspector: () => renderInspector(),
  renderConfig: (options) => renderConfig(options),
  renderPackets: () => renderPackets(),
  renderEvents: () => renderEvents(),
  renderLabs: () => renderLabs(),
  renderProtocols: () => renderProtocols(),
  renderIpAddressList: () => renderIpAddressList(),
  syncOpenWindows: () => syncOpenWindows(),
  updateMeters: () => updateMeters()
});

const windowManager = EnspLab.UI.Windows.createWindowManager({
  getProjectId: () => state.project.id,
  getNode: (id) => getNode(id),
  openEndpointWindow,
  openNetworkDeviceWindow,
  saveUiState: () => saveUiState()
});

const canvasController = EnspLab.Interaction.Canvas.createCanvasController({
  renderer: uiRenderer,
  windowManager,
  getStage: () => $("stage"),
  getViewport: () => $("stageViewport"),
  getZoom: () => state.zoom,
  getTool: () => state.tool,
  getNodes: () => state.nodes,
  getNode: (id) => getNode(id),
  getAnnotations: () => state.annotations,
  getAnnotation: (id) => getAnnotation(id),
  getMultiSelected: () => state.multiSelected,
  getMultiAnnotations: () => state.multiAnnotations,
  selectedItemCount: () => selectedItemCount(),
  maxNodeX: () => maxNodeX(),
  maxNodeY: () => maxNodeY(),
  selectSingle,
  setSelection: (selected, multiNodes, multiNotes) => {
    state.selected = selected;
    state.multiSelected = multiNodes;
    state.multiAnnotations = multiNotes;
  },
  clearPendingAndSelection: () => {
    state.pendingLink = null;
    state.pendingPing = null;
    state.selected = null;
    state.multiSelected = [];
    state.multiAnnotations = [];
    setTool("select");
    commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
  },
  renderLinks: () => renderLinks(),
  commitUiChange: (options) => commitUiChange(options),
  commitProjectEdit: (options) => commitProjectEdit(options),
  zoomAtViewportPoint: (v, x, y) => zoomAtViewportPoint(v, x, y),
  zoomAtViewportCenter: (v) => zoomAtViewportCenter(v),
  fitStage: () => fitStage(),
  saveUiState: () => saveUiState(),
  syncBottomPanelButton: () => syncBottomPanelButton(),
  deleteSelection: () => deleteSelection(),
  selectAllDevices: () => selectAllDevices(),
  copySelection: () => copySelection(),
  pasteSelection: () => pasteSelection(),
  undoTopology: () => undoTopology(),
  redoTopology: () => redoTopology(),
  saveProject: () => saveProject()
});

EnspLab.uiRenderer = uiRenderer;
EnspLab.windowManager = windowManager;
EnspLab.canvasController = canvasController;

function getAdjacency() {
  return topologyIndex.getAdjacency(state.links, appStore.revisions.networkRev);
}

function linksAt(nodeId) {
  return getAdjacency().get(nodeId) || [];
}

function linksOf(nodeId, predicate = null) {
  const links = linksAt(nodeId);
  return predicate ? links.filter(predicate) : links;
}

function linkBetween(aId, bId, predicate = null) {
  return linksAt(aId).find((link) => {
    if (!((link.a === aId && link.b === bId) || (link.a === bId && link.b === aId))) return false;
    return predicate ? predicate(link) : true;
  }) || null;
}

function rebuildLinkIndex() {
  topologyIndex.invalidate();
}

function init() {
  document.title = `eNSP Web Lab v${EnspLab.Constants.VERSION.replace(/-rc\.(\d+)$/, " RC$1")}`;
  bindToolbar();
  loadUiState();
  renderDeviceCategories();
  renderPalette();
  renderLabs();
  if (!loadSaved()) {
    loadTemplate("campus");
    storageManager.sealFallbackProbe();
  }
  renderCorruptBackupBanner();
  updateProjectTitle();
  restoreOpenWindows();
  addTerminal("eNSP Web Lab ready. 输入 help 查看可用 VRP 风格命令。", "ok");
  setInterval(updateMeters, 1600);
}

function bindToolbar() {
  ["select", "link", "text", "delete"].forEach((tool) => {
    $(`${tool}Tool`).addEventListener("click", () => setTool(tool));
  });
  $("startBtn").addEventListener("click", startSimulation);
  $("pauseBtn").addEventListener("click", pauseSimulation);
  $("resetBtn").addEventListener("click", () => requestProjectSwitch(() => loadTemplate("campus"), { actionLabel: "重置为园区网模板" }));
  $("saveBtn").addEventListener("click", saveProject);
  $("exportBtn").addEventListener("click", exportProject);
  $("exportEnsPBtn")?.addEventListener("click", exportEnspFolder);
  $("importBtn")?.addEventListener("click", () => $("importFile").click());
  $("importFile")?.addEventListener("change", importProject);
  $("importFolderBtn").addEventListener("click", showImportMenu);
  $("importFolder").addEventListener("change", importEnspFolder);
  $("toggleLeftPanel").addEventListener("click", () => togglePanel("left"));
  $("toggleRightPanel").addEventListener("click", () => togglePanel("right"));
  $("deviceSearch").addEventListener("input", renderPalette);
  $("zoomIn").addEventListener("click", () => zoomAtViewportCenter(state.zoom + 0.1));
  $("zoomOut").addEventListener("click", () => zoomAtViewportCenter(state.zoom - 0.1));
  $("fitBtn").addEventListener("click", fitStage);
  $("cliForm").addEventListener("submit", submitCli);
  $("applyConfig").addEventListener("click", applyConfig);
  $("discardConfigDraft")?.addEventListener("click", discardConfigDraft);
  $("configEditor").addEventListener("input", updateDraftButton);
  $("copyConfig").addEventListener("click", copyConfig);
  $("downloadConfig").addEventListener("click", downloadConfig);
  $("stage").addEventListener("click", clearSelection);
  $("stageViewport").addEventListener("scroll", scheduleUiStateSave, { passive: true });
  $("toggleBottomPanel").addEventListener("click", toggleBottomPanel);
  $("stageViewport").addEventListener("dragover", (event) => event.preventDefault());
  $("stageViewport").addEventListener("drop", dropDevice);
  attachCommandAutocomplete($("cliInput"), () => state.cliMode);
  $("cliInput").addEventListener("keydown", cliKeydown);
  document.addEventListener("click", hideContextMenu);
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => setTab(tab.dataset.tab)));
  document.querySelectorAll("[data-template]").forEach((button) => button.addEventListener("click", () => requestProjectSwitch(() => loadTemplate(button.dataset.template), { actionLabel: "切换实验模板" })));
  window.addEventListener("beforeunload", (event) => {
    if (!lifecycleManager.getUnsavedState().needsUnloadWarning) return;
    event.preventDefault();
    event.returnValue = "";
  });
  canvasController.attach();
}

function autocompleteMode(mode) {
  return EnspLab.CLI.Registry.normalizeView(mode);
}

function attachCommandAutocomplete(input, modeGetter) {
  if (!input || !window.CommandAutocomplete?.attachAutocomplete) return null;
  input.dataset.autocompleteAttached = "true";
  return window.CommandAutocomplete.attachAutocomplete(input, () => autocompleteMode(modeGetter?.()));
}

function renderPalette() {
  const q = $("deviceSearch").value.trim().toLowerCase();
  const category = deviceCategories.find((item) => item.id === state.deviceCategory) || deviceCategories[0];
  $("devicePalette").innerHTML = "";
  catalog
    .filter((d) => category.types.includes(d.type))
    .filter((d) => [d.model, d.title, d.type, d.protocols.join(" ")].join(" ").toLowerCase().includes(q))
    .forEach((d) => {
      const button = document.createElement("button");
      button.className = "palette-item";
      button.draggable = true;
      button.innerHTML = `<span class="icon" style="background:${d.color}">${d.glyph}</span><span><strong>${d.model}</strong><span>${d.title} · ${d.protocols.slice(0, 3).join("/")}</span></span><small>${d.ports.length}口</small>`;
      button.addEventListener("click", () => addDevice(d.type, null, { model: d.model }));
      button.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/ensp-device", d.type));
      button.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/ensp-model", d.model));
      $("devicePalette").appendChild(button);
    });
}

function renderDeviceCategories() {
  $("deviceCategories").innerHTML = deviceCategories.map((category) => `<button data-category="${category.id}" class="${category.id === state.deviceCategory ? "active" : ""}">${category.label}</button>`).join("");
  document.querySelectorAll("[data-category]").forEach((button) => {
    button.addEventListener("click", () => {
      state.deviceCategory = button.dataset.category;
      renderDeviceCategories();
      renderPalette();
    });
  });
}

function dropDevice(event) {
  event.preventDefault();
  const type = event.dataTransfer.getData("text/ensp-device");
  const model = event.dataTransfer.getData("text/ensp-model");
  if (!type) return;
  const point = stagePoint(event);
  addDevice(type, { x: point.x - 48, y: point.y - 37 }, { model });
}

function commitProjectEdit(options = {}) {
  const changed = workspaceService.commitProjectEdit(options);
  if (changed) lifecycleManager.reconcileHiddenDrafts();
  if (changed && options.network !== false) l2Engine.pruneLearnedTables(currentComputeSnapshot());
  const domains = options.dirty || (options.network === false
    ? ["devices", "links", "annotations", "inspector"]
    : ["links", "devices", "annotations", "inspector", "config", "labs", "protocols", "ipList", "windows", "meters"]);
  uiRenderer.schedule(domains, { nodeIds: options.nodeIds, linkIds: options.linkIds });
  return changed;
}

function commitRuntimeChange(options = {}) {
  workspaceService.commitRuntimeChange(Boolean(options.network));
  if (options.network) l2Engine.pruneLearnedTables(currentComputeSnapshot());
  uiRenderer.schedule(options.dirty || ["packets", "events", "labs", "meters", "windows"], {
    nodeIds: options.nodeIds,
    linkIds: options.linkIds
  });
}

function commitUiChange(options = {}) {
  appStore.commit("ui", null);
  uiRenderer.schedule(options.dirty || ["devices", "links", "annotations", "inspector", "config"], {
    nodeIds: options.nodeIds,
    linkIds: options.linkIds
  });
}

// 渲染严格只读：不序列化项目、不写编辑历史、不触发项目自动保存。
function renderAll() {
  uiRenderer.renderFull();
}

function renderDevices() {
  const layer = $("deviceLayer");
  layer.innerHTML = "";
  uiRenderer.clearDeviceElements();
  state.nodes.forEach((node) => {
    const info = deviceInfo(node.type);
    const element = document.createElement("div");
    element.className = `device ${isSelected("node", node.id) || state.multiSelected.includes(node.id) ? "selected" : ""}`;
    element.style.left = `${node.x}px`;
    element.style.top = `${node.y}px`;
    element.dataset.id = node.id;
    element.dataset.running = String(Boolean(node.running));
    element.dataset.name = String(node.name || "");
    element.innerHTML = `
      <div class="device-body" style="background:${info.color}">
        <span class="status-dot ${node.running ? "running" : ""}"></span>
        <span class="port-dot top"></span><span class="port-dot right"></span><span class="port-dot bottom"></span><span class="port-dot left"></span>
        <span class="glyph">${info.glyph}</span>
        <strong title="${escapeHtml(node.name)}">${escapeHtml(node.name)}</strong>
      </div>`;
    element.addEventListener("mousedown", (event) => startDrag(event, node.id));
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      handleNodeClick(node.id, event);
    });
    element.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      if (["pc", "client", "server"].includes(node.type)) openEndpointWindow(node.id);
      else openNetworkDeviceWindow(node.id);
    });
    element.addEventListener("contextmenu", (event) => showContextMenu(event, "node", node.id));
    layer.appendChild(element);
    uiRenderer.registerDeviceElement(node.id, element);
  });
}

function renderAnnotations() {
  const layer = $("annotationLayer");
  if (!layer) return;
  layer.innerHTML = "";
  uiRenderer.clearAnnotationElements();
  state.annotations.forEach((note) => {
    const element = document.createElement("div");
    element.className = `annotation ${isSelected("annotation", note.id) || state.multiAnnotations.includes(note.id) ? "selected" : ""}`;
    element.style.left = `${note.x}px`;
    element.style.top = `${note.y}px`;
    element.dataset.id = note.id;
    element.textContent = note.text;
    element.title = "双击修改文本";
    element.addEventListener("mousedown", (event) => startAnnotationDrag(event, note.id));
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      handleAnnotationClick(note.id, event);
    });
    element.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      editAnnotation(note.id);
    });
    layer.appendChild(element);
    uiRenderer.registerAnnotationElement(note.id, element);
  });
}

function clearSelection(event = null) {
  if (canvasController.consumeSuppressStageClick()) {
    return;
  }
  if (state.tool === "text" && event) {
    addAnnotationAt(stagePoint(event));
    return;
  }
  state.selected = null;
  state.multiSelected = [];
  state.multiAnnotations = [];
  state.pendingLink = null;
  state.pendingPing = null;
  commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
}

function createSvgTitle(text) {
  const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
  title.textContent = text;
  return title;
}

function syncStageSize() {
  state.stage = normalizeStageSize(state.stage);
  const stage = $("stage");
  stage.style.width = `${state.stage.width}px`;
  stage.style.height = `${state.stage.height}px`;
}

function maxNodeX() {
  return Math.max(16, state.stage.width - 110);
}

function maxNodeY() {
  return Math.max(16, state.stage.height - 90);
}

function renderLinks() {
  syncStageSize();
  const svg = $("linkLayer");
  svg.setAttribute("width", String(state.stage.width));
  svg.setAttribute("height", String(state.stage.height));
  svg.innerHTML = "";
  uiRenderer.clearLinkElements();
  state.links.forEach((link) => {
    const a = getNode(link.a);
    const b = getNode(link.b);
    if (!a || !b) return;
    const x1 = a.x + 48;
    const y1 = a.y + 37;
    const x2 = b.x + 48;
    const y2 = b.y + 37;
    const diagnostic = linkDiagnostic(link);
    const effectiveStatus = diagnostic.physical;
    const tooltip = `${a.name} ${link.aPort || "Auto"} <-> ${b.name} ${link.bPort || "Auto"}
Cable: ${link.cable || "Auto"}, ${link.bandwidth}M, ${link.latency}ms, loss ${link.loss || 0}%
Physical: ${diagnostic.physical}
Traffic: ${diagnostic.traffic}${diagnostic.reason ? ` - ${diagnostic.reason}` : ""}`;
    const hit = document.createElementNS("http://www.w3.org/2000/svg", "line");
    hit.setAttribute("x1", x1);
    hit.setAttribute("y1", y1);
    hit.setAttribute("x2", x2);
    hit.setAttribute("y2", y2);
    hit.setAttribute("class", "link-hit");
    hit.addEventListener("click", (event) => {
      event.stopPropagation();
      handleLinkClick(link.id);
    });
    hit.addEventListener("contextmenu", (event) => showContextMenu(event, "link", link.id));
    hit.appendChild(createSvgTitle(tooltip));
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    const selected = isSelected("link", link.id);
    const trafficBlocked = diagnostic.physical === "up" && diagnostic.traffic === "blocked";
    line.setAttribute("class", `link ${effectiveStatus} ${trafficBlocked ? "blocked" : ""} ${flashingLinks.has(link.id) ? "flash" : ""} ${selected ? "selected" : ""}`);
    line.addEventListener("click", (event) => {
      event.stopPropagation();
      handleLinkClick(link.id);
    });
    line.addEventListener("contextmenu", (event) => showContextMenu(event, "link", link.id));
    line.appendChild(createSvgTitle(tooltip));
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", (x1 + x2) / 2 + 8);
    label.setAttribute("y", (y1 + y2) / 2 - 8);
    label.setAttribute("class", "link-label");
    label.textContent = `${link.cable || "Auto"} ${link.bandwidth}M ${link.latency}ms${trafficBlocked ? " blocked" : ""}`;
    label.addEventListener("click", (event) => {
      event.stopPropagation();
      handleLinkClick(link.id);
    });
    label.addEventListener("contextmenu", (event) => showContextMenu(event, "link", link.id));
    label.appendChild(createSvgTitle(tooltip));
    svg.append(hit, line, label);
    let start = null;
    let end = null;
    if (selected) {
      start = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      end = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      start.setAttribute("cx", x1);
      start.setAttribute("cy", y1);
      start.setAttribute("r", "6");
      start.setAttribute("class", "link-endpoint");
      end.setAttribute("cx", x2);
      end.setAttribute("cy", y2);
      end.setAttribute("r", "6");
      end.setAttribute("class", "link-endpoint");
      [start, end].forEach((endpoint) => {
        endpoint.addEventListener("click", (event) => {
          event.stopPropagation();
          handleLinkClick(link.id);
        });
        endpoint.addEventListener("contextmenu", (event) => showContextMenu(event, "link", link.id));
        endpoint.appendChild(createSvgTitle(tooltip));
      });
      svg.append(start, end);
    }
    uiRenderer.registerLinkElements(link.id, { hit, line, label, start, end });
  });
}

function handleNodeClick(id, event = null) {
  if (canvasController.consumeSuppressNodeClick()) {
    return;
  }
  const node = getNode(id);
  if (!node) return;
  if (state.tool === "select" && (event?.ctrlKey || event?.metaKey)) {
    const ids = new Set(state.multiSelected);
    const annotationIds = new Set(state.multiAnnotations);
    if (state.selected?.kind === "node") ids.add(state.selected.id);
    if (state.selected?.kind === "annotation") annotationIds.add(state.selected.id);
    ids.has(id) ? ids.delete(id) : ids.add(id);
    state.multiSelected = [...ids];
    state.multiAnnotations = [...annotationIds];
    normalizeMultiSelection();
    commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    return;
  }
  if (state.tool === "delete") return deleteNode(id);
  if (state.tool === "link") {
    if (!state.pendingLink) {
      state.pendingLink = id;
      selectSingle("node", id);
      toast(`已选择 ${node.name}，请选择另一台设备。`);
    } else if (state.pendingLink !== id) {
      openLinkDialog(state.pendingLink, id);
      state.pendingLink = null;
    }
  } else if (state.tool === "ping") {
    if (!state.pendingPing) {
      state.pendingPing = id;
      selectSingle("node", id);
      toast(`Ping 源为 ${node.name}，请选择目的设备。`);
    } else if (state.pendingPing !== id) {
      runPing(state.pendingPing, id);
      state.pendingPing = null;
    }
  } else {
    selectSingle("node", id);
  }
  commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
}

function handleLinkClick(id) {
  if (state.tool === "delete") return deleteLink(id);
  selectSingle("link", id);
  state.pendingLink = null;
  state.pendingPing = null;
  commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
}

function handleAnnotationClick(id, event = null) {
  if (canvasController.consumeSuppressAnnotationClick()) {
    return;
  }
  if (state.tool === "select" && (event?.ctrlKey || event?.metaKey)) {
    const ids = new Set(state.multiSelected);
    const annotationIds = new Set(state.multiAnnotations);
    if (state.selected?.kind === "node") ids.add(state.selected.id);
    if (state.selected?.kind === "annotation") annotationIds.add(state.selected.id);
    annotationIds.has(id) ? annotationIds.delete(id) : annotationIds.add(id);
    state.multiSelected = [...ids];
    state.multiAnnotations = [...annotationIds];
    normalizeMultiSelection();
    commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    return;
  }
  if (state.tool === "delete") return deleteAnnotation(id);
  selectSingle("annotation", id);
  state.pendingLink = null;
  state.pendingPing = null;
  commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
}

function addAnnotationAt(point) {
  const note = {
    id: `t${state.counters.text++}`,
    text: "文本标注",
    x: clamp(point.x, 16, maxNodeX()),
    y: clamp(point.y, 16, maxNodeY())
  };
  state.annotations.push(note);
  selectSingle("annotation", note.id);
  toast("已添加文本标注，可双击修改。");
  commitProjectEdit({ network: false, dirty: ["devices", "links", "annotations", "inspector", "config"] });
}

function editAnnotation(id) {
  const note = getAnnotation(id);
  if (!note) return;
  const next = prompt("修改文本标注", note.text);
  if (next === null) return;
  note.text = next.trim() || note.text;
  commitProjectEdit({ network: false });
}

function requireNodeRunning(node, surface = "Console") {
  if (node?.running) return true;
  toast(`${node?.name || "设备"} 未开机，不能进入${surface}。`);
  return false;
}

function showContextMenu(event, kind, id) {
  event.preventDefault();
  event.stopPropagation();
  hideContextMenu();
  const target = kind === "node" ? getNode(id) : getLink(id);
  if (!target) return;
  const menu = document.createElement("div");
  menu.className = "context-menu";
  menu.style.left = `${event.clientX}px`;
  menu.style.top = `${event.clientY}px`;
  if (kind === "node") {
    const node = target;
    menu.innerHTML = `
      <button data-action="select">选择 <span>${escapeHtml(node.name)}</span></button>
      <button data-action="power">${node.running ? "停止" : "启动"} <span>Power</span></button>
      <button data-action="cli">打开 CLI <span>&gt;</span></button>
      <button data-action="copy">复制配置 <span>CFG</span></button>
      <button data-action="duplicate">克隆设备 <span>Clone</span></button>
      <button data-action="ping">${state.contextPingSource ? "Ping 到此处" : "设为 Ping 源"} <span>ICMP</span></button>
      <button data-action="delete" class="danger-item">删除 <span>Del</span></button>`;
  } else {
    const link = target;
    menu.innerHTML = `
      <button data-action="select">选择链路 <span>${escapeHtml(link.id)}</span></button>
      <button data-action="toggle">${link.status === "up" ? "断开" : "恢复"} <span>${escapeHtml(link.status)}</span></button>
      <button data-action="capture">抓包标记 <span>CAP</span></button>
      <button data-action="delete" class="danger-item">删除链路 <span>Del</span></button>`;
  }
  menu.addEventListener("click", (event) => {
    const action = event.target.closest("button")?.dataset.action;
    if (!action) return;
    // 历史恢复和项目替换可能重用 ID，不能把旧菜单的操作交给新对象。
    if (menu.parentElement !== document.body) return;
    hideContextMenu();
    if ((kind === "node" ? getNode(id) : getLink(id)) === target) runContextAction(kind, id, action);
  });
  document.body.appendChild(menu);
}

function showImportMenu(event) {
  event.preventDefault();
  event.stopPropagation();
  hideContextMenu();
  const rect = event.currentTarget.getBoundingClientRect();
  const menu = document.createElement("div");
  menu.className = "context-menu import-menu";
  menu.style.left = `${Math.min(rect.left, window.innerWidth - 220)}px`;
  menu.style.top = `${rect.bottom + 8}px`;
  menu.innerHTML = `
    <button data-import="folder">导入工程文件夹 <span>Folder</span></button>
    <button data-import="zip">导入工程文件 <span>ZIP / JSON / 拓扑文本</span></button>`;
  menu.addEventListener("click", (event) => {
    const kind = event.target.closest("button")?.dataset.import;
    if (!kind) return;
    hideContextMenu();
    if (kind === "folder") $("importFolder").click();
    if (kind === "zip") $("importFile").click();
  });
  document.body.appendChild(menu);
}

function hideContextMenu() {
  document.querySelector(".context-menu")?.remove();
}

function runContextAction(kind, id, action) {
  if (kind === "node") {
    const node = getNode(id);
    if (!node) return;
    if (action === "select") selectSingle("node", id);
    if (action === "power") setNodePower(node, !node.running);
    if (action === "cli") {
      if (!requireNodeRunning(node)) return;
      selectSingle("node", id);
      setTab("cli");
    }
    if (action === "copy") {
      selectSingle("node", id);
      renderConfig();
      copyConfig();
    }
    if (action === "duplicate") return duplicateDevice(id);
    if (action === "ping") {
      if (!state.contextPingSource) {
        state.contextPingSource = id;
        toast(`${node.name} 已设为 Ping 源。`);
      } else {
        runPing(state.contextPingSource, id);
        state.contextPingSource = null;
      }
    }
    if (action === "delete") deleteNode(id);
  } else {
    const link = getLink(id);
    if (!link) return;
    if (action === "select") selectSingle("link", id);
    if (action === "toggle") {
      link.status = link.status === "up" ? "down" : "up";
      commitProjectEdit({ network: true });
      return;
    }
    if (action === "capture") {
      flashLinks([id]);
    }
    if (action === "delete") deleteLink(id);
  }
  renderAll();
}

function duplicateDevice(id) {
  const node = getNode(id);
  if (!node) return;
  const [newId] = EnspLab.Topology.pasteSelection(appStore.domains.project, { nodes: [node], links: [] }, { resetPorts: true });
  const clone = getNode(newId);
  selectSingle("node", clone.id);
  log("info", "DEVICE", `克隆 ${node.name} 为 ${clone.name}`);
  commitProjectEdit({ network: true });
  return clone;
}

function startDrag(event, id) { canvasController.startDrag(event, id); }
function onDragMove(event) { canvasController.onDragMove(event); }
function stopDrag() { canvasController.stopDrag(); }
function startAnnotationDrag(event, id) { canvasController.startAnnotationDrag(event, id); }
function onAnnotationDrag(event) { canvasController.onAnnotationDrag(event); }
function stopAnnotationDrag() { canvasController.stopAnnotationDrag(); }
function startLasso(event) { canvasController.startLasso(event); }
function onLassoMove(event) { canvasController.onLassoMove(event); }
function stopLasso() { canvasController.stopLasso(); }
function stagePoint(event) { return canvasController.stagePoint(event); }

function addDevice(type, position = null, options = {}) {
  if (!position) {
    const view = $("stageViewport");
    const count = state.nodes.filter(n => n.type === type).length + 1;
    position = {
      x: (view.scrollLeft + view.clientWidth / 2) / state.zoom - 48 + count * 12,
      y: (view.scrollTop + view.clientHeight / 2) / state.zoom - 37 + count * 10
    };
  }
  const node = EnspLab.Topology.addDevice(appStore.domains.project, type, position, { running: state.running, ...options });
  selectSingle("node", node.id);
  log("info", "DEVICE", `添加 ${node.model} ${node.name}`);
  commitProjectEdit({ network: true });
  return node;
}

function addLink(aId, bId, options = {}) {
  let link;
  try {
    link = EnspLab.Topology.addLink(appStore.domains.project, aId, bId, options);
  } catch (error) {
    if (!error.code) throw error;
    log("warn", "LINK", error.message);
    toast(error.message);
    return;
  }
  selectSingle("link", link.id);
  log("ok", "LINK", `${getNode(aId).name}:${link.aPort} <-> ${getNode(bId).name}:${link.bPort}`);
  commitProjectEdit({ network: true });
  return link;
}

function openLinkDialog(aId, bId) {
  const a = getNode(aId);
  const b = getNode(bId);
  if (!a || !b) return;
  if (!freePort(a) || !freePort(b)) return toast("连接失败：设备没有空闲物理接口。");
  document.querySelector(".link-dialog")?.remove();
  const dialog = document.createElement("div");
  dialog.className = "link-dialog";
  dialog.innerHTML = `
    <div class="link-dialog-card">
      <h3>连接接口</h3>
      <div class="link-ends">
        <div class="field">
          <label>${escapeHtml(a.name)} 起始网口</label>
          <select id="newLinkAPort">${portOptions(a, freePort(a))}</select>
        </div>
        <div class="field">
          <label>${escapeHtml(b.name)} 目的网口</label>
          <select id="newLinkBPort">${portOptions(b, freePort(b))}</select>
        </div>
      </div>
      <div class="link-ends">
        <div class="field"><label>线缆类型</label><select id="newLinkCable">${["Auto", "Copper", "Ethernet", "Fiber", "Serial", "Wireless", "Console"].map((c) => `<option>${c}</option>`).join("")}</select></div>
        <div class="field"><label>带宽 Mbps</label><input id="newLinkBandwidth" type="number" min="1" value="1000" /></div>
      </div>
      <div class="link-ends">
        <div class="field"><label>时延 ms</label><input id="newLinkLatency" type="number" min="0" value="1" /></div>
        <div class="field"><label>丢包 %</label><input id="newLinkLoss" type="number" min="0" max="100" value="0" /></div>
      </div>
      <div class="button-row">
        <button id="confirmNewLink" class="primary-btn">连接</button>
        <button id="cancelNewLink">取消</button>
      </div>
    </div>`;
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.remove();
  });
  document.body.appendChild(dialog);
  $("newLinkCable").addEventListener("change", (event) => {
    const cable = event.target.value;
    $("newLinkBandwidth").value = cable === "Serial" ? 2 : cable === "Console" ? 1 : cable === "Fiber" ? 10000 : 1000;
  });
  $("cancelNewLink").addEventListener("click", () => dialog.remove());
  $("confirmNewLink").addEventListener("click", () => {
    const options = {
      aPort: $("newLinkAPort").value,
      bPort: $("newLinkBPort").value,
      cable: $("newLinkCable").value,
      bandwidth: Number($("newLinkBandwidth").value) || 1000,
      latency: finiteNumber($("newLinkLatency").value, 1),
      loss: clamp(Number($("newLinkLoss").value) || 0, 0, 100)
    };
    if (getNode(aId) !== a || getNode(bId) !== b) return dialog.remove();
    const result = EnspLab.Topology.planLink(appStore.domains.project, aId, bId, options);
    if (!result.ok) return toast(result.message);
    if (!result.diagnostic.ok && options.cable !== "Console") return toast(result.diagnostic.reason);
    if (addLink(aId, bId, options)) dialog.remove();
  });
}

function portOptions(node, selected = "") {
  const used = usedPorts(node.id);
  return node.interfaces.filter(isPhysicalPort).map((port) => {
    const name = normalizeInterfaceName(port.name);
    const isUsed = used.has(name);
    const isSelected = name === normalizeInterfaceName(selected);
    const label = `${port.name}${isUsed ? "（已占用）" : ""}`;
    return `<option value="${escapeHtml(port.name)}" ${isSelected ? "selected" : ""} ${isUsed && !isSelected ? "disabled" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

function usedPorts(nodeId) {
  return EnspLab.Graph.usedPorts(linksAt(nodeId), nodeId);
}

function renderInspector() {
  const body = $("inspectorBody");
  const label = $("selectionLabel");
  if (selectedItemCount() > 1) {
    $("objectType").textContent = "Selection";
    label.textContent = `已选择 ${selectedItemCount()} 个对象`;
    body.innerHTML = bulkInspector();
    bindBulkInspector();
    return;
  }
  if (!state.selected) {
    $("objectType").textContent = "Topology";
    label.textContent = "未选择";
    const history = storageManager.readHistory();
    body.innerHTML = topologyInspector(history);
    bindTopologyInspector(history.entries);
    return;
  }
  if (state.selected.kind === "node") {
    const node = getNode(state.selected.id);
    if (!node) return;
    $("objectType").textContent = node.model;
    label.textContent = node.name;
    body.innerHTML = nodeInspector(node);
    bindNodeInspector(node);
    return;
  }
  if (state.selected.kind === "annotation") {
    const note = getAnnotation(state.selected.id);
    if (!note) return;
    $("objectType").textContent = "Text";
    label.textContent = "文本标注";
    body.innerHTML = annotationInspector(note);
    bindAnnotationInspector(note);
    return;
  }
  const link = getLink(state.selected.id);
  if (!link) return;
  $("objectType").textContent = "Link";
  label.textContent = `${getNode(link.a)?.name || "?"} ↔ ${getNode(link.b)?.name || "?"}`;
  body.innerHTML = linkInspector(link);
  bindLinkInspector(link);
}

function openEndpointWindow(id, { save = true } = {}) {
  const node = getNode(id);
  if (!node) return;
  const existing = document.querySelector(`[data-endpoint-window="${id}"]`);
  if (existing) {
    existing.style.zIndex = "90";
    return;
  }
  const iface = endpointConfigInterface(node) || {};
  const serverServicesTab = node.type === "server" ? '<button data-window-tab="services">服务</button>' : "";
  const serverServicesPanel = node.type === "server" ? serverServicePanel(node) : "";
  const clientTab = node.type === "client" ? '<button data-window-tab="client">HttpClient</button>' : "";
  const clientPanel = node.type === "client" ? clientHttpPanel(node) : "";
  const deviceWindow = document.createElement("div");
  deviceWindow.className = "device-window";
  deviceWindow.dataset.endpointWindow = id;
  const windowCount = document.querySelectorAll(".device-window").length;
  windowManager.positionWindow(deviceWindow, 180 + windowCount * 28, 120 + windowCount * 24);
  deviceWindow.innerHTML = `
    <div class="window-titlebar">
      <strong>${escapeHtml(node.name)} - ${escapeHtml(node.model)} 配置</strong>
      <button data-close-window title="关闭">×</button>
    </div>
    <div class="window-tabs">
      <button class="active" data-window-tab="config">基础配置</button>
      ${serverServicesTab}
      <button data-window-tab="cmd">Console</button>
      ${clientTab}
    </div>
    <div class="window-body">
      <div data-window-panel="config">
        <div class="pc-form">
          <div class="field"><label>IPv4 地址</label><input id="pcIp-${id}" value="${escapeHtml(iface.ip || "")}" placeholder="192.168.1.10" /></div>
          <div class="field"><label>子网掩码</label><input id="pcMask-${id}" value="${escapeHtml(iface.mask || "")}" placeholder="255.255.255.0 或 24" /></div>
          <div class="field"><label>默认网关</label><input id="pcGateway-${id}" value="${escapeHtml(node.gateway || "")}" placeholder="192.168.1.1" /></div>
          <div class="field"><label>DNS</label><input id="pcDns-${id}" value="${escapeHtml(node.dns || "")}" placeholder="8.8.8.8" /></div>
          <div class="field wide"><label>MAC 地址</label><input id="pcMac-${id}" value="${escapeHtml(node.mac || fakeMac(node.id))}" /></div>
          <div class="pc-window-actions">
            <button class="primary-btn" data-apply-pc>应用</button>
            ${node.type === "server" ? "" : '<button data-dhcp-pc>DHCP 自动获取</button>'}
            <button data-clear-pc>清空</button>
          </div>
        </div>
      </div>
      ${serverServicesPanel}
      <div data-window-panel="cmd" hidden>
        <div class="pc-console">
          <div class="pc-console-output" data-pc-output>Microsoft Windows [Version eNSP-Web]\n输入 help 查看命令。\n</div>
          <form class="pc-console-form" data-pc-form>
            <span class="console-prompt">${escapeHtml(node.name)}&gt;</span>
            <span class="console-typed" data-console-typed></span>
            <input autocomplete="off" spellcheck="false" />
          </form>
        </div>
      </div>
      ${clientPanel}
    </div>`;
  document.body.appendChild(deviceWindow);
  bindEndpointWindow(deviceWindow, node);
  if (save) saveUiState();
}

function serverServicePanel(node) {
  const services = networkServices.readServerServices(node);
  const records = formatDnsRecords(services.dns.records);
  return `
      <div data-window-panel="services" hidden>
        <div class="server-services">
          <section class="service-card">
            <label class="service-toggle"><input type="checkbox" id="srvHttpEnabled-${node.id}" ${services.http.enabled ? "checked" : ""} /> HTTP</label>
            <div class="pc-form">
              <div class="field"><label>端口</label><input id="srvHttpPort-${node.id}" value="${escapeHtml(services.http.port)}" /></div>
              <div class="field wide">
                <label>根目录</label>
                <div class="folder-picker-row">
                  <input id="srvHttpRoot-${node.id}" value="${escapeHtml(services.http.root)}" />
                  <button type="button" data-pick-server-folder="http">选择文件夹</button>
                  <button type="button" data-clear-server-folder="http">清除</button>
                </div>
                <div class="folder-summary" data-server-folder-summary="http">${serverFolderSummary(services.http)}</div>
              </div>
              <div class="field wide"><label>默认页面</label><textarea id="srvHttpIndex-${node.id}">${escapeHtml(services.http.index)}</textarea></div>
            </div>
          </section>
          <section class="service-card">
            <label class="service-toggle"><input type="checkbox" id="srvFtpEnabled-${node.id}" ${services.ftp.enabled ? "checked" : ""} /> FTP</label>
            <div class="pc-form">
              <div class="field"><label>端口</label><input id="srvFtpPort-${node.id}" value="${escapeHtml(services.ftp.port)}" /></div>
              <div class="field wide">
                <label>根目录</label>
                <div class="folder-picker-row">
                  <input id="srvFtpRoot-${node.id}" value="${escapeHtml(services.ftp.root)}" />
                  <button type="button" data-pick-server-folder="ftp">选择文件夹</button>
                  <button type="button" data-clear-server-folder="ftp">清除</button>
                </div>
                <div class="folder-summary" data-server-folder-summary="ftp">${serverFolderSummary(services.ftp)}</div>
              </div>
              <div class="field"><label>用户名</label><input id="srvFtpUser-${node.id}" value="${escapeHtml(services.ftp.user)}" /></div>
              <div class="field"><label>密码</label><input id="srvFtpPassword-${node.id}" value="${escapeHtml(services.ftp.password)}" /></div>
            </div>
          </section>
          <section class="service-card">
            <label class="service-toggle"><input type="checkbox" id="srvDnsEnabled-${node.id}" ${services.dns.enabled ? "checked" : ""} /> DNS</label>
            <div class="field">
              <label>域名记录（每行：域名 IP）</label>
              <textarea id="srvDnsRecords-${node.id}" placeholder="www.lab.local 192.168.1.10">${escapeHtml(records)}</textarea>
            </div>
          </section>
          <div class="pc-window-actions">
            <button class="primary-btn" data-apply-services>应用服务</button>
            <button data-fill-services>示例记录</button>
          </div>
        </div>
      </div>`;
}

function clientHttpPanel(node) {
  return `
      <div data-window-panel="client" hidden>
        <div class="client-http">
          <div class="pc-form">
            <div class="field"><label>服务器地址 / 域名</label><input id="clientHost-${node.id}" value="${escapeHtml(node.clientHost || "www.lab.local")}" placeholder="www.lab.local" /></div>
            <div class="field"><label>端口</label><input id="clientPort-${node.id}" value="${escapeHtml(node.clientPort || 80)}" /></div>
            <div class="field wide"><label>URL</label><input id="clientUrl-${node.id}" value="${escapeHtml(node.clientUrl || "/")}" placeholder="/" /></div>
          </div>
          <div class="pc-window-actions">
            <button class="primary-btn" data-client-get>获取</button>
            <button data-client-clear>清空结果</button>
          </div>
          <pre class="client-response" data-client-response>HttpClient ready.</pre>
        </div>
      </div>`;
}

function openNetworkDeviceWindow(id, { save = true } = {}) {
  const node = getNode(id);
  if (!node) return;
  const existing = document.querySelector(`[data-vrp-window="${id}"]`);
  if (existing) {
    existing.style.zIndex = "90";
    return;
  }
  const deviceWindow = document.createElement("div");
  deviceWindow.className = "device-window";
  deviceWindow.dataset.vrpWindow = id;
  const windowCount = document.querySelectorAll(".device-window").length;
  windowManager.positionWindow(deviceWindow, 220 + windowCount * 28, 150 + windowCount * 24);
  deviceWindow.innerHTML = `
    <div class="window-titlebar">
      <strong>${escapeHtml(node.name)} - VRP Console</strong>
      <button data-close-window title="关闭">×</button>
    </div>
    <div class="window-tabs">
      <button class="${node.running ? "active" : ""}" data-window-tab="console">Console</button>
      <button class="${node.running ? "" : "active"}" data-window-tab="summary">接口摘要</button>
    </div>
    <div class="window-body">
      <div data-window-panel="console" ${node.running ? "" : "hidden"}>
        <div class="pc-console">
          <div class="pc-console-output" data-vrp-output>Huawei Versatile Routing Platform\n${escapeHtml(node.name)} console ready. 输入 ? 查看命令。\n</div>
          <form class="pc-console-form" data-vrp-form>
            <span class="console-prompt" data-vrp-prompt>&lt;${escapeHtml(node.name)}&gt;</span>
            <span class="console-typed" data-console-typed></span>
            <input autocomplete="off" spellcheck="false" />
          </form>
        </div>
      </div>
      <div data-window-panel="summary" ${node.running ? "hidden" : ""}>
        <div class="port-list">${node.interfaces.map((p, index) => portRow(p, index)).join("")}</div>
      </div>
    </div>`;
  document.body.appendChild(deviceWindow);
  bindNetworkDeviceWindow(deviceWindow, node);
  if (save) saveUiState();
  if (node.running) windowManager.scheduleWindowTimeout(deviceWindow, () => deviceWindow.querySelector("[data-vrp-form] input")?.focus(), 0);
}

function bindNetworkDeviceWindow(deviceWindow, node) {
  const projectId = state.project?.id || "";
  const nodeId = node.id;
  const liveNode = () => (state.project?.id === projectId ? getNode(nodeId) : null);
  const session = cliModule.createSession({ projectId, nodeId, terminalId: `vrp-win-${nodeId}` });
  deviceWindow._vrpSession = session;
  // 摘要属于本窗口，不属于当前画布选区。只在固定容器绑定一次，撤销后按身份读取新对象。
  const summary = deviceWindow.querySelector('[data-window-panel="summary"] .port-list');
  const onSummaryClick = event => {
    const button = event.target?.closest?.("button[data-port]");
    if (button && summary.contains(button)) toggleDevicePort(liveNode(), button);
  };
  if (summary) {
    summary.addEventListener("click", onSummaryClick);
    let previous = node.interfaces.map(portRow).join("");
    deviceWindow._refreshPortSummary = current => {
      const content = current.interfaces.map(portRow).join("");
      if (previous !== content) summary.innerHTML = content;
      previous = content;
    };
  }
  const form = deviceWindow.querySelector("[data-vrp-form]");
  const updateEchoPrompt = bindEchoPrompt(form, () => vrpPrompt(liveNode(), session));
  const input = form.querySelector("input");
  const autocompleteHandle = attachCommandAutocomplete(input, () => session.mode);
  const initNode = liveNode();
  if (initNode) initNode.vrpHistory = initNode.vrpHistory || [];
  let vrpHistoryIndex = initNode?.vrpHistory?.length || 0;
  const onHistoryKeydown = (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const target = liveNode();
    if (!target) return;
    target.vrpHistory = target.vrpHistory || [];
    if (event.key === "ArrowUp") vrpHistoryIndex = Math.max(0, vrpHistoryIndex - 1);
    if (event.key === "ArrowDown") vrpHistoryIndex = Math.min(target.vrpHistory.length, vrpHistoryIndex + 1);
    input.value = target.vrpHistory[vrpHistoryIndex] || "";
    updateEchoPrompt();
    requestAnimationFrame(() => {
      input.setSelectionRange(input.value.length, input.value.length);
      updateEchoPrompt();
    });
  };
  input.addEventListener("keydown", onHistoryKeydown);
  const cleanup = () => {
    summary?.removeEventListener("click", onSummaryClick);
    delete deviceWindow._refreshPortSummary;
    autocompleteHandle?.destroy?.();
    input.removeEventListener("keydown", onHistoryKeydown);
    updateEchoPrompt.destroy?.();
  };
  windowManager.trackWindow(deviceWindow, cleanup);
  deviceWindow.querySelector(".window-titlebar").addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) return;
    startWindowDrag(event, deviceWindow);
  });
  deviceWindow.querySelector("[data-close-window]").addEventListener("click", () => {
    deviceWindow._cleanup?.();
    deviceWindow.remove();
    saveUiState();
  });
  deviceWindow.querySelectorAll("[data-window-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = liveNode();
      if (tab.dataset.windowTab === "console" && (!target || !requireNodeRunning(target, "VRP Console"))) return;
      deviceWindow.querySelectorAll("[data-window-tab]").forEach((item) => item.classList.toggle("active", item === tab));
      deviceWindow.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tab.dataset.windowTab));
      if (tab.dataset.windowTab === "console") windowManager.scheduleWindowTimeout(deviceWindow, () => deviceWindow.querySelector("[data-vrp-form] input")?.focus(), 0);
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const target = liveNode();
    if (!target) {
      appendVrpConsole(deviceWindow, "Error: device no longer exists in the current project.");
      return;
    }
    if (!requireNodeRunning(target, "VRP Console")) return;
    const command = input.value.trim();
    if (!command) return;
    autocompleteHandle?.clear?.();
    target.vrpHistory = target.vrpHistory || [];
    if (target.vrpHistory.at(-1) !== command) target.vrpHistory.push(command);
    vrpHistoryIndex = target.vrpHistory.length;
    input.value = "";
    updateEchoPrompt();
    appendVrpConsole(deviceWindow, `${vrpPrompt(target, session)} ${command}`);
    runVrpWindowCommand(deviceWindow, target, session, command);
    updateEchoPrompt();
  });
}

// M3.2 弹窗 VRP Console 统一委托给无 DOM 的 EnspLab.CLI.executeCommand
function runVrpWindowCommand(deviceWindow, node, session, command) {
  const result = workspaceService.executeCommand({
    source: "popup",
    snapshot: currentComputeSnapshot(),
    getNode,
    fallbackNode: node,
    requireRunning: false,
    runPing,
    runTracert
  }, session, command, saveProject);
  if (result.action === "clear") {
    const out = deviceWindow.querySelector("[data-vrp-output]");
    if (out) out.textContent = "";
    return result;
  }
  if (result.action === "save" && result.ok) {
    appendVrpConsole(deviceWindow, "Info: configuration saved.");
    return result;
  }
  result.outputs.forEach((item) => appendVrpConsole(deviceWindow, item.text));
  if (result.mutated) commitProjectEdit({ network: true });
  else if (result.runtimeChanged) commitRuntimeChange();
  return result;
}

function vrpDisplayText(lowerCommand, node, session = {}) {
  return cliModule.vrpDisplayText(currentComputeSnapshot(), lowerCommand, node, session);
}

function displayRipText(node, lowerCommand = "") {
  return cliModule.displayRipText(currentComputeSnapshot(), node, lowerCommand);
}

function displayRoutingTableText(node) {
  return cliModule.displayRoutingTableText(currentComputeSnapshot(), node);
}

function requestDhcpLease(client) {
  return networkServices.requestDhcpLease(currentComputeSnapshot(), client);
}

function appendVrpConsole(deviceWindow, text, className = "") {
  const out = deviceWindow.querySelector("[data-vrp-output]");
  if (!out) return;
  const raw = String(text ?? "");
  // 离线测试中的 mock 输出对象无 DOM nodeType，回退到纯 textContent 拼接。
  if (out.nodeType !== 1 || typeof out.appendChild !== "function" || typeof document?.createElement !== "function") {
    out.textContent += `${raw}\n`;
    out.scrollTop = out.scrollHeight;
    return;
  }
  raw.split("\n").forEach((line) => {
    const span = document.createElement("span");
    const lineCls = className || classifyVrpConsoleLine(line);
    if (lineCls) span.className = lineCls;
    span.textContent = `${line}\n`;
    out.appendChild(span);
  });
  out.scrollTop = out.scrollHeight;
}

function bindEndpointWindow(deviceWindow, node) {
  const addressValues = target => {
    const iface = endpointConfigInterface(target);
    return { Ip: iface?.ip, Mask: iface?.mask, Gateway: target.gateway, Dns: target.dns, Mac: target.mac || fakeMac(target.id) };
  };
  let previousAddress = addressValues(node);
  let addressPort = endpointConfigInterface(node)?.name;
  const pendingAddresses = new Map();
  let previousServices = node.type === "server" ? serverServiceValues(node) : null;
  // 撤销会替换整个设备，文本/属性编辑则会原地修改它。后一种只刷新变化的字段，保留无关表单草稿。
  deviceWindow._refreshEndpoint = (current, refreshAddress = false) => {
    const replaced = current !== node;
    const port = endpointConfigInterface(current)?.name;
    const switched = port !== addressPort;
    if (refreshAddress) pendingAddresses.clear();
    else if (switched && addressPort) {
      // 地址和掩码绑定到网卡，而不是窗口。只有回到原卡且底值未变时才能恢复该卡的草稿。
      const ip = deviceWindow.querySelector(`#pcIp-${node.id}`)?.value;
      const mask = deviceWindow.querySelector(`#pcMask-${node.id}`)?.value;
      if (ip !== previousAddress.Ip || mask !== previousAddress.Mask) {
        pendingAddresses.set(addressPort, { base: previousAddress, Ip: ip, Mask: mask });
      }
    }
    if (current.type === "server") {
      previousServices = refreshServerServices(deviceWindow, current, previousServices, replaced);
    }
    if (replaced) current.pcHistory = node.pcHistory || [];
    node = current;
    const values = addressValues(current);
    const pending = pendingAddresses.get(port);
    const restore = pending && pending.base.Ip === values.Ip && pending.base.Mask === values.Mask;
    for (const [key, value] of Object.entries(values)) {
      const rebind = switched && (key === "Ip" || key === "Mask");
      if (!rebind && !refreshAddress && previousAddress[key] === value) continue;
      const input = deviceWindow.querySelector(`#pc${key}-${node.id}`);
      if (input && (rebind || replaced || document.activeElement !== input)) input.value = String((rebind && restore ? pending[key] : value) ?? "");
    }
    pendingAddresses.delete(port);
    addressPort = port;
    previousAddress = values;
  };
  const form = deviceWindow.querySelector("[data-pc-form]");
  const updateEchoPrompt = bindEchoPrompt(form, () => `${node.name}>`);
  const input = form.querySelector("input");
  node.pcHistory = node.pcHistory || [];
  let pcHistoryIndex = node.pcHistory.length;
  const onPcHistoryKeydown = (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowUp") pcHistoryIndex = Math.max(0, pcHistoryIndex - 1);
    if (event.key === "ArrowDown") pcHistoryIndex = Math.min(node.pcHistory.length, pcHistoryIndex + 1);
    input.value = node.pcHistory[pcHistoryIndex] || "";
    updateEchoPrompt();
    requestAnimationFrame(() => {
      input.setSelectionRange(input.value.length, input.value.length);
      updateEchoPrompt();
    });
  };
  input.addEventListener("keydown", onPcHistoryKeydown);
  const cleanup = () => {
    input.removeEventListener("keydown", onPcHistoryKeydown);
    updateEchoPrompt.destroy?.();
  };
  windowManager.trackWindow(deviceWindow, cleanup);
  deviceWindow.querySelector(".window-titlebar").addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) return;
    startWindowDrag(event, deviceWindow);
  });
  deviceWindow.querySelector("[data-close-window]").addEventListener("click", () => {
    deviceWindow._cleanup?.();
    deviceWindow.remove();
    saveUiState();
  });
  deviceWindow.querySelectorAll("[data-window-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (["cmd", "client"].includes(tab.dataset.windowTab) && !requireNodeRunning(node)) return;
      deviceWindow.querySelectorAll("[data-window-tab]").forEach((item) => item.classList.toggle("active", item === tab));
      deviceWindow.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tab.dataset.windowTab));
      if (tab.dataset.windowTab === "cmd") windowManager.scheduleWindowTimeout(deviceWindow, () => deviceWindow.querySelector("[data-pc-form] input")?.focus(), 0);
    });
  });
  const submitAddress = (addressOnly) => {
    if (getNode(node.id) !== node) return;
    if (addressPort !== endpointConfigInterface(node)?.name) {
      deviceWindow._refreshEndpoint(node);
      return toast("当前网卡已改变，请核对地址后重新操作。");
    }
    if (addressOnly) {
      for (const field of ["Ip", "Mask", "Gateway", "Dns"]) deviceWindow.querySelector(`#pc${field}-${node.id}`).value = "";
    }
    applyEndpointConfig(deviceWindow, node, { addressOnly });
  };
  deviceWindow.querySelector("[data-apply-pc]").addEventListener("click", () => submitAddress(false));
  deviceWindow.querySelector("[data-dhcp-pc]")?.addEventListener("click", () => {
    const lease = requestDhcpLease(node);
    if (!lease.ok) return toast(lease.reason);
    if (lease.unchanged) return toast(`当前 DHCP 地址仍为 ${lease.ip}`);
    deviceWindow._refreshEndpoint(node, true);
    log("ok", node.type === "client" ? "CLIENT" : "PC", `${node.name} 已通过 DHCP 获取地址 ${lease.ip}`);
    commitRuntimeChange({ network: true });
    toast(`已从 ${lease.server.name} 的地址池 ${lease.pool.name} 获取地址 ${lease.ip}`);
  });
  deviceWindow.querySelector("[data-clear-pc]").addEventListener("click", () => submitAddress(true));
  if (node.type === "server") {
    deviceWindow.querySelector("[data-apply-services]")?.addEventListener("click", () => applyServerServices(deviceWindow, node));
    deviceWindow.querySelectorAll("[data-pick-server-folder]").forEach((button) => {
      button.addEventListener("click", () => pickServerFolder(deviceWindow, node, button.dataset.pickServerFolder));
    });
    deviceWindow.querySelectorAll("[data-clear-server-folder]").forEach((button) => {
      button.addEventListener("click", () => clearServerFolder(deviceWindow, node, button.dataset.clearServerFolder));
    });
    deviceWindow.querySelector("[data-fill-services]")?.addEventListener("click", () => {
      const ifaceIp = node.interfaces.find((item) => item.ip)?.ip || "192.168.1.10";
      deviceWindow.querySelector(`#srvDnsRecords-${node.id}`).value = [`www.lab.local ${ifaceIp}`, `ftp.lab.local ${ifaceIp}`, `dns.lab.local ${ifaceIp}`].join("\n");
      toast("示例已填入 DNS 输入框，点击“应用服务”后生效。");
    });
  }
  if (node.type === "client") {
    deviceWindow.querySelector("[data-client-get]")?.addEventListener("click", () => runClientHttpGet(deviceWindow, node));
    deviceWindow.querySelector("[data-client-clear]")?.addEventListener("click", () => {
      deviceWindow.querySelector("[data-client-response]").textContent = "";
    });
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!requireNodeRunning(node)) return;
    const command = input.value.trim();
    if (!command) return;
    if (node.pcHistory.at(-1) !== command) node.pcHistory.push(command);
    pcHistoryIndex = node.pcHistory.length;
    input.value = "";
    updateEchoPrompt();
    runEndpointCommand(deviceWindow, node, command);
  });
}

function bindEchoPrompt(form, getPrompt) {
  const prompt = form.querySelector(".console-prompt");
  const typed = form.querySelector("[data-console-typed]");
  const input = form.querySelector("input");
  const render = () => {
    prompt.textContent = getPrompt();
    const value = String(input.value || "");
    // 离线测试 mock DOM 没有 nodeType，回退到纯文本赋值保持兼容。
    if (typed.nodeType !== 1 || typeof document?.createElement !== "function") {
      typed.textContent = value;
      return;
    }
    const rawStart = Number.isInteger(input.selectionStart) ? input.selectionStart : value.length;
    const rawEnd = Number.isInteger(input.selectionEnd) ? input.selectionEnd : rawStart;
    const start = clamp(Math.min(rawStart, rawEnd), 0, value.length);
    const end = clamp(Math.max(rawStart, rawEnd), start, value.length);
    typed.textContent = "";
    const addText = (text, className = "") => {
      if (!text) return null;
      const span = document.createElement("span");
      if (className) span.className = className;
      span.textContent = text;
      typed.appendChild(span);
      return span;
    };
    let anchor = null;
    addText(value.slice(0, start));
    if (start < end) {
      anchor = addText(value.slice(start, end), "console-selection");
      addText(value.slice(end));
    } else if (start < value.length) {
      anchor = document.createElement("span");
      anchor.className = "console-caret console-caret-mid";
      anchor.setAttribute("aria-hidden", "true");
      typed.appendChild(anchor);
      addText(value.slice(start));
    } else {
      anchor = document.createElement("span");
      anchor.className = "console-caret console-caret-end";
      anchor.setAttribute("aria-hidden", "true");
      anchor.textContent = "_";
      typed.appendChild(anchor);
    }
    if (anchor && typed.clientWidth > 0) {
      const left = anchor.offsetLeft;
      const right = left + Math.max(anchor.offsetWidth, 8);
      if (left < typed.scrollLeft + 8) typed.scrollLeft = Math.max(0, left - 16);
      else if (right > typed.scrollLeft + typed.clientWidth - 8) typed.scrollLeft = right - typed.clientWidth + 16;
    } else {
      typed.scrollLeft = typed.scrollWidth;
    }
  };
  let rafId = 0;
  const schedule = () => {
    if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      render();
    });
  };
  ["input", "keyup", "click", "select", "focus", "blur"].forEach((eventType) => input.addEventListener(eventType, render));
  input.addEventListener("keydown", schedule);
  render();
  render.destroy = () => {
    if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
    rafId = 0;
    ["input", "keyup", "click", "select", "focus", "blur"].forEach((eventType) => input.removeEventListener(eventType, render));
    input.removeEventListener("keydown", schedule);
  };
  return render;
}

function endpointConfigInterface(node) {
  return node?.interfaces?.find((i) => i.name === node.dhcpLease?.ifaceName)
    || node?.interfaces?.find((i) => i.ip)
    || node?.interfaces?.[0]
    || null;
}

function isSameInterfaceAddress(iface, ip, mask) {
  return ip === (iface.ip || "") && (mask === String(iface.mask ?? "")
    || (mask !== "" && iface.mask != null && iface.mask !== "" && isValidMask(mask) && isValidMask(iface.mask)
      && maskToDotted(mask) === maskToDotted(iface.mask)));
}

function applyInterfaceInput(node, iface, ip, mask) {
  if (ip ? !isValidInterfaceAddress(ip, mask) : !isValidMask(mask)) {
    toast("请输入有效的 IPv4 单播地址和子网掩码。");
    return false;
  }
  const before = node.rawConfig && buildStructuredConfig(node);
  configModule.setInterfaceAddress(node, iface, ip, mask);
  syncEditedConfig(node, before);
  return true;
}

function applyEndpointConfig(deviceWindow, node, { addressOnly = false } = {}) {
  const ip = deviceWindow.querySelector(`#pcIp-${node.id}`).value.trim();
  const mask = deviceWindow.querySelector(`#pcMask-${node.id}`).value.trim();
  const gateway = deviceWindow.querySelector(`#pcGateway-${node.id}`).value.trim();
  const dns = deviceWindow.querySelector(`#pcDns-${node.id}`).value.trim();
  const mac = deviceWindow.querySelector(`#pcMac-${node.id}`).value.trim();
  const iface = endpointConfigInterface(node);
  if (!iface) return;
  // 展示出来的动态地址和兜底 MAC 不是用户显式提交的新静态值。
  const sameAddress = isSameInterfaceAddress(iface, ip, mask);
  const shownMac = node.mac || fakeMac(node.id);
  const sameMac = addressOnly || mac === shownMac || (normalizeMac(mac) && normalizeMac(mac) === normalizeMac(shownMac));
  if (sameAddress && sameMac && gateway === (node.gateway || "") && dns === (node.dns || "")) return;
  const hadLease = Boolean(node.dhcpLease);
  if (!sameAddress && !applyInterfaceInput(node, iface, ip, mask)) return;
  node.gateway = gateway;
  node.dns = dns;
  if (!sameMac) node.mac = mac;
  updateEndpointNotes(node);
  // 用户可能在下一次绘制前就撤销。先同步已提交的字段底值，其他输入仍按差异保留。
  deviceWindow._refreshEndpoint?.(node);
  log("ok", node.type === "client" ? "CLIENT" : "PC", `${node.name} IP 配置已应用`);
  // 仅释放动态地址时编辑快照与原值相同，仍须刷新运行态和学习表。
  if (!commitProjectEdit({ network: true }) && hadLease && !node.dhcpLease) commitRuntimeChange({ network: true });
}

function serverServiceValues(node) {
  const { http, ftp, dns } = node.services;
  return {
    HttpEnabled: http.enabled, HttpPort: http.port, HttpRoot: http.root, HttpIndex: http.index,
    FtpEnabled: ftp.enabled, FtpPort: ftp.port, FtpRoot: ftp.root, FtpUser: ftp.user, FtpPassword: ftp.password,
    DnsEnabled: dns.enabled, DnsRecords: formatDnsRecords(dns.records)
  };
}

function refreshServerServices(deviceWindow, node, previous = null, replaced = false) {
  const values = serverServiceValues(node);
  for (const [field, value] of Object.entries(values)) {
    if (previous && previous[field] === value) continue;
    const input = deviceWindow.querySelector(`#srv${field}-${node.id}`);
    if (!input || (!replaced && document.activeElement === input)) continue;
    if (input.type === "checkbox") input.checked = Boolean(value);
    else input.value = String(value ?? "");
  }
  if (previous && !replaced) return values;
  for (const key of ["http", "ftp"]) {
    const summary = deviceWindow.querySelector(`[data-server-folder-summary="${key}"]`);
    if (summary) summary.innerHTML = serverFolderSummary(node.services[key]);
  }
  return values;
}

function applyServerServices(deviceWindow, node, commit = true) {
  for (const key of ["Http", "Ftp"]) {
    const port = deviceWindow.querySelector(`#srv${key}Port-${node.id}`);
    if (!networkServices.isValidServicePort(port.value.trim())) {
      toast(`${key.toUpperCase()} 服务端口必须是 1 到 65535 的整数。`);
      port.focus();
      return false;
    }
  }
  if (node.type !== "server") return false;
  const existing = serverServiceValues(node);
  const defaults = { HttpRoot: "wwwroot", HttpIndex: "eNSP Web Server", FtpRoot: "ftp-root", FtpUser: "admin", FtpPassword: "admin" };
  const fields = {};
  for (const [key, value] of Object.entries(existing)) {
    const input = deviceWindow.querySelector(`#srv${key}-${node.id}`);
    if (key.endsWith("Enabled")) fields[key] = input.checked;
    else if (key.endsWith("Port")) fields[key] = Number(input.value);
    else if (input.value === String(value ?? "").replace(/\r\n?/g, "\n")) fields[key] = value;
    else fields[key] = input.value.trim() || defaults[key] || "";
  }
  const records = parseDnsRecords(fields.DnsRecords);
  const oldRecords = node.services.dns.records;
  const sameRecords = fields.DnsRecords === existing.DnsRecords || (Object.keys(records).length === Object.keys(oldRecords).length
    && Object.entries(records).every(([host, ip]) => Object.hasOwn(oldRecords, host) && oldRecords[host] === ip));
  if (sameRecords && Object.keys(existing).every(key => key === "DnsRecords" || fields[key] === existing[key])) return true;
  const before = node.rawConfig && buildStructuredConfig(node);
  const services = ensureServerServices(node);
  Object.assign(services.http, { enabled: fields.HttpEnabled, port: fields.HttpPort, root: fields.HttpRoot, index: fields.HttpIndex });
  Object.assign(services.ftp, { enabled: fields.FtpEnabled, port: fields.FtpPort, root: fields.FtpRoot, user: fields.FtpUser, password: fields.FtpPassword });
  services.dns.enabled = fields.DnsEnabled;
  if (!sameRecords) services.dns.records = records;
  node.protocols.HTTP = services.http.enabled;
  node.protocols.FTP = services.ftp.enabled;
  node.protocols.DNS = services.dns.enabled;
  syncEditedConfig(node, before);
  updateEndpointNotes(node);
  if (!commit) return true;
  deviceWindow._refreshEndpoint?.(node);
  log("ok", "SERVER", `${node.name} 服务配置已应用`);
  commitProjectEdit({ network: true });
  return true;
}

const pendingServerFolders = new WeakMap();

function pickServerFolder(deviceWindow, node, serviceKey) {
  const stamp = appStore.captureEdit();
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.webkitdirectory = true;
  input.directory = true;
  input.setAttribute("webkitdirectory", "");
  input.setAttribute("directory", "");
  input.hidden = true;
  input.addEventListener("cancel", () => input.remove(), { once: true });
  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);
    input.remove();
    const service = node.services?.[serviceKey];
    if (!files.length || !service) return;
    // 按同一服务最后一次有效选择提交。取消选择不作废先前仍在读取的目录。
    pendingServerFolders.set(service, stamp);
    try {
      const picked = await readServerFolder(files);
      if (pendingServerFolders.get(service) !== stamp) return;
      if (!appStore.isEditCurrent(stamp) || getNode(node.id) !== node || node.services?.[serviceKey] !== service || deviceWindow.isConnected === false) {
        return toast("设备或项目已更改，已取消载入目录。");
      }
      // 目录选择只提交目标服务的目录，不校验或提交其他表单草稿。
      const indexFile = serviceKey === "http" && (findServerFile(picked.files, "/") || picked.files.find(file => file.content));
      if (service.root === picked.folderName && service.folderName === picked.folderName
          && Boolean(service.folderTruncated) === picked.truncated && (!indexFile?.content || service.index === indexFile.content)
          && JSON.stringify(service.files) === JSON.stringify(picked.files)) {
        return toast("目录内容没有变化。");
      }
      const before = node.rawConfig && buildStructuredConfig(node);
      service.root = picked.folderName || service.root;
      service.folderName = picked.folderName;
      service.files = picked.files;
      service.folderTruncated = picked.truncated;
      const rootInput = deviceWindow.querySelector(`#srv${serviceKey === "http" ? "Http" : "Ftp"}Root-${node.id}`);
      if (rootInput) rootInput.value = service.root;
      const summary = deviceWindow.querySelector(`[data-server-folder-summary="${serviceKey}"]`);
      if (summary) summary.innerHTML = serverFolderSummary(service);
      if (indexFile?.content) {
        service.index = indexFile.content;
        const indexInput = deviceWindow.querySelector(`#srvHttpIndex-${node.id}`);
        if (indexInput) indexInput.value = indexFile.content;
      }
      syncEditedConfig(node, before);
      updateEndpointNotes(node);
      deviceWindow._refreshEndpoint?.(node);
      log("ok", "SERVER", `${node.name} ${serviceKey.toUpperCase()} 已选择目录 ${service.root}（${service.files.length} 个文件）`);
      commitProjectEdit({ network: true });
      toast(`${serviceKey.toUpperCase()} 已载入 ${service.files.length} 个文件`);
    } catch (error) {
      if (pendingServerFolders.get(service) === stamp) toast(`读取文件夹失败：${error.message || error}`);
    } finally {
      if (pendingServerFolders.get(service) === stamp) pendingServerFolders.delete(service);
    }
  }, { once: true });
  document.body.appendChild(input);
  input.click();
}

function clearServerFolder(deviceWindow, node, serviceKey) {
  // 清除目录不是提交服务表单。尤其不能因为清空 FTP 而应用尚未确认的 HTTP 端口。
  const service = node.services?.[serviceKey];
  if (!service || (!service.folderName && !service.files?.length && !service.folderTruncated)) return;
  service.folderName = "";
  service.files = [];
  service.folderTruncated = false;
  const summary = deviceWindow.querySelector(`[data-server-folder-summary="${serviceKey}"]`);
  if (summary) summary.textContent = "未选择本地文件夹";
  updateEndpointNotes(node);
  log("info", "SERVER", `${node.name} ${serviceKey.toUpperCase()} 已清除本地目录`);
  commitProjectEdit({ network: true });
  toast(`${serviceKey.toUpperCase()} 本地目录已清除`);
}

async function readServerFolder(files) {
  const rootPath = files[0]?.webkitRelativePath || files[0]?.name || "";
  const folderName = rootPath.includes("/") ? rootPath.split("/")[0] : "local-folder";
  const selected = files.slice(0, SERVER_FOLDER_MAX_FILES);
  const entries = [];
  let remainingContentBudget = SERVER_FOLDER_CONTENT_BUDGET;
  for (const file of selected) {
    const rawPath = file.webkitRelativePath || file.name;
    const path = rawPath.includes("/") ? rawPath.split("/").slice(1).join("/") : rawPath;
    const entry = {
      path: path || file.name,
      name: file.name,
      size: file.size,
      type: file.type || guessMimeType(file.name),
      modified: file.lastModified || 0,
      content: "",
      truncated: false
    };
    if (isTextLikeFile(file) && remainingContentBudget > 0) {
      const readLimit = Math.min(file.size, SERVER_FILE_PREVIEW_LIMIT, remainingContentBudget);
      const blob = file.slice(0, readLimit);
      entry.content = await blob.text();
      remainingContentBudget -= entry.content.length;
      entry.truncated = file.size > readLimit;
    } else if (isTextLikeFile(file)) {
      entry.truncated = true;
    }
    entries.push(entry);
  }
  return {
    folderName,
    files: normalizeServerFiles(entries),
    truncated: files.length > SERVER_FOLDER_MAX_FILES
  };
}

function serverFolderSummary(service) {
  const files = normalizeServerFiles(service.files);
  if (!files.length) return "未选择本地文件夹";
  const listed = files.slice(0, 6).map((file) => `<div>${escapeHtml(file.path)} <span>${formatBytes(file.size)}</span></div>`).join("");
  const more = files.length > 6 ? `<em>+${files.length - 6} more</em>` : "";
  const truncated = service.folderTruncated ? `<em>文件较多，仅载入前 ${SERVER_FOLDER_MAX_FILES} 个</em>` : "";
  return `<strong>${escapeHtml(service.folderName || service.root || "local-folder")}</strong><div class="folder-file-list">${listed}${more}${truncated}</div>`;
}

function isTextLikeFile(file) {
  const name = file.name.toLowerCase();
  return file.type.startsWith("text/")
    || /\.(html?|css|js|json|txt|xml|csv|md|cfg|conf|ini|log|yml|yaml)$/i.test(name);
}

function runClientHttpGet(deviceWindow, node) {
  if (!requireNodeRunning(node, "HttpClient")) return;
  const host = deviceWindow.querySelector(`#clientHost-${node.id}`).value.trim();
  const portText = deviceWindow.querySelector(`#clientPort-${node.id}`).value.trim() || "80";
  if (!networkServices.isValidServicePort(portText)) {
    deviceWindow.querySelector("[data-client-response]").textContent = "HttpClient Error: invalid HTTP port.";
    return;
  }
  const port = Number(portText);
  const url = deviceWindow.querySelector(`#clientUrl-${node.id}`).value.trim() || "/";
  node.clientHost = host;
  node.clientPort = port;
  node.clientUrl = url;
  deviceWindow.querySelector("[data-client-response]").textContent = simulateHttpRequest(node, host, port, url);
  renderAll();
}

function parseHttpRequestTarget(raw) {
  const source = String(raw || "").trim();
  if (!source) return { host: "", port: 80, url: "/" };
  // URL 会折叠默认端口、吞掉空冒号；先验证用户写下的端口，不能让非法请求退回 80。
  const authority = source.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0];
  const separator = authority.indexOf(":");
  const portText = separator === -1 ? "80" : authority.slice(separator + 1);
  if (!networkServices.isValidServicePort(portText)) return { host: "", port: null, url: "/" };
  const port = Number(portText);
  try {
    const parsed = new URL(/^https?:\/\//i.test(source) ? source : `http://${source}`);
    return {
      host: parsed.hostname,
      port,
      url: `${parsed.pathname || "/"}${parsed.search || ""}`
    };
  } catch {
    const cleaned = source.replace(/^https?:\/\//i, "");
    const [hostPort, ...pathParts] = cleaned.split("/");
    const [host] = hostPort.split(":");
    return {
      host,
      port,
      url: pathParts.length ? `/${pathParts.join("/")}` : "/"
    };
  }
}

function updateEndpointNotes(node) {
  const notes = [
    node.gateway ? `Gateway: ${node.gateway}` : "",
    node.dns ? `DNS: ${node.dns}` : "",
    node.mac ? `MAC: ${node.mac}` : ""
  ];
  if (node.type === "server") {
    const services = networkServices.readServerServices(node);
    notes.push(`HTTP: ${services.http.enabled ? `on/${services.http.port}/${services.http.files.length} files` : "off"}`);
    notes.push(`FTP: ${services.ftp.enabled ? `on/${services.ftp.port}/${services.ftp.files.length} files` : "off"}`);
    notes.push(`DNS: ${services.dns.enabled ? `on/${Object.keys(services.dns.records).length} records` : "off"}`);
  }
  node.notes = notes.filter(Boolean).join("\n");
}

function runEndpointCommand(deviceWindow, node, command) {
  const out = deviceWindow.querySelector("[data-pc-output]");
  appendPcConsole(out, `${node.name}> ${command}`);
  const lowerCommand = command.toLowerCase();
  if (lowerCommand === "help" || lowerCommand === "?") {
    const commands = ["ipconfig [/all|/renew|/release]", "ping <name|ip|domain>", "tracert <name|ip|domain>", "nslookup <domain>"];
    if (node.type === "client") commands.push("http <host[:port][/path]>", "ftp <host[:port]>");
    if (node.type === "server") commands.push("services");
    appendPcConsole(out, [...commands, "arp -a", "route print", "clear"].join(" | "));
  } else if (lowerCommand === "clear") {
    windowManager.clearWindowTimers(deviceWindow, out);
    out.textContent = "";
  } else if (lowerCommand === "ipconfig" || lowerCommand === "ipconfig /all") {
    const active = (node.interfaces || []).filter((i) => i.ip);
    const list = active.length ? active : [endpointConfigInterface(node) || { name: "Ethernet0/0/1" }];
    const blocks = list.map((iface) => {
      const label = /^wlan/i.test(iface.name || "") ? `WLAN adapter ${iface.name}` : `Ethernet adapter ${iface.name || "Ethernet0/0/1"}`;
      return `${label}:\n   Physical Address. . . . . . . . : ${node.mac || fakeMac(node.id)}\n   IPv4 Address. . . . . . . . . . : ${iface.ip || "0.0.0.0"}\n   Subnet Mask . . . . . . . . . . : ${iface.mask || "0.0.0.0"}\n   Default Gateway . . . . . . . . : ${node.gateway || "0.0.0.0"}\n   DNS Servers . . . . . . . . . . : ${node.dns || "0.0.0.0"}`;
    });
    appendPcConsole(out, blocks.join("\n\n"));
  } else if (lowerCommand === "ipconfig /renew") {
    const lease = requestDhcpLease(node);
    if (lease.ok && !lease.unchanged) {
      deviceWindow._refreshEndpoint?.(node, true);
      commitRuntimeChange({ network: true });
    }
    appendPcConsole(out, lease.ok
      ? `DHCP request sent. Assigned ${lease.ip}/${maskToPrefix(lease.mask)} from ${lease.server.name} pool ${lease.pool.name}.`
      : `DHCP renew failed: ${lease.reason}`);
  } else if (lowerCommand === "ipconfig /release") {
    const released = releaseDhcpLease(node);
    if (released) {
      deviceWindow._refreshEndpoint?.(node, true);
      commitRuntimeChange({ network: true });
    }
    appendPcConsole(out, released ? "DHCP lease released." : "No DHCP lease to release.");
  } else if (/^(ping|tracert|traceroute)$/.test(lowerCommand)) {
    appendPcConsole(out, `Usage: ${lowerCommand} <name|ip|domain>`);
  } else if (/^ping\s/.test(lowerCommand)) {
    const target = command.slice(5).trim();
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    if (!dest) appendPcConsole(out, `Ping request could not find host ${target}. Please check the name and try again.`);
    else {
      const packet = runPing(node.id, dest.id, { destIp: targetInfo.ip });
      playPcPing(out, packet, dest, target, deviceWindow);
    }
  } else if (/^(tracert|traceroute)\s/.test(lowerCommand)) {
    const target = command.replace(/^(tracert|traceroute)\s+/i, "").trim();
    const targetInfo = findEndpointTargetInfo(target, node, { allowUnassigned: true });
    const dest = targetInfo?.node;
    if (!targetInfo) appendPcConsole(out, `Unable to resolve target system name ${target}.`);
    else {
      const trace = runTracert(node.id, dest?.id, { destIp: targetInfo.ip });
      appendPcConsole(out, formatPcTracert(trace, dest, target));
    }
  } else if (lowerCommand.startsWith("nslookup ")) {
    const host = command.slice(9).trim();
    const ip = resolveDnsName(host, node);
    appendPcConsole(out, ip ? `Server: ${node.dns || "local"}\nName: ${host}\nAddress: ${ip}` : `DNS request timed out or no record for ${host}.`);
  } else if (lowerCommand === "services") {
    appendPcConsole(out, node.type === "server" ? formatServerServices(node) : "This endpoint has no server services.");
  } else if (lowerCommand.startsWith("http ") || lowerCommand.startsWith("curl ")) {
    if (node.type !== "client") {
      appendPcConsole(out, "HttpClient 功能属于 Client 设备，请使用 Client 访问 HTTP Server。");
      return;
    }
    const request = parseHttpRequestTarget(command.replace(/^(http|curl)\s+/i, "").trim());
    appendPcConsole(out, simulateHttpRequest(node, request.host, request.port, request.url));
  } else if (lowerCommand.startsWith("ftp ")) {
    if (node.type !== "client") {
      appendPcConsole(out, "FTP 功能属于 Client 设备，请使用 Client 连接 FTP Server。");
      return;
    }
    const address = command.slice(4).trim().match(/^([^:/]+)(?::(\d+))?(?:\/.*)?$/);
    if (!address || (address[2] && !networkServices.isValidServicePort(address[2]))) {
      appendPcConsole(out, "ftp: invalid host or port");
      return;
    }
    const [, target, portText] = address;
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    const services = dest ? networkServices.readServerServices(dest) : null;
    if (!dest || dest.type !== "server") appendPcConsole(out, `ftp: unknown host ${target}`);
    else {
      const servicePort = Number(services.ftp.port) || 21;
      const port = portText ? Number(portText) : servicePort;
      const control = serviceDeliveryStatus(node.id, dest.id, { protocol: "tcp", destinationPort: port, destIp: targetInfo.ip, countAcl: true });
      if (!control.ok) appendPcConsole(out, `ftp: connect to ${target}: Network is unreachable (${control.reason})`);
      else if (!services.ftp.enabled || port !== servicePort) appendPcConsole(out, `ftp: connect to ${dest.name}: Connection refused`);
      else {
        const data = serviceDeliveryStatus(node.id, dest.id, { protocol: "tcp", destinationPort: 20, destIp: targetInfo.ip, countAcl: true });
        if (!data.ok) appendPcConsole(out, `Connected to ${dest.name}.\n220 ${dest.name} FTP service ready\nUser: ${services.ftp.user}\n230 Login successful\n425 Can't open data connection. (${data.reason})`);
        else appendPcConsole(out, `Connected to ${dest.name}.\n220 ${dest.name} FTP service ready\nUser: ${services.ftp.user}\n230 Login successful\nRemote directory: /${services.ftp.root}\n${formatFtpListing(services.ftp)}`);
      }
    }
  } else if (lowerCommand === "arp -a") {
    appendPcConsole(out, arpTable(node).join("\n") || "No ARP Entries Found.");
  } else if (lowerCommand === "route print") {
    const routes = inferRoutes(node, currentComputeSnapshot());
    if (isValidUnicastIpv4(node.gateway)) routes.unshift(`0.0.0.0/0 via ${node.gateway}`);
    appendPcConsole(out, ["IPv4 Route Table", ...routes].join("\n"));
  } else {
    appendPcConsole(out, `'${command}' 不是内部或外部命令。`);
  }
}

function simulateHttpRequest(sourceNode, target, port = 80, url = "/") {
  return networkServices.simulateHttpRequest(currentComputeSnapshot(), sourceNode, target, port, url);
}

function findEndpointTarget(target, sourceNode) {
  return findEndpointTargetInfo(target, sourceNode)?.node || null;
}

function findEndpointTargetInfo(target, sourceNode, options) {
  return networkServices.findEndpointTargetInfo(currentComputeSnapshot(), target, sourceNode, options);
}

function resolveDnsName(host, sourceNode) {
  return networkServices.resolveDnsName(currentComputeSnapshot(), host, sourceNode);
}

function endpointReachable(sourceId, destId, flow = {}) {
  return serviceDeliveryStatus(sourceId, destId, flow).ok;
}

function serviceDeliveryStatus(sourceId, destId, flow) {
  return diagnosticsEngine.serviceDeliveryStatus(currentComputeSnapshot(), sourceId, destId, flow);
}

function endpointReachabilityStatus(sourceId, destId, flow = {}) {
  return diagnosticsEngine.endpointReachabilityStatus(currentComputeSnapshot(), sourceId, destId, flow);
}

function aclBlocksPath(source, dest, path, flow = {}, options = {}) {
  return policyEngine.aclBlocksPath(currentComputeSnapshot(), source, dest, path, flow, options);
}

function interfaceToward(node, peerId) {
  return l2Engine.createContext(currentComputeSnapshot()).interfaceToward(node, peerId);
}

function formatServerServices(node) {
  if (node.type !== "server") return "This endpoint has no server services.";
  const services = networkServices.readServerServices(node);
  return [
    `HTTP ${services.http.enabled ? "ON" : "OFF"} port ${services.http.port} root /${services.http.root} files ${services.http.files.length}`,
    `FTP  ${services.ftp.enabled ? "ON" : "OFF"} port ${services.ftp.port} user ${services.ftp.user} root /${services.ftp.root} files ${services.ftp.files.length}`,
    `DNS  ${services.dns.enabled ? "ON" : "OFF"} records ${Object.keys(services.dns.records).length}`,
    formatDnsRecords(services.dns.records)
  ].filter(Boolean).join("\n");
}

function formatFtpListing(service) {
  const files = normalizeServerFiles(service.files);
  if (!files.length) return "Directory is empty.";
  return files.slice(0, 24).map((file) => {
    const modified = new Date(file.modified);
    const date = !file.modified ? "2026-01-01" : Number.isFinite(modified.getTime()) ? modified.toISOString().slice(0, 10) : "----------";
    return `-rw-r--r-- 1 ${service.user || "admin"} ftp ${String(file.size).padStart(8)} ${date} ${file.path}`;
  }).join("\n") + (files.length > 24 ? `\n... ${files.length - 24} more file(s)` : "");
}

function appendPcConsole(out, text) {
  out.textContent += `${text}\n`;
  out.scrollTop = out.scrollHeight;
}

function playPcPing(out, packet, dest, target = "", deviceWindow = null) {
  const lines = pcPingLines(packet, dest, target);
  let delay = 0;
  lines.forEach((line, index) => {
    const isProbe = /^(Reply from|Request timed out\.|PING: transmit failed)/.test(line);
    delay += index === 0 ? 0 : (isProbe ? 520 : 110);
    const append = () => appendPcConsole(out, line);
    if (deviceWindow) windowManager.scheduleWindowTimeout(deviceWindow, append, delay, out);
    else uiRenderer.scheduleProjectTimeout(append, delay);
  });
}

function startWindowDrag(event, deviceWindow) { windowManager.startWindowDrag(event, deviceWindow); }
function onWindowDrag(event) { windowManager.onWindowDrag(event); }
function stopWindowDrag() { windowManager.stopWindowDrag(); }

function bulkInspector() {
  const nodes = state.multiSelected.map(getNode).filter(Boolean);
  const annotations = state.multiAnnotations.map(getAnnotation).filter(Boolean);
  const running = nodes.filter((node) => node.running).length;
  const types = [...new Set(nodes.map((node) => node.model))].join(", ");
  const total = nodes.length + annotations.length;
  return `
    <div class="kv">
      <div><span>已选择</span><strong>${total}</strong></div>
      <div><span>设备</span><strong>${nodes.length}</strong></div>
      <div><span>文本</span><strong>${annotations.length}</strong></div>
      <div><span>运行</span><strong>${running}/${nodes.length}</strong></div>
      <div><span>型号</span><strong>${escapeHtml(types)}</strong></div>
    </div>
    <div class="button-row">
      <button id="bulkStart" class="primary-btn">启动</button>
      <button id="bulkStop">关机</button>
      <button id="bulkDelete" class="danger-btn">删除</button>
      <button id="bulkClear">取消选择</button>
    </div>
    <div class="port-list">
      ${nodes.map((node) => `<div class="port-row"><strong>${escapeHtml(node.name)}</strong><span>${escapeHtml(node.model)} · ${node.running ? "Running" : "Stopped"}</span><button data-bulk-focus="${escapeHtml(node.id)}">定位</button></div>`).join("")}
      ${annotations.map((note) => `<div class="port-row"><strong>${escapeHtml(note.text)}</strong><span>文本标注</span><button data-bulk-focus-text="${note.id}">定位</button></div>`).join("")}
    </div>`;
}

function bindBulkInspector() {
  $("bulkStart")?.addEventListener("click", () => bulkPower(true));
  $("bulkStop")?.addEventListener("click", () => bulkPower(false));
  $("bulkDelete")?.addEventListener("click", bulkDelete);
  $("bulkClear")?.addEventListener("click", clearSelection);
  document.querySelectorAll("[data-bulk-focus]").forEach((button) => {
    button.addEventListener("click", () => {
      selectSingle("node", button.dataset.bulkFocus);
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    });
  });
  document.querySelectorAll("[data-bulk-focus-text]").forEach((button) => {
    button.addEventListener("click", () => {
      selectSingle("annotation", button.dataset.bulkFocusText);
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    });
  });
}

function bulkPower(running) {
  const nodes = state.multiSelected.map(getNode).filter(Boolean);
  if (!nodes.length) return toast("当前选择中没有设备。");
  applyPowerTargets(nodes, running, "BULK");
}

async function bulkDelete() {
  const ids = new Set(state.multiSelected);
  const noteIds = new Set(state.multiAnnotations);
  const items = [...ids, ...noteIds];
  if (!items.length) return;
  const stamp = appStore.captureEdit();
  if (window.EnspEnhancements?.confirmBatchDelete) {
    const ok = await window.EnspEnhancements.confirmBatchDelete(items, "对象");
    if (!ok) return;
  }
  if (!appStore.isEditCurrent(stamp)) return toast("实验已更改，已取消过期的删除操作。");
  removeItems({ nodes: ids, annotations: noteIds }, `删除 ${ids.size} 台设备、${noteIds.size} 个文本标注`);
}

function topologyInspector(history = storageManager.readHistory()) {
  const running = state.nodes.filter((n) => n.running).length;
  const projects = history.entries;
  return `
    <div class="field"><label>项目名称</label><input id="projectNameInput" value="${escapeHtml(state.project.name)}" /></div>
    ${history.protected ? `<div role="alert">${history.raw === null ? "浏览器存储不可用，请下载 JSON 备份。" : '历史列表损坏，仅显示可读项目。<button id="downloadHistoryRaw">下载历史原文</button>'}</div>` : ""}
    <div class="field"><label>历史项目</label><select id="projectSelect">
      <option value="">选择已保存项目</option>
      ${projects.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === state.project.id ? "selected" : ""}>${escapeHtml(p.name)} · ${new Date(p.updatedAt || p.createdAt).toLocaleString()}</option>`).join("")}
    </select></div>
    <div class="pc-form">
      <div class="field"><label>画布宽度</label><input id="stageWidthInput" type="number" min="900" max="5000" step="100" value="${state.stage.width}" /></div>
      <div class="field"><label>画布高度</label><input id="stageHeightInput" type="number" min="600" max="3200" step="100" value="${state.stage.height}" /></div>
      <div class="pc-window-actions">
        <button id="applyStageSize" class="primary-btn">应用画布大小</button>
        <button id="growStageSize">扩大画布</button>
      </div>
    </div>
    <div class="kv">
      <div><span>设备</span><strong>${state.nodes.length}</strong></div>
      <div><span>链路</span><strong>${state.links.length}</strong></div>
      <div><span>运行</span><strong>${running}/${state.nodes.length}</strong></div>
      <div><span>报文</span><strong>${state.packets.length}</strong></div>
      <div><span>保存</span><strong>${state.project.updatedAt ? new Date(state.project.updatedAt).toLocaleTimeString() : "未保存"}</strong></div>
    </div>
    <div class="button-row">
      <button id="saveNamedProject" class="primary-btn">保存项目</button>
      <button id="saveProjectCopy">另存副本</button>
      <button id="exportEnsPNamedProject" class="primary-btn">导出 eNSP 工程</button>
      <button id="loadNamedProject">加载项目</button>
      <button id="deleteNamedProject" class="danger-btn">删除项目</button>
      <button id="clearPackets">清空报文</button>
      <button id="clearAll" class="danger-btn">清空拓扑</button>
    </div>`;
}

function topologyHealthItems() {
  const items = [];
  if (!state.nodes.length) {
    return [{ level: "info", title: "空白拓扑", detail: "尚未放置设备", kind: "" }];
  }

  const ipMap = new Map();
  state.nodes.forEach((node) => {
    node.interfaces.forEach((iface) => {
      if (!iface.ip) return;
      const list = ipMap.get(iface.ip) || [];
      list.push({ node, iface });
      ipMap.set(iface.ip, list);
    });
  });
  ipMap.forEach((list, ip) => {
    if (list.length > 1) {
      items.push({
        level: "bad",
        title: `重复 IP ${ip}`,
        detail: list.map((item) => `${item.node.name}:${item.iface.name}`).join(" / "),
        kind: "node",
        id: list[0].node.id
      });
    }
  });

  const portUsage = new Map();
  state.links.forEach((link) => {
    [[link.a, link.aPort], [link.b, link.bPort]].forEach(([nodeId, port]) => {
      if (!nodeId || !port) return;
      const key = `${nodeId}::${normalizeInterfaceName(port)}`;
      const list = portUsage.get(key) || [];
      list.push(link);
      portUsage.set(key, list);
    });
  });
  portUsage.forEach((links, key) => {
    if (links.length <= 1) return;
    const [nodeId] = key.split("::");
    const node = getNode(nodeId);
    items.push({
      level: "bad",
      title: "端口重复连接",
      detail: `${node?.name || nodeId} 的同一接口连接了 ${links.length} 条链路`,
      kind: "node",
      id: nodeId
    });
  });

  state.links.forEach((link) => {
    const diagnostic = linkDiagnostic(link);
    if (diagnostic.physical === "up" && diagnostic.traffic === "up") return;
    const a = getNode(link.a);
    const b = getNode(link.b);
    items.push({
      level: diagnostic.physical === "down" ? "bad" : "warn",
      title: `${a?.name || "?"} ↔ ${b?.name || "?"}`,
      detail: diagnostic.reason || "链路不可用",
      kind: "link",
      id: link.id
    });
  });

  state.nodes.filter((node) => !node.running).slice(0, 8).forEach((node) => {
    items.push({
      level: "warn",
      title: `${node.name} 未启动`,
      detail: "设备处于 Stopped 状态",
      kind: "node",
      id: node.id
    });
  });

  state.nodes.filter((node) => ["pc", "client", "server"].includes(node.type)).forEach((node) => {
    if (!linksAt(node.id).length) return;
    const iface = node.interfaces.find(isActiveIpInterface);
    if (!iface) {
      items.push({ level: "warn", title: `${node.name} 缺少有效 IP`, detail: "检查接口状态、IPv4 地址与掩码", kind: "node", id: node.id });
      return;
    }
    if (node.gateway) return;
    items.push({
      level: "warn",
      title: `${node.name} 缺少网关`,
      detail: `${iface.ip} 访问跨网段业务时需要默认网关`,
      kind: "node",
      id: node.id
    });
  });

  return items.length ? items.slice(0, 18) : [{ level: "ok", title: "未发现明显问题", detail: "拓扑基础状态正常", kind: "" }];
}

function healthRow(item) {
  const action = item.kind === "node"
    ? `<button data-health-node="${escapeHtml(item.id)}">定位</button>`
    : item.kind === "link"
      ? `<button data-health-link="${escapeHtml(item.id)}">定位</button>`
      : "";
  return `<div class="health-item ${escapeHtml(item.level)}">
    <span>${escapeHtml(item.level.toUpperCase())}</span>
    <strong>${escapeHtml(item.title)}</strong>
    <small>${escapeHtml(item.detail || "")}</small>
    ${action}
  </div>`;
}

function collapsedCardsHtml(items, renderItem, labelForMore) {
  if (!items.length) return "";
  const [first, ...rest] = items;
  if (!rest.length) return renderItem(first);
  return `${renderItem(first)}
    <details class="collapsed-cards">
      <summary>${escapeHtml(labelForMore(rest.length))}</summary>
      <div class="collapsed-card-list">${rest.map(renderItem).join("")}</div>
    </details>`;
}

function bindTopologyInspector(displayedProjects) {
  $("downloadHistoryRaw")?.addEventListener("click", () => {
    const { raw } = storageManager.readHistory();
    if (raw !== null) downloadRawBackup(raw, "ensp-history-backup.json");
  });
  $("projectNameInput")?.addEventListener("change", (event) => {
    state.project.name = event.target.value.trim() || "Untitled.lab";
    $("projectName").textContent = state.project.name;
    commitProjectEdit({ network: false, immediateAutosave: true, dirty: ["inspector"] });
  });
  $("saveNamedProject")?.addEventListener("click", saveProject);
  $("saveProjectCopy")?.addEventListener("click", saveProjectCopy);
  $("exportEnsPNamedProject")?.addEventListener("click", exportEnspFolder);
  $("loadNamedProject")?.addEventListener("click", requestLoadSelectedProject);
  $("deleteNamedProject")?.addEventListener("click", () => deleteSelectedProject(displayedProjects));
  $("applyStageSize")?.addEventListener("click", applyStageSizeFromInspector);
  $("growStageSize")?.addEventListener("click", () => {
    resizeStage(state.stage.width + 400, state.stage.height + 250);
    toast("画布已扩大。");
  });
  $("clearPackets")?.addEventListener("click", () => {
    if (!state.packets.length) return;
    state.packets = [];
    log("info", "PACKET", "清空报文记录");
    renderAll();
  });
  $("clearAll")?.addEventListener("click", () => requestProjectSwitch(() => loadTemplate("empty"), { actionLabel: "新建空白拓扑" }));
}

function applyStageSizeFromInspector() {
  const width = Number($("stageWidthInput")?.value);
  const height = Number($("stageHeightInput")?.value);
  resizeStage(width, height);
}

function resizeStage(width, height) {
  const next = normalizeStageSize({ width, height });
  if (next.width === state.stage.width && next.height === state.stage.height) return;
  state.stage = next;
  [...state.nodes, ...state.annotations].forEach((item) => {
    item.x = clamp(item.x, 16, maxNodeX());
    item.y = clamp(item.y, 16, maxNodeY());
  });
  log("info", "CANVAS", `画布大小 ${state.stage.width} x ${state.stage.height}`);
  commitProjectEdit({ network: false });
}

function nodeInspector(node) {
  const firstIp = node.interfaces.find((i) => i.ip) || node.interfaces[0];
  return `
    <div class="field"><label>名称</label><input id="nodeName" value="${escapeHtml(node.name)}" /></div>
    <div class="field"><label>型号</label><input value="${escapeHtml(node.model)}" disabled /></div>
    <div class="field"><label>管理地址</label><input id="nodeIp" value="${escapeHtml(firstIp?.ip)}" placeholder="${firstIp ? "192.168.1.1" : "无可用接口"}" ${firstIp ? "" : "disabled"} /></div>
    <div class="field"><label>掩码/前缀</label><input id="nodeMask" value="${escapeHtml(firstIp?.mask)}" placeholder="24 或 255.255.255.0" ${firstIp ? "" : "disabled"} /></div>
    <div class="button-row">
      <button id="nodePower" class="primary-btn">${node.running ? "停止设备" : "启动设备"}</button>
      <button id="openCli">打开 CLI</button>
      <button id="toggleOspf">OSPF</button>
      <button id="toggleVlan">VLAN</button>
      <button id="deleteNode" class="danger-btn">删除</button>
    </div>
    <div class="kv">
      <div><span>状态</span><strong>${node.running ? "Running" : "Stopped"}</strong></div>
      <div><span>接口</span><strong>${node.interfaces.length}</strong></div>
      <div><span>协议</span><strong>${Object.entries(node.protocols).filter(([, v]) => v).map(([k]) => k).join(", ") || "未启用"}</strong></div>
    </div>
    <div class="field"><label>接口</label><div class="port-list">${node.interfaces.map((p, index) => portRow(p, index)).join("")}</div></div>
    <div class="field"><label>备注</label><textarea id="nodeNotes">${escapeHtml(node.notes)}</textarea></div>`;
}

function portRow(port, index) {
  const type = port.linkType || "access";
  const vlanBadge = type === "hybrid"
    ? `Hybrid PVID ${interfacePvid(port)}`
    : (type === "trunk" ? `Trunk ${formatVlanList(trunkVlanList(port)) || "none"}` : (port.vlan ? `VLAN ${port.vlan}` : ""));
  return `<div class="port-row"><strong>${escapeHtml(port.name)}</strong><span>${escapeHtml(port.ip || "未配置")} ${escapeHtml(vlanBadge)}</span><button data-port="${index}" data-port-name="${escapeHtml(port.name)}">${port.status === "up" ? "Up" : "Down"}</button></div>`;
}

function toggleDevicePort(node, button) {
  if (!node || getNode(node.id) !== node) return;
  const port = node.interfaces[Number(button.dataset.port)];
  if (!port || port.name !== button.dataset.portName) return;
  const before = node.rawConfig && buildStructuredConfig(node);
  port.status = port.status === "up" ? "down" : "up";
  syncEditedConfig(node, before);
  log("info", "IFACE", `${node.name} ${port.name} ${port.status}`);
  commitProjectEdit({ network: true });
}

function bindNodeInspector(node) {
  $("nodeName").addEventListener("input", (event) => {
    if (getNode(node.id) !== node) return;
    // 输入中只预览标签。改回初值时浏览器可能不派发 change，原文和排队存档必须保持原样。
    const label = uiRenderer.getDeviceElement(node.id)?.querySelector("strong");
    if (label) label.textContent = event.target.value || node.name;
  });
  $("nodeName").addEventListener("change", (event) => {
    if (getNode(node.id) !== node) return;
    const name = event.target.value || node.name;
    if (name === node.name) {
      event.target.value = node.name;
      return;
    }
    const before = node.rawConfig && buildStructuredConfig(node);
    node.name = name;
    syncEditedConfig(node, before);
    commitProjectEdit({ network: false, dirty: ["devices", "links", "inspector", "config", "windows", "ipList", "labs"] });
  });
  const updateAddress = (event, key) => {
    if (getNode(node.id) !== node) return;
    const iface = node.interfaces.find((i) => i.ip) || node.interfaces[0];
    if (!iface) return;
    const value = event.target.value.trim();
    const ip = key === "ip" ? value : iface.ip;
    const mask = key === "mask" ? value : iface.mask;
    if (isSameInterfaceAddress(iface, ip, mask) || !applyInterfaceInput(node, iface, ip, mask)) {
      event.target.value = iface[key] ?? "";
      return;
    }
    commitProjectEdit({ network: true });
  };
  $("nodeIp").addEventListener("change", event => updateAddress(event, "ip"));
  $("nodeMask").addEventListener("change", event => updateAddress(event, "mask"));
  $("nodeNotes").addEventListener("change", (event) => {
    node.notes = event.target.value;
    commitProjectEdit({ network: false });
  });
  $("nodePower").addEventListener("click", () => {
    setNodePower(node, !node.running);
    log(node.running ? "ok" : "warn", "POWER", `${node.name} ${node.running ? "started" : "stopped"}`);
  });
  $("openCli").addEventListener("click", () => {
    if (!requireNodeRunning(node)) return;
    setTab("cli");
  });
  $("toggleOspf").addEventListener("click", () => toggleProtocol(node, "OSPF"));
  $("toggleVlan").addEventListener("click", () => toggleProtocol(node, "VLAN"));
  $("deleteNode").addEventListener("click", () => deleteNode(node.id));
  $("inspectorBody").querySelectorAll("[data-port]").forEach(button => {
    button.addEventListener("click", () => toggleDevicePort(node, button));
  });
}

function linkInspector(link) {
  const a = getNode(link.a);
  const b = getNode(link.b);
  const diagnostic = linkDiagnostic(link);
  const aPort = a ? findInterface(a, link.aPort) : null;
  const bPort = b ? findInterface(b, link.bPort) : null;
  return `
    <div class="kv">
      <div><span>端点 A</span><strong>${escapeHtml(a?.name || "?")}:${escapeHtml(link.aPort)}</strong></div>
      <div><span>端点 B</span><strong>${escapeHtml(b?.name || "?")}:${escapeHtml(link.bPort)}</strong></div>
      <div><span>管理状态</span><strong>${escapeHtml(link.status)}</strong></div>
      <div><span>物理状态</span><strong class="${diagnostic.physical === "up" ? "state-ok" : "state-bad"}">${escapeHtml(diagnostic.physical)}</strong></div>
      <div><span>业务状态</span><strong class="${diagnostic.traffic === "up" ? "state-ok" : "state-warn"}">${escapeHtml(diagnostic.traffic)}</strong></div>
      <div><span>诊断</span><strong>${escapeHtml(diagnostic.reason || "-")}</strong></div>
    </div>
    <div class="field"><label>端口状态</label><div class="port-list">
      ${linkEndpointRow("A", a, aPort)}
      ${linkEndpointRow("B", b, bPort)}
    </div></div>
    <div class="field"><label>${escapeHtml(a?.name || "端点 A")} 网口</label><select id="linkAPort">${a ? portOptions(a, link.aPort) : ""}</select></div>
    <div class="field"><label>${escapeHtml(b?.name || "端点 B")} 网口</label><select id="linkBPort">${b ? portOptions(b, link.bPort) : ""}</select></div>
    <div class="field"><label>带宽 Mbps</label><input id="linkBandwidth" type="number" min="1" value="${escapeHtml(link.bandwidth)}" /></div>
    <div class="field"><label>线缆类型</label><select id="linkCable">
      ${["Auto", "Copper", "Ethernet", "Fiber", "Serial", "Wireless", "Console"].map((c) => `<option ${link.cable === c ? "selected" : ""}>${c}</option>`).join("")}
    </select></div>
    <div class="field"><label>时延 ms</label><input id="linkLatency" type="number" min="0" value="${escapeHtml(link.latency)}" /></div>
    <div class="field"><label>丢包 %</label><input id="linkLoss" type="number" min="0" max="100" value="${escapeHtml(link.loss)}" /></div>
    <div class="button-row">
      <button id="toggleLink" class="primary-btn">${link.status === "up" ? "断开链路" : "恢复链路"}</button>
      <button id="deleteLink" class="danger-btn">删除链路</button>
    </div>`;
}

function linkEndpointRow(label, node, iface) {
  const ip = iface?.ip ? `${iface.ip}/${maskToPrefix(iface.mask || "24")}` : "未配置 IP";
  const vlan = iface ? `VLAN ${formatAllowedVlans(iface, node)}` : "VLAN Auto";
  const status = iface?.status === "down" ? "Down" : "Up";
  return `<div class="port-row link-port-row">
    <strong>${label}</strong>
    <span>${escapeHtml(node?.name || "?")} ${escapeHtml(iface?.name || "-")} · ${escapeHtml(status)} · ${escapeHtml(ip)} · ${escapeHtml(vlan)}</span>
    <button data-link-focus="${escapeHtml(node?.id || "")}" ${node ? "" : "disabled"}>定位</button>
  </div>`;
}

function bindLinkInspector(link) {
  ["bandwidth", "latency", "loss", "cable", "aPort", "bPort"].forEach(key => {
    const element = $(`link${key[0].toUpperCase()}${key.slice(1)}`);
    element?.addEventListener("change", event => {
      if (getLink(link.id) !== link) return;
      const value = event.target.value;
      const port = key === "aPort" || key === "bPort";
      if (port ? normalizeInterfaceName(value) === normalizeInterfaceName(link[key]) : value === String(link[key])) return;
      const patch = { ...link, [key]: value };
      if (key === "cable") patch.bandwidth = ({ Serial: 2, Console: 1, Fiber: 10000, Copper: 1000 })[patch.cable] ?? link.bandwidth;
      const plan = EnspLab.Topology.planLink(appStore.domains.project, link.a, link.b, patch, link.id);
      if (!plan.ok) {
        event.target.value = link[key];
        return toast(plan.message);
      }
      // 规划时会解析两端端口名；仅提交用户改动的字段，保留 v2 中等价的旧拼写。
      if (plan.link[key] === link[key]) return;
      link[key] = plan.link[key];
      if (key === "cable") link.bandwidth = plan.link.bandwidth;
      if (!plan.diagnostic.ok) toast(plan.diagnostic.reason);
      commitProjectEdit({ network: true });
    });
  });
  $("toggleLink").addEventListener("click", () => {
    link.status = link.status === "up" ? "down" : "up";
    log(link.status === "up" ? "ok" : "warn", "LINK", `${link.id} ${link.status}`);
    commitProjectEdit({ network: true });
  });
  $("deleteLink").addEventListener("click", () => deleteLink(link.id));
  document.querySelectorAll("[data-link-focus]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!button.dataset.linkFocus) return;
      selectSingle("node", button.dataset.linkFocus);
      centerNode(button.dataset.linkFocus);
      renderAll();
    });
  });
}

function annotationInspector(note) {
  return `
    <div class="field"><label>文本</label><textarea id="annotationText">${escapeHtml(note.text)}</textarea></div>
    <div class="pc-form">
      <div class="field"><label>X</label><input id="annotationX" type="number" step="any" value="${Number(note.x)}" /></div>
      <div class="field"><label>Y</label><input id="annotationY" type="number" step="any" value="${Number(note.y)}" /></div>
    </div>
    <div class="button-row">
      <button id="applyAnnotation" class="primary-btn">应用</button>
      <button id="deleteAnnotation" class="danger-btn">删除标注</button>
    </div>`;
}

function bindAnnotationInspector(note) {
  $("applyAnnotation").addEventListener("click", () => {
    if (getAnnotation(note.id) !== note) return;
    const text = $("annotationText").value || note.text;
    // 旧存档可能保留画布外的坐标。仅编辑文字或另一轴时，不重写没有改动的轴。
    const coordinate = (value, original, max) => value === "" || Number(value) === original ? original : clamp(Number(value), 16, max);
    const x = coordinate($("annotationX").value, note.x, maxNodeX());
    const y = coordinate($("annotationY").value, note.y, maxNodeY());
    if (text === note.text && x === note.x && y === note.y) return;
    if (text !== note.text) note.text = text.trim() || note.text;
    note.x = x;
    note.y = y;
    commitProjectEdit({ network: false });
  });
  $("deleteAnnotation").addEventListener("click", () => deleteAnnotation(note.id));
}

function renderConfig(options = {}) {
  const selectedNode = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  if (state.cliNodeId !== selectedNode?.id) resetCliView(selectedNode?.id);
  const editor = $("configEditor");
  const sameTarget = lifecycleManager.isConfigTarget(selectedNode?.id);
  if (sameTarget && lifecycleManager.hasCurrentConfigDraft()) {
    // 撤销、重做或弹窗 CLI 可以改变同一设备。保留输入和选区，但用最新设备配置判断是否仍有草稿。
    const text = selectedNode ? buildConfig(selectedNode) : buildTopologyConfig();
    lifecycleManager.syncConfigBaseline(text.replace(/\r\n?/g, "\n"));
  } else if (!sameTarget || !(options.preserveEditing && document.activeElement === editor)) {
    const prevScroll = editor.scrollTop;
    lifecycleManager.displayConfig(selectedNode?.id, selectedNode ? buildConfig(selectedNode) : buildTopologyConfig());
    editor.scrollTop = sameTarget ? prevScroll : 0;
  }
  updateDraftButton();
  updatePrompt();
}

function updateDraftButton() {
  const button = $("discardConfigDraft");
  if (button) button.hidden = !lifecycleManager.hasCurrentConfigDraft();
}

function reviewConfigDraft(id) {
  if (id != null && getNode(id)) selectSingle("node", id);
  else {
    state.selected = null;
    state.multiSelected = [];
    state.multiAnnotations = [];
  }
  setTab("config");
  commitUiChange();
}

async function discardConfigDraft() {
  const id = state.selected?.kind === "node" ? state.selected.id : null;
  if (!lifecycleManager.isConfigTarget(id) || !lifecycleManager.hasCurrentConfigDraft()) return;
  const stamp = appStore.captureEdit();
  const value = $("configEditor").value;
  const discard = await window.EnspEnhancements?.showConfirmDialog?.({
    title: "放弃当前草稿", message: "仅放弃编辑器当前显示的草稿，已应用的配置和其他设备草稿不变。", confirmText: "放弃草稿", dangerous: true
  });
  if (!discard || !appStore.isEditCurrent(stamp) || !lifecycleManager.isConfigTarget(id) || $("configEditor").value !== value) return;
  lifecycleManager.syncConfigBaseline(value);
  renderConfig();
}

function buildTopologyConfig() {
  return configModule.buildTopologyConfig(state.nodes);
}

function applyConfig() {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  if (!node) {
    toast("请选择一台设备后再应用配置。");
    return false;
  }
  if (!lifecycleManager.isConfigTarget(node.id)) {
    toast("选中设备已改变，请核对更新后的配置再应用。");
    return false;
  }
  // 生成的 VRP 文本只是设备状态的投影。没有草稿时不可重解析，否则会丢租约、命中和重做分支。
  if (!lifecycleManager.hasCurrentConfigDraft()) {
    toast("当前配置没有修改。");
    return true;
  }
  node.rawConfig = $("configEditor").value;
  parseConfig(node, $("configEditor").value);
  lifecycleManager.syncConfigBaseline($("configEditor").value);
  updateDraftButton();
  log("ok", "CONFIG", `${node.name} 配置已应用`);
  commitProjectEdit({ network: true });
  return true;
}

function submitCli(event) {
  event.preventDefault();
  const input = $("cliInput");
  const command = input.value.trim();
  if (!command) return;
  input._enspAutocomplete?.clear?.();
  if (state.cliHistory.at(-1) !== command) state.cliHistory.push(command);
  state.cliIndex = state.cliHistory.length;
  input.value = "";
  addTerminal(`${promptText()} ${command}`);
  runCommand(command);
}

function cliKeydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "ArrowUp") state.cliIndex = Math.max(0, state.cliIndex - 1);
  if (event.key === "ArrowDown") state.cliIndex = Math.min(state.cliHistory.length, state.cliIndex + 1);
  $("cliInput").value = state.cliHistory[state.cliIndex] || "";
  requestAnimationFrame(() => $("cliInput").setSelectionRange($("cliInput").value.length, $("cliInput").value.length));
}

// M3.2 统一命令行入口：底部 CLI 委托给无 DOM 的 EnspLab.CLI.executeCommand
function runCommand(command) {
  const selectedId = state.selected?.kind === "node" ? state.selected.id : null;
  const liveSelectedId = selectedId && getNode(selectedId) ? selectedId : null;
  if (state.cliNodeId !== liveSelectedId) resetCliView(liveSelectedId);
  const session = appStore.domains.bottomSession;
  session.projectId = state.project?.id || "";
  const result = workspaceService.executeCommand({
    source: "bottom",
    snapshot: currentComputeSnapshot(),
    getNode,
    selectedNodeId: liveSelectedId,
    requireRunning: true,
    runPing,
    runTracert
  }, session, command, saveProject);
  if (result.action === "clear") {
    $("terminal").innerHTML = "";
    return result;
  }
  result.outputs.forEach((item) => addTerminal(item.text, item.level === "info" ? "" : item.level));
  if (result.mutated) {
    const node = liveSelectedId ? getNode(liveSelectedId) : null;
    if (node) log("ok", "CLI", `${node.name}: ${result.command}`);
    updatePrompt();
    commitProjectEdit({ network: true });
  } else if (result.runtimeChanged) {
    updatePrompt();
    commitRuntimeChange();
  } else if (result.viewChanged || result.error) {
    updatePrompt();
  }
  return result;
}

function pathLatencyBetween(path, fromIndex, toIndex) {
  return diagnosticsEngine.pathLatencyBetween(currentComputeSnapshot(), path, fromIndex, toIndex);
}

function buildTracertProbes(pathPrefix, baseDelay, returnPath) {
  return diagnosticsEngine.buildTracertProbes(currentComputeSnapshot(), pathPrefix, baseDelay, returnPath);
}

function collectPartialTracertHops(source, dest, normalizedFlow) {
  return diagnosticsEngine.collectPartialTracertHops(currentComputeSnapshot(), source, dest, normalizedFlow);
}

function runTracert(sourceId, destId, options = {}) {
  const snapshot = currentComputeSnapshot();
  const evaluation = diagnosticsEngine.evaluateTracert(snapshot, sourceId, destId, options);
  diagnosticsEngine.applyFlowEffects(snapshot, evaluation.status);
  const { source, dest, normalizedFlow, path, result, reason, delay, hops } = evaluation;
  const packet = {
    id: state.counters.packet++,
    time: new Date().toLocaleTimeString(),
    source: source?.name || "?",
    dest: dest?.name || normalizedFlow.destIp || "?",
    sourceIp: normalizedFlow.sourceIp,
    destIp: normalizedFlow.destIp,
    protocol: "TRACERT",
    path: path.map((id) => getNode(id)?.name).join(" -> "),
    pathIds: [...path],
    result,
    reason,
    delay,
    hops
  };
  state.packets.unshift(packet);
  state.packets = state.packets.slice(0, 240);
  flashPath(path);
  log(result === "Success" ? "ok" : "bad", "TRACERT", `${packet.source} -> ${packet.dest}: ${packet.result}${reason ? ` (${reason})` : ""}`);
  commitRuntimeChange();
  return packet;
}

function runPing(sourceId, destId, options = {}) {
  const snapshot = currentComputeSnapshot();
  const evaluation = diagnosticsEngine.evaluatePing(snapshot, sourceId, destId, options);
  diagnosticsEngine.applyFlowEffects(snapshot, evaluation.status);
  const { source, dest, flow, path, result, reason, delay, probes } = evaluation;
  const packet = {
    id: state.counters.packet++,
    time: new Date().toLocaleTimeString(),
    source: source?.name || "?",
    dest: dest?.name || "?",
    sourceIp: flow.sourceIp || primaryIp(source),
    destIp: flow.destIp || primaryIp(dest),
    protocol: "ICMP",
    replyTtl: evaluation.replyTtl,
    path: path.map((id) => getNode(id)?.name).join(" -> "),
    pathIds: [...path],
    result,
    reason,
    delay,
    probes
  };
  state.packets.unshift(packet);
  state.packets = state.packets.slice(0, 240);
  flashPath(path);
  log(result === "Success" ? "ok" : "bad", "PING", `${packet.source} -> ${packet.dest}: ${packet.result}${reason ? ` (${reason})` : ""}`);
  commitRuntimeChange();
  return packet;
}

function buildPingProbes(path, baseDelay = 1, count = 5, returnPath) {
  return diagnosticsEngine.buildPingProbes(currentComputeSnapshot(), path, baseDelay, count, returnPath);
}

function buildIcmpProbes(path, returnPath, baseDelay, count, delayCycle) {
  return diagnosticsEngine.buildIcmpProbes(currentComputeSnapshot(), path, returnPath, baseDelay, count, delayCycle);
}

function totalLossReason(path, returnPath) {
  return diagnosticsEngine.totalLossReason(currentComputeSnapshot(), path, returnPath);
}

function pathLossPercent(path = []) {
  return diagnosticsEngine.pathLossPercent(currentComputeSnapshot(), path);
}

function pingFailureReason(source, dest, path, returnRouteOk = true) {
  return diagnosticsEngine.pingFailureReason(state.running, source, dest, path, returnRouteOk);
}

function flashPath(path) {
  if (path.length < 2) return;
  const ids = [];
  path.forEach((nodeId, index) => {
    const next = path[index + 1];
    if (!next) return;
    const link = linkBetween(nodeId, next);
    if (link) ids.push(link.id);
  });
  flashLinks(ids);
}

function flashLinks(ids) {
  const group = { ids: new Set(ids), timer: null };
  if (!group.ids.size) return;
  for (const id of group.ids) {
    // 每条线只由最近一次回放决定到期时间；仍有独占链路的旧组按原计划结束。
    const previous = flashingLinks.get(id);
    if (previous) {
      previous.ids.delete(id);
      if (!previous.ids.size) uiRenderer.cancelProjectTimeout(previous.timer);
    }
    flashingLinks.set(id, group);
  }
  uiRenderer.updateLinkFlash([...group.ids], flashingLinks);
  group.timer = uiRenderer.scheduleProjectTimeout(() => {
    group.ids.forEach(id => flashingLinks.delete(id));
    uiRenderer.updateLinkFlash([...group.ids], flashingLinks);
  }, 1700);
}

// M2 引擎委托层：转发、L2 VLAN、RIP/OSPF 与路由优选均由无 DOM 引擎承担。
function findPath(sourceId, destId, options = {}, trace = null) {
  return routingEngine.findPath(currentComputeSnapshot(), sourceId, destId, options, trace);
}

function findTrafficPath(sourceId, destId) {
  return routingEngine.findTrafficPath(currentComputeSnapshot(), sourceId, destId);
}

function findPhysicalPath(sourceId, destId) {
  return routingEngine.findPhysicalPath(currentComputeSnapshot(), sourceId, destId);
}

function findPathByLinkPredicate(sourceId, destId, predicate, accept = null) {
  return routingEngine.findPathByLinkPredicate(currentComputeSnapshot(), sourceId, destId, predicate, accept);
}

function firstTrafficBlock(path = []) {
  return l2Engine.createContext(currentComputeSnapshot()).firstTrafficBlock(path);
}

function pathCanVisit(path, nextId, node) {
  return routingEngine.pathCanVisit(currentComputeSnapshot(), path, nextId, node);
}

function linkUsableForTraffic(link) {
  return l2Engine.createContext(currentComputeSnapshot()).linkUsableForTraffic(link);
}

function linkDiagnostic(link) {
  return l2Engine.createContext(currentComputeSnapshot()).linkDiagnostic(link);
}

function linkVlanCompatible(link) {
  return l2Engine.createContext(currentComputeSnapshot()).linkVlanCompatible(link);
}

function discoverL2Reachable(startNode, allowedLocal, targetPredicate) {
  return l2Engine.discoverL2Reachable(currentComputeSnapshot(), startNode, allowedLocal, targetPredicate);
}

function evaluateL2Segment(nodes, start, end, allowedLocal = null, allowedRemote = null) {
  return l2Engine.evaluateL2Segment(currentComputeSnapshot(), nodes, start, end, allowedLocal, allowedRemote);
}

function analyzePathSegments(path, options = {}) {
  return routingEngine.analyzePathSegments(currentComputeSnapshot(), path, options);
}

function routeFailureReason(path, options = {}) {
  return routingEngine.routeFailureReason(currentComputeSnapshot(), path, options);
}

function normalizeFlowIps(source, dest, flow = {}) {
  return routingEngine.normalizeFlowIps(currentComputeSnapshot(), source, dest, flow);
}

function interfaceLinkOperational(node, iface) {
  return routingEngine.interfaceLinkOperational(currentComputeSnapshot(), node, iface);
}

function ripInterfaceDeclared(node, iface) {
  return routingEngine.ripInterfaceDeclared(currentComputeSnapshot(), node, iface);
}

function computeRipRoutingTables() {
  return routingEngine.computeRipRoutingTables(currentComputeSnapshot());
}

function computeRipRoutesForNode(nodeId, ripTables = null) {
  return routingEngine.computeRipRoutesForNode(currentComputeSnapshot(), nodeId, ripTables);
}

function ospfTopology(snapshot = null) {
  return routingEngine.ospfTopology(currentComputeSnapshot(), snapshot);
}

function ospfRoutes(node, snapshot = null) {
  return routingEngine.ospfRoutes(currentComputeSnapshot(), node, snapshot);
}

function ospfRouteLines(node) {
  return routingEngine.ospfRouteLines(currentComputeSnapshot(), node);
}

function displayOspfText(node, command) {
  return routingEngine.displayOspfText(currentComputeSnapshot(), node, command);
}

function bestRouteNextHops(node, destIp, ripTables = null, options = {}) {
  return routingEngine.bestRouteNextHops(currentComputeSnapshot(), node, destIp, ripTables, options);
}

function nodeCanRouteTo(node, destIp, peers, pathNodes, index, ripTables = null) {
  return routingEngine.nodeCanRouteTo(currentComputeSnapshot(), node, destIp, peers, pathNodes, index, ripTables);
}

function reachableRoutingNextHops(node, snapshot = null) {
  return routingEngine.reachableRoutingNextHops(currentComputeSnapshot(), node, snapshot);
}

function staticRouteNextHopUsable(node, route, snapshot = null, options = {}) {
  return routingEngine.staticRouteNextHopUsable(currentComputeSnapshot(), node, route, snapshot, options);
}

function startSimulation() {
  applyPowerTargets(powerTargetNodes(), true, "SIM");
}

function pauseSimulation() {
  applyPowerTargets(powerTargetNodes(), false, "SIM");
}

function applyPowerTargets(targets, running, source) {
  const changed = targets.filter(node => node.running !== running);
  if (!changed.length && state.running === state.nodes.some(node => node.running)) return;
  if (source === "SIM" && running && !state.running) state.seconds = 0;
  changed.forEach(node => { node.running = running; });
  syncSimulationStateFromDevices();
  const action = running ? "启动" : source === "SIM" ? "暂停" : "关机";
  log(running ? "ok" : "warn", source, `${action} ${changed.length} 台设备`);
  commitRuntimeChange({ network: true, dirty: ["devices", "links", "inspector", "labs", "ipList", "windows", "meters", "events"] });
}

function powerTargetNodes() {
  if (state.multiSelected.length) return state.multiSelected.map(getNode).filter(Boolean);
  if (state.selected?.kind === "node") return [getNode(state.selected.id)].filter(Boolean);
  return state.nodes;
}

function setNodePower(node, running) {
  if (!node || getNode(node.id) !== node) return;
  if (node.running === running && state.running === state.nodes.some(item => item.running)) return;
  node.running = running;
  syncSimulationStateFromDevices();
  commitRuntimeChange({ network: true, dirty: ["devices", "links", "inspector", "windows", "meters"] });
}

function syncSimulationStateFromDevices() {
  for (const node of state.nodes) if (!node.running) learnedTables.delete(node);
  state.running = state.nodes.some((node) => node.running);
  if (state.running && !ticker) {
    ticker = setInterval(() => {
      state.seconds += 1;
      $("clock").textContent = formatClock(state.seconds);
    }, 1000);
  }
  if (!state.running && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  $("clock").textContent = formatClock(state.seconds);
  $("stateBadge").textContent = state.running ? "Running" : "Stopped";
  $("stateBadge").classList.toggle("running", state.running);
}

function resetCliView(nodeId) {
  cliModule.resetSession(appStore.domains.bottomSession, { projectId: state.project?.id || "", nodeId });
}

function cancelTopologyPreviews() {
  // 撤销和重做也会换掉设备对象。禁止旧预览的 mouseup 在新历史上提交，或沿用旧连线闪动。
  uiRenderer.cancelProjectTimers();
  hideContextMenu();
  document.querySelector(".link-dialog")?.remove();
  canvasController.cancelDrag();
  canvasController.cancelAnnotationDrag();
  canvasController.cancelLasso();
  flashingLinks.clear();
}

function resetDeviceSession() {
  cancelTopologyPreviews();
  windowManager.closeAllWindows();
  resetCliView(state.selected?.kind === "node" ? state.selected.id : undefined);
  state.pendingLink = state.pendingPing = state.contextPingSource = null;
}

function loadTemplate(name) {
  if (!Object.hasOwn(EnspLab.Templates.titles, name)) return false;
  const meta = newProject(EnspLab.Templates.titles[name]);
  const draft = EnspLab.Templates.buildTemplate(name, meta, state.running);
  const candidate = prepareProjectCandidate(draft);
  const ok = commitProjectCandidate(candidate, { isTemplate: true, keepRunning: true });
  if (ok) log("ok", "TEMPLATE", `加载 ${name} 拓扑模板`);
  return ok;
}

function renderLabs() {
  $("labProgress").textContent = `${labTemplates.length}套`;
  $("labList").innerHTML = labTemplates.map((lab) => `
    <div class="lab-item">
      <strong>${lab.title}</strong>
      <span>${lab.desc}</span>
      <button data-lab-template="${lab.id}">加载</button>
    </div>`).join("");
  document.querySelectorAll("[data-lab-template]").forEach((button) => {
    button.addEventListener("click", () => requestProjectSwitch(() => loadTemplate(button.dataset.labTemplate), { actionLabel: "加载实验模板" }));
  });
}

function renderProtocols() {
  const names = ["VLAN", "STP", "OSPF", "RIP", "NAT", "ACL", "WLAN", "CAPWAP", "VRRP", "IPSec"];
  const enabled = new Set(enabledProtocols());
  $("protocolBadges").innerHTML = names.map((p) => {
    const cap = protocolCapability(p);
    const tip = `${p}（${cap.level}）：${cap.note}`;
    return `<span class="badge ${enabled.has(p) ? "enabled" : ""}" data-cap-level="${escapeHtml(cap.level)}" title="${escapeHtml(tip)}">${p}</span>`;
  }).join("");
}

function renderIpAddressList() {
  const rows = state.nodes.flatMap((node) => node.interfaces
    .filter((iface) => iface.ip)
    .map((iface) => ({ node, iface })));
  const ipHtml = rows.length
    ? collapsedCardsHtml(rows, ipAddressRow, (count) => `展开其他 ${count} 个 IP`)
    : `<div class="ip-item"><span>暂无 IP 地址</span></div>`;
  const health = topologyHealthItems();
  $("ipAddressList").innerHTML = `${ipHtml}
    <div class="health-section">
      <div class="subsection-label">健康检查</div>
      <div class="health-list">${collapsedCardsHtml(health, healthRow, (count) => `展开其他 ${count} 项`)}</div>
    </div>`;
  document.querySelectorAll("[data-ip-node]").forEach((item) => {
    item.addEventListener("click", () => {
      selectSingle("node", item.dataset.ipNode);
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
      centerNode(item.dataset.ipNode);
    });
  });
  bindHealthActions();
}

function bindHealthActions() {
  document.querySelectorAll("[data-health-node]").forEach((button) => {
    button.addEventListener("click", () => {
      selectSingle("node", button.dataset.healthNode);
      centerNode(button.dataset.healthNode);
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    });
  });
  document.querySelectorAll("[data-health-link]").forEach((button) => {
    button.addEventListener("click", () => {
      selectSingle("link", button.dataset.healthLink);
      centerLink(button.dataset.healthLink);
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
    });
  });
}

function ipAddressRow({ node, iface }) {
  return `<div class="ip-item" data-ip-node="${escapeHtml(node.id)}">
    <strong><span>${escapeHtml(node.name)}</span><span>${escapeHtml(iface.ip)}</span></strong>
    <span>${escapeHtml(iface.name)} · ${escapeHtml(iface.mask || "mask -")} · ${escapeHtml(node.gateway ? `GW ${node.gateway}` : node.model)}</span>
  </div>`;
}

function renderPackets() {
  $("packetRows").innerHTML = state.packets.map((p) => {
    const result = `${p.result}${p.delay ? ` ${p.delay}ms` : ""}${p.reason ? ` - ${p.reason}` : ""}`;
    return `<tr data-packet-id="${escapeHtml(p.id)}"><td>${escapeHtml(p.time)}</td><td>${escapeHtml(p.source)}</td><td>${escapeHtml(p.dest)}</td><td>${escapeHtml(p.protocol)}</td><td>${escapeHtml(p.path || "-")}</td><td title="${escapeHtml(p.reason || "")}">${escapeHtml(result)}</td></tr>`;
  }).join("");
  document.querySelectorAll("[data-packet-id]").forEach((row) => {
    row.addEventListener("click", () => replayPacketPath(Number(row.dataset.packetId)));
  });
}

function replayPacketPath(packetId) {
  const packet = state.packets.find((item) => item.id === packetId);
  const path = packetPathIds(packet);
  if (path.length < 2) return toast("该报文没有可回放路径。");
  flashPath(path);
  centerPath(path);
}

function packetPathIds(packet) {
  if (Array.isArray(packet?.pathIds) && packet.pathIds.length) return packet.pathIds;
  return String(packet?.path || "")
    .split("->")
    .map((name) => state.nodes.find((node) => node.name === name.trim())?.id)
    .filter(Boolean);
}

function renderEvents() {
  $("eventLog").innerHTML = state.events.slice(0, 160).map((event) => `<div class="event"><span>${escapeHtml(event.time)}</span><span class="level-${escapeHtml(event.level)}">${escapeHtml(event.source)}</span><span>${escapeHtml(event.message)}</span></div>`).join("");
}

function addTerminal(text, className = "") {
  const line = document.createElement("div");
  if (className) line.className = className;
  line.textContent = text;
  $("terminal").appendChild(line);
  $("terminal").scrollTop = $("terminal").scrollHeight;
}

function updatePrompt() {
  $("prompt").textContent = promptText();
}

function promptText() {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  return vrpPrompt(node, appStore.domains.bottomSession);
}

function setTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
  $(`${name}Tab`).classList.add("active");
}

function setTool(tool) {
  state.tool = tool;
  state.pendingLink = null;
  state.pendingPing = null;
  ["select", "link", "text", "delete"].forEach((name) => $(`${name}Tool`).classList.toggle("active", name === tool));
}

function setZoom(value, { save = true } = {}) {
  state.zoom = clamp(Number(value.toFixed(2)), 0.5, 1.6);
  $("stage").style.transform = `scale(${state.zoom})`;
  $("zoomLabel").textContent = `${Math.round(state.zoom * 100)}%`;
  if (save) saveUiState();
}

function zoomAtViewportPoint(value, localX, localY) {
  const viewport = $("stageViewport");
  const oldZoom = state.zoom;
  const nextZoom = clamp(Number(value.toFixed(2)), 0.5, 1.6);
  if (nextZoom === oldZoom) return;
  const anchorX = (viewport.scrollLeft + localX) / oldZoom;
  const anchorY = (viewport.scrollTop + localY) / oldZoom;
  setZoom(nextZoom, { save: false });
  viewport.scrollLeft = anchorX * state.zoom - localX;
  viewport.scrollTop = anchorY * state.zoom - localY;
  saveUiState();
}

function zoomAtViewportCenter(value) {
  const viewport = $("stageViewport");
  zoomAtViewportPoint(value, viewport.clientWidth / 2, viewport.clientHeight / 2);
}

function zoomWithWheel(event) { canvasController.zoomWithWheel(event); }
function startStagePan(event) { canvasController.startStagePan(event); }
function onStagePan(event) { canvasController.onStagePan(event); }
function stopStagePan() { canvasController.stopStagePan(); }
function startBottomPanelResize(event) { canvasController.startBottomPanelResize(event); }
function onBottomPanelResize(event) { canvasController.onBottomPanelResize(event); }
function stopBottomPanelResize() { canvasController.stopBottomPanelResize(); }

function togglePanel(side) {
  const workspace = document.querySelector(".workspace");
  const className = side === "left" ? "left-collapsed" : "right-collapsed";
  workspace.classList.toggle(className);
  $(side === "left" ? "toggleLeftPanel" : "toggleRightPanel").classList.toggle("active", workspace.classList.contains(className));
  saveUiState();
}

function toggleBottomPanel() {
  const shell = document.querySelector(".app-shell");
  shell.classList.toggle("bottom-collapsed");
  syncBottomPanelButton();
  saveUiState();
}

function syncBottomPanelButton() {
  const collapsed = document.querySelector(".app-shell").classList.contains("bottom-collapsed");
  const button = $("toggleBottomPanel");
  button.textContent = collapsed ? "展开" : "收起";
  button.classList.toggle("active", collapsed);
}

function saveUiState() {
  const workspace = document.querySelector(".workspace");
  const viewport = $("stageViewport");
  const shell = document.querySelector(".app-shell");
  const currentConsoleHeight = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue("--console-height"), 10) || 190;
  const consoleHeight = shell.classList.contains("bottom-collapsed")
    ? currentConsoleHeight
    : Math.round(document.querySelector(".bottom-console").getBoundingClientRect().height);
  try {
    storageManager.writeLayout({
      consoleHeight,
      zoom: state.zoom,
      stageScrollLeft: viewport.scrollLeft,
      stageScrollTop: viewport.scrollTop,
      leftCollapsed: workspace.classList.contains("left-collapsed"),
      rightCollapsed: workspace.classList.contains("right-collapsed"),
      bottomCollapsed: shell.classList.contains("bottom-collapsed"),
      openWindows: collectOpenWindows()
    });
  } catch (error) {
    log("warn", "UI", `保存界面布局状态失败（可能超出存储配额）：${error?.message || error}`);
  }
}

function scheduleUiStateSave() {
  clearTimeout(uiStateTimer);
  uiStateTimer = setTimeout(saveUiState, 180);
}

function loadUiState() {
  try {
    const data = storageManager.readLayout();
    const parsedHeight = Number(data.consoleHeight);
    if (Number.isFinite(parsedHeight) && parsedHeight > 0) {
      const max = Math.floor(window.innerHeight * 0.62);
      document.documentElement.style.setProperty("--console-height", `${clamp(parsedHeight, 130, max)}px`);
    }
    const parsedZoom = Number(data.zoom);
    if (Number.isFinite(parsedZoom) && parsedZoom > 0) {
      state.zoom = clamp(parsedZoom, 0.5, 1.6);
      $("stage").style.transform = `scale(${state.zoom})`;
      $("zoomLabel").textContent = `${Math.round(state.zoom * 100)}%`;
    }
    document.querySelector(".app-shell").classList.toggle("bottom-collapsed", Boolean(data.bottomCollapsed));
    syncBottomPanelButton();
    const workspace = document.querySelector(".workspace");
    workspace.classList.toggle("left-collapsed", Boolean(data.leftCollapsed));
    workspace.classList.toggle("right-collapsed", Boolean(data.rightCollapsed));
    $("toggleLeftPanel").classList.toggle("active", Boolean(data.leftCollapsed));
    $("toggleRightPanel").classList.toggle("active", Boolean(data.rightCollapsed));
    state.pendingOpenWindows = Array.isArray(data.openWindows) ? data.openWindows : [];
    if (Number.isFinite(data.stageScrollLeft) || Number.isFinite(data.stageScrollTop)) {
      requestAnimationFrame(() => {
        const viewport = $("stageViewport");
        viewport.scrollLeft = Number(data.stageScrollLeft) || 0;
        viewport.scrollTop = Number(data.stageScrollTop) || 0;
      });
    }
  } catch (error) {
    log("warn", "UI", `界面布局未恢复：${error.message}`);
  }
}

function collectOpenWindows() { return windowManager.collectOpenWindows(); }
function restoreOpenWindows() { windowManager.restoreOpenWindows(state.pendingOpenWindows); }
function syncOpenWindows() { windowManager.syncOpenWindows(); }
function activateWindowTab(deviceWindow, tabName) { windowManager.activateWindowTab(deviceWindow, tabName); }
function closeNodeWindows(id) { windowManager.closeNodeWindows(id); }
function handleGlobalHotkeys(event) { canvasController.handleGlobalHotkeys(event); }

function selectedNodeIds() {
  if (state.multiSelected.length) return [...state.multiSelected];
  if (state.selected?.kind === "node") return [state.selected.id];
  return [];
}

function selectedItemCount() {
  return state.multiSelected.length + state.multiAnnotations.length;
}

function selectSingle(kind, id) {
  state.selected = { kind, id };
  state.multiSelected = [];
  state.multiAnnotations = [];
}

function normalizeMultiSelection() {
  const total = selectedItemCount();
  if (total === 1) {
    if (state.multiSelected.length) selectSingle("node", state.multiSelected[0]);
    else selectSingle("annotation", state.multiAnnotations[0]);
  } else {
    state.selected = null;
  }
}

function copySelection() {
  const ids = new Set(selectedNodeIds());
  if (!ids.size) return toast("请选择要复制的设备。");
  state.clipboard = {
    nodes: state.nodes.filter((node) => ids.has(node.id)).map((node) => JSON.parse(JSON.stringify(node))),
    links: state.links.filter((link) => ids.has(link.a) && ids.has(link.b)).map((link) => JSON.parse(JSON.stringify(link)))
  };
  toast(`已复制 ${state.clipboard.nodes.length} 台设备。`);
}

function pasteSelection() {
  if (!state.clipboard?.nodes?.length) return toast("剪贴板为空。");
  let pastedIds;
  try {
    pastedIds = EnspLab.Topology.pasteSelection(appStore.domains.project, state.clipboard);
  } catch (error) {
    toast(`无法粘贴：${error.message}`);
    return false;
  }
  state.multiSelected = pastedIds;
  state.multiAnnotations = [];
  normalizeMultiSelection();
  log("info", "HOTKEY", `粘贴 ${pastedIds.length} 台设备`);
  syncSimulationStateFromDevices();
  commitProjectEdit({ network: true });
  return true;
}

function selectAllDevices() {
  state.multiSelected = state.nodes.map((node) => node.id);
  state.multiAnnotations = [];
  normalizeMultiSelection();
  commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
  toast(`已选择 ${state.nodes.length} 台设备。`);
}

function deleteSelection() {
  if (state.multiSelected.length || state.multiAnnotations.length) {
    bulkDelete();
    return;
  }
  if (state.selected?.kind === "node") {
    deleteNode(state.selected.id);
    return;
  }
  if (state.selected?.kind === "link") {
    deleteLink(state.selected.id);
    return;
  }
  if (state.selected?.kind === "annotation") {
    deleteAnnotation(state.selected.id);
    return;
  }
}

function cancelCurrentAction() {
  canvasController.cancelCurrentAction();
}

function captureNodePowerMap() {
  return historyManager.capturePowerMap();
}

function buildEditSnapshot() {
  return EnspLab.Snapshot.createEditSnapshot(appStore.domains.project);
}

function resetHistoryBaseline() {
  return historyManager.resetBaseline();
}

function applyHistorySnapshot(snapshotJson, restoredPower) {
  const parsed = JSON.parse(snapshotJson);
  const candidate = prepareProjectCandidate(parsed);
  const livePower = captureNodePowerMap();
  const fallbackPower = restoredPower instanceof Map ? restoredPower : new Map();
  const restoredIds = new Set(candidate.nodes.map(node => node.id));
  for (const id of lifecycleManager.draftDeviceIds()) {
    if (!restoredIds.has(id)) throw new Error(`请先应用或放弃 ${getNode(id)?.name || id} 的配置草稿。`);
  }
  candidate.nodes.forEach((node) => {
    // 租约随运行态保留，不能越过设备删除或覆盖撤销还原的静态地址。
    const live = getNode(node.id);
    if (live && live.type === node.type) {
      policyEngine.retainAclCounters(live, node);
      if (live.vrpHistory) node.vrpHistory = [...live.vrpHistory];
      if (live.pcHistory) node.pcHistory = [...live.pcHistory];
      if (live.type === "client") {
        for (const key of ["clientHost", "clientPort", "clientUrl"]) if (Object.hasOwn(live, key)) node[key] = live[key];
      }
    }
    const lease = live?.dhcpLease;
    if (lease && live.type === node.type && restoredIds.has(lease.serverId)) {
      const iface = node.interfaces.find(item => item.name === lease.ifaceName);
      if (iface && !iface.ip && !iface.mask) {
        const overrides = { gateway: node.gateway, dns: node.dns };
        networkServices.applyDhcpLease(node, iface, lease);
        for (const [key, value] of Object.entries(overrides)) {
          if (value || value === null) node[key] = value ?? "";
        }
      }
    }
    // 仅内部编辑快照用 null 区分“用户清空”与“未覆盖动态值”。
    if (node.gateway === null) node.gateway = "";
    if (node.dns === null) node.dns = "";
    if (live && live.type === node.type && !node.enspId && live.enspId && !Object.prototype.propertyIsEnumerable.call(live, "enspId")) {
      rememberExportId(node, live.enspId);
    }
    if (livePower.has(node.id)) {
      node.running = livePower.get(node.id);
    } else if (fallbackPower.has(node.id)) {
      node.running = fallbackPower.get(node.id);
    } else {
      node.running = state.running;
    }
  });
  l2Engine.rebindLearnedTables(currentComputeSnapshot(), candidate);
  commitProjectCandidate(candidate, { intent: "history-restore" });
}

function undoTopology() {
  const result = historyManager.undo(applyHistorySnapshot);
  if (result.empty) return toast("没有可撤销的操作。");
  if (!result.ok) {
    toast(`撤销失败：${result.error?.message || result.error}`);
    return;
  }
  toast("已撤销上一步。");
}

function redoTopology() {
  const result = historyManager.redo(applyHistorySnapshot);
  if (result.empty) return toast("没有可重做的操作。");
  if (!result.ok) {
    toast(`重做失败：${result.error?.message || result.error}`);
    return;
  }
  toast("已重做。");
}

function recordHistory() {
  return historyManager.record();
}

function uniqueNodeName(base) {
  return EnspLab.Devices.uniqueName(state.nodes, base);
}

function fitStage() {
  const viewport = $("stageViewport");
  const next = Math.min(viewport.clientWidth / state.stage.width, viewport.clientHeight / state.stage.height) * 0.94;
  setZoom(clamp(next, 0.5, 1.6), { save: false });
  viewport.scrollTo({ left: 0, top: 0, behavior: "instant" });
  saveUiState();
}

function centerNode(id) {
  const node = getNode(id);
  if (!node) return;
  const viewport = $("stageViewport");
  viewport.scrollTo({
    left: Math.max(0, (node.x + 48) * state.zoom - viewport.clientWidth / 2),
    top: Math.max(0, (node.y + 37) * state.zoom - viewport.clientHeight / 2),
    behavior: "smooth"
  });
}

function centerLink(id) {
  const link = getLink(id);
  const a = link ? getNode(link.a) : null;
  const b = link ? getNode(link.b) : null;
  if (!a || !b) return;
  const viewport = $("stageViewport");
  const x = (a.x + b.x) / 2 + 48;
  const y = (a.y + b.y) / 2 + 37;
  viewport.scrollTo({
    left: Math.max(0, x * state.zoom - viewport.clientWidth / 2),
    top: Math.max(0, y * state.zoom - viewport.clientHeight / 2),
    behavior: "smooth"
  });
}

function centerPath(path = []) {
  const nodes = path.map(getNode).filter(Boolean);
  if (!nodes.length) return;
  const viewport = $("stageViewport");
  const x = nodes.reduce((sum, node) => sum + node.x + 48, 0) / nodes.length;
  const y = nodes.reduce((sum, node) => sum + node.y + 37, 0) / nodes.length;
  viewport.scrollTo({
    left: Math.max(0, x * state.zoom - viewport.clientWidth / 2),
    top: Math.max(0, y * state.zoom - viewport.clientHeight / 2),
    behavior: "smooth"
  });
}

function updateMeters() {
  const running = state.nodes.filter((n) => n.running);
  const cpu = clamp(Math.round(running.reduce((s, n) => s + deviceInfo(n.type).cpu, 0) + Math.random() * 6), 0, 100);
  const mem = clamp(Math.round(running.reduce((s, n) => s + deviceInfo(n.type).mem, 0) + Math.random() * 4), 0, 100);
  const link = state.links.length ? Math.round((state.links.filter((l) => linkEffectiveStatus(l) === "up").length / state.links.length) * 100) : 0;
  $("cpuMeter").value = cpu; $("cpuText").textContent = `${cpu}%`;
  $("memMeter").value = mem; $("memText").textContent = `${mem}%`;
  $("linkMeter").value = link; $("linkText").textContent = `${link}%`;
}

function isQuotaError(error) {
  return EnspLab.Storage.isQuotaError(error);
}

// 写入历史项目列表；超出 localStorage 配额时从最旧的项目开始淘汰，返回被淘汰的数量
function writeSavedProjects(projects) {
  return storageManager.writeSavedProjects(projects);
}

function newProject(name) {
  return { id: slugId(name), name, createdAt: new Date().toISOString(), updatedAt: "" };
}

function logSaveFailure(level, message) {
  const latest = state.events[0];
  if (latest?.source === "SAVE" && latest.level === level && latest.message === message) return;
  log(level, "SAVE", message);
}

function saveProject() {
  state.project.name = $("projectNameInput")?.value?.trim() || state.project.name || "Untitled.lab";
  state.project.id = state.project.id || slugId(state.project.name);
  const result = storageManager.saveCurrentProject();
  // 两次写入独立记账。历史已经更新时，不能让自动存档失败留下旧的历史基线。
  if (result.projectsWritten || result.historyCurrent) lifecycleManager.markSavedToHistory();
  if (result.unchanged) {
    toast(result.corruptProtected ? "历史项目无变化，损坏的自动存档仍受保护。" : "已保存，内容没有变化。");
    return result;
  }
  if (!result.ok) {
    if (result.conflict) {
      updateProjectTitle("Save conflict");
      toast(result.error.message);
      return result;
    }
    if (result.partial) {
      updateProjectTitle("Partial save");
      toast("部分保存：历史项目列表已更新，但自动存档写入失败（浏览器存储空间不足）。建议使用“下载”导出 JSON 备份。");
      logSaveFailure("warn", `Project partial save (autosave failed): ${result.error?.message || result.error}`);
      renderInspector();
      return result;
    }
    updateProjectTitle("Save failed");
    toast(isQuotaError(result.error)
      ? "保存失败：浏览器存储空间不足。可删除历史项目、减少服务器目录文件，或使用“下载”导出。"
      : `保存失败：${result.error?.message || result.error}`);
    logSaveFailure("bad", `Project save failed: ${result.error?.message || result.error}`);
    return result;
  }
  updateProjectTitle(result.corruptProtected ? "Saved (backup protected)" : "Saved");
  if (result.corruptProtected) {
    toast(result.evicted > 0
      ? `临时实验已保存到历史项目（移除了 ${result.evicted} 个最旧项目）；原始损坏自动存档仍受保护未被覆盖。`
      : "临时实验已保存到历史项目列表；原始损坏自动存档仍受保护未被覆盖。");
  } else {
    toast(result.evicted > 0 ? `项目已保存。因存储空间或数量限制，已移除 ${result.evicted} 个最旧的历史项目。` : "项目已持久化保存。");
  }
  log("ok", "SAVE", `Project saved: ${state.project.name}`);
  renderInspector();
  return result;
}

// F04.4 原子另存为：先持久化新身份副本，完整成功后再切换项目身份并重置历史
function saveProjectCopy() {
  const name = $("projectNameInput")?.value?.trim() || `${state.project.name || "Untitled"}.copy`;
  const nextMeta = newProject(name);
  const result = workspaceService.saveProjectCopy(nextMeta);
  if (!result.ok) {
    if (result.partial) {
      updateProjectTitle("Partial copy");
      toast(`另存副本部分成功：副本「${nextMeta.name}」已写入历史项目列表，但自动存档写入失败（存储空间不足）。当前实验与撤销历史保持不变，可清理空间后重试或导出 JSON。`);
      if (!result.historyCurrent) logSaveFailure("warn", `Project copy partial save (${nextMeta.name}): ${result.error?.message || result.error}`);
      renderInspector();
      return { ...result, copyId: result.meta.id, copyName: result.meta.name };
    }
    updateProjectTitle("Save failed");
    toast(isQuotaError(result.error)
      ? "另存副本失败：浏览器存储空间不足，当前实验与历史栈保持不变。"
      : `另存副本失败：${result.error?.message || result.error}`);
    logSaveFailure("bad", `Project copy failed: ${result.error?.message || result.error}`);
    return result;
  }
  resetDeviceSession();
  updateProjectTitle(result.corruptProtected ? "Saved copy (backup protected)" : "Saved");
  toast(result.corruptProtected
    ? `已另存为「${state.project.name}」（历史项目列表）；原始损坏自动存档仍受保护。`
    : (result.evicted > 0 ? `已另存为「${state.project.name}」（移除了 ${result.evicted} 个最旧历史项目）。` : `已另存为新项目「${state.project.name}」。`));
  log("ok", "SAVE", `Project saved as copy: ${state.project.name}`);
  renderInspector();
  return { ...result, copyId: state.project.id, copyName: state.project.name };
}

// F01.5 / F01.6 损坏存档下载与显式确认替换
function downloadRawBackup(raw, filename) {
  const blob = new Blob([raw], { type: "application/octet-stream" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click?.();
  URL.revokeObjectURL(a.href);
}

function downloadCorruptBackup() {
  const raw = state.corruptedSavedRaw;
  if (!storageManager.isCorruptBackupActive()) return toast("当前没有可下载的损坏原始存档。");
  downloadRawBackup(raw, "ensp-corrupted-backup.json");
  log("info", "SAVE", "已导出原始损坏自动存档文本（保护状态仍保持）");
  toast("已触发原始损坏存档下载；自动保存保护仍保持，确认替换后才会解除。");
  return raw;
}

async function confirmReplaceCorruptBackup(skipPrompt = false) {
  if (!storageManager.isCorruptBackupActive()) return { ok: true };
  if (!skipPrompt) {
    if (!window.EnspEnhancements?.showConfirmDialog) return { ok: false, cancelled: true };
    const stamp = appStore.captureEdit();
    const ok = await window.EnspEnhancements.showConfirmDialog({
      title: "确认使用当前实验覆盖损坏存档",
      message: "确认后将使用当前实验写入自动存档，并清除浏览器中保留的损坏原始数据。请先确保已下载原始存档备份。",
      confirmText: "确认替换",
      dangerous: true
    });
    if (!ok || !appStore.isEditCurrent(stamp)) return { ok: false, cancelled: true };
  }
  const result = storageManager.confirmReplaceCorruptBackup();
  if (!result.ok) {
    toast(`替换自动存档失败（原始损坏存档仍受保护）：${result.error?.message || result.error}`);
    logSaveFailure("bad", `Replace corrupt backup failed: ${result.error?.message || result.error}`);
    return result;
  }
  renderCorruptBackupBanner();
  updateProjectTitle("Auto-saved");
  toast("已使用当前实验替换损坏自动存档，自动保存已恢复正常。");
  log("ok", "SAVE", "用户确认替换损坏自动存档，恢复正常自动保存");
  return result;
}

function renderCorruptBackupBanner() {
  const existing = document.getElementById("corruptBackupBanner");
  if (!storageManager.isCorruptBackupActive()) {
    existing?.remove?.();
    return;
  }
  let banner = existing;
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "corruptBackupBanner";
    banner.className = "corrupt-backup-banner";
    banner.innerHTML = `
      <span>⚠ 检测到本地自动存档损坏，已暂停自动保存。请先下载原始存档，并另行备份当前实验。</span>
      <div class="corrupt-actions">
        <button type="button" data-download-corrupt>下载原始存档</button>
        <button type="button" data-open-history-corrupt>打开历史项目</button>
        <button type="button" class="primary-btn" data-confirm-replace-corrupt>确认使用新存档</button>
      </div>`;
    banner.querySelector("[data-download-corrupt]")?.addEventListener("click", downloadCorruptBackup);
    banner.querySelector("[data-open-history-corrupt]")?.addEventListener("click", () => {
      state.selected = null;
      state.multiSelected = [];
      state.multiAnnotations = [];
      commitUiChange({ dirty: ["devices", "links", "annotations", "inspector", "config"] });
      $("projectSelect")?.focus?.();
    });
    banner.querySelector("[data-confirm-replace-corrupt]")?.addEventListener("click", () => confirmReplaceCorruptBackup(false));
    const shell = document.querySelector(".app-shell");
    const workspace = document.querySelector(".workspace");
    if (shell && workspace && typeof shell.insertBefore === "function") {
      shell.insertBefore(banner, workspace);
    } else {
      document.body.appendChild(banner);
    }
  }
}

function requestProjectSwitch(action, options = {}) {
  return workspaceService.requestProjectSwitch(action, options);
}

function loadSaved() {
  let raw;
  try {
    raw = storageManager.readRawSaved();
  } catch {
    toast("浏览器阻止了存储访问，当前实验请使用“下载”备份。");
    return false;
  }
  if (raw == null) return false;
  try {
    const parsed = JSON.parse(raw);
    const savedId = parsed?.project?.id;
    let historyProbe = "";
    if (savedId) {
      const entry = savedProjects().find((p) => p.id === savedId);
      if (entry?.data) {
        try {
          const historyCandidate = prepareProjectCandidate({
            ...entry.data,
            project: { ...(entry.data.project || {}), id: entry.id }
          });
          historyProbe = JSON.stringify(EnspLab.Snapshot.createEditSnapshot({
            meta: historyCandidate.project,
            stage: historyCandidate.stage,
            nodes: historyCandidate.nodes,
            links: historyCandidate.links,
            annotations: historyCandidate.annotations,
            counters: historyCandidate.counters
          }));
        } catch {
          historyProbe = "";
        }
      }
    }
    hydrate(parsed, { isTemplate: false, savedHistoryProbe: historyProbe });
    state.corruptedSavedRaw = "";
    storageManager.markClean(raw);
    log("ok", "SAVE", "已恢复上次保存的项目");
    return true;
  } catch (error) {
    storageManager.markCorruptBackup(raw);
    log("warn", "SAVE", `自动存档损坏，已保留原始数据未被覆盖：${error?.message || error}`);
    toast("检测到本地自动存档损坏，已保留原始数据未被默认模板覆盖。");
    return false;
  }
}

function autosaveProbeString() {
  return storageManager.probeString();
}

function scheduleAutosave(immediate = false) {
  storageManager.scheduleAutosave(immediate, (status) => updateProjectTitle(status));
}

function savedProjects() {
  return storageManager.savedProjects();
}

function loadSelectedProject() {
  const id = $("projectSelect")?.value;
  if (!id) return toast("请先选择一个历史项目。");
  const project = savedProjects().find((p) => p.id === id);
  if (!project) return toast("没有找到该项目。");
  hydrate({ ...project.data, project: { ...project.data.project, id: project.id } }, { savedToHistory: true });
  log("ok", "LOAD", `Loaded project: ${project.name}`);
  toast(`已加载 ${project.name}`);
  return true;
}

async function requestLoadSelectedProject() {
  const id = $("projectSelect")?.value;
  if (!id) return toast("请先选择一个历史项目。");
  function readCandidate() {
    const entry = savedProjects().find(item => item.id === id);
    if (!entry) {
      toast("没有找到该项目。");
      return null;
    }
    try {
      return prepareProjectCandidate({ ...entry.data, project: { ...entry.data.project, id } });
    } catch (error) {
      toast(`历史项目无法加载，当前实验未更改：${error.message}`);
      return null;
    }
  }
  const initial = readCandidate();
  if (!initial) return false;
  const loadGuard = appStore.createLoadGuard();
  return requestProjectSwitch((effectiveGuard) => {
    // 保存并继续可能覆盖同 ID 记录，也可能因配额淘汰目标。不能提交确认前的旧版本。
    const candidate = readCandidate();
    if (!candidate) return false;
    const ok = commitProjectCandidate(candidate, { loadGuard: effectiveGuard, savedToHistory: true });
    if (ok) {
      log("ok", "LOAD", `Loaded project: ${candidate.project.name}`);
      toast(`已加载 ${candidate.project.name}`);
    }
    return ok;
  }, { actionLabel: `打开历史项目「${initial.project.name}」`, loadGuard });
}

function deleteSelectedProject(displayedProjects) {
  const id = $("projectSelect")?.value;
  if (!id) return toast("请先选择一个历史项目。");
  try {
    const displayed = displayedProjects?.find(item => item.id === id);
    if (!storageManager.deleteHistoryEntry(id, displayed)) return toast("没有找到该项目。");
  } catch (error) {
    toast(`删除历史项目失败：${error?.message || error}`);
    return;
  }
  if (id === state.project.id) {
    lifecycleManager.clearSavedHistoryBaseline();
  }
  toast("历史项目已删除。");
  renderInspector();
}

function updateProjectTitle(status = "") {
  $("projectName").textContent = state.project.name;
  const badge = $("autoSaveBadge");
  if (badge) {
    badge.textContent = status ? `${status} ${new Date(state.project.updatedAt || Date.now()).toLocaleTimeString()}` : "Auto-Save";
  }
}

function exportProject() {
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ensp-web-lab.json";
  a.click();
  URL.revokeObjectURL(a.href);
  toast("已发起 JSON 备份下载。");
}

// 导入时自带的 GUID 仍是 v2 数据。新生成的只作本页的导出标识，不让下载改变编辑快照或自动存档。
function rememberExportId(node, guid) {
  if (!Object.hasOwn(node, "enspId") && isEnspGuid(guid)) {
    Object.defineProperty(node, "enspId", { value: guid, writable: true, configurable: true, enumerable: false });
  }
}

// M1.9 / M1.11 / E06 / E09 原子快照导出：从冻结快照一次性生成全部文件，并在存在扩展字段/明文密码时给出清晰提示
async function exportEnspFolder(options = {}) {
  if (!("showDirectoryPicker" in window)) {
    toast("当前浏览器不支持直接写入文件夹，请使用 Chrome/Edge 并通过 localhost 打开。");
    return;
  }
  try {
    const stamp = appStore.captureEdit();
    const snapshot = serialize();
    for (const node of snapshot.nodes) node.enspId ??= getNode(node.id)?.enspId;
    const plan = ioEnsp.buildEnspExportPlan(snapshot, options);
    const root = await window.showDirectoryPicker({ mode: "readwrite" });
    const projectDir = root.name === plan.baseName ? root : await root.getDirectoryHandle(plan.baseName, { create: true });
    await requireEmptyExportDirectory(projectDir);
    await writeTextFile(projectDir, plan.topoFileName, plan.topoXml);
    for (const file of plan.deviceFiles) {
      const dir = await projectDir.getDirectoryHandle(file.dirId, { create: true });
      await requireEmptyExportDirectory(dir);
      if (file.kind === "text") await writeTextFile(dir, file.fileName, file.content);
      else await writeBlobFile(dir, file.fileName, file.content);
    }
    if (appStore.isEditCurrent(stamp)) {
      for (const node of state.nodes) rememberExportId(node, plan.idMap.get(node.id));
    }
    if (plan.warnings?.length) {
      toast(`已导出工程文件夹：${plan.baseName}（注意：${plan.warnings.join("；")}）`);
    } else {
      toast(`已导出工程文件夹：${plan.baseName}`);
    }
  } catch (error) {
    if (error?.name !== "AbortError") toast(`导出工程失败：${error.message || error}`);
  }
}

function ensureEnspExportIds() {
  const idMap = ioEnsp.buildExportIdMap(state.nodes);
  state.nodes.forEach((node) => { node.enspId = idMap.get(node.id); });
  return idMap;
}

async function importProject(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const loadGuard = appStore.createLoadGuard();
  try {
    if (file.name.toLowerCase().endsWith(".zip")) {
      await importEnspZip(file, loadGuard);
      return;
    }
    const text = await readFileTextSmart(file);
    if (!appStore.isLoadGuardValid(loadGuard)) return;
    const imported = parseImportedTopology(text, file.name);
    if (imported.mode === "native") {
      const candidate = prepareProjectCandidate(imported.data);
      const switched = await requestProjectSwitch((effectiveGuard) => commitProjectCandidate(candidate, { loadGuard: effectiveGuard }), {
        actionLabel: `导入「${file.name}」`,
        loadGuard
      });
      if (!switched) return;
    } else if (imported.mode === "config-bundle") {
      // 普通合并可撤销；若读文件期间产生了尚未进入历史的草稿，则先确认再基于最新内容合并。
      if (lifecycleManager.hasUnappliedConfigDraft()) {
        await requestProjectSwitch(guard => applyConfigBundle(imported, { loadGuard: guard }), {
          loadGuard, actionLabel: `合并配置记录「${file.name}」`
        });
      } else applyConfigBundle(imported, { loadGuard });
      return; // 合并函数只在实际提交时记录一次事件。
    } else {
      const { candidate, warnings } = buildImportedTopologyCandidate(imported, file.name, { running: state.running });
      const switched = await requestProjectSwitch((effectiveGuard) => {
        const ok = commitProjectCandidate(candidate, { keepRunning: state.running, loadGuard: effectiveGuard });
        if (ok) {
          if (warnings?.length) {
            warnings.forEach((w) => log("warn", "IMPORT", w));
            toast(`已导入拓扑：${state.nodes.length} 台设备，${state.links.length} 条链路（提示：${warnings.join("；")}）`);
          } else {
            toast(`已导入拓扑：${state.nodes.length} 台设备，${state.links.length} 条链路。`);
          }
        }
        return ok;
      }, { actionLabel: `导入「${file.name}」`, loadGuard });
      if (!switched) return;
    }
    log("ok", "IMPORT", `导入 ${file.name}`);
  } catch (error) {
    toast(`导入失败：${error?.message || "文件结构无法识别。"}`);
  }
}

async function importEnspZip(file, loadGuard = appStore.createLoadGuard()) {
  const entries = await readZipEntries(file);
  if (!appStore.isLoadGuardValid(loadGuard)) return;
  const topoEntry = entries.find((entry) => entry.name.toLowerCase().endsWith(".topo"));
  if (!topoEntry) {
    throw new Error(`${file.name}: 压缩包中没有找到 .topo 文件`);
  }
  const imported = parseImportedTopology(decodeSmartText(topoEntry.data), topoEntry.name);
  const { candidate, idMap } = buildImportedTopologyCandidate(imported, topoEntry.name, { running: state.running });
  const configCounts = await applyEnspZipConfigsToCandidate(entries, idMap, candidate);
  if (!appStore.isLoadGuardValid(loadGuard)) return;
  const switched = await requestProjectSwitch((effectiveGuard) => commitProjectCandidate(candidate, { keepRunning: state.running, loadGuard: effectiveGuard }), {
    actionLabel: `导入 ZIP 工程「${file.name}」`,
    loadGuard
  });
  if (!switched) return;
  log("ok", "IMPORT", `eNSP ZIP 工程已导入：${file.name}`);
  toast(`ZIP 工程导入完成：${state.nodes.length} 台设备，${state.links.length} 条链路，${configCounts.pc} 份终端配置，${configCounts.vrp} 份 VRP 配置。`);
}

async function applyEnspZipConfigs(entries, idMap) {
  return ioEnsp.applyEnspZipConfigsToCandidate(entries, idMap, state);
}

async function importEnspFolder(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  if (!files.length) return;
  const loadGuard = appStore.createLoadGuard();
  try {
    const topoFile = files.find((file) => file.name.toLowerCase().endsWith(".topo"));
    if (!topoFile) {
      toast("没有找到 .topo 文件。请选择 eNSP 工程根目录。");
      return;
    }
    const topoText = await readFileTextSmart(topoFile);
    if (!appStore.isLoadGuardValid(loadGuard)) return;
    const imported = parseImportedTopology(topoText, topoFile.name);
    const { candidate, idMap } = buildImportedTopologyCandidate(imported, topoFile.name, { running: state.running });
    const configCounts = await applyEnspDeviceConfigsToCandidate(files, idMap, candidate);
    if (!appStore.isLoadGuardValid(loadGuard)) return;
    const switched = await requestProjectSwitch((effectiveGuard) => commitProjectCandidate(candidate, { keepRunning: state.running, loadGuard: effectiveGuard }), {
      actionLabel: `导入 eNSP 工程「${topoFile.name}」`,
      loadGuard
    });
    if (!switched) return;
    log("ok", "IMPORT", `eNSP 工程已导入：${topoFile.name}`);
    toast(`eNSP 工程导入完成：${state.nodes.length} 台设备，${state.links.length} 条链路，${configCounts.pc} 份终端配置，${configCounts.vrp} 份 VRP 配置。`);
  } catch (error) {
    console.error(error);
    toast(`eNSP 工程导入失败：${error?.message || "请检查文件夹结构。"}`);
  }
}

async function applyEnspDeviceConfigs(files, idMap) {
  return ioEnsp.applyEnspDeviceConfigsToCandidate(files, idMap, state);
}

function applyConfigBundle(imported, options = {}) {
  const loadGuard = options.loadGuard ?? options.loadToken;
  if (!appStore.isLoadGuardValid(loadGuard)) return false;
  const candidate = ioConfigBundle.mergeConfigBundleIntoCandidate(serialize(), imported, {
    createDeviceObject,
    updateEndpointNotes,
    running: state.running
  });
  const validated = prepareProjectCandidate(candidate);
  // 配置相同的合并不能执行项目替换，否则会换掉对象、关闭窗口、清空选区及 ACL 运行计数。
  const next = EnspLab.Snapshot.createEditSnapshot({ ...validated, meta: validated.project });
  if (JSON.stringify(next) === lifecycleManager.editProbe()) {
    toast("导入内容与当前配置相同，未修改实验。");
    return true;
  }
  const committed = commitProjectCandidate(validated, {
    keepRunning: state.running,
    preserveHistory: true,
    loadGuard
  });
  if (!committed) return false;
  log("ok", "IMPORT", `导入 VRP 配置记录：${imported.configs.length} 台设备，终端 ${imported.endpoints?.length || 0} 台`);
  toast(`已导入配置记录：${imported.configs.length} 台网络设备，${imported.endpoints?.length || 0} 台终端。`);
  return true;
}

function applyEndpointConfigBundle(endpoints, offset = 0, dnsRecords = []) {
  ioConfigBundle.applyEndpointConfigBundleToCandidate(state, endpoints, offset, dnsRecords, {
    createDeviceObject,
    updateEndpointNotes,
    running: state.running
  });
}

function buildImportedTopologyCandidate(imported, fileName, options = {}) {
  return ioTopology.buildImportedTopologyCandidate(imported, fileName, {
    stage: state.stage,
    running: options.running ?? state.running,
    createDeviceObject
  });
}

function applyImportedTopology(imported, fileName, options = {}) {
  const { candidate, idMap, warnings } = buildImportedTopologyCandidate(imported, fileName, { running: state.running });
  const ok = commitProjectCandidate(candidate, {
    keepRunning: state.running,
    loadGuard: options.loadGuard ?? options.loadToken
  });
  if (ok) {
    if (warnings?.length) {
      warnings.forEach((w) => log("warn", "IMPORT", w));
      toast(`已导入拓扑：${state.nodes.length} 台设备，${state.links.length} 条链路（提示：${warnings.join("；")}）`);
    } else {
      toast(`已导入拓扑：${state.nodes.length} 台设备，${state.links.length} 条链路。`);
    }
  }
  return idMap;
}

function serialize() {
  return EnspLab.Snapshot.createPersistenceSnapshot(appStore.domains.project, appStore.domains.runtime);
}

function restoreItemIds(items, prefix, savedCounter, idMap = null) {
  return EnspLab.Snapshot.restoreItemIds(items, prefix, savedCounter, idMap);
}

function prepareProjectCandidate(data) {
  return EnspLab.Snapshot.prepareProjectCandidate(data, migrateSavedNode);
}

function commitProjectCandidate(candidate, options = {}) {
  if (!workspaceService.commitProjectCandidate(candidate, options)) return false;
  rebuildLinkIndex();
  if (options.intent !== "history-restore") {
    if (options.preserveHistory) lifecycleManager.clearConfigDrafts();
    resetDeviceSession();
  } else {
    cancelTopologyPreviews();
    lifecycleManager.reconcileHiddenDrafts();
    if (state.cliNodeId && !getNode(state.cliNodeId)) resetCliView();
  }
  if (selectedItemCount() === 1) normalizeMultiSelection();
  syncSimulationStateFromDevices();
  renderCorruptBackupBanner();
  updateProjectTitle();
  renderAll();
  return true;
}

function hydrate(data, options = {}) {
  const candidate = prepareProjectCandidate(data);
  return commitProjectCandidate(candidate, options);
}

function serializeLink(link) {
  return EnspLab.Snapshot.serializeLink(link);
}

// 端点跟随节点 ID 映射；链路自身的 ID 统一由 restoreItemIds 校验、去重。
function sanitizeLink(link, idMap) {
  return EnspLab.Snapshot.sanitizeLink(link, idMap);
}

function copyConfig() {
  const text = $("configEditor").value;
  navigator.clipboard?.writeText(text).then(() => toast("配置已复制。")).catch(() => {
    $("configEditor").select();
    document.execCommand("copy");
    toast("配置已复制。");
  });
}

function downloadConfig() {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  const blob = new Blob([$("configEditor").value], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${node?.name || "topology"}-config.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function toggleProtocol(node, protocol) {
  if (!(protocol in node.protocols)) node.protocols[protocol] = false;
  node.protocols[protocol] = !node.protocols[protocol];
  log("info", "PROTO", `${node.name} ${protocol} ${node.protocols[protocol] ? "enabled" : "disabled"}`);
  commitProjectEdit({ network: true });
}

function enabledProtocols() {
  const set = new Set();
  state.nodes.forEach((n) => Object.entries(n.protocols || {}).forEach(([p, v]) => v && set.add(p)));
  return [...set];
}

function freePort(node) {
  return EnspLab.Graph.freePort(node, linksAt(node.id));
}

function linkEffectiveStatus(link) {
  return EnspLab.Graph.linkEffectiveStatus(link, getNode);
}

function findInterface(node, name) {
  return EnspLab.Graph.findInterface(node, name);
}

function learnDeliveredFrames(path, segments) {
  return l2Engine.learnDeliveredFrames(currentComputeSnapshot(), path, segments);
}

function learnedRows(node, type) {
  return l2Engine.learnedRows(currentComputeSnapshot(), node, type);
}

function macTable(node) {
  return l2Engine.macTable(currentComputeSnapshot(), node);
}

function arpTable(node) {
  return l2Engine.arpTable(currentComputeSnapshot(), node);
}

function neighborNodes(id) {
  return linksOf(id, linkUsableForTraffic).map((l) => getNode(l.a === id ? l.b : l.a)).filter(Boolean);
}

function ensureInterface(node, name) {
  return EnspLab.Graph.ensureInterface(node, name);
}

function removeItems(items, message) {
  for (const id of lifecycleManager.draftDeviceIds()) {
    if (items.nodes?.has(id)) {
      toast(`请先应用或放弃 ${getNode(id)?.name || id} 的配置草稿。`);
      return false;
    }
  }
  const result = EnspLab.Topology.removeItems(appStore.domains.project, items);
  if (!result) return false;
  if (result.removed.length) closeNodeWindows(result.removed.map(node => node.id));
  for (const node of result.removed) {
    learnedTables.delete(node);
    if (state.cliNodeId === node.id) resetCliView();
    if (state.pendingLink === node.id) state.pendingLink = null;
    if (state.pendingPing === node.id) state.pendingPing = null;
    if (state.contextPingSource === node.id) state.contextPingSource = null;
  }
  state.multiSelected = state.multiSelected.filter(id => !items.nodes?.has(id));
  state.multiAnnotations = state.multiAnnotations.filter(id => !items.annotations?.has(id));
  normalizeMultiSelection();
  if (result.removed.length) syncSimulationStateFromDevices();
  log("warn", "DELETE", message);
  return commitProjectEdit({ network: result.network });
}

function deleteNode(id) {
  return removeItems({ nodes: new Set([id]) }, `删除设备 ${getNode(id)?.name || id}`);
}

function deleteLink(id) {
  return removeItems({ links: new Set([id]) }, `删除链路 ${id}`);
}

function deleteAnnotation(id) {
  return removeItems({ annotations: new Set([id]) }, `删除文本标注 ${id}`);
}

function log(level, source, message) {
  state.events.unshift({ time: new Date().toLocaleTimeString(), level, source, message });
  state.events = state.events.slice(0, 240);
  renderEvents();
}

function toast(message) {
  const old = document.querySelector(".toast");
  old?.remove();
  const element = document.createElement("div");
  element.className = "toast";
  element.textContent = message;
  document.body.appendChild(element);
  setTimeout(() => element.remove(), 2400);
}

function getNode(id) {
  return state.nodes.find((n) => n.id === id);
}

function getLink(id) {
  return state.links.find((l) => l.id === id);
}

function getAnnotation(id) {
  return state.annotations.find((note) => note.id === id);
}

function isSelected(kind, id) {
  return state.selected?.kind === kind && state.selected?.id === id;
}

init();
