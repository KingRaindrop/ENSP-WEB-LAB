const catalog = [
  { type: "router", model: "AR2220", title: "路由器", glyph: "AR", color: "#2463ad", cpu: 12, mem: 18, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "Serial0/0/0"], protocols: ["OSPF", "RIP", "Static", "NAT", "VRRP"] },
  { type: "switch", model: "S5700", title: "二层交换机", glyph: "SW", color: "#167c51", cpu: 8, mem: 12, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "GE0/0/5", "GE0/0/6"], protocols: ["VLAN", "STP", "MSTP", "LACP"] },
  { type: "l3switch", model: "S7700", title: "三层交换机", glyph: "L3", color: "#158f80", cpu: 14, mem: 20, ports: ["GE1/0/1", "GE1/0/2", "GE1/0/3", "GE1/0/4", "Vlanif10", "Vlanif20"], protocols: ["VLAN", "STP", "OSPF", "VRRP", "ACL"] },
  { type: "firewall", model: "USG6000V", title: "防火墙", glyph: "FW", color: "#b91c1c", cpu: 18, mem: 26, ports: ["GE0/0/0", "GE1/0/0", "GE1/0/1", "GE1/0/2"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy"] },
  { type: "ac", model: "AC6605", title: "无线控制器", glyph: "AC", color: "#6b4fb3", cpu: 11, mem: 17, ports: ["GE0/0/1", "GE0/0/2", "Wlan-Bss1", "Wlan-Bss2"], protocols: ["CAPWAP", "WLAN", "VLAN", "AAA"] },
  { type: "ap", model: "AP6050DN", title: "无线 AP", glyph: "AP", color: "#7c3aed", cpu: 6, mem: 9, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2"] },
  { type: "pc", model: "PC", title: "终端 PC", glyph: "PC", color: "#475569", cpu: 3, mem: 5, ports: ["Ethernet0/0/1"], protocols: ["ICMP", "DHCP", "DNS"] },
  { type: "client", model: "Client", title: "客户端", glyph: "CT", color: "#334155", cpu: 3, mem: 5, ports: ["Ethernet0/0/1"], protocols: ["ICMP", "DHCP", "DNS", "HTTP Client"] },
  { type: "server", model: "Server", title: "服务器", glyph: "SV", color: "#a16207", cpu: 9, mem: 16, ports: ["Ethernet0/0/1", "Ethernet0/0/2"], protocols: ["HTTP", "DNS", "DHCP", "FTP"] },
  { type: "cloud", model: "Cloud", title: "云/公网", glyph: "CL", color: "#0f766e", cpu: 5, mem: 8, ports: ["GE0/0/0", "GE0/0/1", "WAN0"], protocols: ["WAN", "NAT", "GRE"] },
  { type: "hub", model: "Hub", title: "集线器", glyph: "HB", color: "#64748b", cpu: 2, mem: 4, ports: ["E0/1", "E0/2", "E0/3", "E0/4"], protocols: ["Ethernet"] },
  { type: "router", model: "AR1220", title: "接入路由器", glyph: "AR", color: "#2463ad", cpu: 10, mem: 15, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2"], protocols: ["OSPF", "RIP", "Static", "NAT"] },
  { type: "router", model: "AR2240", title: "企业路由器", glyph: "AR", color: "#1d4ed8", cpu: 15, mem: 22, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "GE0/0/3", "Serial0/0/0"], protocols: ["OSPF", "BGP", "Static", "NAT", "VRRP"] },
  { type: "router", model: "AR3260", title: "高性能路由器", glyph: "AR", color: "#1e40af", cpu: 18, mem: 28, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "Serial0/0/0"], protocols: ["OSPF", "ISIS", "BGP", "MPLS", "VRRP"] },
  { type: "router", model: "NE40E", title: "运营商路由器", glyph: "NE", color: "#1f4f99", cpu: 20, mem: 30, ports: ["GE0/0/0", "GE0/0/1", "10GE0/0/0", "10GE0/0/1"], protocols: ["OSPF", "ISIS", "BGP", "MPLS", "LDP"] },
  { type: "switch", model: "S3700", title: "接入交换机", glyph: "SW", color: "#167c51", cpu: 6, mem: 10, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4"], protocols: ["VLAN", "STP", "MSTP"] },
  { type: "switch", model: "S5720", title: "千兆交换机", glyph: "SW", color: "#15803d", cpu: 9, mem: 13, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "GE0/0/5", "GE0/0/6", "10GE0/0/1"], protocols: ["VLAN", "STP", "MSTP", "LACP"] },
  { type: "switch", model: "S6720", title: "万兆交换机", glyph: "10G", color: "#047857", cpu: 12, mem: 18, ports: ["10GE0/0/1", "10GE0/0/2", "10GE0/0/3", "10GE0/0/4", "GE0/0/1"], protocols: ["VLAN", "STP", "MSTP", "LACP", "Stack"] },
  { type: "l3switch", model: "CE6800", title: "数据中心交换机", glyph: "CE", color: "#0f766e", cpu: 18, mem: 26, ports: ["10GE1/0/1", "10GE1/0/2", "10GE1/0/3", "40GE1/0/1", "Vlanif10"], protocols: ["VLAN", "STP", "OSPF", "BGP", "EVPN"] },
  { type: "firewall", model: "USG5500", title: "企业防火墙", glyph: "FW", color: "#991b1b", cpu: 14, mem: 22, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy"] },
  { type: "firewall", model: "USG6600", title: "下一代防火墙", glyph: "FW", color: "#7f1d1d", cpu: 20, mem: 32, ports: ["GE0/0/0", "GE1/0/0", "GE1/0/1", "GE1/0/2", "10GE1/0/0"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy", "UTM"] },
  { type: "ac", model: "AC6005", title: "小型无线控制器", glyph: "AC", color: "#6d28d9", cpu: 9, mem: 14, ports: ["GE0/0/1", "GE0/0/2", "Wlan-Bss1"], protocols: ["CAPWAP", "WLAN", "VLAN", "AAA"] },
  { type: "ap", model: "AP4050DN", title: "室内 AP", glyph: "AP", color: "#7c3aed", cpu: 5, mem: 8, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2"] },
  { type: "ap", model: "AP5030DN", title: "双频 AP", glyph: "AP", color: "#8b5cf6", cpu: 6, mem: 9, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2", "Roaming"] },
  { type: "cloud", model: "FrameRelay", title: "帧中继云", glyph: "FR", color: "#0f766e", cpu: 4, mem: 6, ports: ["Serial0", "Serial1", "Serial2"], protocols: ["WAN", "Frame-Relay"] },
  { type: "cloud", model: "ATM", title: "ATM 云", glyph: "ATM", color: "#115e59", cpu: 4, mem: 6, ports: ["ATM0", "ATM1", "ATM2"], protocols: ["WAN", "ATM"] },
  { type: "cloud", model: "Internet", title: "Internet 云", glyph: "NET", color: "#0e7490", cpu: 4, mem: 6, ports: ["GE0/0/0", "GE0/0/1", "WAN0"], protocols: ["WAN", "NAT", "DNS"] },
  { type: "pc", model: "Laptop", title: "无线/有线终端", glyph: "NB", color: "#475569", cpu: 3, mem: 5, ports: ["Ethernet0/0/1", "WLAN0"], protocols: ["ICMP", "DHCP", "DNS", "WLAN"] },
  { type: "pc", model: "STA", title: "无线 STA", glyph: "STA", color: "#52525b", cpu: 3, mem: 5, ports: ["WLAN0"], protocols: ["ICMP", "DHCP", "WLAN"] },
  { type: "server", model: "DHCP Server", title: "DHCP 服务器", glyph: "DH", color: "#a16207", cpu: 8, mem: 15, ports: ["Ethernet0/0/1"], protocols: ["DHCP", "DNS"] },
  { type: "server", model: "HTTP Server", title: "Web 服务器", glyph: "WEB", color: "#92400e", cpu: 9, mem: 16, ports: ["Ethernet0/0/1"], protocols: ["HTTP", "DNS", "FTP"] }
];

const labs = [
  { id: "devices", title: "搭建基础拓扑", desc: "放置不少于 4 台设备。", done: () => state.nodes.length >= 4 },
  { id: "links", title: "完成物理连接", desc: "建立不少于 3 条可用链路。", done: () => state.links.filter((l) => linkEffectiveStatus(l) === "up").length >= 3 },
  { id: "ip", title: "配置接口地址", desc: "至少 2 个接口拥有 IPv4 地址。", done: () => state.nodes.flatMap((n) => n.interfaces).filter((i) => i.ip).length >= 2 },
  { id: "run", title: "启动设备", desc: "全部设备处于运行状态。", done: () => state.nodes.length > 0 && state.nodes.every((n) => n.running) },
  { id: "protocol", title: "启用协议", desc: "启用 VLAN、OSPF、NAT、WLAN 等任意 2 类功能。", done: () => enabledProtocols().length >= 2 },
  { id: "ping", title: "业务验证", desc: "完成一次成功的 Ping 探测。", done: () => state.packets.some((p) => p.result === "Success") }
];

const labTemplates = [
  { id: "lab-ospf", title: "OSPF 实验", desc: "三路由 OSPF 区域 0，双终端互通验证。" },
  { id: "lab-acl", title: "ACL 实验", desc: "内网访问服务器，预置 ACL 规则与验证目标。" },
  { id: "lab-trunk-stick", title: "Trunk 口和单臂路由", desc: "VLAN10/20、交换机 Trunk、路由器子接口。" },
  { id: "lab-static", title: "静态路由实验", desc: "两端 LAN 通过双路由静态路由互通。" }
];

const $ = (id) => document.getElementById(id);
const deviceCategories = [
  { id: "router", label: "路由器", types: ["router"] },
  { id: "switch", label: "交换机", types: ["switch", "l3switch"] },
  { id: "security", label: "安全", types: ["firewall"] },
  { id: "wlan", label: "WLAN", types: ["ac", "ap"] },
  { id: "endpoint", label: "终端", types: ["pc", "client", "server"] },
  { id: "other", label: "云与其他", types: ["cloud", "hub"] }
];
const STORAGE_KEY = "ensp-web-lab-autosave-v2";
const LEGACY_STORAGE_KEY = "ensp-web-lab";
const PROJECTS_KEY = "ensp-web-lab-projects-v2";
const UI_STATE_KEY = "ensp-web-lab-ui-v1";
const SERVER_FOLDER_MAX_FILES = 180;
const SERVER_FILE_PREVIEW_LIMIT = 64 * 1024;
const SERVER_FOLDER_CONTENT_BUDGET = 768 * 1024;
// 节点 ID 会拼进元素 id 与 CSS 选择器（#pcIp-${id}），只允许选择器安全字符
const SAFE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_SAVED_PROJECTS = 24;
const state = {
  project: {
    id: "enterprise-campus",
    name: "EnterpriseCampus.lab",
    createdAt: new Date().toISOString(),
    updatedAt: ""
  },
  nodes: [],
  deviceCategory: "router",
  links: [],
  annotations: [],
  packets: [],
  events: [],
  stage: { width: 1800, height: 1100 },
  selected: null,
  multiSelected: [],
  multiAnnotations: [],
  clipboard: null,
  history: [],
  redoHistory: [],
  historyRestoring: false,
  lastHistoryJson: "",
  pendingOpenWindows: [],
  tool: "select",
  pendingLink: null,
  pendingPing: null,
  zoom: 1,
  running: false,
  seconds: 0,
  counters: { node: 1, link: 1, packet: 1, text: 1 },
  cliMode: "user",
  cliInterface: null,
  cliVlan: null,
  cliOspf: null,
  cliArea: null,
  cliAcl: null,
  cliPool: null,
  cliUserInterface: null,
  cliRip: null,
  cliHistory: [],
  cliIndex: 0,
  contextPingSource: null
};

let drag = null;
let lasso = null;
let windowDrag = null;
let stagePan = null;
let annotationDrag = null;
let consoleResize = null;
let ticker = null;
let persistTimer = null;
let lastAutosaveProbe = "";
let uiStateTimer = null;
let suppressStageClick = false;
let suppressNodeClick = false;
let suppressAnnotationClick = false;
let flashingLinks = new Set();
// 学习表只属于当前运行中的设备，不写入拓扑、撤销记录或配置文件。
const learnedTables = new WeakMap();

// 链路邻接索引：链路的端点(a/b)成员关系只在 push / 数组重建时变化，
// 因此用 (数组引用 + 长度) 作为新鲜度签名即可自动失效，无需在每个变更点手动维护。
let _adjacency = null;
let _adjRef = null;
let _adjLen = -1;

function getAdjacency() {
  if (_adjacency && _adjRef === state.links && _adjLen === state.links.length) return _adjacency;
  const map = new Map();
  state.links.forEach((link) => {
    if (!map.has(link.a)) map.set(link.a, []);
    if (!map.has(link.b)) map.set(link.b, []);
    map.get(link.a).push(link);
    map.get(link.b).push(link);
  });
  _adjacency = map;
  _adjRef = state.links;
  _adjLen = state.links.length;
  return map;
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
  _adjacency = null;
  _adjRef = null;
  _adjLen = -1;
}

function init() {
  bindToolbar();
  loadUiState();
  renderDeviceCategories();
  renderPalette();
  renderLabs();
  loadSaved() || loadTemplate("campus");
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
  $("resetBtn").addEventListener("click", () => loadTemplate("campus"));
  $("saveBtn").addEventListener("click", saveProject);
  $("exportBtn").addEventListener("click", exportProject);
  $("exportEnsPBtn")?.addEventListener("click", exportEnsPFolder);
  $("importBtn")?.addEventListener("click", () => $("importFile").click());
  $("importFile")?.addEventListener("change", importProject);
  $("importFolderBtn").addEventListener("click", showImportMenu);
  $("importFolder").addEventListener("change", importEnsPFolder);
  $("toggleLeftPanel").addEventListener("click", () => togglePanel("left"));
  $("toggleRightPanel").addEventListener("click", () => togglePanel("right"));
  $("deviceSearch").addEventListener("input", renderPalette);
  $("zoomIn").addEventListener("click", () => zoomAtViewportCenter(state.zoom + 0.1));
  $("zoomOut").addEventListener("click", () => zoomAtViewportCenter(state.zoom - 0.1));
  $("fitBtn").addEventListener("click", fitStage);
  $("cliForm").addEventListener("submit", submitCli);
  $("applyConfig").addEventListener("click", applyConfig);
  $("copyConfig").addEventListener("click", copyConfig);
  $("downloadConfig").addEventListener("click", downloadConfig);
  $("stage").addEventListener("click", clearSelection);
  $("stage").addEventListener("mousedown", startLasso);
  $("stageViewport").addEventListener("mousedown", startStagePan);
  $("stageViewport").addEventListener("wheel", zoomWithWheel, { passive: false });
  $("stageViewport").addEventListener("scroll", scheduleUiStateSave, { passive: true });
  document.querySelector(".bottom-console").addEventListener("mousedown", startBottomPanelResize);
  $("toggleBottomPanel").addEventListener("click", toggleBottomPanel);
  $("stageViewport").addEventListener("dragover", (event) => event.preventDefault());
  $("stageViewport").addEventListener("drop", dropDevice);
  $("cliInput").addEventListener("keydown", cliKeydown);
  attachCommandAutocomplete($("cliInput"), () => state.cliMode);
  document.addEventListener("click", hideContextMenu);
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => setTab(tab.dataset.tab)));
  document.querySelectorAll("[data-template]").forEach((btn) => btn.addEventListener("click", () => loadTemplate(btn.dataset.template)));
  document.addEventListener("mousemove", onDragMove);
  document.addEventListener("mousemove", onLassoMove);
  document.addEventListener("mousemove", onWindowDrag);
  document.addEventListener("mousemove", onStagePan);
  document.addEventListener("mousemove", onAnnotationDrag);
  document.addEventListener("mousemove", onBottomPanelResize);
  document.addEventListener("mouseup", stopDrag);
  document.addEventListener("mouseup", stopLasso);
  document.addEventListener("mouseup", stopWindowDrag);
  document.addEventListener("mouseup", stopStagePan);
  document.addEventListener("mouseup", stopAnnotationDrag);
  document.addEventListener("mouseup", stopBottomPanelResize);
  document.addEventListener("keydown", handleGlobalHotkeys);
  window.addEventListener("resize", renderAll);
}

function autocompleteMode(mode) {
  if (mode === "ospf-area") return "ospfArea";
  if (mode === "ip-pool") return "pool";
  return mode || "user";
}

function attachCommandAutocomplete(input, modeGetter) {
  if (!input || !window.CommandAutocomplete?.attachAutocomplete) return;
  input.dataset.autocompleteAttached = "true";
  window.CommandAutocomplete.attachAutocomplete(input, () => autocompleteMode(modeGetter?.()));
}

function renderPalette() {
  const q = $("deviceSearch").value.trim().toLowerCase();
  const category = deviceCategories.find((item) => item.id === state.deviceCategory) || deviceCategories[0];
  $("devicePalette").innerHTML = "";
  catalog
    .filter((d) => category.types.includes(d.type))
    .filter((d) => [d.model, d.title, d.type, d.protocols.join(" ")].join(" ").toLowerCase().includes(q))
    .forEach((d) => {
      const btn = document.createElement("button");
      btn.className = "palette-item";
      btn.draggable = true;
      btn.innerHTML = `<span class="icon" style="background:${d.color}">${d.glyph}</span><span><strong>${d.model}</strong><span>${d.title} · ${d.protocols.slice(0, 3).join("/")}</span></span><small>${d.ports.length}口</small>`;
      btn.addEventListener("click", () => addDevice(d.type, null, { model: d.model }));
      btn.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/ensp-device", d.type));
      btn.addEventListener("dragstart", (event) => event.dataTransfer.setData("text/ensp-model", d.model));
      $("devicePalette").appendChild(btn);
    });
}

function renderDeviceCategories() {
  $("deviceCategories").innerHTML = deviceCategories.map((category) => `<button data-category="${category.id}" class="${category.id === state.deviceCategory ? "active" : ""}">${category.label}</button>`).join("");
  document.querySelectorAll("[data-category]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.deviceCategory = btn.dataset.category;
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

function renderAll() {
  renderLinks();
  renderDevices();
  renderAnnotations();
  renderInspector();
  renderConfig();
  renderPackets();
  renderEvents();
  renderLabs();
  renderProtocols();
  renderIpAddressList();
  syncOpenWindows();
  updateMeters();
  recordHistory();
  scheduleAutosave();
}

function renderDevices() {
  const layer = $("deviceLayer");
  layer.innerHTML = "";
  state.nodes.forEach((node) => {
    const info = deviceInfo(node.type);
    const el = document.createElement("div");
    el.className = `device ${isSelected("node", node.id) || state.multiSelected.includes(node.id) ? "selected" : ""}`;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.dataset.id = node.id;
    el.innerHTML = `
      <div class="device-body" style="background:${info.color}">
        <span class="status-dot ${node.running ? "running" : ""}"></span>
        <span class="port-dot top"></span><span class="port-dot right"></span><span class="port-dot bottom"></span><span class="port-dot left"></span>
        <span class="glyph">${info.glyph}</span>
        <strong title="${escapeHtml(node.name)}">${escapeHtml(node.name)}</strong>
      </div>`;
    el.addEventListener("mousedown", (event) => startDrag(event, node.id));
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      handleNodeClick(node.id, event);
    });
    el.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      if (["pc", "client", "server"].includes(node.type)) openEndpointWindow(node.id);
      else openNetworkDeviceWindow(node.id);
    });
    el.addEventListener("contextmenu", (event) => showContextMenu(event, "node", node.id));
    layer.appendChild(el);
  });
}

function renderAnnotations() {
  const layer = $("annotationLayer");
  if (!layer) return;
  layer.innerHTML = "";
  state.annotations.forEach((note) => {
    const el = document.createElement("div");
    el.className = `annotation ${isSelected("annotation", note.id) || state.multiAnnotations.includes(note.id) ? "selected" : ""}`;
    el.style.left = `${note.x}px`;
    el.style.top = `${note.y}px`;
    el.dataset.id = note.id;
    el.textContent = note.text;
    el.title = "双击修改文本";
    el.addEventListener("mousedown", (event) => startAnnotationDrag(event, note.id));
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      handleAnnotationClick(note.id, event);
    });
    el.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      editAnnotation(note.id);
    });
    layer.appendChild(el);
  });
}

function clearSelection(event = null) {
  if (suppressStageClick) {
    suppressStageClick = false;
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
  renderAll();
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

function normalizeStageSize(size = {}) {
  return {
    width: clamp(Number(size.width) || 1800, 900, 5000),
    height: clamp(Number(size.height) || 1100, 600, 3200)
  };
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
    if (selected) {
      const start = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      const end = document.createElementNS("http://www.w3.org/2000/svg", "circle");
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
  });
}

function handleNodeClick(id, event = null) {
  if (suppressNodeClick) {
    suppressNodeClick = false;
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
    renderAll();
    return;
  }
  if (state.tool === "delete") return deleteNode(id);
  if (state.tool === "link") {
    if (!state.pendingLink) {
      state.pendingLink = id;
      state.selected = { kind: "node", id };
      toast(`已选择 ${node.name}，请选择另一台设备。`);
    } else if (state.pendingLink !== id) {
      openLinkDialog(state.pendingLink, id);
      state.pendingLink = null;
    }
  } else if (state.tool === "ping") {
    if (!state.pendingPing) {
      state.pendingPing = id;
      state.selected = { kind: "node", id };
      toast(`Ping 源为 ${node.name}，请选择目的设备。`);
    } else if (state.pendingPing !== id) {
      runPing(state.pendingPing, id);
      state.pendingPing = null;
    }
  } else {
    state.selected = { kind: "node", id };
    state.multiSelected = [];
    state.multiAnnotations = [];
  }
  renderAll();
}

function handleLinkClick(id) {
  if (state.tool === "delete") return deleteLink(id);
  state.selected = { kind: "link", id };
  state.multiSelected = [];
  state.multiAnnotations = [];
  state.pendingLink = null;
  state.pendingPing = null;
  renderAll();
}

function handleAnnotationClick(id, event = null) {
  if (suppressAnnotationClick) {
    suppressAnnotationClick = false;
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
    renderAll();
    return;
  }
  if (state.tool === "delete") return deleteAnnotation(id);
  state.selected = { kind: "annotation", id };
  state.multiSelected = [];
  state.multiAnnotations = [];
  state.pendingLink = null;
  state.pendingPing = null;
  renderAll();
}

function addAnnotationAt(point) {
  const note = {
    id: `t${state.counters.text++}`,
    text: "文本标注",
    x: clamp(point.x, 16, maxNodeX()),
    y: clamp(point.y, 16, maxNodeY())
  };
  state.annotations.push(note);
  state.selected = { kind: "annotation", id: note.id };
  toast("已添加文本标注，可双击修改。");
  renderAll();
}

function editAnnotation(id) {
  const note = getAnnotation(id);
  if (!note) return;
  const next = prompt("修改文本标注", note.text);
  if (next === null) return;
  note.text = next.trim() || note.text;
  renderAll();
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
  const menu = document.createElement("div");
  menu.className = "context-menu";
  menu.style.left = `${event.clientX}px`;
  menu.style.top = `${event.clientY}px`;
  if (kind === "node") {
    const node = getNode(id);
    menu.innerHTML = `
      <button data-action="select">选择 <span>${escapeHtml(node.name)}</span></button>
      <button data-action="power">${node.running ? "停止" : "启动"} <span>Power</span></button>
      <button data-action="cli">打开 CLI <span>&gt;</span></button>
      <button data-action="copy">复制配置 <span>CFG</span></button>
      <button data-action="duplicate">克隆设备 <span>Clone</span></button>
      <button data-action="ping">${state.contextPingSource ? "Ping 到此处" : "设为 Ping 源"} <span>ICMP</span></button>
      <button data-action="delete" class="danger-item">删除 <span>Del</span></button>`;
  } else {
    const link = getLink(id);
    menu.innerHTML = `
      <button data-action="select">选择链路 <span>${escapeHtml(link.id)}</span></button>
      <button data-action="toggle">${link.status === "up" ? "断开" : "恢复"} <span>${escapeHtml(link.status)}</span></button>
      <button data-action="capture">抓包标记 <span>CAP</span></button>
      <button data-action="delete" class="danger-item">删除链路 <span>Del</span></button>`;
  }
  menu.addEventListener("click", (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (!action) return;
    runContextAction(kind, id, action);
    hideContextMenu();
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
  menu.addEventListener("click", (e) => {
    const kind = e.target.closest("button")?.dataset.import;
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
    if (action === "select") state.selected = { kind: "node", id };
    if (action === "power") setNodePower(node, !node.running);
    if (action === "cli") {
      if (!requireNodeRunning(node)) return;
      state.selected = { kind: "node", id };
      setTab("cli");
    }
    if (action === "copy") {
      state.selected = { kind: "node", id };
      renderConfig();
      copyConfig();
    }
    if (action === "duplicate") duplicateDevice(id);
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
    if (action === "select") state.selected = { kind: "link", id };
    if (action === "toggle") link.status = link.status === "up" ? "down" : "up";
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
  const clone = JSON.parse(JSON.stringify(node));
  clone.id = `n${state.counters.node++}`;
  clone.name = `${node.name}_copy`;
  clone.x = node.x + 120;
  clone.y = node.y + 90;
  clone.interfaces.forEach((iface) => {
    iface.ip = "";
    iface.desc = "";
  });
  state.nodes.push(clone);
  state.selected = { kind: "node", id: clone.id };
  log("info", "DEVICE", `克隆 ${node.name} 为 ${clone.name}`);
}

function startDrag(event, id) {
  if (state.tool !== "select" || event.button !== 0) return;
  const node = getNode(id);
  if (!node) return;
  const point = stagePoint(event);
  if (state.multiSelected.includes(id) && selectedItemCount() > 1) {
    drag = createSelectionDrag(point);
    renderInspector();
    return;
  }
  drag = { id, dx: point.x - node.x, dy: point.y - node.y, el: event.currentTarget, moved: false };
  state.selected = { kind: "node", id };
  state.multiSelected = [];
  state.multiAnnotations = [];
  drag.el.classList.add("selected");
  renderInspector();
  renderConfig();
}

function onDragMove(event) {
  if (!drag) return;
  const point = stagePoint(event);
  if (drag.group) {
    moveSelectionDrag(drag, point);
    drag.moved = true;
    renderLinks();
    renderInspector();
    return;
  }
  const node = getNode(drag.id);
  node.x = clamp(point.x - drag.dx, 16, maxNodeX());
  node.y = clamp(point.y - drag.dy, 16, maxNodeY());
  drag.moved = true;
  if (drag.el) {
    drag.el.style.left = `${node.x}px`;
    drag.el.style.top = `${node.y}px`;
  }
  renderLinks();
  renderInspector();
}

function stopDrag() {
  const moved = drag?.moved;
  if (drag?.group && moved) {
    suppressNodeClick = true;
  }
  drag = null;
  if (moved) renderAll();
}

function startAnnotationDrag(event, id) {
  if (state.tool !== "select" || event.button !== 0) return;
  const note = getAnnotation(id);
  if (!note) return;
  event.stopPropagation();
  const point = stagePoint(event);
  if (state.multiAnnotations.includes(id) && selectedItemCount() > 1) {
    annotationDrag = createSelectionDrag(point);
    renderInspector();
    return;
  }
  annotationDrag = {
    id,
    dx: point.x - note.x,
    dy: point.y - note.y,
    moved: false
  };
  state.selected = { kind: "annotation", id };
  state.multiSelected = [];
  state.multiAnnotations = [];
  renderInspector();
}

function onAnnotationDrag(event) {
  if (!annotationDrag) return;
  const point = stagePoint(event);
  if (annotationDrag.group) {
    moveSelectionDrag(annotationDrag, point);
    annotationDrag.moved = true;
    renderLinks();
    renderInspector();
    return;
  }
  const note = getAnnotation(annotationDrag.id);
  if (!note) return;
  note.x = clamp(point.x - annotationDrag.dx, 16, maxNodeX());
  note.y = clamp(point.y - annotationDrag.dy, 16, maxNodeY());
  annotationDrag.moved = true;
  const el = document.querySelector(`.annotation[data-id="${annotationDrag.id}"]`);
  if (el) {
    el.style.left = `${note.x}px`;
    el.style.top = `${note.y}px`;
  }
}

function stopAnnotationDrag() {
  const moved = annotationDrag?.moved;
  if (annotationDrag?.group && moved) {
    suppressAnnotationClick = true;
  }
  annotationDrag = null;
  if (moved) renderAll();
}

function createSelectionDrag(point) {
  return {
    group: true,
    startX: point.x,
    startY: point.y,
    nodes: [...state.multiSelected],
    annotations: [...state.multiAnnotations],
    nodeOriginals: Object.fromEntries(state.multiSelected.map((nodeId) => {
      const node = getNode(nodeId);
      return node ? [nodeId, { x: node.x, y: node.y }] : [nodeId, { x: 0, y: 0 }];
    })),
    annotationOriginals: Object.fromEntries(state.multiAnnotations.map((noteId) => {
      const note = getAnnotation(noteId);
      return note ? [noteId, { x: note.x, y: note.y }] : [noteId, { x: 0, y: 0 }];
    })),
    moved: false
  };
}

function moveSelectionDrag(selectionDrag, point) {
  const dx = point.x - selectionDrag.startX;
  const dy = point.y - selectionDrag.startY;
  selectionDrag.nodes.forEach((nodeId) => {
    const node = getNode(nodeId);
    const original = selectionDrag.nodeOriginals[nodeId];
    if (!node || !original) return;
    node.x = clamp(original.x + dx, 16, maxNodeX());
    node.y = clamp(original.y + dy, 16, maxNodeY());
    const el = document.querySelector(`.device[data-id="${nodeId}"]`);
    if (el) {
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
    }
  });
  selectionDrag.annotations.forEach((noteId) => {
    const note = getAnnotation(noteId);
    const original = selectionDrag.annotationOriginals[noteId];
    if (!note || !original) return;
    note.x = clamp(original.x + dx, 16, maxNodeX());
    note.y = clamp(original.y + dy, 16, maxNodeY());
    const el = document.querySelector(`.annotation[data-id="${noteId}"]`);
    if (el) {
      el.style.left = `${note.x}px`;
      el.style.top = `${note.y}px`;
    }
  });
}

function startLasso(event) {
  if (state.tool !== "select" || event.button !== 0) return;
  const classList = event.target.classList;
  if (
    event.target.closest?.(".device") ||
    event.target.closest?.(".annotation") ||
    classList?.contains("link-hit") ||
    classList?.contains("link") ||
    classList?.contains("link-label") ||
    classList?.contains("link-endpoint")
  ) return;
  event.preventDefault();
  const point = stagePoint(event);
  const rect = document.createElement("div");
  rect.className = "selection-rect";
  $("stage").appendChild(rect);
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
  const selectedIds = state.nodes
    .filter((node) => {
      const cx = node.x + 48;
      const cy = node.y + 37;
      return cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
    })
    .map((node) => node.id);
  const selectedAnnotationIds = state.annotations
    .filter((note) => annotationIntersectsBox(note, box))
    .map((note) => note.id);
  lasso = null;
  const total = selectedIds.length + selectedAnnotationIds.length;
  if (total > 1) {
    state.multiSelected = selectedIds;
    state.multiAnnotations = selectedAnnotationIds;
    state.selected = null;
  } else if (selectedIds.length === 1) {
    state.multiSelected = [];
    state.multiAnnotations = [];
    state.selected = { kind: "node", id: selectedIds[0] };
  } else if (selectedAnnotationIds.length === 1) {
    state.multiSelected = [];
    state.multiAnnotations = [];
    state.selected = { kind: "annotation", id: selectedAnnotationIds[0] };
  }
  if (total) {
    suppressStageClick = true;
    renderAll();
  }
}

function annotationIntersectsBox(note, box) {
  const el = document.querySelector(`.annotation[data-id="${note.id}"]`);
  const width = el?.offsetWidth || 80;
  const height = el?.offsetHeight || 28;
  const left = note.x;
  const right = note.x + width;
  const top = note.y;
  const bottom = note.y + height;
  return right >= box.left && left <= box.right && bottom >= box.top && top <= box.bottom;
}

function updateLassoRect() {
  const box = lassoBox();
  lasso.rect.style.left = `${box.left}px`;
  lasso.rect.style.top = `${box.top}px`;
  lasso.rect.style.width = `${box.right - box.left}px`;
  lasso.rect.style.height = `${box.bottom - box.top}px`;
}

function lassoBox() {
  return {
    left: Math.min(lasso.startX, lasso.x),
    right: Math.max(lasso.startX, lasso.x),
    top: Math.min(lasso.startY, lasso.y),
    bottom: Math.max(lasso.startY, lasso.y)
  };
}

function stagePoint(event) {
  const rect = $("stage").getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / state.zoom,
    y: (event.clientY - rect.top) / state.zoom
  };
}

function addDevice(type, pos = null, options = {}) {
  const info = deviceInfo(type, options.model);
  const view = $("stageViewport");
  const id = `n${state.counters.node++}`;
  const count = state.nodes.filter((n) => n.type === type).length + 1;
  const node = {
    id,
    type,
    model: info.model,
    name: options.name || `${info.glyph}${count}`,
    x: pos?.x ?? (view.scrollLeft + view.clientWidth / 2) / state.zoom - 48 + count * 12,
    y: pos?.y ?? (view.scrollTop + view.clientHeight / 2) / state.zoom - 37 + count * 10,
    running: options.running ?? state.running,
    interfaces: info.ports.map((name, index) => ({
      name,
      status: "up",
      ip: "",
      mask: "",
      vlan: index < 4 ? "1" : "",
      pvid: "",
      linkType: "access",
      trunkAllow: [],
      hybridUntagged: [],
      hybridTagged: [],
      macVlanEnabled: false,
      dot1q: "",
      arpBroadcast: false,
      ospf: null,
      dhcpSelect: "",
      natOutbound: [],
      desc: ""
    })),
    protocols: Object.fromEntries(info.protocols.map((p) => [p, false])),
    routes: [],
    acls: {},
    natAddressGroups: [],
    vlans: [],
    macVlans: [],
    ospf: { process: "", routerId: "", areas: [], networks: [] },
    rip: defaultRipState(),
    stp: { enabled: false, mode: "", priority: "", root: "" },
    dhcpEnabled: false,
    dhcpPools: [],
    aaaEnabled: false,
    users: [],
    userInterfaces: [],
    bpduEnabled: false,
    securityZones: type === "firewall" ? ["trust", "untrust", "dmz"] : [],
    gateway: "",
    dns: "",
    services: type === "server" ? defaultServerServices() : null,
    mac: options.systemMac || "",
    notes: "",
    config: "",
    rawConfig: ""
  };
  Object.assign(node, options);
  state.nodes.push(node);
  state.selected = { kind: "node", id };
  log("info", "DEVICE", `添加 ${node.model} ${node.name}`);
  renderAll();
  return node;
}

function addLink(aId, bId, options = {}) {
  const a = getNode(aId);
  const b = getNode(bId);
  if (!a || !b || aId === bId) return;
  if (linkBetween(aId, bId)) {
    toast("这两台设备之间已经存在链路。");
    return;
  }
  const aPort = options.aPort || freePort(a);
  const bPort = options.bPort || freePort(b);
  for (const [node, port] of [[a, aPort], [b, bPort]]) {
    if (!port || usedPorts(node.id).has(normalizeInterfaceName(port))) {
      const reason = port ? `${node.name} 的 ${port} 已被占用` : `${node.name} 没有空闲物理接口`;
      log("warn", "LINK", reason);
      toast(reason);
      return;
    }
  }
  // 外部工程可能使用设备目录中没有预列的物理口，建链时登记，转发时只读。
  findInterfaceByName(a, aPort);
  findInterfaceByName(b, bPort);
  const link = {
    id: `l${state.counters.link++}`,
    a: aId,
    b: bId,
    aPort,
    bPort,
    status: options.status || "up",
    cable: options.cable || "Auto",
    bandwidth: options.bandwidth || 1000,
    latency: options.latency || 1,
    loss: options.loss || 0
  };
  state.links.push(link);
  rebuildLinkIndex();
  state.selected = { kind: "link", id: link.id };
  log("ok", "LINK", `${a.name}:${aPort} <-> ${b.name}:${bPort}`);
  renderAll();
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
    addLink(aId, bId, {
      aPort: $("newLinkAPort").value,
      bPort: $("newLinkBPort").value,
      cable: $("newLinkCable").value,
      bandwidth: Number($("newLinkBandwidth").value) || 1000,
      latency: Number($("newLinkLatency").value) || 1,
      loss: clamp(Number($("newLinkLoss").value) || 0, 0, 100)
    });
    dialog.remove();
  });
}

function isPhysicalPort(port) {
  return !/^(vlanif|loopback|null|eth-trunk)|\.\d+$/i.test(port.name);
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
  const used = new Set();
  linksOf(nodeId).forEach((link) => {
    if (link.a === nodeId) used.add(normalizeInterfaceName(link.aPort));
    if (link.b === nodeId) used.add(normalizeInterfaceName(link.bPort));
  });
  return used;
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
    body.innerHTML = topologyInspector();
    bindTopologyInspector();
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

function openEndpointWindow(id) {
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
  const win = document.createElement("div");
  win.className = "device-window";
  win.dataset.endpointWindow = id;
  win.style.left = `${Math.min(window.innerWidth - 540, 180 + document.querySelectorAll(".device-window").length * 28)}px`;
  win.style.top = `${Math.min(window.innerHeight - 410, 120 + document.querySelectorAll(".device-window").length * 24)}px`;
  win.innerHTML = `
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
  document.body.appendChild(win);
  bindEndpointWindow(win, node);
  saveUiState();
}

function defaultServerServices() {
  return {
    http: { enabled: false, port: 80, root: "wwwroot", index: "eNSP Web Server", folderName: "", files: [] },
    ftp: { enabled: false, port: 21, user: "admin", password: "admin", root: "ftp-root", folderName: "", files: [] },
    dns: { enabled: false, records: {} }
  };
}

function ensureServerServices(node) {
  if (node.type !== "server") return null;
  const base = defaultServerServices();
  node.services = {
    http: { ...base.http, ...(node.services?.http || {}) },
    ftp: { ...base.ftp, ...(node.services?.ftp || {}) },
    dns: { ...base.dns, ...(node.services?.dns || {}) }
  };
  node.services.http.files = normalizeServerFiles(node.services.http.files);
  node.services.ftp.files = normalizeServerFiles(node.services.ftp.files);
  node.services.dns.records = node.services.dns.records || {};
  return node.services;
}

function serverServicePanel(node) {
  const services = ensureServerServices(node);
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

function openNetworkDeviceWindow(id) {
  const node = getNode(id);
  if (!node) return;
  const existing = document.querySelector(`[data-vrp-window="${id}"]`);
  if (existing) {
    existing.style.zIndex = "90";
    return;
  }
  const win = document.createElement("div");
  win.className = "device-window";
  win.dataset.vrpWindow = id;
  win.style.left = `${Math.min(window.innerWidth - 540, 220 + document.querySelectorAll(".device-window").length * 28)}px`;
  win.style.top = `${Math.min(window.innerHeight - 410, 150 + document.querySelectorAll(".device-window").length * 24)}px`;
  win.innerHTML = `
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
  document.body.appendChild(win);
  bindNetworkDeviceWindow(win, node);
  saveUiState();
  if (node.running) setTimeout(() => win.querySelector("[data-vrp-form] input")?.focus(), 0);
}

function bindNetworkDeviceWindow(win, node) {
  const session = { mode: "user", iface: null, vlan: null, ospf: null, area: null, pool: null, userInterface: null };
  const form = win.querySelector("[data-vrp-form]");
  const updateEchoPrompt = bindEchoPrompt(form, () => vrpPrompt(node, session));
  const input = form.querySelector("input");
  attachCommandAutocomplete(input, () => session.mode);
  node.vrpHistory = node.vrpHistory || [];
  let vrpHistoryIndex = node.vrpHistory.length;
  input.addEventListener("keydown", (event) => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowUp") vrpHistoryIndex = Math.max(0, vrpHistoryIndex - 1);
    if (event.key === "ArrowDown") vrpHistoryIndex = Math.min(node.vrpHistory.length, vrpHistoryIndex + 1);
    input.value = node.vrpHistory[vrpHistoryIndex] || "";
    updateEchoPrompt();
    requestAnimationFrame(() => {
      input.setSelectionRange(input.value.length, input.value.length);
      updateEchoPrompt();
    });
  });
  win.querySelector(".window-titlebar").addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) return;
    startWindowDrag(event, win);
  });
  win.querySelector("[data-close-window]").addEventListener("click", () => {
    win.remove();
    saveUiState();
  });
  win.querySelectorAll("[data-window-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.windowTab === "console" && !requireNodeRunning(node, "VRP Console")) return;
      win.querySelectorAll("[data-window-tab]").forEach((item) => item.classList.toggle("active", item === tab));
      win.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tab.dataset.windowTab));
      if (tab.dataset.windowTab === "console") setTimeout(() => win.querySelector("[data-vrp-form] input")?.focus(), 0);
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!requireNodeRunning(node, "VRP Console")) return;
    const cmd = input.value.trim();
    if (!cmd) return;
    node.vrpHistory.push(cmd);
    vrpHistoryIndex = node.vrpHistory.length;
    input.value = "";
    updateEchoPrompt();
    appendVrpConsole(win, `${vrpPrompt(node, session)} ${cmd}`);
    runVrpWindowCommand(win, node, session, cmd);
    updateEchoPrompt();
    const summary = win.querySelector('[data-window-panel="summary"] .port-list');
    if (summary) summary.innerHTML = node.interfaces.map((p, index) => portRow(p, index)).join("");
  });
}

// 只有配置视图可以按需创建逻辑口；物理口须已由设备、连线或导入工程提供。
function cliInterface(node, name) {
  const existing = findExistingInterface(node, name);
  if (existing) return existing;
  if (isEndpointNode(node) || ["hub", "cloud"].includes(node.type)) return null;
  const logical = name.match(/^(Vlanif|LoopBack|Eth-Trunk|NULL)\s*(0|[1-9]\d{0,3})$/i);
  if (logical) {
    const [prefix, min, max] = {
      vlanif: ["Vlanif", 1, 4094], loopback: ["LoopBack", 0, 1023],
      "eth-trunk": ["Eth-Trunk", 0, 1023], null: ["NULL", 0, 0]
    }[logical[1].toLowerCase()];
    const id = Number(logical[2]);
    return id >= min && id <= max ? findInterfaceByName(node, `${prefix}${id}`) : null;
  }
  const sub = name.match(/^([^.]+)\.([1-9]\d{0,3})$/);
  if (!sub || Number(sub[2]) > 4096) return null;
  const parent = findExistingInterface(node, sub[1]);
  if (!parent || (!isPhysicalPort(parent) && !/^eth-trunk/i.test(parent.name))) return null;
  return findInterfaceByName(node, `${parent.name}.${sub[2]}`);
}

function applyInterfaceCliCommand(node, view, cmd, lower) {
  if (lower.startsWith("interface ")) {
    const name = cmd.slice(10).trim();
    const iface = cliInterface(node, name);
    if (!iface) return { handled: true, error: `Error: interface ${name} not found.` };
    view.iface = iface.name;
    view.mode = "interface";
    return { handled: true };
  }
  if (view.mode === "interface" && lower.startsWith("ip address ")) {
    const [, , ip, mask, extra] = cmd.split(/\s+/);
    const iface = findExistingInterface(node, view.iface);
    if (!iface || !mask || extra || !validInterfaceAddress(ip, mask)) {
      return { handled: true, error: "Error: invalid IPv4 interface address or subnet mask." };
    }
    Object.assign(iface, { ip, mask });
    return { handled: true };
  }
  return { handled: false };
}

function applySharedCliCommand(node, view, cmd, lower) {
  for (const apply of [applyInterfaceCliCommand, applyOspfCliCommand, applyNatCliCommand, applyStaticRouteCliCommand, applyAclCliCommand, applySwitchVlanCliCommand, applyRipCliCommand]) {
    const result = apply(node, view, cmd, lower);
    if (result.handled) return result;
  }
  return { handled: false };
}

function runVrpWindowCommand(win, node, session, cmd) {
  cmd = expandCliCommand(cmd);
  const lower = cmd.toLowerCase();
  if (lower === "?" || lower === "help") {
    appendVrpConsole(win, natCommandHelp());
    appendVrpConsole(win, "display this | display vlan | display mac-vlan | display rip [route] | display ip routing-table | display acl [all|number] | display traffic-filter applied-record | reset acl counter [number] | display/dis current-configuration | system-view/sys | interface/int g0/0/0 | port link-type access|trunk|hybrid | port hybrid pvid|untagged|tagged vlan ... | mac-vlan enable | vlan <id> / mac-vlan mac-address <mac> | rip [id] / version 1|2 / network <net> | ospf [id] | acl 3000 | ip route-static <dest> <mask> <next-hop> | ping <name|ip> | tracert <name|ip> | quit/q");
    return;
  }
  if (lower === "clear") {
    win.querySelector("[data-vrp-output]").textContent = "";
    return;
  }
  if (lower === "system-view") {
    session.mode = "system";
    session.iface = null;
    appendVrpConsole(win, "Enter system view, return user view with Ctrl+Z.");
    return;
  }
  if (lower === "quit") {
    if (session.mode === "interface") {
      session.mode = "system";
      session.iface = null;
    } else if (session.mode === "vlan") {
      session.mode = "system";
      session.vlan = null;
    } else if (session.mode === "ospf-area") {
      session.mode = "ospf";
      session.area = null;
    } else if (session.mode === "ospf") {
      session.mode = "system";
      session.ospf = null;
    } else if (session.mode === "rip") {
      session.mode = "system";
      session.rip = null;
    } else if (session.mode === "acl") {
      session.mode = "system";
      session.acl = null;
    } else if (["ip-pool", "aaa", "user-interface"].includes(session.mode)) {
      session.mode = "system";
      session.pool = null;
      session.userInterface = null;
    } else {
      session.mode = "user";
    }
    return;
  }
  if (lower.startsWith("display")) {
    appendVrpConsole(win, vrpDisplayText(lower, node, session));
    return;
  }
  if (lower.startsWith("reset acl counter")) {
    resetAclCounters(node, parseAclCounterTarget(lower));
    appendVrpConsole(win, "Info: ACL counter reset.");
    renderAll();
    return;
  }
  if (lower.startsWith("ping ")) {
    const target = cmd.slice(5).trim();
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    if (!dest) appendVrpConsole(win, `Error: ${target} not found.`);
    else {
      const packet = runPing(node.id, dest.id, { destIp: targetInfo.ip });
      appendVrpConsole(win, formatVrpPing(packet, dest));
    }
    return;
  }
  if (lower.startsWith("tracert ")) {
    const target = cmd.slice(8).trim();
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    if (!dest) appendVrpConsole(win, `Error: ${target} not found.`);
    else {
      const trace = runTracert(node.id, dest.id, { destIp: targetInfo.ip });
      appendVrpConsole(win, formatVrpTracert(trace, dest, target));
    }
    return;
  }
  if (session.mode === "user") {
    appendVrpConsole(win, "Error: Please enter system-view first.");
    return;
  }
  const before = node.rawConfig && buildStructuredConfig(node);
  const sharedResult = applySharedCliCommand(node, session, cmd, lower);
  if (sharedResult.handled) {
    if (sharedResult.error) return appendVrpConsole(win, sharedResult.error);
    if (sharedResult.warning) appendVrpConsole(win, sharedResult.warning);
  } else if (applyUndoConfigCommand(node, session, cmd, lower)) {
    // undo command handled
  } else if (lower.startsWith("sysname ")) {
    node.name = cmd.slice(8).trim() || node.name;
  } else if (session.mode === "interface" && lower === "shutdown") {
    const iface = findExistingInterface(node, session.iface);
    if (!iface) return appendVrpConsole(win, `Error: interface ${session.iface} not found.`);
    iface.status = "down";
  } else if (session.mode === "interface" && lower === "undo shutdown") {
    const iface = findExistingInterface(node, session.iface);
    if (!iface) return appendVrpConsole(win, `Error: interface ${session.iface} not found.`);
    iface.status = "up";
  } else if (session.mode === "interface" && lower === "arp broadcast enable") {
    const iface = findExistingInterface(node, session.iface);
    if (!iface) return appendVrpConsole(win, `Error: interface ${session.iface} not found.`);
    iface.arpBroadcast = true;
  } else if (session.mode === "interface" && lower === "dhcp select global") {
    const iface = findExistingInterface(node, session.iface);
    if (!iface) return appendVrpConsole(win, `Error: interface ${session.iface} not found.`);
    iface.dhcpSelect = "global";
    node.dhcpEnabled = true;
  } else if (lower === "dhcp enable") {
    node.dhcpEnabled = true;
  } else if (lower.startsWith("ip pool ")) {
    session.pool = cmd.slice(8).trim();
    getDhcpPool(node, session.pool);
    session.mode = "ip-pool";
  } else if (session.mode === "ip-pool" && lower.startsWith("network ")) {
    setPoolNetwork(getDhcpPool(node, session.pool), cmd);
  } else if (session.mode === "ip-pool" && lower.startsWith("gateway-list ")) {
    getDhcpPool(node, session.pool).gateway = cmd.slice(13).trim();
  } else if (session.mode === "ip-pool" && lower.startsWith("dns-list ")) {
    getDhcpPool(node, session.pool).dns = cmd.slice(9).trim();
  } else if (lower === "aaa") {
    node.aaaEnabled = true;
    session.mode = "aaa";
  } else if (session.mode === "aaa" && lower.startsWith("local-user ")) {
    applyLocalUserCommand(node, cmd);
  } else if (lower.startsWith("user-interface ")) {
    session.userInterface = cmd.slice(15).trim();
    getUserInterface(node, session.userInterface);
    session.mode = "user-interface";
  } else if (session.mode === "user-interface" && lower.startsWith("authentication-mode ")) {
    getUserInterface(node, session.userInterface).authenticationMode = cmd.split(/\s+/).pop();
  } else if (lower === "bpdu enable") {
    node.bpduEnabled = true;
    node.protocols.STP = true;
  } else if (applyTutorialCommand(node, { mode: session.mode, iface: session.iface }, cmd, lower)) {
    // handled by shared tutorial command shim
  } else {
    appendVrpConsole(win, "Error: incomplete or unknown command.");
    return;
  }
  syncEditedConfig(node, before);
  appendVrpConsole(win, "Info: command executed successfully.");
  renderAll();
}

function vrpDisplayText(lower, node, session = {}) {
  if (lower === "display this") return displayThisText(node, session);
  if (/^display nat\b/.test(lower)) return displayNatText(node, lower);
  const interfaces = displayInterfaceQuery(node, lower);
  if (interfaces !== null) return interfaces;
  if (lower === "display current-configuration") return buildConfig(node);
  if (lower === "display acl") return displayAclText(node);
  if (lower === "display acl all") return displayAclText(node);
  if (lower.startsWith("display acl ")) return displayAclText(node, lower.replace(/^display\s+acl\s+/, "").replace(/^number\s+/, "").trim());
  if (lower.includes("traffic-filter")) return displayTrafficFilterText(node);
  if (lower.startsWith("display mac-vlan")) return displayMacVlanText(node);
  if (lower === "display rip" || lower.startsWith("display rip ")) return displayRipText(node, lower);
  if (lower.includes("routing-table")) return displayRoutingTableText(node);
  if (lower.includes("mac-address")) return macTable(node).join("\n") || "MAC address table is empty.";
  if (lower.includes("arp")) return arpTable(node).join("\n") || "ARP table is empty.";
  if (lower.includes("dhcp")) return displayDhcpText(node);
  if (lower.includes("vlan")) return displayVlanText(node);
  if (lower.startsWith("display ospf")) return displayOspfText(node, lower);
  if (lower === "display version") return `Huawei Versatile Routing Platform Software\n${node.model} Simulator, eNSP Web Lab Edition\nUptime: ${formatClock(state.seconds)}`;
  return "Unrecognized display command.";
}

function displayThisText(node, session = {}) {
  if (session.mode === "interface" && session.iface) {
    const iface = findExistingInterface(node, session.iface);
    return iface ? interfaceConfigLines(iface).join("\n") : `Error: interface ${session.iface} not found.`;
  }
  if (session.mode === "vlan" && session.vlan) {
    const bindings = ensureMacVlans(node).filter((item) => String(item.vlan) === String(session.vlan));
    return [
      `vlan ${session.vlan}`,
      ...bindings.map((item) => ` mac-vlan mac-address ${item.mac}${item.priority ? ` priority ${item.priority}` : ""}`)
    ].join("\n");
  }
  if (session.mode === "ospf") {
    return `ospf ${session.ospf || node.ospf.process || "1"}${node.ospf.routerId ? ` router-id ${node.ospf.routerId}` : ""}`;
  }
  if (session.mode === "ospf-area") {
    return [`area ${session.area || "0"}`, ...node.ospf.networks.filter((item) => item.area === (session.area || "0")).map((item) => ` network ${item.network} ${item.wildcard}`)].join("\n");
  }
  if (session.mode === "rip") {
    return ripConfig(ensureRipStore(node)).filter((line) => line !== "#").join("\n") || `rip ${session.rip || "1"}`;
  }
  if (session.mode === "acl") {
    return displayAclText(node, session.acl);
  }
  if (session.mode === "ip-pool") {
    const pool = getDhcpPool(node, session.pool);
    return [`ip pool ${pool.name}`, pool.network ? ` network ${pool.network} mask ${pool.mask}` : "", pool.gateway ? ` gateway-list ${pool.gateway}` : "", pool.dns ? ` dns-list ${pool.dns}` : ""].filter(Boolean).join("\n");
  }
  if (session.mode === "aaa") {
    return ["aaa", ...node.users.map((user) => ` local-user ${user.name} service-type ${user.serviceType || "-"}`)].join("\n");
  }
  if (session.mode === "user-interface") {
    const ui = getUserInterface(node, session.userInterface);
    return [`user-interface ${ui.name}`, ui.authenticationMode ? ` authentication-mode ${ui.authenticationMode}` : ""].filter(Boolean).join("\n");
  }
  return [
    `sysname ${node.name}`,
    node.bpduEnabled ? "bpdu enable" : "",
    ...stpConfigLines(node),
    ...natAddressGroupConfig(node),
    node.ospf.process ? `ospf ${node.ospf.process}` : "",
    ensureRipStore(node).process ? `rip ${node.rip.process}` : "",
    node.vlans.length ? `vlan batch ${formatVlanBatch(node.vlans)}` : ""
  ].filter(Boolean).join("\n") || "No configuration in current view.";
}

function displayInterfaceQuery(node, lower) {
  const query = lower.match(/^display (?:ip )?(?:int|interface|port)(?: (.+))?$/);
  if (!query || (query[1] && /^vlan(?:\s|$)/i.test(query[1]))) return null;
  return displayInterfaceText(node, query[1]);
}

function displayInterfaceText(node, name = "") {
  if (!name || /^(br|brief)$/i.test(name)) {
    return node.interfaces.map((i) => `${i.name.padEnd(18)} ${String(i.ip || "unassigned").padEnd(16)} ${i.status}`).join("\n");
  }
  const iface = findExistingInterface(node, expandInterfaceAlias(name.trim()));
  if (!iface) return `Error: interface ${name} not found.`;
  const linkType = iface.linkType || "access";
  const lines = [
    `${iface.name} current state : ${iface.status === "up" ? "UP" : "DOWN"}`,
    `Line protocol current state : ${iface.status === "up" ? "UP" : "DOWN"}`,
    `IP Sending Frames' Format is PKTFMT_ETHNT_2`,
    `Internet Address is ${iface.ip || "unassigned"} ${iface.mask || ""}`.trim(),
    `Port link-type : ${linkType}`,
    `PVID : ${interfacePvid(iface)}`
  ];
  if (linkType === "trunk") lines.push(`Trunk allow-pass VLAN : ${formatVlanList(trunkVlanList(iface)) || "none"}`);
  if (linkType === "hybrid") {
    lines.push(`Hybrid untagged VLAN : ${iface.hybridUntagged?.length ? formatVlanList(iface.hybridUntagged) : "none"}`);
    lines.push(`Hybrid tagged VLAN : ${iface.hybridTagged?.length ? formatVlanList(iface.hybridTagged) : "none"}`);
    if (iface.macVlanEnabled) lines.push("MAC-VLAN : enabled");
  }
  return lines.join("\n");
}

function defaultRipState() {
  return { process: "", version: "", undoSummary: false, networks: [], silentInterfaces: [] };
}

function ensureRipStore(node) {
  const rip = node.rip && typeof node.rip === "object" ? node.rip : defaultRipState();
  rip.process = String(rip.process || "");
  rip.version = String(rip.version || "");
  rip.undoSummary = Boolean(rip.undoSummary);
  rip.networks = Array.isArray(rip.networks) ? [...new Set(rip.networks.filter(Boolean))] : [];
  rip.silentInterfaces = Array.isArray(rip.silentInterfaces) ? [...new Set(rip.silentInterfaces.filter(Boolean))] : [];
  node.rip = rip;
  return rip;
}

function ensureMacVlans(node) {
  if (!Array.isArray(node.macVlans)) node.macVlans = [];
  node.macVlans = node.macVlans
    .filter((item) => item && typeof item === "object" && normalizeMac(item.mac) && item.vlan)
    .map((item) => ({
      mac: formatVrpMac(item.mac),
      vlan: String(item.vlan),
      priority: item.priority ? String(item.priority) : ""
    }));
  return node.macVlans;
}

function ensureInterfaceFields(iface, defaultVlan = "") {
  if (!iface || typeof iface !== "object") return iface;
  iface.ip = iface.ip || "";
  iface.mask = iface.mask || "";
  iface.vlan = iface.vlan || defaultVlan;
  iface.pvid = iface.pvid || "";
  iface.linkType = iface.linkType || "access";
  iface.trunkAllow = Array.isArray(iface.trunkAllow) ? iface.trunkAllow : [];
  iface.hybridUntagged = Array.isArray(iface.hybridUntagged) ? iface.hybridUntagged : [];
  iface.hybridTagged = Array.isArray(iface.hybridTagged) ? iface.hybridTagged : [];
  iface.macVlanEnabled = Boolean(iface.macVlanEnabled);
  iface.dot1q = iface.dot1q || "";
  iface.ospf = iface.ospf || null;
  iface.dhcpSelect = iface.dhcpSelect || "";
  iface.arpBroadcast = Boolean(iface.arpBroadcast);
  iface.desc = iface.desc || "";
  iface.status = iface.status || "up";
  iface.trafficFilters = iface.trafficFilters || {};
  if (!Array.isArray(iface.natOutbound)) iface.natOutbound = [];
  return iface;
}

function normalizeMac(value) {
  const hex = String(value || "").replace(/[:.\-\s]/g, "").toLowerCase();
  return /^[0-9a-f]{12}$/.test(hex) ? hex : "";
}

function formatVrpMac(value) {
  const hex = normalizeMac(value);
  return hex ? `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}` : "";
}

function nodeMac(node) {
  return normalizeMac(node?.mac || node?.systemMac || fakeMac(node?.id || ""));
}

// 旧存档仍可使用 ["10", "20"]、["*"]。大段连续放行用闭区间保存，
// 例如 all 去掉 20 为 ["1-19", "21-4094"]，不枚举数千个诊断帧或配置项。
function vlanBounds(token) {
  if (token === "*" || token === "all") return [1, 4094];
  const match = /^(\d+)(?:-(\d+))?$/.exec(token);
  if (!match) return null;
  const lo = Number(match[1]), hi = Number(match[2] ?? match[1]);
  return lo >= 1 && hi <= 4094 && lo <= hi ? [lo, hi] : null;
}

function vlanIntervals(list) {
  const sorted = list.map(vlanBounds).filter(Boolean).sort((a, b) => a[0] - b[0]);
  const result = [];
  for (const [lo, hi] of sorted) {
    const last = result.at(-1);
    if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
    else result.push([lo, hi]);
  }
  return result;
}

function packVlanIntervals(intervals) {
  const result = [];
  for (const [lo, hi] of intervals) {
    if (lo === 1 && hi === 4094) return ["*"];
    if (hi - lo >= 8) result.push(`${lo}-${hi}`);
    else for (let id = lo; id <= hi; id++) result.push(String(id));
  }
  return result;
}

function formatVlanList(list = []) {
  return list.map((vlan) => (vlan === "*" ? "all" : String(vlan).replace("-", " to "))).join(" ");
}

function formatVlanBatch(ids) {
  return ids.length <= 32 ? ids.join(" ") : vlanIntervals(ids).map(([lo, hi]) => lo === hi ? lo : `${lo} to ${hi}`).join(" ");
}

function mergeUniqueVlans(current = [], added = []) {
  return packVlanIntervals(vlanIntervals([...current, ...added]));
}

function removeVlans(current = [], removed = []) {
  if (!current.length || !removed.length) return current;
  if (removed.includes("*")) return [];
  const drop = vlanIntervals(removed), kept = [];
  let i = 0;
  for (const [lo, hi] of vlanIntervals(current)) {
    let next = lo;
    while (i < drop.length && drop[i][1] < lo) i++;
    while (i < drop.length && drop[i][0] <= hi) {
      const [start, end] = drop[i];
      if (next < start) kept.push([next, start - 1]);
      next = end + 1;
      if (end >= hi) break;
      i++;
    }
    if (next <= hi) kept.push([next, hi]);
  }
  return packVlanIntervals(kept);
}

function listAllowsVlan(list, vlan) {
  const id = parseVlanId(vlan);
  if (!id || !Array.isArray(list)) return false;
  return list.some((token) => {
    if (token === "*" || String(token) === id) return true;
    if (!String(token).includes("-")) return token === "all";
    const range = vlanBounds(token);
    return range && range[0] <= Number(id) && Number(id) <= range[1];
  });
}

// 兼容旧存档中 [] 表示默认 VLAN 1；显式撤销最后一项时不能让 1 复活。
function trunkVlanList(iface) {
  return iface?.trunkAllow?.length || iface?.trunkAllowEmpty ? iface.trunkAllow : ["1"];
}

function setTrunkVlanList(iface, list) {
  iface.trunkAllow = list;
  if (list.length) delete iface.trunkAllowEmpty;
  else iface.trunkAllowEmpty = true;
}

function interfacePvid(iface) {
  const linkType = String(iface?.linkType || "access").toLowerCase();
  if (linkType === "hybrid" || linkType === "trunk") return String(iface.pvid || "1");
  return String(iface?.vlan || "1");
}

function interfaceVlanConfigLines(p) {
  const linkType = String(p.linkType || "access").toLowerCase();
  const lines = [];
  if (p.linkType) lines.push(` port link-type ${p.linkType}`);
  if (linkType === "access" && p.vlan) lines.push(` port default vlan ${p.vlan}`);
  if (linkType === "trunk") {
    if (p.pvid && p.pvid !== "1") lines.push(` port trunk pvid vlan ${p.pvid}`);
    if (!listAllowsVlan(trunkVlanList(p), "1")) lines.push(" undo port trunk allow-pass vlan 1");
    if (p.trunkAllow?.length) lines.push(` port trunk allow-pass vlan ${formatVlanList(p.trunkAllow)}`);
  }
  if (linkType === "hybrid") {
    if (p.pvid && p.pvid !== "1") lines.push(` port hybrid pvid vlan ${p.pvid}`);
    if (!listAllowsVlan(p.hybridUntagged, "1") && !listAllowsVlan(p.hybridTagged, "1")) lines.push(" undo port hybrid vlan 1");
    if (p.hybridUntagged?.length) lines.push(` port hybrid untagged vlan ${formatVlanList(p.hybridUntagged)}`);
    if (p.hybridTagged?.length) lines.push(` port hybrid tagged vlan ${formatVlanList(p.hybridTagged)}`);
  }
  if (p.macVlanEnabled) lines.push(" mac-vlan enable");
  return lines;
}

function setInterfaceLinkType(node, iface, rawType) {
  const type = String(rawType || "").toLowerCase();
  if (!["access", "trunk", "hybrid"].includes(type)) return { handled: true, error: "Error: port link-type must be access, trunk, or hybrid." };
  ensureInterfaceFields(iface);
  const changing = iface.linkType !== type;
  if (changing) delete iface.trunkAllowEmpty;
  iface.linkType = type;
  if (type === "access") {
    iface.pvid = "";
    iface.trunkAllow = [];
    iface.hybridUntagged = [];
    iface.hybridTagged = [];
    iface.macVlanEnabled = false;
  } else if (type === "trunk") {
    iface.pvid = iface.pvid || "1";
    if (!iface.trunkAllow.length && !iface.trunkAllowEmpty) iface.trunkAllow = ["1"];
    iface.hybridUntagged = [];
    iface.hybridTagged = [];
    iface.macVlanEnabled = false;
    node.protocols.VLAN = true;
  } else if (type === "hybrid") {
    iface.pvid = iface.pvid || "1";
    if (changing && !iface.hybridUntagged.length && !iface.hybridTagged.length) iface.hybridUntagged = ["1"];
    iface.trunkAllow = [];
    node.protocols.VLAN = true;
  }
  return { handled: true };
}

function removeSwitchVlans(node, view, vlans) {
  const removed = new Set(vlans);
  if (removed.has("1")) return { handled: true, error: "Error: the default VLAN 1 cannot be deleted." };
  // 先检查整批引用。默认空白 Vlanif 不占用 VLAN；不能静默改变接入口、网关或 PVID。
  for (const port of node.interfaces) {
    const svi = port.ip && normalizeInterfaceName(port.name).match(/^vlanif(\d+)$/)?.[1];
    const used = [interfacePvid(port), port.dot1q, svi].find((id) => id && removed.has(String(id)));
    if (used) return { handled: true, error: `Error: VLAN ${used} is in use on ${port.name}.` };
  }
  const defined = new Set([...node.vlans, ...node.macVlans.map((item) => item.vlan)].map(String));
  const missing = vlans.find((id) => !defined.has(id));
  if (missing) return { handled: true, error: `Error: VLAN ${missing} does not exist.` };
  node.vlans = node.vlans.filter((id) => !removed.has(String(id)));
  node.macVlans = node.macVlans.filter((item) => !removed.has(String(item.vlan)));
  // 本模拟器允许未显式创建的 VLAN 通行，故删除时也要同步收回端口成员资格（含 all）。
  for (const port of node.interfaces) {
    if (removed.has(String(port.vlan))) port.vlan = "1";
    if (port.linkType === "trunk") setTrunkVlanList(port, removeVlans(trunkVlanList(port), vlans));
    if (port.linkType === "hybrid") {
      port.hybridTagged = removeVlans(port.hybridTagged, vlans);
      port.hybridUntagged = removeVlans(port.hybridUntagged, vlans);
    }
  }
  if (view.mode === "vlan" && removed.has(String(view.vlan))) {
    view.mode = "system";
    view.vlan = null;
  }
  return { handled: true };
}

function applySwitchVlanCliCommand(node, view, cmd, lower) {
  lower = lower.replace(/\s+/g, " ");
  const invalid = { handled: true, error: "Error: invalid VLAN value or list. VLAN ID must be between 1 and 4094." };
  const declaration = lower.match(/^(undo )?vlan( batch)?(?: (.+))?$/);
  if (declaration) {
    const [, undo, batch, text] = declaration;
    const vlans = batch ? parseVlanList(text) : [parseVlanId(text)];
    if (!vlans[0] || vlans[0] === "*") return invalid;
    if (undo) return removeSwitchVlans(node, view, vlans);
    node.protocols.VLAN = true;
    if (batch) node.vlans = [...new Set([...node.vlans, ...vlans])];
    else {
      if (!node.vlans.includes(vlans[0])) node.vlans.push(vlans[0]);
      view.mode = "vlan";
      view.vlan = vlans[0];
    }
    return { handled: true };
  }
  const iface = view.mode === "interface" && view.iface ? findExistingInterface(node, view.iface) : null;
  if (iface && lower.startsWith("port link-type ")) {
    return setInterfaceLinkType(node, iface, lower.slice("port link-type ".length));
  }
  const single = iface && lower.match(/^(undo )?(port default vlan|port (trunk|hybrid) pvid vlan|dot1q termination vid)(?: (.+))?$/);
  if (single) {
    const [, undo, field, type, text] = single;
    const vid = parseVlanId(text);
    if (undo ? text : !vid) return invalid;
    if (type) {
      if (undo && iface.linkType !== type) return { handled: true, error: `Error: port is not ${type}.` };
      if (iface.linkType !== type) setInterfaceLinkType(node, iface, type);
      iface.pvid = undo ? "1" : vid;
      if (!undo) node.protocols.VLAN = true;
    } else if (field === "port default vlan") {
      iface.vlan = undo ? "1" : vid;
      // 各类设备自动生成的 Access VLAN 1 不是启用 VLAN 协议的依据。
      if (!undo && vid !== "1") node.protocols.VLAN = true;
    } else iface.dot1q = undo ? "" : vid;
    return { handled: true };
  }
  const membership = iface && lower.match(/^(undo )?port (trunk allow-pass|hybrid(?: (untagged|tagged))?) vlan(?: (.+))?$/);
  if (membership) {
    const [, undo, field, kind, text] = membership;
    const type = field === "trunk allow-pass" ? "trunk" : "hybrid";
    const vlans = parseVlanList(text, true);
    if (!vlans.length || (!undo && type === "hybrid" && !kind)) return invalid;
    if (undo && iface.linkType !== type) return { handled: true, error: `Error: port is not ${type}.` };
    if (iface.linkType !== type) setInterfaceLinkType(node, iface, type);
    if (type === "trunk") {
      const current = trunkVlanList(iface);
      setTrunkVlanList(iface, undo ? removeVlans(current, vlans) : mergeUniqueVlans(current, vlans));
    } else if (undo) {
      if (!kind || kind === "untagged") iface.hybridUntagged = removeVlans(iface.hybridUntagged, vlans);
      if (!kind || kind === "tagged") iface.hybridTagged = removeVlans(iface.hybridTagged, vlans);
    } else if (kind === "untagged") {
      iface.hybridUntagged = mergeUniqueVlans(iface.hybridUntagged, vlans);
      iface.hybridTagged = removeVlans(iface.hybridTagged, vlans);
    } else {
      iface.hybridTagged = mergeUniqueVlans(iface.hybridTagged, vlans);
      iface.hybridUntagged = removeVlans(iface.hybridUntagged, vlans);
    }
    if (!undo) node.protocols.VLAN = true;
    return { handled: true };
  }
  if (iface && lower === "mac-vlan enable") {
    iface.macVlanEnabled = true;
    node.protocols.VLAN = true;
    return { handled: true };
  }
  if (iface && lower === "undo mac-vlan enable") {
    iface.macVlanEnabled = false;
    return { handled: true };
  }
  if (view.mode === "vlan" && view.vlan && /^mac-vlan\s+mac-address\s+/.test(lower)) {
    const match = cmd.match(/^mac-vlan\s+mac-address\s+(\S+)(?:\s+priority\s+(\d+))?$/i);
    const mac = match ? formatVrpMac(match[1]) : "";
    if (!mac) return { handled: true, error: "Error: invalid MAC address (e.g. 5489-9801-0001)." };
    const priority = match[2] || "";
    if (priority && (Number(priority) < 0 || Number(priority) > 7)) {
      return { handled: true, error: "Error: MAC-VLAN priority must be between 0 and 7." };
    }
    const table = ensureMacVlans(node);
    const key = normalizeMac(mac);
    node.macVlans = table.filter((item) => normalizeMac(item.mac) !== key);
    node.macVlans.push({ mac, vlan: String(view.vlan), priority });
    node.protocols.VLAN = true;
    return { handled: true };
  }
  if (view.mode === "vlan" && view.vlan && /^undo\s+mac-vlan\s+mac-address\s+/.test(lower)) {
    const arg = cmd.replace(/^undo\s+mac-vlan\s+mac-address\s+/i, "").trim();
    const table = ensureMacVlans(node);
    if (arg.toLowerCase() === "all") {
      node.macVlans = table.filter((item) => String(item.vlan) !== String(view.vlan));
    } else {
      const key = normalizeMac(arg);
      if (!key) return { handled: true, error: "Error: invalid MAC address." };
      node.macVlans = table.filter((item) => !(String(item.vlan) === String(view.vlan) && normalizeMac(item.mac) === key));
    }
    return { handled: true };
  }
  return { handled: false };
}

function classfulInfo(ip) {
  if (!validIpv4(ip)) return null;
  const [a, b, c] = ip.split(".").map(Number);
  if (a >= 1 && a <= 126) return { major: `${a}.0.0.0`, mask: "255.0.0.0", prefix: 8 };
  if (a >= 128 && a <= 191) return { major: `${a}.${b}.0.0`, mask: "255.255.0.0", prefix: 16 };
  if (a >= 192 && a <= 223) return { major: `${a}.${b}.${c}.0`, mask: "255.255.255.0", prefix: 24 };
  return null;
}

function applyRipCliCommand(node, view, cmd, lower) {
  if (/^undo\s+rip(?:\s+\d+)?$/.test(lower)) {
    node.rip = defaultRipState();
    node.protocols.RIP = false;
    if (view.mode === "rip") {
      view.mode = "system";
      view.rip = null;
    }
    return { handled: true };
  }
  if (view.mode !== "interface" && /^rip(?:\s+\d+)?$/.test(lower)) {
    const parts = cmd.split(/\s+/);
    const process = parts[1] || ensureRipStore(node).process || "1";
    if (Number(process) < 1 || Number(process) > 65535) {
      return { handled: true, error: "Error: RIP process ID must be between 1 and 65535." };
    }
    const rip = ensureRipStore(node);
    rip.process = process;
    node.protocols.RIP = true;
    view.mode = "rip";
    view.rip = process;
    return { handled: true };
  }
  if (view.mode !== "rip") return { handled: false };
  const rip = ensureRipStore(node);
  if (/^version\s+\S+$/.test(lower)) {
    const ver = cmd.split(/\s+/)[1];
    if (ver !== "1" && ver !== "2") return { handled: true, error: "Error: RIP version must be 1 or 2." };
    rip.version = ver;
    node.protocols.RIP = true;
    return { handled: true };
  }
  if (lower === "undo version") {
    rip.version = "";
    return { handled: true };
  }
  if (lower === "undo summary") {
    rip.undoSummary = true;
    return { handled: true };
  }
  if (lower === "summary") {
    rip.undoSummary = false;
    return { handled: true };
  }
  if (/^network\s+/.test(lower)) {
    const parts = cmd.split(/\s+/);
    if (parts.length !== 2) return { handled: true, error: "Error: usage network <major-network-address> (without mask)." };
    const info = classfulInfo(parts[1]);
    if (!info) return { handled: true, error: "Error: invalid IPv4 network address for RIP." };
    if (parts[1] !== info.major) {
      return { handled: true, error: `Error: RIP network must be a classful major network address (use ${info.major}).` };
    }
    if (!rip.networks.includes(info.major)) rip.networks.push(info.major);
    node.protocols.RIP = true;
    return { handled: true };
  }
  if (/^undo\s+network\s+/.test(lower)) {
    const target = cmd.split(/\s+/)[2] || "";
    rip.networks = rip.networks.filter((net) => net !== target);
    return { handled: true };
  }
  if (/^silent-interface\s+/.test(lower)) {
    const target = cmd.slice(17).trim();
    const name = target.toLowerCase() === "all" ? "all" : findExistingInterface(node, expandInterfaceAlias(target))?.name;
    if (!name) return { handled: true, error: `Error: interface ${target} not found.` };
    if (!rip.silentInterfaces.includes(name)) rip.silentInterfaces.push(name);
    return { handled: true };
  }
  if (/^undo\s+silent-interface\s+/.test(lower)) {
    const target = cmd.replace(/^undo\s+silent-interface\s+/i, "").trim();
    if (target.toLowerCase() === "all") rip.silentInterfaces = [];
    else {
      const norm = normalizeInterfaceName(expandInterfaceAlias(target));
      rip.silentInterfaces = rip.silentInterfaces.filter((item) => normalizeInterfaceName(item) !== norm);
    }
    return { handled: true };
  }
  return { handled: false };
}

function displayVlanText(node) {
  const lines = node.interfaces.map((i) => {
    const type = i.linkType || "access";
    if (type === "hybrid") {
      const u = i.hybridUntagged?.length ? formatVlanList(i.hybridUntagged) : "-";
      const t = i.hybridTagged?.length ? formatVlanList(i.hybridTagged) : "-";
      return `${i.name.padEnd(14)} PVID ${interfacePvid(i).padEnd(4)} hybrid   U:[${u}] T:[${t}]${i.macVlanEnabled ? " mac-vlan" : ""}`;
    }
    if (type === "trunk") {
      const a = formatVlanList(trunkVlanList(i)) || "-";
      return `${i.name.padEnd(14)} PVID ${interfacePvid(i).padEnd(4)} trunk    allow:[${a}]`;
    }
    return `${i.name.padEnd(14)} VLAN ${(i.vlan || "1").padEnd(4)} access`;
  });
  return lines.join("\n") || "No VLAN interfaces.";
}

function displayMacVlanText(node) {
  const table = ensureMacVlans(node);
  if (!table.length) return "MAC-VLAN table is empty.";
  return [
    "MAC Address      VLAN   Priority",
    ...table.map((item) => `${item.mac.padEnd(16)} ${String(item.vlan).padEnd(6)} ${item.priority || "0"}`)
  ].join("\n");
}

function displayRipText(node, lower = "") {
  const rip = ensureRipStore(node);
  if (!node.protocols?.RIP && !rip.process) return "RIP is not enabled on this device.";
  const ripRoutes = computeRipRoutesForNode(node.id);
  if (lower.includes("route")) {
    if (!ripRoutes.length) return "RIP Routing Table: empty";
    return [
      "Destination/Mask    Cost  NextHop          Interface",
      ...ripRoutes.map((r) => `${(`${r.dest}/${r.prefix}`).padEnd(19)} ${String(r.cost).padEnd(5)} ${r.nextHop.padEnd(16)} ${r.outIface}`)
    ].join("\n");
  }
  return [
    `RIP process : ${rip.process || "1"}`,
    `  RIP version : ${rip.version || "1 (default, accepts v1/v2)"}`,
    `  Auto-summary : ${rip.undoSummary ? "Disabled" : "Enabled"}`,
    `  Networks : ${rip.networks.length ? rip.networks.join(", ") : "none"}`,
    `  Silent interfaces : ${rip.silentInterfaces.length ? rip.silentInterfaces.join(", ") : "none"}`,
    `  Learned RIP routes : ${ripRoutes.length}`
  ].join("\n");
}

function displayRoutingTableText(node) {
  const lines = [
    ...inferRoutes(node),
    ...ospfRouteLines(node),
    ...node.routes.filter(routeDisplayable).map((r) => `${r.dest}/${maskToPrefix(r.mask)} Static Pre ${staticPreference(r)} via ${r.nextHop}`),
    ...computeRipRoutesForNode(node.id).map((r) => `${r.dest}/${r.prefix} RIP Pre 100 Cost ${r.cost} via ${r.nextHop} ${r.outIface}`)
  ];
  return lines.join("\n") || "Routing Tables: empty";
}

function parseVlanId(text) {
  const value = Number(text);
  return /^\d+$/.test(text) && value >= 1 && value <= 4094 ? String(value) : "";
}

function parseVlanList(text, compact = false) {
  const input = String(text ?? "").trim().toLowerCase();
  if (input === "all") return ["*"];
  const parts = input.replace(/\s+(?:to|-)\s+/g, "-").split(/\s+/);
  // 一处错误拒绝整条命令，不能只应用合法的前缀，也不能将空列表当作撤销全部。
  if (parts.some((part) => part === "*" || part === "all" || !vlanBounds(part))) return [];
  if (compact) return packVlanIntervals(vlanIntervals(parts));
  const result = new Set();
  for (const part of parts) {
    const [lo, hi] = vlanBounds(part);
    for (let value = lo; value <= hi; value++) result.add(String(value));
    if (result.size === 4094) break;
  }
  return [...result];
}

function getDhcpPool(node, name) {
  let pool = node.dhcpPools.find((item) => item.name === name);
  if (!pool) {
    pool = { name, network: "", mask: "", gateway: "", dns: "" };
    node.dhcpPools.push(pool);
  }
  return pool;
}

function displayDhcpText(node) {
  if (isEndpointNode(node) && !(node.dhcpPools || []).length && !(node.interfaces || []).some((iface) => iface.dhcpSelect === "global")) {
    return node.dhcpLease
      ? `DHCP client : leased ${node.dhcpLease.ip}/${maskToPrefix(node.dhcpLease.mask)} gateway ${node.dhcpLease.gateway || "none"} (pool ${node.dhcpLease.pool})`
      : "DHCP client : no lease";
  }
  const pools = node.dhcpPools || [];
  const selected = (node.interfaces || []).filter((iface) => iface.dhcpSelect === "global").map((iface) => iface.name);
  if (!node.dhcpEnabled && !pools.length && !selected.length && !node.dhcpLease) {
    return isEndpointNode(node) ? "DHCP client : no lease" : "DHCP is not configured.";
  }
  const lines = [
    `DHCP server : ${node.dhcpEnabled ? "enabled" : "disabled"}`,
    `Global address assignment : ${selected.length ? selected.join(", ") : "none"}`
  ];
  pools.forEach((pool) => {
    const network = validIpv4(pool.network) && validMask(pool.mask) && pool.mask ? networkOf(pool.network, pool.mask) : (pool.network || "unconfigured");
    lines.push(`Pool ${pool.name} : network ${network} gateway ${pool.gateway || "none"} dns ${pool.dns || "none"}`);
  });
  if (!pools.length) lines.push("No DHCP pool configured.");
  if (node.dhcpLease) lines.push(`DHCP lease : ${node.dhcpLease.ip} from pool ${node.dhcpLease.pool}`);
  else if (isEndpointNode(node)) lines.push("DHCP client : no lease");
  return lines.join("\n");
}

function ipv4FromNumber(value) {
  const n = Number(value) >>> 0;
  return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

function dhcpPoolRange(pool) {
  if (!validIpv4(pool.network) || !validMask(pool.mask) || !pool.mask) return null;
  const prefix = maskToPrefix(pool.mask);
  if (prefix < 2 || prefix > 30) return null;
  const maskNum = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (ipToNumber(pool.network) & maskNum) >>> 0;
  const broadcast = (network | (~maskNum >>> 0)) >>> 0;
  return { network, broadcast, prefix, mask: maskToDotted(prefix) };
}

// 按接入二层段和地址池做轻量 DHCP 教学模拟：不广播真实报文，也不实现租期/续租状态机。
function requestDhcpLease(client) {
  if (!client?.running) return { ok: false, reason: "终端未启动" };
  const servers = state.nodes.filter((node) => node.running && node !== client && node.dhcpEnabled &&
    (node.dhcpPools || []).length && (node.interfaces || []).some((iface) => iface.dhcpSelect === "global"));
  for (const iface of client.interfaces || []) {
    if (iface.status === "down") continue;
    for (const server of servers) {
      for (const pool of server.dhcpPools || []) {
        const range = dhcpPoolRange(pool);
        if (!range) continue;
        const serverIfaces = server.interfaces.filter((item) => item.dhcpSelect === "global" && activeIpInterface(item) &&
          ipInNetwork(item.ip, pool.network, pool.mask));
        if (!serverIfaces.length) continue;
        const serverIpSet = new Set(serverIfaces.map((item) => item.ip));
        let probeIp = "";
        for (let value = range.network + 1; value < range.broadcast; value += 1) {
          const candidate = ipv4FromNumber(value);
          if (!serverIpSet.has(candidate)) { probeIp = candidate; break; }
        }
        if (!probeIp) continue;
        const probe = { ...iface, ip: probeIp, mask: range.mask };
        const reachable = discoverL2Reachable(client, [probe], (candidate) => candidate.id === server.id);
        const match = reachable.find((item) => {
          if (!serverIfaces.includes(item.rxIface) || pathLossPercent(item.pathFragment) >= 100) return false;
          const revPath = [...item.pathFragment].reverse();
          if (pathLossPercent(revPath) >= 100) return false;
          return evaluateL2Segment(revPath.map(getNode), 0, revPath.length - 1, [item.rxIface], [probe]).pairs
            .some((pair) => pair.remote === probe);
        });
        if (!match) continue;
        const serverIface = match.rxIface;
        const used = new Set();
        for (const node of state.nodes) {
          for (const item of node.interfaces || []) {
            if (node === client && item === iface) continue;
            if (validIpv4(item.ip) && ipInNetwork(item.ip, pool.network, pool.mask)) used.add(item.ip);
          }
        }
        if (pool.gateway) used.add(pool.gateway);
        used.add(serverIface.ip);
        let leaseIp = "";
        for (let value = range.network + 1; value < range.broadcast; value += 1) {
          const candidate = ipv4FromNumber(value);
          if (!used.has(candidate)) { leaseIp = candidate; break; }
        }
        if (!leaseIp) continue;
        const gateway = pool.gateway || serverIface.ip;
        iface.ip = leaseIp;
        iface.mask = range.mask;
        client.gateway = gateway;
        client.dns = pool.dns || "";
        client.dhcpLease = { serverId: server.id, pool: pool.name, ifaceName: iface.name, ip: leaseIp, mask: range.mask, gateway, dns: pool.dns || "" };
        return {
          ok: true, client, iface, server, pool,
          serverId: server.id, poolName: pool.name, ifaceName: iface.name,
          ip: leaseIp, mask: range.mask, gateway, dns: pool.dns || ""
        };
      }
    }
  }
  return { ok: false, reason: "未发现同一二层段中可用的 DHCP 地址池（需要 dhcp enable、ip pool 与接口 dhcp select global）" };
}

function releaseDhcpLease(client) {
  const lease = client.dhcpLease;
  if (!lease) return false;
  const iface = client.interfaces.find((item) => item.name === lease.ifaceName) || client.interfaces[0];
  if (iface) { iface.ip = ""; iface.mask = ""; }
  client.gateway = "";
  client.dns = "";
  delete client.dhcpLease;
  return true;
}

function setPoolNetwork(pool, line) {
  const [, network, maskOrPrefix, mask] = line.split(/\s+/);
  pool.network = network || "";
  pool.mask = (/^mask$/i.test(maskOrPrefix) ? mask : maskOrPrefix) || "";
}

function getLocalUser(node, name) {
  let user = node.users.find((item) => item.name === name);
  if (!user) {
    user = { name, passwordType: "", password: "", serviceType: "", privilege: "" };
    node.users.push(user);
  }
  return user;
}

function getUserInterface(node, name) {
  let ui = node.userInterfaces.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!ui) {
    ui = { name, authenticationMode: "" };
    node.userInterfaces.push(ui);
  }
  return ui;
}

function natCommandHelp() {
  return "nat address-group <0-255> <start-ip> <end-ip> | undo nat address-group <id> | interface: [undo] nat outbound <2000-3999> [address-group <id>] | display nat [address-group [id] | outbound [interface <name>]]";
}

function validNatGroupId(id) {
  return typeof id === "string" && /^(0|[1-9]\d{0,2})$/.test(id) && Number(id) <= 255;
}

function validNatIp(ip) {
  if (typeof ip !== "string" || !validIpv4(ip) || /(?:^|\.)0\d/.test(ip)) return false;
  const first = Number(ip.split(".")[0]);
  return first > 0 && first < 224 && first !== 127;
}

function validNatGroup(group) {
  if (!validNatGroupId(group?.id) || !validNatIp(group.start) || !validNatIp(group.end)) return false;
  const start = ipToNumber(group.start), end = ipToNumber(group.end);
  return start <= end && !(start < 0x7f000000 && end >= 0x80000000);
}

function natGroupOverlaps(group, groups) {
  return groups.some((item) => item.id !== group.id
    && ipToNumber(item.start) <= ipToNumber(group.end) && ipToNumber(group.start) <= ipToNumber(item.end));
}

function validNatAcl(acl) {
  return typeof acl === "string" && /^[23]\d{3}$/.test(acl);
}

function refreshNatFlag(node) {
  node.protocols.NAT = Boolean(node.natAddressGroups?.length || node.interfaces.some((iface) => iface.natOutbound?.length));
}

function natInactiveReason(node, iface, binding) {
  if (!node.acls?.[binding.acl]?.rules?.length) return `ACL ${binding.acl} is missing or empty`;
  if (binding.group && !node.natAddressGroups?.some((item) => item.id === binding.group)) return `address-group ${binding.group} not found`;
  if (!binding.group && !validNatIp(iface.ip)) return "Easy IP requires an interface IPv4 address";
  if (iface.status === "down") return "interface is down";
  return "";
}

function applyNatCliCommand(node, view, cmd, lower) {
  if (!/^(?:undo )?nat(?: |$)/.test(lower)) return { handled: false };
  const fail = (message) => ({ handled: true, error: `Error: ${message}` });
  if (!isRoutingNode(node)) return fail("NAT requires a routing device.");
  const undo = lower.startsWith("undo ");
  const [kind, id, ...args] = lower.split(" ").slice(undo ? 2 : 1);
  const groups = node.natAddressGroups || [];
  let warning = "";
  if (kind === "address-group") {
    if (view.mode !== "system") return fail("Use nat address-group in system view.");
    if (!validNatGroupId(id)) return fail("NAT address-group ID must be 0-255.");
    const index = groups.findIndex((item) => item.id === id);
    if (undo) {
      if (args.length) return fail("Usage: undo nat address-group <id>.");
      if (index < 0) return fail(`NAT address-group ${id} not found.`);
      if (node.interfaces.some((iface) => iface.natOutbound?.some((rule) => rule.group === id))) {
        return fail(`NAT address-group ${id} is in use. Undo its nat outbound bindings first.`);
      }
      groups.splice(index, 1);
    } else {
      const group = { id, start: args[0], end: args[1] };
      if (args.length !== 2 || !validNatGroup(group)) return fail("Expected a unicast IPv4 range: nat address-group <id> <start-ip> <end-ip> (start <= end).");
      if (natGroupOverlaps(group, groups)) return fail("NAT address-group overlaps another pool.");
      if (index < 0) groups.push(group);
      else groups[index] = group;
    }
    node.natAddressGroups = groups;
  } else if (kind === "outbound") {
    const iface = view.mode === "interface" && findExistingInterface(node, view.iface);
    if (!iface) return fail("Use nat outbound in interface view.");
    if (!validNatAcl(id)) return fail("NAT outbound requires an ACL number from 2000 to 3999.");
    if (args.length && (args.length !== 2 || args[0] !== "address-group" || !validNatGroupId(args[1]))) {
      return fail("Usage: [undo] nat outbound <acl> [address-group <0-255>].");
    }
    const group = args[1] || "";
    const bindings = iface.natOutbound || [];
    const index = bindings.findIndex((item) => item.acl === id);
    if (undo) {
      if (index < 0 || (group && bindings[index].group !== group)) return fail("No matching NAT outbound binding.");
      bindings.splice(index, 1);
    } else {
      if (group && !view.importing && !groups.some((item) => item.id === group)) return fail(`NAT address-group ${group} not found.`);
      const binding = { acl: id, group };
      if (index < 0) bindings.push(binding);
      else bindings[index] = binding;
      const reason = natInactiveReason(node, iface, binding);
      if (reason) warning = `Warning: NAT outbound inactive: ${reason}.`;
    }
    iface.natOutbound = bindings;
  } else {
    return fail(`Unsupported NAT command. ${natCommandHelp()}`);
  }
  refreshNatFlag(node);
  return { handled: true, warning };
}

function natAddressGroupConfig(node) {
  return (node.natAddressGroups || []).map(({ id, start, end }) => `nat address-group ${id} ${start} ${end}`);
}

function natOutboundConfig(iface) {
  return (iface.natOutbound || []).map(({ acl, group }) => ` nat outbound ${acl}${group ? ` address-group ${group}` : ""}`);
}

function displayNatText(node, lower) {
  const match = lower.match(/^display nat(?: (?:address-group(?: (all|\d+))?|outbound(?: all| interface (.+))?))?$/);
  if (!match || (match[1] && match[1] !== "all" && !validNatGroupId(match[1]))) return `Error: ${natCommandHelp()}`;
  const lines = [];
  if (!lower.startsWith("display nat outbound")) {
    const id = match[1];
    const groups = natAddressGroupConfig(node).filter((line) => !id || id === "all" || line.startsWith(`nat address-group ${id} `));
    if (!groups.length && id && id !== "all") return `Error: NAT address-group ${id} not found.`;
    lines.push(...groups);
  }
  if (!lower.startsWith("display nat address-group")) {
    const ifaces = match[2] ? [findExistingInterface(node, match[2])] : node.interfaces;
    for (const iface of ifaces) {
      if (!iface) return `Error: interface ${match[2]} not found.`;
      if (!iface.natOutbound?.length) continue;
      lines.push(`interface ${iface.name}`);
      natOutboundConfig(iface).forEach((line, index) => {
        const reason = natInactiveReason(node, iface, iface.natOutbound[index]);
        lines.push(reason ? `${line} (inactive: ${reason})` : line);
      });
    }
  }
  return lines.join("\n") || "No matching NAT configuration.";
}

function ensureAclStore(node) {
  if (!node.acls || typeof node.acls !== "object" || Array.isArray(node.acls)) node.acls = {};
  if (Object.getPrototypeOf(node.acls) !== null) node.acls = Object.assign(Object.create(null), node.acls);
  // 旧存档的 aclRules 只迁移一次。它也曾是最后一次编辑的 ACL 的镜像，不能反复当成 3000 恢复。
  if (Array.isArray(node.aclRules) && node.aclRules.length && !Object.keys(node.acls).length) {
    node.acls["3000"] = { id: "3000", rules: node.aclRules };
  }
  delete node.aclRules;
  Object.entries(node.acls).forEach(([id, acl]) => {
    if (!acl || typeof acl !== "object" || Array.isArray(acl)) {
      delete node.acls[id];
      return;
    }
    acl.id = id;
    if (!Array.isArray(acl.rules)) acl.rules = [];
    acl.rules = acl.rules.map((rule, index) => {
      const fallback = (index + 1) * 5;
      if (typeof rule === "string") return parseAclRule(rule, fallback);
      if (!rule || typeof rule !== "object") return null;
      // v1.1.0 可能只有 raw 仍保留端口和 ICMP 类型；完整规则不要反复解析或丢失计数。
      const parsed = rule.raw && ["seq", "action", "protocol", "source", "sourceWildcard", "destination", "destinationWildcard", "sourcePort", "destinationPort", "icmpType"]
        .some((key) => rule[key] == null) ? parseAclRule(rule.raw, fallback) : null;
      rule.seq = rule.seq != null && Number.isInteger(Number(rule.seq)) ? Number(rule.seq) : parsed?.seq ?? fallback;
      rule.action ||= parsed?.action;
      if (!["permit", "deny"].includes(rule.action)) return null;
      rule.protocol ||= parsed?.protocol || "ip";
      rule.source ||= parsed?.source || "any";
      rule.destination ||= parsed?.destination || "any";
      for (const key of ["sourceWildcard", "destinationWildcard", "sourcePort", "destinationPort", "icmpType"]) {
        rule[key] ??= parsed?.[key] ?? "";
      }
      rule.icmpType = String(rule.icmpType);
      rule.raw ||= formatAclRule(rule);
      rule.matches = Number(rule.matches) || 0;
      return rule;
    }).filter(Boolean);
  });
  return node.acls;
}

function getAcl(node, id) {
  const acls = ensureAclStore(node);
  const key = String(id || "3000");
  if (!acls[key]) acls[key] = { id: key, rules: [] };
  node.protocols.ACL = true;
  return acls[key];
}

function parseAclNumber(cmd) {
  const match = String(cmd).match(/^acl(?:\s+number)?\s+([A-Za-z0-9_-]+)/i);
  return match?.[1] || "";
}

function parseAclRule(cmd, fallbackSeq = 5) {
  const parts = String(cmd).trim().split(/\s+/);
  if (parts[0]?.toLowerCase() !== "rule") return null;
  let index = 1;
  let seq = fallbackSeq;
  if (/^\d+$/.test(parts[index])) seq = Number(parts[index++]);
  const action = parts[index++]?.toLowerCase();
  // 基本 ACL 的 permit/deny 后直接跟 source，没有协议字段。
  const protocol = /^(?:source|destination|dest|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index] || "")
    ? "ip"
    : (parts[index++]?.toLowerCase() || "ip");
  if (!["permit", "deny"].includes(action)) return null;
  const rule = { seq, action, protocol, source: "any", sourceWildcard: "", sourcePort: "", destination: "any", destinationWildcard: "", destinationPort: "", icmpType: "", matches: 0, raw: String(cmd).trim() };
  while (index < parts.length) {
    const token = parts[index]?.toLowerCase();
    if (token === "source") {
      rule.source = parts[index + 1] || "any";
      rule.sourceWildcard = parts[index + 2] && !/^(destination|dest|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index + 2]) ? parts[index + 2] : "";
      index += rule.sourceWildcard ? 3 : 2;
    } else if (token === "destination" || token === "dest") {
      rule.destination = parts[index + 1] || "any";
      rule.destinationWildcard = parts[index + 2] && !/^(source|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index + 2]) ? parts[index + 2] : "";
      index += rule.destinationWildcard ? 3 : 2;
    } else if (token === "source-port") {
      rule.sourcePort = parseAclPort(parts, index);
      index += aclPortAdvance(parts, index);
    } else if (token === "destination-port" || token === "dest-port") {
      rule.destinationPort = parseAclPort(parts, index);
      index += aclPortAdvance(parts, index);
    } else if (token === "icmp-type") {
      rule.icmpType = parts[index + 1]?.toLowerCase() || "";
      index += 2;
    } else {
      index += 1;
    }
  }
  return rule;
}

function parseAclPort(parts, index) {
  const op = parts[index + 1]?.toLowerCase();
  if (op === "eq") return normalizeAclPort(parts[index + 2] || "");
  if (op === "range") { const lo = normalizeAclPort(parts[index + 2] || ""), hi = normalizeAclPort(parts[index + 3] || ""); return (lo && hi) ? { op: "range", lo, hi } : lo || hi || ""; }
  if (op === "gt") return { op: "gt", port: normalizeAclPort(parts[index + 2] || "") };
  if (op === "lt") return { op: "lt", port: normalizeAclPort(parts[index + 2] || "") };
  return normalizeAclPort(parts[index + 1] || "");
}

function aclPortAdvance(parts, index) {
  const op = parts[index + 1]?.toLowerCase();
  if (op === "range") return 4;
  if (op === "eq" || op === "gt" || op === "lt") return 3;
  return 2;
}

function normalizeAclPort(port) {
  const text = String(port || "").toLowerCase();
  return ({
    www: "80", http: "80", https: "443", ftp: "21", "ftp-data": "20", dns: "53", domain: "53",
    telnet: "23", ssh: "22", smtp: "25", pop3: "110", tftp: "69", snmp: "161", snmptrap: "162",
    ntp: "123", bootps: "67", bootpc: "68", syslog: "514", rip: "520"
  })[text] || String(port || "");
}

function formatAclRule(rule, withStats = false) {
  const portText = (p, prefix) => {
    if (!p) return "";
    if (p && typeof p === "object") {
      if (p.op === "range") return `${prefix} range ${p.lo} ${p.hi}`;
      if (p.op === "gt") return `${prefix} gt ${p.port}`;
      if (p.op === "lt") return `${prefix} lt ${p.port}`;
      return `${prefix} eq ${p.port || ""}`;
    }
    return `${prefix} eq ${p}`;
  };
  const text = [
    `rule ${rule.seq} ${rule.action} ${rule.protocol || "ip"} source ${rule.source || "any"}${rule.sourceWildcard ? ` ${rule.sourceWildcard}` : ""} destination ${rule.destination || "any"}${rule.destinationWildcard ? ` ${rule.destinationWildcard}` : ""}`,
    portText(rule.sourcePort, "source-port"),
    portText(rule.destinationPort, "destination-port"),
    rule.icmpType ? `icmp-type ${rule.icmpType}` : ""
  ].filter(Boolean).join(" ");
  return withStats ? `${text} (matches ${Number(rule.matches) || 0})` : text;
}

function displayAclText(node, aclId = "") {
  const acls = ensureAclStore(node);
  const ids = aclId ? [aclId] : Object.keys(acls).sort();
  if (!ids.length) return "No ACL configured.";
  return ids.map((id) => {
    const acl = acls[id];
    if (!acl) return `ACL ${id} not found.`;
    const rules = acl.rules.length ? [...acl.rules].sort((a, b) => a.seq - b.seq).map((rule) => ` ${formatAclRule(rule, true)}`) : [" <empty>"];
    return [`Advanced ACL ${id}`, ...rules].join("\n");
  }).join("\n#\n");
}

function displayTrafficFilterText(node) {
  const rows = node.interfaces.flatMap((iface) => {
    const filters = iface.trafficFilters || {};
    return ["inbound", "outbound"]
      .filter((direction) => filters[direction])
      .map((direction) => `${iface.name.padEnd(18)} ${direction.padEnd(8)} acl ${filters[direction]}`);
  });
  return rows.length ? ["Interface          Direction ACL", ...rows].join("\n") : "No traffic-filter applied.";
}

function resetAclCounters(node, aclId = "") {
  const acls = ensureAclStore(node);
  const ids = aclId ? [aclId] : Object.keys(acls);
  ids.forEach((id) => acls[id]?.rules.forEach((rule) => (rule.matches = 0)));
}

function parseAclCounterTarget(lower) {
  return lower.replace(/^reset\s+acl\s+counter\s*/i, "").replace(/^acl\s+number\s+/i, "").replace(/^number\s+/i, "").trim();
}

function applyAclCliCommand(node, view, cmd, lower) {
  ensureAclStore(node);
  if (lower.startsWith("undo acl ")) {
    const id = cmd.replace(/^undo\s+acl\s+(number\s+)?/i, "").trim();
    delete node.acls[id];
    // 去掉悬空引用，否则回读 traffic-filter 时会再次创建空规则表。
    for (const iface of node.interfaces || []) {
      for (const direction of ["inbound", "outbound"]) {
        if (iface.trafficFilters?.[direction] === id) delete iface.trafficFilters[direction];
      }
    }
    if (view.mode === "acl" && view.acl === id) {
      view.mode = "system";
      view.acl = null;
    }
    node.protocols.ACL = Boolean(Object.keys(node.acls).length);
    return { handled: true };
  }
  if (/^acl(\s+number)?\s+/.test(lower)) {
    const id = parseAclNumber(cmd);
    if (!id) return { handled: true, error: "Error: ACL number is required." };
    getAcl(node, id);
    node.protocols.ACL = true;
    view.mode = "acl";
    view.acl = id;
    return { handled: true };
  }
  if (view.mode === "acl" && lower.startsWith("rule ")) {
    const acl = getAcl(node, view.acl || "3000");
    const rule = parseAclRule(cmd, acl.rules.reduce((max, item) => Math.max(max, item.seq), 0) + 5);
    if (!rule) return { handled: true, error: "Error: invalid ACL rule." };
    acl.rules = acl.rules.filter((item) => item.seq !== rule.seq);
    acl.rules.push(rule);
    acl.rules.sort((a, b) => a.seq - b.seq);
    node.protocols.ACL = true;
    return { handled: true };
  }
  if (view.mode === "acl" && lower.startsWith("undo rule")) {
    const acl = getAcl(node, view.acl || "3000");
    const seq = Number(lower.split(/\s+/)[2]);
    if (!Number.isFinite(seq)) return { handled: true, error: "Error: ACL rule number is required." };
    acl.rules = acl.rules.filter((rule) => rule.seq !== seq);
    return { handled: true };
  }
  if (view.mode === "interface" && lower.startsWith("traffic-filter ")) {
    const match = cmd.match(/^traffic-filter\s+(inbound|outbound)\s+acl\s+([A-Za-z0-9_-]+)/i);
    if (!match) return { handled: true, error: "Error: usage traffic-filter inbound|outbound acl <number>." };
    const iface = findInterfaceByName(node, view.iface);
    iface.trafficFilters = iface.trafficFilters || {};
    iface.trafficFilters[match[1].toLowerCase()] = match[2];
    getAcl(node, match[2]);
    node.protocols.ACL = true;
    return { handled: true };
  }
  if (view.mode === "interface" && lower.startsWith("undo traffic-filter ")) {
    const direction = lower.match(/^undo\s+traffic-filter\s+(inbound|outbound)/)?.[1];
    if (!direction) return { handled: true, error: "Error: usage undo traffic-filter inbound|outbound." };
    const iface = findExistingInterface(node, view.iface);
    if (iface?.trafficFilters) delete iface.trafficFilters[direction];
    return { handled: true };
  }
  return { handled: false };
}

function applyLocalUserCommand(node, cmd) {
  const parts = cmd.split(/\s+/);
  const user = getLocalUser(node, parts[1]);
  const field = parts[2]?.toLowerCase();
  if (field === "password") {
    user.passwordType = parts[3] || "cipher";
    user.password = parts.slice(4).join(" ");
  }
  if (field === "service-type") user.serviceType = parts.slice(3).join(" ");
  if (field === "privilege" && parts[3]?.toLowerCase() === "level") user.privilege = parts[4] || "";
}

function parseVrrpCommand(lower) {
  // 兼容分行命令以及旧版配置将 virtual-ip 和 priority 合在一行的写法。
  const match = lower.match(/^vrrp vrid (\d+)(?: virtual-ip (\S+))?(?: priority (\d+))?$/);
  if (!match || (!match[2] && !match[3]) || (match[2] && !validUnicastIpv4(match[2]))) return null;
  return { vrid: match[1], virtualIp: match[2], priority: match[3] };
}

function applyTutorialCommand(node, context, cmd, lower) {
  const iface = context.iface ? findExistingInterface(node, context.iface) : null;
  if (context.mode === "interface" && iface && lower.startsWith("description ")) {
    iface.desc = cmd.slice(12).trim();
    return true;
  }
  if (context.mode === "interface" && iface && (lower === "stp edged-port enable" || lower === "stp edged enable")) {
    iface.stpEdged = true;
    node.stp.enabled = true;
    node.protocols.STP = true;
    return true;
  }
  if (context.mode === "interface" && iface && lower.startsWith("vrrp vrid ")) {
    const vrrp = parseVrrpCommand(lower);
    if (!vrrp) return false;
    const { vrid, virtualIp, priority } = vrrp;
    if (iface.vrrp?.vrid !== vrid) iface.vrrp = { vrid };
    if (virtualIp) iface.vrrp.virtualIp = virtualIp;
    if (priority) iface.vrrp.priority = priority;
    return true;
  }
  if (context.mode === "interface" && iface && lower.startsWith("eth-trunk ")) {
    iface.ethTrunk = cmd.split(/\s+/)[1];
    return true;
  }
  if (context.mode === "interface" && iface && lower === "link-protocol ppp") {
    iface.linkProtocol = "ppp";
    return true;
  }
  if (context.mode === "interface" && iface && lower.startsWith("ppp ")) {
    iface.ppp = iface.ppp || [];
    iface.ppp.push(cmd);
    return true;
  }
  if (context.mode === "interface" && iface && (lower.startsWith("port-security") || lower.startsWith("port-sercurity"))) {
    iface.portSecurity = cmd;
    return true;
  }
  const stp = lower.match(/^stp (mode|priority|root) (\S+)$/);
  if (stp || lower === "stp enable") {
    node.stp.enabled = true;
    if (stp) node.stp[stp[1]] = stp[2];
    node.protocols.STP = true;
    return true;
  }
  if (lower.startsWith("trunkport ")) {
    node.trunkPorts = node.trunkPorts || [];
    node.trunkPorts.push(cmd.replace(/^trunkport\s+/i, ""));
    return true;
  }
  if (lower.startsWith("mode ")) {
    node.modeCommand = cmd;
    return true;
  }
  return false;
}

function applyUndoConfigCommand(node, context, cmd, lower) {
  const iface = context.iface ? findExistingInterface(node, context.iface) : null;
  if (context.mode !== "interface" || !iface) return false;
  if (lower === "undo ip address") {
    iface.ip = "";
    iface.mask = "";
    delete node.dhcpLease;
    return true;
  }
  if (lower === "undo port link-type") {
    setInterfaceLinkType(node, iface, "access");
    return true;
  }
  if (lower === "undo arp broadcast enable") {
    iface.arpBroadcast = false;
    return true;
  }
  if (lower === "undo ospf enable") {
    iface.ospf = null;
    return true;
  }
  if (lower === "undo ospf cost") {
    delete iface.ospfCost;
    return true;
  }
  if (lower === "undo dhcp select global") {
    iface.dhcpSelect = "";
    return true;
  }
  return false;
}

function staticPreference(route) {
  const value = Number(route?.preference);
  return Number.isInteger(value) && value >= 1 && value <= 255 ? value : 60;
}

function routeMaskKey(mask) {
  return validMask(mask) ? String(maskToPrefix(mask)) : "";
}

function parseStaticRouteCommand(text, undo = false) {
  const tokens = String(text || "").trim().split(/\s+/);
  const start = undo ? 3 : 2;
  if (tokens[0]?.toLowerCase() !== "undo" && undo) return null;
  if (tokens[start - 2]?.toLowerCase() !== "ip" || tokens[start - 1]?.toLowerCase() !== "route-static") return null;
  if (undo && tokens[0]?.toLowerCase() !== "undo") return null;
  if (!undo && tokens[0]?.toLowerCase() !== "ip") return null;
  if (tokens.length < start + 2) return null;
  const dest = tokens[start];
  const mask = tokens[start + 1];
  if (!validIpv4(dest) || !validMask(mask) || routeMaskKey(mask) === "") return null;
  let nextHop = "";
  let index = start + 2;
  if (tokens[index] && tokens[index].toLowerCase() !== "preference") {
    nextHop = tokens[index++];
    if (!validUnicastIpv4(nextHop) || ipToNumber(nextHop) === 0) return null;
  }
  if (!undo && !nextHop) return null;
  let hasPreference = false;
  let preference = "";
  if (tokens[index]?.toLowerCase() === "preference") {
    if (index + 1 >= tokens.length) return null;
    hasPreference = true;
    preference = tokens[index + 1];
    index += 2;
    if (!/^\d{1,3}$/.test(preference) || Number(preference) < 1 || Number(preference) > 255) return null;
  }
  if (index !== tokens.length) return null;
  const canonicalMask = maskToDotted(maskToPrefix(mask));
  return {
    undo,
    hasPreference,
    route: {
      dest: networkAddressOf(dest, canonicalMask),
      mask: canonicalMask,
      nextHop,
      preference: hasPreference ? Number(preference) : 60
    }
  };
}

function addStaticRoute(node, route) {
  node.routes = node.routes || [];
  const index = node.routes.findIndex((item) =>
    item.dest === route.dest && routeMaskKey(item.mask) === routeMaskKey(route.mask) && item.nextHop === route.nextHop);
  if (index >= 0) node.routes[index] = route;
  else node.routes.push(route);
  node.protocols.Static = Boolean(node.routes.length);
}

function routeDisplayable(route) {
  return validIpv4(route?.dest) && routeMaskKey(route?.mask) !== "" && validUnicastIpv4(route?.nextHop);
}

function staticRouteConfigLine(route) {
  const pref = staticPreference(route);
  return `ip route-static ${route.dest} ${route.mask} ${route.nextHop}${pref === 60 ? "" : ` preference ${pref}`}`;
}

function applyStaticRouteCliCommand(node, view, cmd, lower) {
  if (!/^(?:undo )?ip route-static(?: |$)/.test(lower)) return { handled: false };
  const undo = lower.startsWith("undo ");
  const parsed = parseStaticRouteCommand(cmd, undo);
  if (!parsed) return { handled: true, error: "Error: incomplete or invalid static route." };
  if (undo) {
    const { route } = parsed;
    node.routes = (node.routes || []).filter((item) =>
      !(item.dest === route.dest && routeMaskKey(item.mask) === routeMaskKey(route.mask) &&
        (!route.nextHop || item.nextHop === route.nextHop) &&
        (!parsed.hasPreference || staticPreference(item) === route.preference)));
    node.protocols.Static = Boolean(node.routes.length);
  } else {
    addStaticRoute(node, parsed.route);
  }
  return { handled: true };
}

function applyOspfCliCommand(node, view, cmd, lower) {
  lower = lower.replace(/\s+/g, " ");
  if (view.mode === "interface") {
    if (!/^(?:undo )?ospf(?: |$)/.test(lower)) return { handled: false };
    const iface = findExistingInterface(node, view.iface);
    if (!iface) return { handled: true, error: `Error: interface ${view.iface} not found.` };
    if (lower === "undo ospf enable") { iface.ospf = null; return { handled: true }; }
    if (lower === "undo ospf cost") { delete iface.ospfCost; return { handled: true }; }
    if (lower.startsWith("ospf cost ") || lower === "ospf cost") {
      if (!setOspfCost(iface, lower)) return { handled: true, error: "Error: OSPF cost must be between 1 and 65535." };
      return { handled: true };
    }
    if (lower.startsWith("ospf enable ")) {
      const parts = lower.split(" ");
      const process = parts[2] || "1";
      const area = parts[3] === "area" ? parts[4] : parts[4] || "0";
      if (!/^[1-9]\d{0,4}$/.test(process) || Number(process) > 65535 || ospfAreaId(area) === null) {
        return { handled: true, error: "Error: usage ospf enable <process-id> area <area-id>." };
      }
      iface.ospf = { process, area };
      node.protocols.OSPF = true;
      return { handled: true };
    }
    return { handled: true, error: "Error: invalid OSPF interface command." };
  }
  if (/^ospf(?: |$)/.test(lower)) {
    const match = lower.match(/^ospf(?: (\d+))?(?: router-id (\S+))?$/);
    if (!match) return { handled: true, error: "Error: usage ospf [process-id] [router-id <ip>]." };
    const process = match[1] || node.ospf.process || "1";
    if (!/^[1-9]\d{0,4}$/.test(process) || Number(process) > 65535) {
      return { handled: true, error: "Error: OSPF process ID must be between 1 and 65535." };
    }
    if (match[2] && (!validIpv4(match[2]) || ipToNumber(match[2]) === 0)) {
      return { handled: true, error: "Error: invalid OSPF router-id." };
    }
    node.protocols.OSPF = true;
    node.ospf.process = process;
    if (match[2]) node.ospf.routerId = match[2];
    view.mode = "ospf";
    view.ospf = node.ospf.process;
    return { handled: true };
  }
  if (["ospf", "ospf-area"].includes(view.mode) && /^area(?: |$)/.test(lower)) {
    const parts = lower.split(" ");
    if (parts.length !== 2 || ospfAreaId(parts[1]) === null) {
      return { handled: true, error: "Error: invalid OSPF area ID." };
    }
    if (!node.ospf.areas.includes(parts[1])) node.ospf.areas.push(parts[1]);
    view.mode = "ospf-area";
    view.area = parts[1];
    return { handled: true };
  }
  if (["ospf", "ospf-area"].includes(view.mode) && /^network(?: |$)/.test(lower)) {
    const parts = lower.split(" ");
    const [, network, wildcard] = parts;
    if (parts.length !== 3 || !validIpv4(network) || !(wildcard === "0" || validIpv4(wildcard))) {
      return { handled: true, error: "Error: usage network <ip> <wildcard-mask>." };
    }
    const area = view.area || "0";
    node.protocols.OSPF = true;
    if (!node.ospf.networks.some((n) => n.area === area && n.network === network && n.wildcard === wildcard)) {
      node.ospf.networks.push({ network, wildcard, area });
    }
    return { handled: true };
  }
  return { handled: false };
}

function vrpPrompt(node, session) {
  if (session.mode === "interface") return `[${node.name}-${session.iface}]`;
  if (session.mode === "vlan") return `[${node.name}-vlan${session.vlan}]`;
  if (session.mode === "ospf-area") return `[${node.name}-ospf-${session.ospf}-area-${session.area}]`;
  if (session.mode === "ospf") return `[${node.name}-ospf-${session.ospf}]`;
  if (session.mode === "rip") return `[${node.name}-rip-${session.rip}]`;
  if (session.mode === "acl") return `[${node.name}-acl-${session.acl}]`;
  if (session.mode === "ip-pool") return `[${node.name}-ip-pool-${session.pool}]`;
  if (session.mode === "aaa") return `[${node.name}-aaa]`;
  if (session.mode === "user-interface") return `[${node.name}-ui-${session.userInterface}]`;
  if (session.mode === "system") return `[${node.name}]`;
  return `<${node.name}>`;
}

function classifyVrpConsoleLine(line) {
  const text = String(line || "").trim();
  if (!text) return "";
  if (/^(?:Error:|Warning:|Unrecognized\b)/i.test(text) || /^ACL\s+\S+\s+not found\.$/i.test(text)) {
    return "vrp-msg-warn";
  }
  if (/^(?:Info:|Enter system view\b|No (?:ACL|traffic-filter|matching|OSPF|peer|configuration|DHCP)\b|Routing Tables:\s*empty$|.*(?:is empty|is not configured)\.$)/i.test(text)) {
    return "vrp-msg-notice";
  }
  return "";
}

function appendVrpConsole(win, text, cls = "") {
  const out = win.querySelector("[data-vrp-output]");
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
    const lineCls = cls || classifyVrpConsoleLine(line);
    if (lineCls) span.className = lineCls;
    span.textContent = `${line}\n`;
    out.appendChild(span);
  });
  out.scrollTop = out.scrollHeight;
}

function bindEndpointWindow(win, node) {
  const form = win.querySelector("[data-pc-form]");
  const updateEchoPrompt = bindEchoPrompt(form, () => `${node.name}>`);
  const input = form.querySelector("input");
  node.pcHistory = node.pcHistory || [];
  let pcHistoryIndex = node.pcHistory.length;
  input.addEventListener("keydown", (event) => {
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
  });
  win.querySelector(".window-titlebar").addEventListener("mousedown", (event) => {
    if (event.target.closest("button")) return;
    startWindowDrag(event, win);
  });
  win.querySelector("[data-close-window]").addEventListener("click", () => {
    win.remove();
    saveUiState();
  });
  win.querySelectorAll("[data-window-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (["cmd", "client"].includes(tab.dataset.windowTab) && !requireNodeRunning(node)) return;
      win.querySelectorAll("[data-window-tab]").forEach((item) => item.classList.toggle("active", item === tab));
      win.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tab.dataset.windowTab));
      if (tab.dataset.windowTab === "cmd") setTimeout(() => win.querySelector("[data-pc-form] input")?.focus(), 0);
    });
  });
  win.querySelector("[data-apply-pc]").addEventListener("click", () => applyEndpointConfig(win, node));
  win.querySelector("[data-dhcp-pc]")?.addEventListener("click", () => {
    const lease = requestDhcpLease(node);
    if (!lease.ok) return toast(lease.reason);
    win.querySelector(`#pcIp-${node.id}`).value = lease.ip;
    win.querySelector(`#pcMask-${node.id}`).value = lease.mask;
    win.querySelector(`#pcGateway-${node.id}`).value = lease.gateway;
    win.querySelector(`#pcDns-${node.id}`).value = lease.dns;
    updateEndpointNotes(node);
    log("ok", node.type === "client" ? "CLIENT" : "PC", `${node.name} 已通过 DHCP 获取地址 ${lease.ip}`);
    renderAll();
    toast(`已从 ${lease.server.name} 的地址池 ${lease.pool.name} 获取地址 ${lease.ip}`);
  });
  win.querySelector("[data-clear-pc]").addEventListener("click", () => {
    [`pcIp-${node.id}`, `pcMask-${node.id}`, `pcGateway-${node.id}`, `pcDns-${node.id}`].forEach((id) => (win.querySelector(`#${id}`).value = ""));
    applyEndpointConfig(win, node);
  });
  if (node.type === "server") {
    win.querySelector("[data-apply-services]")?.addEventListener("click", () => applyServerServices(win, node));
    win.querySelectorAll("[data-pick-server-folder]").forEach((button) => {
      button.addEventListener("click", () => pickServerFolder(win, node, button.dataset.pickServerFolder));
    });
    win.querySelectorAll("[data-clear-server-folder]").forEach((button) => {
      button.addEventListener("click", () => clearServerFolder(win, node, button.dataset.clearServerFolder));
    });
    win.querySelector("[data-fill-services]")?.addEventListener("click", () => {
      const ifaceIp = node.interfaces.find((item) => item.ip)?.ip || "192.168.1.10";
      win.querySelector(`#srvDnsRecords-${node.id}`).value = [`www.lab.local ${ifaceIp}`, `ftp.lab.local ${ifaceIp}`, `dns.lab.local ${ifaceIp}`].join("\n");
      applyServerServices(win, node);
    });
  }
  if (node.type === "client") {
    win.querySelector("[data-client-get]")?.addEventListener("click", () => runClientHttpGet(win, node));
    win.querySelector("[data-client-clear]")?.addEventListener("click", () => {
      win.querySelector("[data-client-response]").textContent = "";
    });
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!requireNodeRunning(node)) return;
    const cmd = input.value.trim();
    if (!cmd) return;
    node.pcHistory.push(cmd);
    pcHistoryIndex = node.pcHistory.length;
    input.value = "";
    updateEchoPrompt();
    runEndpointCommand(win, node, cmd);
  });
}

function bindEchoPrompt(form, promptFn) {
  const prompt = form.querySelector(".console-prompt");
  const typed = form.querySelector("[data-console-typed]");
  const input = form.querySelector("input");
  const render = () => {
    prompt.textContent = promptFn();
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
    const addText = (text, cls = "") => {
      if (!text) return null;
      const span = document.createElement("span");
      if (cls) span.className = cls;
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
  ["input", "keyup", "click", "select", "focus", "blur"].forEach((ev) => input.addEventListener(ev, render));
  input.addEventListener("keydown", schedule);
  render();
  return render;
}

function endpointConfigInterface(node) {
  return node?.interfaces?.find((i) => i.name === node.dhcpLease?.ifaceName)
    || node?.interfaces?.find((i) => i.ip)
    || node?.interfaces?.[0]
    || null;
}

function applyInterfaceInput(node, iface, ip, mask) {
  if (ip ? !validInterfaceAddress(ip, mask) : !validMask(mask)) {
    toast("请输入有效的 IPv4 单播地址和子网掩码。");
    return false;
  }
  const before = node.rawConfig && buildStructuredConfig(node);
  Object.assign(iface, { ip, mask });
  delete node.dhcpLease;
  syncEditedConfig(node, before);
  return true;
}

function applyEndpointConfig(win, node) {
  const ip = win.querySelector(`#pcIp-${node.id}`).value.trim();
  const mask = win.querySelector(`#pcMask-${node.id}`).value.trim();
  const iface = endpointConfigInterface(node);
  if (!iface || !applyInterfaceInput(node, iface, ip, mask)) return;
  node.gateway = win.querySelector(`#pcGateway-${node.id}`).value.trim();
  node.dns = win.querySelector(`#pcDns-${node.id}`).value.trim();
  node.mac = win.querySelector(`#pcMac-${node.id}`).value.trim();
  updateEndpointNotes(node);
  log("ok", node.type === "client" ? "CLIENT" : "PC", `${node.name} IP 配置已应用`);
  renderAll();
}

function applyServerServices(win, node) {
  const services = ensureServerServices(node);
  if (!services) return;
  services.http.enabled = win.querySelector(`#srvHttpEnabled-${node.id}`).checked;
  services.http.port = Number(win.querySelector(`#srvHttpPort-${node.id}`).value) || 80;
  services.http.root = win.querySelector(`#srvHttpRoot-${node.id}`).value.trim() || "wwwroot";
  services.http.index = win.querySelector(`#srvHttpIndex-${node.id}`).value.trim() || "eNSP Web Server";
  services.ftp.enabled = win.querySelector(`#srvFtpEnabled-${node.id}`).checked;
  services.ftp.port = Number(win.querySelector(`#srvFtpPort-${node.id}`).value) || 21;
  services.ftp.root = win.querySelector(`#srvFtpRoot-${node.id}`).value.trim() || "ftp-root";
  services.ftp.user = win.querySelector(`#srvFtpUser-${node.id}`).value.trim() || "admin";
  services.ftp.password = win.querySelector(`#srvFtpPassword-${node.id}`).value.trim() || "admin";
  services.dns.enabled = win.querySelector(`#srvDnsEnabled-${node.id}`).checked;
  services.dns.records = parseDnsRecords(win.querySelector(`#srvDnsRecords-${node.id}`).value);
  node.protocols.HTTP = services.http.enabled;
  node.protocols.FTP = services.ftp.enabled;
  node.protocols.DNS = services.dns.enabled;
  updateEndpointNotes(node);
  log("ok", "SERVER", `${node.name} 服务配置已应用`);
  renderAll();
}

function pickServerFolder(win, node, serviceKey) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.webkitdirectory = true;
  input.directory = true;
  input.setAttribute("webkitdirectory", "");
  input.setAttribute("directory", "");
  input.hidden = true;
  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);
    if (!files.length) {
      input.remove();
      return;
    }
    try {
      applyServerServices(win, node);
      const picked = await readServerFolder(files);
      const services = ensureServerServices(node);
      const service = services[serviceKey];
      service.root = picked.folderName || service.root;
      service.folderName = picked.folderName;
      service.files = picked.files;
      service.folderTruncated = picked.truncated;
      const rootInput = win.querySelector(`#srv${serviceKey === "http" ? "Http" : "Ftp"}Root-${node.id}`);
      if (rootInput) rootInput.value = service.root;
      const summary = win.querySelector(`[data-server-folder-summary="${serviceKey}"]`);
      if (summary) summary.innerHTML = serverFolderSummary(service);
      if (serviceKey === "http") {
        const indexFile = findServerFile(service.files, "/") || service.files.find((file) => file.content);
        if (indexFile?.content) {
          service.index = indexFile.content;
          const indexInput = win.querySelector(`#srvHttpIndex-${node.id}`);
          if (indexInput) indexInput.value = indexFile.content;
        }
      }
      updateEndpointNotes(node);
      log("ok", "SERVER", `${node.name} ${serviceKey.toUpperCase()} 已选择目录 ${service.root}（${service.files.length} 个文件）`);
      renderAll();
      toast(`${serviceKey.toUpperCase()} 已载入 ${service.files.length} 个文件`);
    } catch (error) {
      toast(`读取文件夹失败：${error.message || error}`);
    } finally {
      input.remove();
    }
  }, { once: true });
  document.body.appendChild(input);
  input.click();
}

function clearServerFolder(win, node, serviceKey) {
  applyServerServices(win, node);
  const services = ensureServerServices(node);
  const service = services[serviceKey];
  service.folderName = "";
  service.files = [];
  service.folderTruncated = false;
  const summary = win.querySelector(`[data-server-folder-summary="${serviceKey}"]`);
  if (summary) summary.textContent = "未选择本地文件夹";
  updateEndpointNotes(node);
  log("info", "SERVER", `${node.name} ${serviceKey.toUpperCase()} 已清除本地目录`);
  renderAll();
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

function normalizeServerFiles(files) {
  return Array.isArray(files)
    ? files.slice(0, SERVER_FOLDER_MAX_FILES).map((file) => ({
      path: String(file.path || file.name || "").replace(/^\/+/, ""),
      name: String(file.name || file.path || "").split("/").pop(),
      size: Number(file.size) || 0,
      type: String(file.type || ""),
      modified: Number(file.modified) || 0,
      content: typeof file.content === "string" ? file.content.slice(0, SERVER_FILE_PREVIEW_LIMIT) : "",
      truncated: Boolean(file.truncated)
    })).filter((file) => file.path)
    : [];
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

function guessMimeType(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
  if (lower.endsWith(".css")) return "text/css";
  if (lower.endsWith(".js")) return "application/javascript";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".xml")) return "application/xml";
  if (lower.endsWith(".txt") || lower.endsWith(".cfg")) return "text/plain";
  return "application/octet-stream";
}

function formatBytes(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function runClientHttpGet(win, node) {
  if (!requireNodeRunning(node, "HttpClient")) return;
  const host = win.querySelector(`#clientHost-${node.id}`).value.trim();
  const port = Number(win.querySelector(`#clientPort-${node.id}`).value) || 80;
  const url = win.querySelector(`#clientUrl-${node.id}`).value.trim() || "/";
  node.clientHost = host;
  node.clientPort = port;
  node.clientUrl = url;
  win.querySelector("[data-client-response]").textContent = simulateHttpRequest(node, host, port, url);
  renderAll();
}

function parseHttpRequestTarget(raw) {
  const source = String(raw || "").trim();
  if (!source) return { host: "", port: 80, url: "/" };
  try {
    const parsed = new URL(/^https?:\/\//i.test(source) ? source : `http://${source}`);
    return {
      host: parsed.hostname,
      port: Number(parsed.port) || 80,
      url: `${parsed.pathname || "/"}${parsed.search || ""}`
    };
  } catch {
    const cleaned = source.replace(/^https?:\/\//i, "");
    const [hostPort, ...pathParts] = cleaned.split("/");
    const [host, portText] = hostPort.split(":");
    return {
      host,
      port: Number(portText) || 80,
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
    const services = ensureServerServices(node);
    notes.push(`HTTP: ${services.http.enabled ? `on/${services.http.port}/${services.http.files.length} files` : "off"}`);
    notes.push(`FTP: ${services.ftp.enabled ? `on/${services.ftp.port}/${services.ftp.files.length} files` : "off"}`);
    notes.push(`DNS: ${services.dns.enabled ? `on/${Object.keys(services.dns.records).length} records` : "off"}`);
  }
  node.notes = notes.filter(Boolean).join("\n");
}

function parseDnsRecords(raw) {
  const records = {};
  String(raw || "").split(/\r?\n/).forEach((line) => {
    const cleaned = line.trim();
    if (!cleaned || cleaned.startsWith("#")) return;
    const [host, ip] = cleaned.split(/[\s,=]+/);
    if (host && ip) records[host.toLowerCase()] = ip;
  });
  return records;
}

function formatDnsRecords(records = {}) {
  return Object.entries(records).map(([host, ip]) => `${host} ${ip}`).join("\n");
}

function runEndpointCommand(win, node, cmd) {
  const out = win.querySelector("[data-pc-output]");
  appendPcConsole(out, `${node.name}> ${cmd}`);
  const lower = cmd.toLowerCase();
  if (lower === "help" || lower === "?") {
    appendPcConsole(out, node.type === "client"
      ? "ipconfig [/all|/renew|/release] | ping <name|ip|domain> | tracert <name|ip|domain> | nslookup <domain> | http <host[:port][/path]> | ftp <host[:port]> | arp -a | route print | clear"
      : "ipconfig [/all|/renew|/release] | ping <name|ip|domain> | tracert <name|ip|domain> | nslookup <domain> | arp -a | route print | clear");
  } else if (lower === "clear") {
    out.textContent = "";
  } else if (lower === "ipconfig" || lower === "ipconfig /all") {
    const active = (node.interfaces || []).filter((i) => i.ip);
    const list = active.length ? active : [endpointConfigInterface(node) || { name: "Ethernet0/0/1" }];
    const blocks = list.map((iface) => {
      const label = /^wlan/i.test(iface.name || "") ? `WLAN adapter ${iface.name}` : `Ethernet adapter ${iface.name || "Ethernet0/0/1"}`;
      return `${label}:\n   Physical Address. . . . . . . . : ${node.mac || fakeMac(node.id)}\n   IPv4 Address. . . . . . . . . . : ${iface.ip || "0.0.0.0"}\n   Subnet Mask . . . . . . . . . . : ${iface.mask || "0.0.0.0"}\n   Default Gateway . . . . . . . . : ${node.gateway || "0.0.0.0"}\n   DNS Servers . . . . . . . . . . : ${node.dns || "0.0.0.0"}`;
    });
    appendPcConsole(out, blocks.join("\n\n"));
  } else if (lower === "ipconfig /renew") {
    const lease = requestDhcpLease(node);
    appendPcConsole(out, lease.ok
      ? `DHCP request sent. Assigned ${lease.ip}/${maskToPrefix(lease.mask)} from ${lease.server.name} pool ${lease.pool.name}.`
      : `DHCP renew failed: ${lease.reason}`);
  } else if (lower === "ipconfig /release") {
    appendPcConsole(out, releaseDhcpLease(node) ? "DHCP lease released." : "No DHCP lease to release.");
  } else if (lower.startsWith("ping ")) {
    const target = cmd.slice(5).trim();
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    if (!dest) appendPcConsole(out, `Ping request could not find host ${target}. Please check the name and try again.`);
    else {
      const packet = runPing(node.id, dest.id, { destIp: targetInfo.ip });
      playPcPing(out, packet, dest, target);
    }
  } else if (lower.startsWith("tracert ") || lower.startsWith("traceroute ")) {
    const target = cmd.replace(/^(tracert|traceroute)\s+/i, "").trim();
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    if (!dest) appendPcConsole(out, `Unable to resolve target system name ${target}.`);
    else {
      const trace = runTracert(node.id, dest.id, { destIp: targetInfo.ip });
      appendPcConsole(out, formatPcTracert(trace, dest, target));
    }
  } else if (lower.startsWith("nslookup ")) {
    const host = cmd.slice(9).trim();
    const ip = resolveDnsName(host, node);
    appendPcConsole(out, ip ? `Server: ${node.dns || "local"}\nName: ${host}\nAddress: ${ip}` : `DNS request timed out or no record for ${host}.`);
  } else if (lower === "services") {
    appendPcConsole(out, node.type === "server" ? formatServerServices(node) : "This endpoint has no server services.");
  } else if (lower.startsWith("http ") || lower.startsWith("curl ")) {
    if (node.type !== "client") {
      appendPcConsole(out, "HttpClient 功能属于 Client 设备，请使用 Client 访问 HTTP Server。");
      return;
    }
    const request = parseHttpRequestTarget(cmd.replace(/^(http|curl)\s+/i, "").trim());
    appendPcConsole(out, simulateHttpRequest(node, request.host, request.port, request.url));
  } else if (lower.startsWith("ftp ")) {
    if (node.type !== "client") {
      appendPcConsole(out, "FTP 功能属于 Client 设备，请使用 Client 连接 FTP Server。");
      return;
    }
    const address = cmd.slice(4).trim().match(/^([^:/]+)(?::(\d+))?(?:\/.*)?$/);
    if (!address || (address[2] && (Number(address[2]) < 1 || Number(address[2]) > 65535))) {
      appendPcConsole(out, "ftp: invalid host or port");
      return;
    }
    const [, target, portText] = address;
    const targetInfo = findEndpointTargetInfo(target, node);
    const dest = targetInfo?.node;
    const services = dest ? ensureServerServices(dest) : null;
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
  } else if (lower === "arp -a") {
    appendPcConsole(out, arpTable(node).join("\n") || "No ARP Entries Found.");
  } else if (lower === "route print") {
    appendPcConsole(out, `IPv4 Route Table\n0.0.0.0/0 via ${node.gateway || "0.0.0.0"}\n${inferRoutes(node).join("\n")}`);
  } else {
    appendPcConsole(out, `'${cmd}' 不是内部或外部命令。`);
  }
}

function simulateHttpRequest(sourceNode, target, port = 80, url = "/") {
  const targetInfo = findEndpointTargetInfo(target, sourceNode);
  const dest = targetInfo?.node;
  const services = dest ? ensureServerServices(dest) : null;
  if (!dest || dest.type !== "server") return `HttpClient Error: could not resolve host ${target}.`;
  const reachable = serviceDeliveryStatus(sourceNode.id, dest.id, { protocol: "tcp", destinationPort: port || 80, destIp: targetInfo.ip, countAcl: true });
  if (!reachable.ok) return `HttpClient Error: ${target} network unreachable. (${reachable.reason})`;
  if (!services.http.enabled) return `HttpClient Error: ${dest.name} HTTP service disabled.`;
  if (Number(services.http.port) !== Number(port)) return `HttpClient Error: ${dest.name} has no HTTP service on port ${port}.`;
  const file = findServerFile(services.http.files, url);
  if (file) {
    const body = file.content || `[binary file: ${file.name}, ${formatBytes(file.size)}]`;
    return [
      `GET ${url || "/"} HTTP/1.1`,
      `Host: ${target}`,
      "",
      "HTTP/1.1 200 OK",
      `Server: ${dest.name}:${services.http.port}`,
      `Root: /${services.http.root}`,
      `Content-Type: ${file.type || guessMimeType(file.name)}`,
      `Content-Length: ${file.size}`,
      "",
      file.truncated ? `${body}\n\n[content truncated in browser storage]` : body
    ].join("\n");
  }
  if (services.http.files?.length) {
    return [
      `GET ${url || "/"} HTTP/1.1`,
      `Host: ${target}`,
      "",
      "HTTP/1.1 404 Not Found",
      `Server: ${dest.name}:${services.http.port}`,
      "",
      `File not found: ${url || "/"}`,
      "Available files:",
      ...services.http.files.slice(0, 12).map((item) => `  /${item.path}`)
    ].join("\n");
  }
  return [
    `GET ${url || "/"} HTTP/1.1`,
    `Host: ${target}`,
    "",
    "HTTP/1.1 200 OK",
    `Server: ${dest.name}:${services.http.port}`,
    `Root: /${services.http.root}`,
    "",
    services.http.index
  ].join("\n");
}

function findServerFile(files, url = "/") {
  const list = normalizeServerFiles(files);
  if (!list.length) return null;
  let targetPath = String(url || "/").split(/[?#]/)[0];
  try {
    targetPath = decodeURIComponent(targetPath);
  } catch {
    targetPath = String(url || "/");
  }
  targetPath = targetPath.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!targetPath) {
    return list.find((file) => /^index\.(html?|txt)$/i.test(file.name))
      || list.find((file) => file.content)
      || list[0];
  }
  const normalized = targetPath.toLowerCase();
  return list.find((file) => file.path.toLowerCase() === normalized || file.name.toLowerCase() === normalized) || null;
}

function findEndpointTarget(target, sourceNode) {
  return findEndpointTargetInfo(target, sourceNode)?.node || null;
}

function findEndpointTargetInfo(target, sourceNode) {
  const direct = state.nodes.find((n) => n.name.toLowerCase() === target.toLowerCase() || n.interfaces.some((i) => i.ip === target));
  if (direct) {
    const iface = direct.interfaces.find((item) => item.ip === target);
    return { node: direct, ip: iface?.ip || primaryIp(direct) };
  }
  if (validIpv4(target)) return null;
  const resolvedIp = resolveDnsName(target, sourceNode);
  if (!resolvedIp) return null;
  const resolved = state.nodes.find((n) => n.interfaces.some((i) => i.ip === resolvedIp)) || null;
  return resolved ? { node: resolved, ip: resolvedIp } : null;
}

function resolveDnsName(host, sourceNode) {
  const name = String(host || "").toLowerCase();
  if (!name) return "";
  const preferredDns = sourceNode?.dns || "";
  const servers = state.nodes.filter((node) => {
    if (node.type !== "server" || !node.running) return false;
    const services = node.services;
    if (!services?.dns?.enabled) return false;
    if (!preferredDns) return true;
    return node.interfaces.some((iface) => iface.ip === preferredDns);
  });
  for (const server of servers) {
    if (sourceNode && sourceNode.id !== server.id && !endpointReachable(sourceNode.id, server.id, {
      protocol: "udp", destinationPort: 53, destIp: preferredDns || primaryIp(server), countAcl: true
    })) continue;
    const records = server.services?.dns?.records || {};
    if (records[name]) return records[name];
  }
  return "";
}

function endpointReachable(sourceId, destId, flow = {}) {
  return serviceDeliveryStatus(sourceId, destId, flow).ok;
}

function serviceDeliveryStatus(sourceId, destId, flow) {
  const status = endpointReachabilityStatus(sourceId, destId, flow);
  if (!status.ok) return status;
  // 服务请求只在必然丢包时失败；ICMP 则保留逐次探测和逐跳超时信息。
  const reason = totalLossReason(status.path, status.returnPath);
  return reason ? { ...status, ok: false, reason } : status;
}

function endpointReachabilityStatus(sourceId, destId, flow = {}) {
  const source = getNode(sourceId);
  const dest = getNode(destId);
  const normalizedFlow = normalizeFlowIps(source, dest, flow);
  if (!state.running) return { ok: false, path: [], reason: "仿真未运行" };
  if (!source?.running) return { ok: false, path: [], reason: "源设备未启动" };
  if (!dest?.running) return { ok: false, path: [], reason: "目的设备未启动" };
  if (!normalizedFlow.sourceIp || !normalizedFlow.destIp) {
    const missing = !normalizedFlow.sourceIp ? source : dest;
    return { ok: false, path: [], reason: `${missing.name} 未配置 IP 地址` };
  }

  const forward = {};
  const routedPath = findPath(sourceId, destId, normalizedFlow, forward);
  const trafficPath = routedPath.length ? routedPath : findTrafficPath(sourceId, destId);
  if (!trafficPath.length) {
    const physicalPath = findPhysicalPath(sourceId, destId);
    const blocked = firstTrafficBlock(physicalPath);
    return {
      ok: false,
      path: physicalPath,
      reason: blocked?.reason || "没有可承载业务流量的链路路径"
    };
  }

  // 未选中可路由路径时，物理/链路路径只用于诊断，不能当作成功转发的依据。
  if (!routedPath.length) {
    const reason = routeFailureReason(trafficPath, normalizedFlow) || "没有可用的转发路径";
    return { ok: false, path: trafficPath, reason };
  }

  const forwardBlocked = aclBlocksPath(source, dest, trafficPath, normalizedFlow, { count: Boolean(flow.countAcl), segments: forward.segments });
  if (forwardBlocked) return { ok: false, path: trafficPath, reason: formatAclBlockReason(forwardBlocked) };

  const returnPath = [...trafficPath].reverse();
  const returnFlow = {
    ...normalizedFlow,
    sourceIp: normalizedFlow.destIp,
    destIp: normalizedFlow.sourceIp,
    sourcePort: normalizedFlow.destinationPort || normalizedFlow.sourcePort,
    destinationPort: normalizedFlow.sourcePort || "",
    icmpType: normalizedFlow.protocol === "icmp" ? "echo-reply" : normalizedFlow.icmpType
  };
  let activeReturnPath = returnPath;
  const reverse = analyzePathSegments(returnPath, returnFlow);
  const returnRouteReason = reverse.reason;
  if (returnRouteReason) {
    const altReturnPath = findPath(destId, sourceId, returnFlow, reverse);
    if (!altReturnPath.length) return { ok: false, path: trafficPath, reason: `返回路径：${returnRouteReason}` };
    activeReturnPath = altReturnPath;
  }

  const returnBlocked = aclBlocksPath(dest, source, activeReturnPath, returnFlow, { count: Boolean(flow.countAcl), segments: reverse.segments });
  if (returnBlocked) return { ok: false, path: trafficPath, reason: `返回路径：${formatAclBlockReason(returnBlocked)}` };

  if (flow.countAcl && pathLossPercent(trafficPath) < 100 && pathLossPercent(activeReturnPath) < 100) {
    learnDeliveredFrames(trafficPath, forward.segments);
    learnDeliveredFrames(activeReturnPath, reverse.segments);
  }
  return { ok: true, path: trafficPath, returnPath: activeReturnPath, reason: "" };
}

function aclBlocksPath(source, dest, path, flow = {}, options = {}) {
  const sourceIp = flow.sourceIp || primaryIp(source);
  const destIp = flow.destIp || primaryIp(dest);
  if (!sourceIp || !destIp) return null;
  const segments = options.segments || analyzePathSegments(path, flow).segments;
  // 按路径下标而不是设备 ID 关联接口：单臂路由两次经过同一交换机。
  const inbound = new Map(segments.map(seg => [seg.end, seg.rxIface]));
  const outbound = new Map(segments.map(seg => [seg.start, seg.txIface]));
  for (let index = 0; index < path.length; index += 1) {
    const node = getNode(path[index]);
    if (!node) continue;
    const prev = path[index - 1];
    const next = path[index + 1];
    const checks = [];
    if (prev) {
      for (const iface of new Set([interfaceToward(node, prev), inbound.get(index)])) {
        if (iface) checks.push({ direction: "inbound", iface });
      }
    }
    if (next) {
      for (const iface of new Set([outbound.get(index), interfaceToward(node, next)])) {
        if (iface) checks.push({ direction: "outbound", iface });
      }
    }
    for (const check of checks) {
      const aclId = check.iface?.trafficFilters?.[check.direction];
      if (!aclId) continue;
      const matched = findAclMatch(node, aclId, sourceIp, destIp, flow);
      if (options.count && matched) matched.matches = (Number(matched.matches) || 0) + 1;
      const decision = matched?.action || "permit";
      if (decision === "deny") return { node, iface: check.iface, direction: check.direction, aclId };
    }
  }
  return null;
}

function interfaceToward(node, peerId) {
  const link = linkBetween(node.id, peerId, linkUsableForTraffic);
  if (!link) return null;
  return findExistingInterface(node, link.a === node.id ? link.aPort : link.bPort);
}

function evaluateAcl(node, aclId, sourceIp, destIp, flow = {}) {
  const matched = findAclMatch(node, aclId, sourceIp, destIp, flow);
  return matched?.action || "permit";
}

function findAclMatch(node, aclId, sourceIp, destIp, flow = {}) {
  const acl = ensureAclStore(node)[String(aclId)];
  if (!acl) return null;
  return [...acl.rules].sort((a, b) => a.seq - b.seq).find((rule) => aclRuleMatches(rule, sourceIp, destIp, flow)) || null;
}

function aclRuleMatches(rule, sourceIp, destIp, flow = {}) {
  return aclProtocolMatches(rule, flow)
    && aclPortMatches(rule.sourcePort, flow.sourcePort)
    && aclPortMatches(rule.destinationPort, flow.destinationPort)
    && aclIcmpTypeMatches(rule, flow)
    && ipMatchesWildcard(sourceIp, rule.source, rule.sourceWildcard)
    && ipMatchesWildcard(destIp, rule.destination, rule.destinationWildcard);
}

function aclProtocolMatches(rule, flow = {}) {
  const ruleProtocol = String(rule.protocol || "ip").toLowerCase();
  const flowProtocol = String(flow.protocol || "ip").toLowerCase();
  return ruleProtocol === "ip" || ruleProtocol === flowProtocol;
}

function aclPortMatches(rulePort, flowPort) {
  if (!rulePort) return true;
  const fp = normalizeAclPort(flowPort || "");
  if (!fp) return false; // 未建模的端口不是数值 0，不能误命中 lt/range。
  if (rulePort && typeof rulePort === "object") {
    if (rulePort.op === "range") { const lo = Number(rulePort.lo), hi = Number(rulePort.hi), v = Number(fp); return v >= lo && v <= hi; }
    if (rulePort.op === "gt") return Number(fp) > Number(rulePort.port);
    if (rulePort.op === "lt") return Number(fp) < Number(rulePort.port);
    return false;
  }
  return normalizeAclPort(rulePort) === fp;
}

function aclIcmpTypeMatches(rule, flow = {}) {
  if (!rule.icmpType) return true;
  const map = { "8": "echo", "0": "echo-reply", "3": "unreachable", "11": "time-exceeded", "13": "timestamp-request", "14": "timestamp-reply" };
  const norm = (v) => String(v ?? "").toLowerCase();
  const ruleType = map[norm(rule.icmpType)] || norm(rule.icmpType);
  const flowType = map[norm(flow.icmpType)] || norm(flow.icmpType);
  return ruleType === flowType;
}

function ipMatchesWildcard(ip, ruleIp, wildcard = "") {
  if (!ruleIp || ruleIp.toLowerCase() === "any") return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ruleIp)) return false;
  if (!wildcard || wildcard === "0" || wildcard === "0.0.0.0") return ip === ruleIp;
  const ipNum = ipToNumber(ip);
  const ruleNum = ipToNumber(ruleIp);
  const wcNum = ipToNumber(wildcard);
  const mask = (~wcNum) >>> 0;
  return ((ipNum & mask) >>> 0) === ((ruleNum & mask) >>> 0);
}

function ipToNumber(ip) {
  return String(ip).split(".").reduce((value, part) => ((value << 8) + (Number(part) || 0)) >>> 0, 0);
}

function primaryIp(node) {
  return node?.interfaces?.find(activeIpInterface)?.ip || node?.interfaces?.find((iface) => iface.ip)?.ip || "";
}

function formatServerServices(node) {
  if (node.type !== "server") return "This endpoint has no server services.";
  const services = ensureServerServices(node);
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
    const date = file.modified ? new Date(file.modified).toISOString().slice(0, 10) : "2026-01-01";
    return `-rw-r--r-- 1 ${service.user || "admin"} ftp ${String(file.size).padStart(8)} ${date} ${file.path}`;
  }).join("\n") + (files.length > 24 ? `\n... ${files.length - 24} more file(s)` : "");
}

function appendPcConsole(out, text) {
  out.textContent += `${text}\n`;
  out.scrollTop = out.scrollHeight;
}

function playPcPing(out, packet, dest, target = "") {
  const lines = pcPingLines(packet, dest, target);
  let delay = 0;
  lines.forEach((line, index) => {
    const isProbe = /^(Reply from|Request timed out\.|PING: transmit failed)/.test(line);
    delay += index === 0 ? 0 : (isProbe ? 520 : 110);
    setTimeout(() => appendPcConsole(out, line), delay);
  });
}

function formatPcPing(packet, dest, target = "") {
  return pcPingLines(packet, dest, target).join("\n");
}

function pcPingLines(packet, dest, target = "") {
  const targetIp = packet.destIp || dest.interfaces.find((iface) => iface.ip)?.ip || dest.name;
  const targetLabel = target && target !== targetIp
    ? `${target} [${targetIp}]`
    : targetIp;
  const header = `Pinging ${targetLabel} with 32 bytes of data:`;
  const probes = Array.isArray(packet.probes) ? packet.probes : [];
  if (probes.length) {
    const ttl = Math.max(1, 128 - Math.max(0, String(packet.path || "").split(" -> ").filter(Boolean).length - 1));
    const received = probes.filter((probe) => probe.ok).length;
    const times = probes.filter((probe) => probe.ok).map((probe) => probe.time);
    const loss = Math.round((1 - received / probes.length) * 100);
    const timeText = (time) => time <= 1 ? "time<1ms" : `time=${time}ms`;
    return [
      header,
      ...probes.map((probe) => probe.ok ? `Reply from ${targetIp}: bytes=32 ${timeText(probe.time)} TTL=${ttl}` : "Request timed out."),
      "",
      `Ping statistics for ${targetIp}:`,
      `    Packets: Sent = ${probes.length}, Received = ${received}, Lost = ${probes.length - received} (${loss}% loss),`,
      ...(times.length ? [
        "Approximate round trip times in milli-seconds:",
        `    Minimum = ${Math.min(...times)}ms, Maximum = ${Math.max(...times)}ms, Average = ${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}ms`
      ] : [])
    ];
  }
  if (packet.result !== "Success") {
    const generalFailure = /仿真未运行|源设备未启动/.test(packet.reason || "");
    const hostUnreachable = /缺少|没有可承载|没有可达|VLAN|Console|路由/.test(packet.reason || "");
    const line = generalFailure
      ? "PING: transmit failed. General failure."
      : (hostUnreachable ? `Reply from ${packet.sourceIp || "0.0.0.0"}: Destination host unreachable.` : "Request timed out.");
    return [
      header,
      line,
      line,
      line,
      line,
      "",
      `Ping statistics for ${targetIp}:`,
      "    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),"
    ];
  }
  const times = [0, 1, 2, 1].map((extra) => packet.delay + extra);
  const ttl = Math.max(1, 128 - Math.max(0, String(packet.path || "").split(" -> ").filter(Boolean).length - 1));
  const timeText = (time) => time <= 1 ? "time<1ms" : `time=${time}ms`;
  return [
    header,
    ...times.map((time) => `Reply from ${targetIp}: bytes=32 ${timeText(time)} TTL=${ttl}`),
    "",
    `Ping statistics for ${targetIp}:`,
    "    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),",
    "Approximate round trip times in milli-seconds:",
    `    Minimum = ${Math.min(...times)}ms, Maximum = ${Math.max(...times)}ms, Average = ${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}ms`
  ];
}

function formatVrpPing(packet, dest) {
  const targetIp = packet.destIp || dest.interfaces.find((iface) => iface.ip)?.ip || dest.name;
  const probes = Array.isArray(packet.probes) ? packet.probes.slice(0, 5) : [];
  if (probes.length) {
    const received = probes.filter((probe) => probe.ok).length;
    const times = probes.filter((probe) => probe.ok).map((probe) => probe.time);
    const loss = ((1 - received / probes.length) * 100).toFixed(2);
    return [
      `PING ${targetIp}: 56  data bytes, press CTRL_C to break`,
      ...probes.map((probe, index) => probe.ok
        ? `    Reply from ${targetIp}: bytes=56 Sequence=${index + 1} ttl=254 time=${probe.time} ms`
        : "    Request time out"),
      "",
      `--- ${targetIp} ping statistics ---`,
      `    ${probes.length} packet(s) transmitted`,
      `    ${received} packet(s) received`,
      `    ${loss}% packet loss`,
      ...(times.length ? [`    round-trip min/avg/max = ${Math.min(...times)}/${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}/${Math.max(...times)} ms`] : [])
    ].join("\n");
  }
  if (packet.result !== "Success") {
    return [
      `PING ${targetIp}: 56  data bytes, press CTRL_C to break`,
      "    Request time out",
      "    Request time out",
      "    Request time out",
      "    Request time out",
      "    Request time out",
      "",
      `--- ${targetIp} ping statistics ---`,
      "    5 packet(s) transmitted",
      "    0 packet(s) received",
      "    100.00% packet loss"
    ].join("\n");
  }
  const times = [0, 1, 2, 1, 0].map((extra) => packet.delay + extra);
  return [
    `PING ${targetIp}: 56  data bytes, press CTRL_C to break`,
    ...times.map((time, index) => `    Reply from ${targetIp}: bytes=56 Sequence=${index + 1} ttl=254 time=${time} ms`),
    "",
    `--- ${targetIp} ping statistics ---`,
    "    5 packet(s) transmitted",
    "    5 packet(s) received",
    "    0.00% packet loss",
    `    round-trip min/avg/max = ${Math.min(...times)}/${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}/${Math.max(...times)} ms`
  ].join("\n");
}

function startWindowDrag(event, win) {
  event.preventDefault();
  const rect = win.getBoundingClientRect();
  windowDrag = {
    el: win,
    dx: event.clientX - rect.left,
    dy: event.clientY - rect.top,
    startLeft: rect.left,
    startTop: rect.top,
    nextLeft: rect.left,
    nextTop: rect.top,
    raf: 0
  };
  win.classList.add("dragging");
  document.body.classList.add("window-dragging");
}

function onWindowDrag(event) {
  if (!windowDrag) return;
  windowDrag.nextLeft = clamp(event.clientX - windowDrag.dx, 0, window.innerWidth - 120);
  windowDrag.nextTop = clamp(event.clientY - windowDrag.dy, 0, window.innerHeight - 80);
  if (windowDrag.raf) return;
  windowDrag.raf = requestAnimationFrame(() => {
    if (!windowDrag) return;
    const x = windowDrag.nextLeft - windowDrag.startLeft;
    const y = windowDrag.nextTop - windowDrag.startTop;
    windowDrag.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    windowDrag.raf = 0;
  });
}

function stopWindowDrag() {
  if (windowDrag) {
    if (windowDrag.raf) cancelAnimationFrame(windowDrag.raf);
    windowDrag.el.style.left = `${windowDrag.nextLeft}px`;
    windowDrag.el.style.top = `${windowDrag.nextTop}px`;
    windowDrag.el.style.transform = "";
    windowDrag.el.classList.remove("dragging");
    saveUiState();
  }
  document.body.classList.remove("window-dragging");
  windowDrag = null;
}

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
  document.querySelectorAll("[data-bulk-focus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selected = { kind: "node", id: btn.dataset.bulkFocus };
      state.multiSelected = [];
      state.multiAnnotations = [];
      renderAll();
    });
  });
  document.querySelectorAll("[data-bulk-focus-text]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selected = { kind: "annotation", id: btn.dataset.bulkFocusText };
      state.multiSelected = [];
      state.multiAnnotations = [];
      renderAll();
    });
  });
}

function bulkPower(running) {
  const nodes = state.multiSelected.map(getNode).filter(Boolean);
  if (!nodes.length) return toast("当前选择中没有设备。");
  nodes.forEach((node) => (node.running = running));
  syncSimulationStateFromDevices();
  log(running ? "ok" : "warn", "BULK", `${running ? "启动" : "关机"} ${nodes.length} 台设备`);
  renderAll();
}

async function bulkDelete() {
  const ids = new Set(state.multiSelected);
  const noteIds = new Set(state.multiAnnotations);
  const items = [...ids, ...noteIds];
  if (!items.length) return;
  if (window.EnspEnhancements?.confirmBatchDelete) {
    const ok = await window.EnspEnhancements.confirmBatchDelete(items, "对象");
    if (!ok) return;
  }
  ids.forEach(closeNodeWindows);
  state.nodes = state.nodes.filter((node) => !ids.has(node.id));
  state.links = state.links.filter((link) => !ids.has(link.a) && !ids.has(link.b));
  rebuildLinkIndex();
  state.annotations = state.annotations.filter((note) => !noteIds.has(note.id));
  log("warn", "BULK", `删除 ${ids.size} 台设备、${noteIds.size} 个文本标注`);
  state.multiSelected = [];
  state.multiAnnotations = [];
  state.selected = null;
  renderAll();
}

function topologyInspector() {
  const running = state.nodes.filter((n) => n.running).length;
  const projects = savedProjects();
  return `
    <div class="field"><label>项目名称</label><input id="projectNameInput" value="${escapeHtml(state.project.name)}" /></div>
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
    const iface = node.interfaces.find(activeIpInterface);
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

function bindTopologyInspector() {
  $("projectNameInput")?.addEventListener("change", (e) => {
    state.project.name = e.target.value.trim() || "Untitled.lab";
    $("projectName").textContent = state.project.name;
    scheduleAutosave(true);
  });
  $("saveNamedProject")?.addEventListener("click", saveProject);
  $("saveProjectCopy")?.addEventListener("click", saveProjectCopy);
  $("exportEnsPNamedProject")?.addEventListener("click", exportEnsPFolder);
  $("loadNamedProject")?.addEventListener("click", loadSelectedProject);
  $("deleteNamedProject")?.addEventListener("click", deleteSelectedProject);
  $("applyStageSize")?.addEventListener("click", applyStageSizeFromInspector);
  $("growStageSize")?.addEventListener("click", () => {
    resizeStage(state.stage.width + 400, state.stage.height + 250);
    toast("画布已扩大。");
  });
  $("clearPackets")?.addEventListener("click", () => {
    state.packets = [];
    log("info", "PACKET", "清空报文记录");
    renderAll();
  });
  $("clearAll")?.addEventListener("click", () => loadTemplate("empty"));
}

function applyStageSizeFromInspector() {
  const width = Number($("stageWidthInput")?.value);
  const height = Number($("stageHeightInput")?.value);
  resizeStage(width, height);
}

function resizeStage(width, height) {
  state.stage = normalizeStageSize({ width, height });
  state.nodes.forEach((node) => {
    node.x = clamp(node.x, 16, maxNodeX());
    node.y = clamp(node.y, 16, maxNodeY());
  });
  log("info", "CANVAS", `画布大小 ${state.stage.width} x ${state.stage.height}`);
  renderAll();
}

function nodeInspector(node) {
  const firstIp = node.interfaces.find((i) => i.ip) || node.interfaces[0];
  return `
    <div class="field"><label>名称</label><input id="nodeName" value="${escapeHtml(node.name)}" /></div>
    <div class="field"><label>型号</label><input value="${escapeHtml(node.model)}" disabled /></div>
    <div class="field"><label>管理地址</label><input id="nodeIp" value="${escapeHtml(firstIp.ip)}" placeholder="192.168.1.1" /></div>
    <div class="field"><label>掩码/前缀</label><input id="nodeMask" value="${escapeHtml(firstIp.mask)}" placeholder="24 或 255.255.255.0" /></div>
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
  return `<div class="port-row"><strong>${escapeHtml(port.name)}</strong><span>${escapeHtml(port.ip || "未配置")} ${escapeHtml(vlanBadge)}</span><button data-port="${index}">${port.status === "up" ? "Up" : "Down"}</button></div>`;
}

function bindNodeInspector(node) {
  $("nodeName").addEventListener("input", (e) => {
    const before = node.rawConfig && buildStructuredConfig(node);
    node.name = e.target.value || node.name;
    syncEditedConfig(node, before);
    renderDevices();
    renderConfig();
    updatePrompt();
  });
  $("nodeIp").addEventListener("change", (e) => {
    const iface = node.interfaces.find((i) => i.ip) || node.interfaces[0];
    if (!applyInterfaceInput(node, iface, e.target.value.trim(), iface.mask)) return void (e.target.value = iface.ip);
    renderAll();
  });
  $("nodeMask").addEventListener("change", (e) => {
    const iface = node.interfaces.find((i) => i.ip) || node.interfaces[0];
    if (!applyInterfaceInput(node, iface, iface.ip, e.target.value.trim())) return void (e.target.value = iface.mask);
    renderAll();
  });
  $("nodeNotes").addEventListener("change", (e) => {
    node.notes = e.target.value;
  });
  $("nodePower").addEventListener("click", () => {
    setNodePower(node, !node.running);
    log(node.running ? "ok" : "warn", "POWER", `${node.name} ${node.running ? "started" : "stopped"}`);
    renderAll();
  });
  $("openCli").addEventListener("click", () => {
    if (!requireNodeRunning(node)) return;
    setTab("cli");
  });
  $("toggleOspf").addEventListener("click", () => toggleProtocol(node, "OSPF"));
  $("toggleVlan").addEventListener("click", () => toggleProtocol(node, "VLAN"));
  $("deleteNode").addEventListener("click", () => deleteNode(node.id));
  document.querySelectorAll("[data-port]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const before = node.rawConfig && buildStructuredConfig(node);
      const port = node.interfaces[Number(btn.dataset.port)];
      port.status = port.status === "up" ? "down" : "up";
      syncEditedConfig(node, before);
      log("info", "IFACE", `${node.name} ${port.name} ${port.status}`);
      renderAll();
    });
  });
}

function linkInspector(link) {
  const a = getNode(link.a);
  const b = getNode(link.b);
  const diagnostic = linkDiagnostic(link);
  const aPort = a ? findExistingInterface(a, link.aPort) : null;
  const bPort = b ? findExistingInterface(b, link.bPort) : null;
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
  ["Bandwidth", "Latency", "Loss"].forEach((key) => {
    $(`link${key}`).addEventListener("change", (e) => {
      const value = Number(e.target.value);
      link[key.toLowerCase()] = key === "Loss"
        ? clamp(value || 0, 0, 100)
        : (key === "Bandwidth" ? Math.max(1, value || 1) : Math.max(0, value || 0));
      renderAll();
    });
  });
  $("linkCable").addEventListener("change", (e) => {
    link.cable = e.target.value;
    link.bandwidth = link.cable === "Serial" ? 2 : link.cable === "Console" ? 1 : link.cable === "Fiber" ? 10000 : link.cable === "Copper" ? 1000 : link.bandwidth;
    renderAll();
  });
  $("linkAPort")?.addEventListener("change", (e) => {
    link.aPort = e.target.value;
    renderAll();
  });
  $("linkBPort")?.addEventListener("change", (e) => {
    link.bPort = e.target.value;
    renderAll();
  });
  $("toggleLink").addEventListener("click", () => {
    link.status = link.status === "up" ? "down" : "up";
    log(link.status === "up" ? "ok" : "warn", "LINK", `${link.id} ${link.status}`);
    renderAll();
  });
  $("deleteLink").addEventListener("click", () => deleteLink(link.id));
  document.querySelectorAll("[data-link-focus]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.dataset.linkFocus) return;
      state.selected = { kind: "node", id: btn.dataset.linkFocus };
      centerNode(btn.dataset.linkFocus);
      renderAll();
    });
  });
}

function annotationInspector(note) {
  return `
    <div class="field"><label>文本</label><textarea id="annotationText">${escapeHtml(note.text)}</textarea></div>
    <div class="pc-form">
      <div class="field"><label>X</label><input id="annotationX" type="number" value="${Math.round(note.x)}" /></div>
      <div class="field"><label>Y</label><input id="annotationY" type="number" value="${Math.round(note.y)}" /></div>
    </div>
    <div class="button-row">
      <button id="applyAnnotation" class="primary-btn">应用</button>
      <button id="deleteAnnotation" class="danger-btn">删除标注</button>
    </div>`;
}

function bindAnnotationInspector(note) {
  $("applyAnnotation").addEventListener("click", () => {
    note.text = $("annotationText").value.trim() || note.text;
    note.x = clamp(Number($("annotationX").value) || note.x, 16, maxNodeX());
    note.y = clamp(Number($("annotationY").value) || note.y, 16, maxNodeY());
    renderAll();
  });
  $("deleteAnnotation").addEventListener("click", () => deleteAnnotation(note.id));
}

function renderConfig() {
  const selectedNode = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  if (state.cliNodeId !== selectedNode?.id) resetCliView(selectedNode?.id);
  $("configEditor").value = selectedNode ? buildConfig(selectedNode) : buildTopologyConfig();
  updatePrompt();
}

function buildConfig(node) {
  return node.rawConfig || buildStructuredConfig(node);
}

// 按视图和命令分组，便于将已建模字段的变化写回原文，而不重建未涉及的配置段。
function indexConfigFields(text) {
  const lines = text.split(/\r?\n/);
  const fields = new Map(), headings = new Map();
  const natCommands = [];
  let section = "", seq = 0;
  lines.forEach((raw, index) => {
    const line = normalizeConfigLine(raw).replace(/\s+/g, " ");
    if (!line) return;
    if (/^(?:#|quit$|return$)/i.test(line)) {
      section = "";
      return;
    }
    const command = line.toLowerCase();
    let key = command;
    if (/^(interface |ip pool |user-interface |acl |aaa$|ospf(?: \d+)?(?: router-id \S+)?$|rip(?: \d+)?$|vlan \d+$)/.test(command)) {
      if (command.startsWith("interface ")) section = `interface ${normalizeInterfaceName(line.slice(10))}`;
      else if (command.startsWith("acl ")) section = `acl ${parseAclNumber(line)}`;
      else if (command.startsWith("ospf")) section = "ospf";
      else if (command.startsWith("rip")) section = "rip";
      else if (command.startsWith("vlan ")) section = `vlan ${command.split(" ")[1]}`;
      else section = command.startsWith("ip pool ") ? line : command;
      headings.set(section, index);
      key = "@";
      seq = 0;
    } else if (/^(?:undo )?nat(?: |$)/.test(command)) {
      natCommands.push({ section, index, command });
      key = command.match(/^(?:undo )?(nat (?:outbound|address-group) \d+)\b/)?.[1] || command;
    } else if (/^(sysname |ip route-static |vlan batch |dhcp enable$|bpdu enable$)/.test(command)) {
      section = "";
      if (command.startsWith("sysname ")) key = "sysname";
      if (command.startsWith("vlan ")) key = "vlan";
      if (command.startsWith("ip route-static ")) {
        const parsed = parseStaticRouteCommand(line, false);
        if (parsed) key = `ip route-static ${parsed.route.dest} ${parsed.route.mask} ${parsed.route.nextHop}`;
      }
    } else if (section.startsWith("interface ")) {
      key = command.match(/^(?:ip address|description|traffic-filter (?:inbound|outbound)|ospf enable|dhcp select|vrrp vrid|eth-trunk|link-protocol)\b/)?.[0] || command;
      // 端口模式、增量放行与 undo 必须按完整顺序一起替换，避免原文残留的 all 或 undo 覆盖新值。
      if (/^(?:undo )?(?:port (?:default vlan|link-type|trunk (?:pvid|allow-pass) vlan|hybrid (?:(?:pvid|tagged|untagged) )?vlan)|mac-vlan enable)\b/.test(command)) key = "port vlan";
      if (/^(?:undo )?dot1q termination vid\b/.test(command)) key = "dot1q termination vid";
      if (/^(?:undo )?shutdown$/.test(command)) key = "shutdown";
      if (command.startsWith("ospf cost ")) key = "ospf cost";
      if (key === "ip address" && !/^ip address [\d.]+(?: [\d.]+)?$/.test(command)) key = command;
      if (key === "vrrp vrid") {
        const vrrp = parseVrrpCommand(command);
        key = vrrp ? `vrrp vrid ${vrrp.vrid}` : command;
      }
    } else if (section.startsWith("acl ") && command.startsWith("rule ")) {
      const number = command.match(/^rule (\d+) /)?.[1];
      const id = number === undefined ? seq + 5 : Number(number);
      seq = Math.max(seq, id);
      key = `rule ${id}`;
    } else if (section === "ospf" && /^(area|network) /.test(command)) key = "areas";
    else if (section === "rip") {
      if (command.startsWith("version ")) key = "version";
      else if (/^(?:undo )?summary$/.test(command)) key = "summary";
      else if (command.startsWith("network ")) key = command;
      else if (command.startsWith("silent-interface ")) key = command;
    } else if (section.startsWith("vlan ") && command.startsWith("mac-vlan mac-address ")) {
      key = `mac-vlan ${normalizeMac(command.split(" ")[2] || "")}`;
    }
    else if (section.startsWith("ip pool ")) key = command.split(" ")[0];
    else if (section.startsWith("user-interface ") && command.startsWith("authentication-mode ")) key = "authentication-mode";
    else if (section === "aaa" && command.startsWith("local-user ")) key = `local-user ${line.split(" ")[1]} ${command.split(" ")[2] || ""}`;
    const id = `${section}\t${key}`;
    if (!fields.has(id)) fields.set(id, { section, indices: [], values: [] });
    const field = fields.get(id);
    field.indices.push(index);
    field.values.push(raw);
  });
  return { lines, fields, headings, natCommands };
}

function syncEditedConfig(node, before) {
  if (!before || typeof node.rawConfig !== "string") return;
  const after = buildStructuredConfig(node);
  if (before === after) return; // 只进入已有视图、查看配置等不改变导入原文。
  const old = indexConfigFields(before), next = indexConfigFields(after), raw = indexConfigFields(node.rawConfig);
  const removed = new Set(), insertions = new Map(), additions = new Map();
  function append(map, key, values) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(...values);
  }
  for (const id of new Set([...old.fields.keys(), ...next.fields.keys()])) {
    const prev = old.fields.get(id), field = next.fields.get(id);
    if (prev?.values.join("\n") === field?.values.join("\n")) continue;
    const original = raw.fields.get(id);
    original?.indices.forEach((i) => removed.add(i));
    if (!field) continue;
    const { section } = field;
    const values = id === "\tvlan" ? [`vlan batch ${formatVlanBatch(node.vlans)}`] : field.values;
    if (original) append(insertions, original.indices[0], values);
    else if (id.includes("\tnat outbound ") && raw.headings.has(section)) {
      // 绑定按配置顺序匹配；不能把新绑定插到已有规则前面。
      const last = raw.natCommands.findLast((item) => item.section === section);
      append(insertions, (last?.index ?? raw.headings.get(section)) + 1, values);
    }
    else if (raw.headings.has(section)) append(insertions, raw.headings.get(section) + 1, values);
    else append(additions, section, values);
  }
  // 原文可能没有预置的物理接口；新字段必须带上所属视图，且在 return 之前写入。
  const extra = [];
  for (const [section, values] of additions) {
    const heading = next.lines[next.headings.get(section)];
    extra.push("#");
    if (heading && values[0] !== heading) extra.push(heading);
    extra.push(...values);
  }
  const end = raw.lines.findIndex((line) => /^return$/i.test(line.trim()));
  if (extra.length) append(insertions, end < 0 ? raw.lines.length : end, [...extra, "#"]);
  const lines = [];
  raw.lines.forEach((line, i) => {
    if (insertions.has(i)) lines.push(...insertions.get(i));
    if (!removed.has(i)) lines.push(line);
  });
  lines.push(...(insertions.get(raw.lines.length) || []));
  node.rawConfig = lines.join(node.rawConfig.includes("\r\n") ? "\r\n" : "\n");
}

function interfaceConfigLines(p) {
  return [
    `interface ${p.name}`,
    p.desc ? ` description ${p.desc}` : "",
    p.ip ? ` ip address ${p.ip} ${p.mask || "24"}` : "",
    ...interfaceVlanConfigLines(p),
    p.dot1q ? ` dot1q termination vid ${p.dot1q}` : "",
    p.arpBroadcast ? " arp broadcast enable" : "",
    p.ospf ? ` ospf enable ${p.ospf.process} area ${p.ospf.area}` : "",
    p.ospfCost ? ` ospf cost ${p.ospfCost}` : "",
    p.dhcpSelect ? ` dhcp select ${p.dhcpSelect}` : "",
    p.trafficFilters?.inbound ? ` traffic-filter inbound acl ${p.trafficFilters.inbound}` : "",
    p.trafficFilters?.outbound ? ` traffic-filter outbound acl ${p.trafficFilters.outbound}` : "",
    ...natOutboundConfig(p),
    p.stpEdged ? " stp edged-port enable" : "",
    p.vrrp ? ` vrrp vrid ${p.vrrp.vrid}${p.vrrp.virtualIp ? ` virtual-ip ${p.vrrp.virtualIp}` : ""}${p.vrrp.priority ? ` priority ${p.vrrp.priority}` : ""}` : "",
    p.ethTrunk ? ` eth-trunk ${p.ethTrunk}` : "",
    p.linkProtocol ? ` link-protocol ${p.linkProtocol}` : "",
    ...(p.ppp || []).map((line) => ` ${line}`),
    p.portSecurity ? ` ${p.portSecurity}` : "",
    p.status === "down" ? " shutdown" : " undo shutdown"
  ].filter(Boolean);
}

function stpConfigLines(node) {
  return [
    node.stp.enabled || node.protocols.STP || node.protocols.MSTP ? "stp enable" : "",
    node.stp.mode ? `stp mode ${node.stp.mode}` : "",
    node.stp.priority ? `stp priority ${node.stp.priority}` : "",
    node.stp.root ? `stp root ${node.stp.root}` : ""
  ].filter(Boolean);
}

function buildStructuredConfig(node) {
  const natGroups = natAddressGroupConfig(node);
  const lines = [
    "#",
    `sysname ${node.name}`,
    "#",
    ...(natGroups.length ? [...natGroups, "#"] : []),
    ...node.interfaces.flatMap((p) => [...interfaceConfigLines(p), "#"]),
    ...vlanConfig(node),
    ...ospfConfig(node.ospf),
    ...ripConfig(ensureRipStore(node)),
    ...aclConfig(node),
    ...stpConfigLines(node),
    node.modeCommand || "",
    ...(node.trunkPorts || []).map((item) => `trunkport ${item}`),
    node.dhcpEnabled ? "dhcp enable" : "",
    ...node.dhcpPools.map((pool) => [
      `ip pool ${pool.name}`,
      pool.network ? ` network ${pool.network} mask ${pool.mask}` : "",
      pool.gateway ? ` gateway-list ${pool.gateway}` : "",
      pool.dns ? ` dns-list ${pool.dns}` : "",
      "#"
    ].filter(Boolean).join("\n")),
    node.aaaEnabled ? "aaa" : "",
    ...node.users.flatMap((user) => [
      ` local-user ${user.name}${user.password ? ` password ${user.passwordType || "cipher"} ${user.password}` : ""}`,
      user.serviceType ? ` local-user ${user.name} service-type ${user.serviceType}` : "",
      user.privilege ? ` local-user ${user.name} privilege level ${user.privilege}` : ""
    ].filter(Boolean)),
    ...node.userInterfaces.map((ui) => [
      `user-interface ${ui.name}`,
      ui.authenticationMode ? ` authentication-mode ${ui.authenticationMode}` : "",
      "#"
    ].filter(Boolean).join("\n")),
    node.bpduEnabled ? "bpdu enable" : "",
    node.bpduEnabled ? "#" : "",
    ...serverServiceConfig(node),
    ...Object.entries(node.protocols).filter(([, enabled]) => enabled).flatMap(([p]) => protocolConfig(p, node)),
    ...node.routes.filter(routeDisplayable).map(staticRouteConfigLine),
    "#",
    "return"
  ];
  return lines.filter(Boolean).join("\n");
}

function ospfConfig(ospf) {
  const areas = new Set([...ospf.areas, ...ospf.networks.map((n) => n.area || "0")]);
  if (!ospf.process && !ospf.routerId && !areas.size) return [];
  const lines = [`ospf ${ospf.process || "1"}${ospf.routerId ? ` router-id ${ospf.routerId}` : ""}`];
  for (const area of areas) {
    lines.push(` area ${area}`);
    for (const n of ospf.networks) {
      if ((n.area || "0") === area) lines.push(`  network ${n.network} ${n.wildcard}`);
    }
  }
  return [...lines, "#"];
}

function vlanConfig(node) {
  const macBindings = ensureMacVlans(node);
  const ids = [...new Set([...(node.vlans || []).map(String), ...macBindings.map((item) => String(item.vlan))])];
  return ids.flatMap((vlan) => {
    const lines = [`vlan ${vlan}`];
    macBindings.filter((item) => String(item.vlan) === vlan).forEach((item) => {
      lines.push(` mac-vlan mac-address ${item.mac}${item.priority ? ` priority ${item.priority}` : ""}`);
    });
    lines.push("#");
    return lines;
  });
}

function ripConfig(rip) {
  if (!rip.process && !rip.version && !rip.undoSummary && !rip.networks.length && !rip.silentInterfaces.length) return [];
  const lines = [`rip ${rip.process || "1"}`];
  if (rip.version) lines.push(` version ${rip.version}`);
  if (rip.undoSummary) lines.push(" undo summary");
  rip.networks.forEach((net) => lines.push(` network ${net}`));
  rip.silentInterfaces.forEach((iface) => lines.push(` silent-interface ${iface}`));
  lines.push("#");
  return lines;
}

function aclConfig(node) {
  const acls = ensureAclStore(node);
  return Object.keys(acls).sort().flatMap((id) => [
    `acl number ${id}`,
    ...acls[id].rules.sort((a, b) => a.seq - b.seq).map((rule) => ` ${formatAclRule(rule)}`),
    "#"
  ]);
}

function serverServiceConfig(node) {
  if (node.type !== "server") return [];
  const services = ensureServerServices(node);
  return [
    "# server services",
    services.http.enabled ? `http server enable port ${services.http.port} root ${services.http.root}` : "undo http server enable",
    services.ftp.enabled ? `ftp server enable port ${services.ftp.port} root ${services.ftp.root}` : "undo ftp server enable",
    services.ftp.enabled ? `ftp local-user ${services.ftp.user} password ${services.ftp.password}` : "",
    services.dns.enabled ? "dns server enable" : "undo dns server enable",
    ...Object.entries(services.dns.records).map(([host, ip]) => `dns static ${host} ${ip}`),
    "#"
  ].filter(Boolean);
}

function buildTopologyConfig() {
  return state.nodes.map((node) => `### ${node.name} (${node.model}) ###\n${buildConfig(node)}`).join("\n\n");
}

function protocolConfig(protocol, node) {
  const p = protocol.toUpperCase();
  // 进程、区域、网段和 VLAN 已由真实配置生成，协议开关不能追加示例值。
  if (["OSPF", "VLAN", "RIP", "NAT", "STP", "MSTP"].includes(p)) return [];
  if (p === "WLAN") return [`wlan`, ` ssid-profile name ${node.name}_ssid`, "  ssid ENSP-Web", "#"];
  return [`# ${protocol} enabled`, "#"];
}

function applyConfig() {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  if (!node) {
    toast("请选择一台设备后再应用配置。");
    return;
  }
  node.rawConfig = $("configEditor").value;
  parseConfig(node, $("configEditor").value);
  log("ok", "CONFIG", `${node.name} 配置已应用`);
  renderAll();
}

function parseConfig(node, text) {
  let current = null;
  let currentAcl = null;
  let currentUi = null;
  let currentVlan = "";
  let ospfMode = false;
  let ospfArea = "";
  let ripMode = false;
  let poolMode = false;
  let poolName = "";
  node.routes = [];
  node.acls = {};
  delete node.aclRules;
  node.vlans = [];
  node.macVlans = [];
  node.ospf = { process: "", routerId: "", areas: [], networks: [] };
  node.natAddressGroups = [];
  node.rip = defaultRipState();
  node.dhcpPools = [];
  node.dhcpEnabled = false;
  delete node.dhcpLease;
  node.aaaEnabled = false;
  node.users = [];
  node.userInterfaces = [];
  node.trunkPorts = [];
  node.modeCommand = "";
  node.bpduEnabled = false;
  node.stp = { enabled: false, mode: "", priority: "", root: "" };
  ["OSPF", "RIP", "ISIS", "BGP", "VLAN", "STP", "NAT", "WLAN", "ACL", "Static"].forEach((p) => { node.protocols[p] = false; });
  (node.interfaces || []).forEach((p) => {
    p.ip = "";
    p.mask = "";
    p.vlan = "";
    p.pvid = "";
    p.linkType = "access";
    p.trunkAllow = [];
    delete p.trunkAllowEmpty;
    p.hybridUntagged = [];
    p.hybridTagged = [];
    p.macVlanEnabled = false;
    p.dot1q = "";
    p.ospf = null;
    delete p.ospfCost;
    p.natOutbound = [];
    p.dhcpSelect = "";
    p.arpBroadcast = false;
    p.desc = "";
    p.status = "up";
    p.trafficFilters = {};
    p.stpEdged = false;
    p.vrrp = null;
    p.ethTrunk = "";
    p.linkProtocol = "";
    p.ppp = [];
    p.portSecurity = "";
  });
  text.split(/\r?\n/).map(normalizeConfigLine).forEach((line) => {
    if (!line) return;
    // 仅匹配关键字时折叠大小写；名称、描述、密码及未识别行仍使用原文。
    const lower = line.toLowerCase().replace(/\s+/g, " ");
    if (line.startsWith("#") || lower === "quit" || lower === "return") {
      current = null;
      currentAcl = null;
      currentUi = null;
      currentVlan = "";
      ospfMode = false;
      ripMode = false;
      poolMode = false;
      return;
    }
    if (/^(?:undo )?nat address-group\b/.test(lower)) {
      current = null;
      currentAcl = null;
      currentUi = null;
      currentVlan = "";
      ospfMode = false;
      ripMode = false;
      poolMode = false;
    }
    const view = {
      mode: current ? "interface" : (currentVlan ? "vlan" : (ripMode ? "rip" : (ospfMode ? "ospf" : (poolMode ? "ip-pool" : "system")))),
      iface: current?.name || "",
      vlan: currentVlan,
      rip: node.rip.process,
      importing: true
    };
    if (applyNatCliCommand(node, view, line, lower).handled) return;
    if (applyStaticRouteCliCommand(node, view, line, lower).handled) return;
    const vlanResult = applySwitchVlanCliCommand(node, view, line, lower);
    if (vlanResult.handled) {
      if (/^vlan\s+/.test(lower)) {
        current = null;
        currentAcl = null;
        ospfMode = false;
        ripMode = false;
        poolMode = false;
        currentVlan = vlanResult.error || /^vlan\s+batch\b/.test(lower) ? "" : view.vlan;
      } else if (currentVlan && view.mode !== "vlan") currentVlan = "";
      return;
    }
    if (applyRipCliCommand(node, view, line, lower).handled) {
      if (view.mode === "rip") {
        current = null;
        currentAcl = null;
        currentVlan = "";
        ospfMode = false;
        poolMode = false;
        ripMode = true;
      } else if (/^undo\s+rip\b/i.test(lower)) {
        ripMode = false;
      }
      return;
    }
    if (applyUndoConfigCommand(node, { mode: current ? "interface" : (ospfMode ? "ospf" : (poolMode ? "ip-pool" : "")), iface: current?.name || "" }, line, lower)) return;
    if (applyTutorialCommand(node, view, line, lower)) return;
    if (lower.startsWith("sysname ")) node.name = line.slice(8).trim();
    if (lower.startsWith("interface ")) {
      current = findInterfaceByName(node, line.slice(10).trim());
      currentAcl = null;
      currentVlan = "";
      ospfMode = false;
      ripMode = false;
      poolMode = false;
    }
    if (/^acl(\s+number)?\s+/i.test(line)) {
      const aclId = parseAclNumber(line);
      currentAcl = aclId ? getAcl(node, aclId) : null;
      current = null;
      currentVlan = "";
      ospfMode = false;
      ripMode = false;
      poolMode = false;
    }
    if (lower.startsWith("user-interface ")) currentUi = getUserInterface(node, line.slice(15).trim());
    if (current && lower.startsWith("ip address ")) {
      const [, , ip, mask, extra] = line.split(/\s+/);
      if (!extra && validInterfaceAddress(ip, mask)) Object.assign(current, { ip, mask: mask || "" });
    }
    if (current && lower === "arp broadcast enable") current.arpBroadcast = true;
    if (current && /^ospf cost \d+$/.test(lower)) setOspfCost(current, lower);
    if (current && lower.startsWith("ospf enable ")) {
      const parts = line.split(/\s+/);
      current.ospf = { process: parts[2] || "1", area: parts[4] || "0" };
      node.protocols.OSPF = true;
    }
    if (current && lower === "dhcp select global") {
      current.dhcpSelect = "global";
      node.dhcpEnabled = true;
    }
    if (current && lower.startsWith("traffic-filter ")) {
      const match = line.match(/^traffic-filter\s+(inbound|outbound)\s+acl\s+([A-Za-z0-9_-]+)/i);
      if (match) {
        current.trafficFilters = current.trafficFilters || {};
        current.trafficFilters[match[1].toLowerCase()] = match[2];
        getAcl(node, match[2]);
      }
    }
    if (currentAcl && lower.startsWith("rule ")) {
      const rule = parseAclRule(line, (currentAcl.rules.at(-1)?.seq || 0) + 5);
      if (rule) {
        currentAcl.rules = currentAcl.rules.filter((item) => item.seq !== rule.seq);
        currentAcl.rules.push(rule);
        currentAcl.rules.sort((a, b) => a.seq - b.seq);
        node.protocols.ACL = true;
      }
    }
    if (current && lower === "shutdown") current.status = "down";
    if (current && lower === "undo shutdown") current.status = "up";
    // 只匹配全局视图的 "ospf [进程号] [router-id x]"，不要误吞接口下的 "ospf enable/cost ..."
    if (!current && /^ospf(\s+\d+)?(\s+router-id\s+\S+)?$/i.test(line)) {
      node.protocols.OSPF = true;
      ospfArea = "";
      poolMode = false;
      ripMode = false;
      currentVlan = "";
      const parts = line.split(/\s+/);
      if (parts[1] && /^[0-9]+$/.test(parts[1])) node.ospf.process = parts[1];
      const routerIdIndex = parts.findIndex((p) => p.toLowerCase() === "router-id");
      if (routerIdIndex >= 0) node.ospf.routerId = parts[routerIdIndex + 1] || "";
      current = null;
      currentAcl = null;
      ospfMode = true;
    }
    if (ospfMode && lower.startsWith("area ")) {
      const area = line.split(/\s+/)[1] || "0";
      if (ospfAreaId(area) !== null) {
        ospfArea = area;
        if (!node.ospf.areas.includes(ospfArea)) node.ospf.areas.push(ospfArea);
      }
    }
    if (ospfMode && lower.startsWith("network ")) {
      const parts = line.split(/\s+/);
      const [, network, wildcard] = parts;
      const area = ospfArea || "0";
      if (parts.length === 3 && validIpv4(network) && (wildcard === "0" || validIpv4(wildcard)) &&
          !node.ospf.networks.some((n) => n.area === area && n.network === network && n.wildcard === wildcard)) {
        node.ospf.networks.push({ network, wildcard, area });
      }
    }
    if (lower === "bpdu enable") {
      node.bpduEnabled = true;
      node.protocols.STP = true;
    }
    if (lower.startsWith("wlan")) node.protocols.WLAN = true;
    if (lower === "dhcp enable") node.dhcpEnabled = true;
    if (lower.startsWith("ip pool ")) {
      poolName = line.slice(8).trim();
      getDhcpPool(node, poolName);
      poolMode = true;
      current = null;
      currentAcl = null;
      currentVlan = "";
      ospfMode = false;
      ripMode = false;
    }
    if (poolMode && lower.startsWith("network ")) setPoolNetwork(getDhcpPool(node, poolName), line);
    if (poolMode && lower.startsWith("gateway-list ")) getDhcpPool(node, poolName).gateway = line.slice(13).trim();
    if (poolMode && lower.startsWith("dns-list ")) getDhcpPool(node, poolName).dns = line.slice(9).trim();
    if (lower === "aaa") node.aaaEnabled = true;
    if (lower.startsWith("local-user ")) {
      node.aaaEnabled = true;
      applyLocalUserCommand(node, line);
    }
    if (applyServerConfigLine(node, line)) return;
    if (lower.startsWith("authentication-mode ")) {
      const ui = currentUi || getUserInterface(node, "vty 0 4");
      ui.authenticationMode = line.split(/\s+/).pop();
    }
  });
}

function applyServerConfigLine(node, line) {
  if (node.type !== "server") return false;
  const services = ensureServerServices(node);
  const lower = line.toLowerCase();
  if (lower.startsWith("http server enable")) {
    services.http.enabled = true;
    services.http.port = Number(line.match(/\bport\s+(\d+)/i)?.[1]) || services.http.port || 80;
    services.http.root = line.match(/\broot\s+(.+)$/i)?.[1]?.trim() || services.http.root;
    node.protocols.HTTP = true;
    return true;
  }
  if (lower === "undo http server enable") {
    services.http.enabled = false;
    node.protocols.HTTP = false;
    return true;
  }
  if (lower.startsWith("ftp server enable")) {
    services.ftp.enabled = true;
    services.ftp.port = Number(line.match(/\bport\s+(\d+)/i)?.[1]) || services.ftp.port || 21;
    services.ftp.root = line.match(/\broot\s+(.+)$/i)?.[1]?.trim() || services.ftp.root;
    node.protocols.FTP = true;
    return true;
  }
  if (lower === "undo ftp server enable") {
    services.ftp.enabled = false;
    node.protocols.FTP = false;
    return true;
  }
  if (lower.startsWith("ftp local-user ")) {
    const parts = line.split(/\s+/);
    services.ftp.user = parts[2] || services.ftp.user;
    const passwordIndex = parts.findIndex((part) => part.toLowerCase() === "password");
    if (passwordIndex >= 0) services.ftp.password = parts.slice(passwordIndex + 1).join(" ") || services.ftp.password;
    return true;
  }
  if (lower === "dns server enable") {
    services.dns.enabled = true;
    node.protocols.DNS = true;
    return true;
  }
  if (lower === "undo dns server enable") {
    services.dns.enabled = false;
    node.protocols.DNS = false;
    return true;
  }
  if (lower.startsWith("dns static ")) {
    const [, , host, ip] = line.split(/\s+/);
    if (host && ip) {
      services.dns.records[host.toLowerCase()] = ip;
      services.dns.enabled = true;
      node.protocols.DNS = true;
    }
    return true;
  }
  return false;
}

function normalizeConfigLine(line) {
  let text = String(line || "").trim();
  if (!text) return "";
  text = text.replace(/^<[^>]+>\s*/, "").replace(/^\[[^\]]+\]\s*/, "").trim();
  if (!text || /^[-=]{3,}$/.test(text)) return "";
  if (/^(\/\/|!)/.test(text)) return "";
  return text;
}

function submitCli(event) {
  event.preventDefault();
  const input = $("cliInput");
  const cmd = input.value.trim();
  if (!cmd) return;
  state.cliHistory.push(cmd);
  state.cliIndex = state.cliHistory.length;
  input.value = "";
  addTerminal(`${promptText()} ${cmd}`);
  runCommand(cmd);
}

function cliKeydown(event) {
  if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "ArrowUp") state.cliIndex = Math.max(0, state.cliIndex - 1);
  if (event.key === "ArrowDown") state.cliIndex = Math.min(state.cliHistory.length, state.cliIndex + 1);
  $("cliInput").value = state.cliHistory[state.cliIndex] || "";
  requestAnimationFrame(() => $("cliInput").setSelectionRange($("cliInput").value.length, $("cliInput").value.length));
}

function expandCliCommand(cmd) {
  let text = cmd.trim().replace(/\s+/g, " ");
  text = text.replace(/\s+-\s+/g, "-");
  const lower = text.toLowerCase();
  if (/^sys$|^sys\s*$/.test(lower)) return "system-view";
  if (/^q$|^quit$/.test(lower)) return "quit";
  if (/^dis\s+/.test(lower)) text = text.replace(/^dis\s+/i, "display ");
  if (/^disp\s+/.test(lower)) text = text.replace(/^disp\s+/i, "display ");
  if (/^int\s+/.test(lower)) text = text.replace(/^int\s+/i, "interface ");
  if (/^inter\s+/.test(lower)) text = text.replace(/^inter\s+/i, "interface ");
  if (/^ip add\s+/.test(text.toLowerCase())) text = text.replace(/^ip add\s+/i, "ip address ");
  if (/^trunk allow-pass vlan\s+/.test(text.toLowerCase())) text = text.replace(/^trunk allow-pass vlan\s+/i, "port trunk allow-pass vlan ");
  if (/^un sh$|^undo sh$|^undo shutdown$/.test(text.toLowerCase())) return "undo shutdown";
  if (/^sh$|^shutdown$/.test(text.toLowerCase())) return "shutdown";
  if (/^vlan b\s+/.test(text.toLowerCase())) text = text.replace(/^vlan b\s+/i, "vlan batch ");
  if (/^ver\s+/.test(text.toLowerCase())) text = text.replace(/^ver\s+/i, "version ");
  if (/^(?:un|undo)\s+sum(?:mary)?$/.test(text.toLowerCase())) return "undo summary";
  if (/^traceroute\s+/.test(text.toLowerCase())) text = text.replace(/^traceroute\s+/i, "tracert ");
  if (/^ip route static\s+/.test(text.toLowerCase())) text = text.replace(/^ip route static\s+/i, "ip route-static ");
  if (/^ip route\s+/.test(text.toLowerCase())) text = text.replace(/^ip route\s+/i, "ip route-static ");
  if (/^undo ip route static\s+/.test(text.toLowerCase())) text = text.replace(/^undo ip route static\s+/i, "undo ip route-static ");
  if (/^undo ip route\s+/.test(text.toLowerCase())) text = text.replace(/^undo ip route\s+/i, "undo ip route-static ");
  if (/^interface\s+/.test(text.toLowerCase())) {
    const name = text.slice(text.indexOf(" ") + 1).trim();
    text = `interface ${expandInterfaceAlias(name)}`;
  }
  const normalized = text.toLowerCase();
  if (/^display\s+(cu|cur)$/.test(normalized)) return "display current-configuration";
  if (/^display\s+ip\s+int\s+(br|brief)$/.test(normalized)) return "display ip interface brief";
  if (/^display\s+int\s+(br|brief)$/.test(normalized)) return "display interface brief";
  if (/^display\s+ip\s+route$/.test(normalized)) return "display ip routing-table";
  if (/^display\s+(g|ge|gi|gig|e|eth|ethernet)/.test(normalized)) {
    const name = text.replace(/^display\s+/i, "");
    return `display interface ${expandInterfaceAlias(name)}`;
  }
  return text;
}

function expandInterfaceAlias(name) {
  return String(name || "")
    .replace(/^g(?=\d)/i, "GE")
    .replace(/^ge(?=\d)/i, "GE")
    .replace(/^gi(?=\d)/i, "GigabitEthernet")
    .replace(/^gig(?=\d)/i, "GigabitEthernet")
    .replace(/^e(?=\d)/i, "Ethernet")
    .replace(/^eth(?=\d)/i, "Ethernet");
}

function runCommand(cmd) {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  cmd = expandCliCommand(cmd);
  const lower = cmd.toLowerCase();
  if (lower === "help" || lower === "?") {
    addTerminal(natCommandHelp());
    addTerminal("display this | display vlan | display mac-vlan | display rip [route] | display ip routing-table | display acl [all|number] | display traffic-filter applied-record | reset acl counter [number] | display/dis current-configuration | display interface g0/0/0 | display topology | system-view/sys | interface/int g0/0/0 | port link-type access|trunk|hybrid | port hybrid pvid|untagged|tagged vlan ... | mac-vlan enable | vlan <id> / mac-vlan mac-address <mac> | rip [id] / version 1|2 / network <net> | ospf [id] | acl 3000 | ip route-static <dest> <mask> <next-hop> | ping <name|ip> | tracert <name|ip> | quit/q");
    return;
  }
  if (lower === "clear") {
    $("terminal").innerHTML = "";
    return;
  }
  if (!node && !["display topology", "display device", "save"].includes(lower)) {
    addTerminal("请先在拓扑中选择一台设备。", "warn");
    return;
  }
  if (node && !node.running && !["display topology", "display device", "save"].includes(lower)) {
    addTerminal(`${node.name} 未开机，不能进入 Console。`, "warn");
    return;
  }
  if (lower.startsWith("reset acl counter")) {
    resetAclCounters(node, parseAclCounterTarget(lower));
    addTerminal("Info: ACL counter reset.", "ok");
    renderAll();
    return;
  }
  if (lower === "system-view") {
    state.cliMode = "system";
    addTerminal("Enter system view, return user view with Ctrl+Z.");
    updatePrompt();
    return;
  }
  if (lower === "quit") {
    if (state.cliMode === "interface") {
      state.cliMode = "system";
      state.cliInterface = null;
    } else if (state.cliMode === "vlan") {
      state.cliMode = "system";
      state.cliVlan = null;
    } else if (state.cliMode === "ospf-area") {
      state.cliMode = "ospf";
      state.cliArea = null;
    } else if (state.cliMode === "ospf") {
      state.cliMode = "system";
      state.cliOspf = null;
    } else if (state.cliMode === "rip") {
      state.cliMode = "system";
      state.cliRip = null;
    } else if (state.cliMode === "acl") {
      state.cliMode = "system";
      state.cliAcl = null;
    } else if (["ip-pool", "aaa", "user-interface"].includes(state.cliMode)) {
      state.cliMode = "system";
      state.cliPool = null;
      state.cliUserInterface = null;
    } else {
      state.cliMode = "user";
    }
    updatePrompt();
    return;
  }
  if (lower.startsWith("display")) return displayCommand(lower, node);
  if (lower.startsWith("ping ")) return pingCommand(cmd.slice(5).trim(), node);
  if (lower.startsWith("tracert ")) return tracertCommand(cmd.slice(8).trim(), node);
  if (lower === "save") return saveProject();
  if (state.cliMode === "user") {
    addTerminal("Error: Please enter system-view first.", "bad");
    return;
  }
  configureCommand(cmd, lower, node);
}

function displayCommand(lower, node) {
  if (/^display nat\b/.test(lower)) return addTerminal(displayNatText(node, lower));
  const interfaces = displayInterfaceQuery(node, lower);
  if (lower === "display this") {
    addTerminal(displayThisText(node, { mode: state.cliMode, iface: state.cliInterface, vlan: state.cliVlan, acl: state.cliAcl,
      pool: state.cliPool, area: state.cliArea, ospf: state.cliOspf, rip: state.cliRip, userInterface: state.cliUserInterface }));
  } else if (interfaces !== null) {
    addTerminal(interfaces);
  } else if (lower === "display topology") {
    addTerminal(state.nodes.map((n) => `${n.name.padEnd(8)} ${n.model.padEnd(10)} ${n.running ? "Running" : "Stopped"}`).join("\n") || "Empty topology");
  } else if (lower === "display device") {
    addTerminal(state.nodes.map((n) => `${n.name} ${n.model} interfaces:${n.interfaces.length}`).join("\n"));
  } else if (lower === "display current-configuration") {
    addTerminal(buildConfig(node));
  } else if (lower === "display acl") {
    addTerminal(displayAclText(node));
  } else if (lower === "display acl all") {
    addTerminal(displayAclText(node));
  } else if (lower.startsWith("display acl ")) {
    addTerminal(displayAclText(node, lower.replace(/^display\s+acl\s+/, "").replace(/^number\s+/, "").trim()));
  } else if (lower.includes("traffic-filter")) {
    addTerminal(displayTrafficFilterText(node));
  } else if (lower.startsWith("display mac-vlan")) {
    addTerminal(displayMacVlanText(node));
  } else if (lower === "display rip" || lower.startsWith("display rip ")) {
    addTerminal(displayRipText(node, lower));
  } else if (lower === "display version") {
    addTerminal(`Huawei Versatile Routing Platform Software\n${node.model} Simulator, eNSP Web Lab Edition\nUptime: ${formatClock(state.seconds)}`);
  } else if (lower.includes("routing-table")) {
    addTerminal(displayRoutingTableText(node));
  } else if (lower.includes("mac-address")) {
    addTerminal(macTable(node).join("\n") || "MAC address table is empty.");
  } else if (lower.includes("arp")) {
    addTerminal(arpTable(node).join("\n") || "ARP table is empty.");
  } else if (lower.includes("dhcp")) {
    addTerminal(displayDhcpText(node));
  } else if (lower.includes("vlan")) {
    addTerminal(displayVlanText(node));
  } else if (lower.startsWith("display ospf")) {
    addTerminal(displayOspfText(node, lower));
  } else {
    addTerminal("Unrecognized display command.", "warn");
  }
}

function configureCommand(cmd, lower, node) {
  const before = node.rawConfig && buildStructuredConfig(node);
  const cliView = { mode: state.cliMode, iface: state.cliInterface, vlan: state.cliVlan, acl: state.cliAcl, rip: state.cliRip, ospf: state.cliOspf, area: state.cliArea };
  const sharedResult = applySharedCliCommand(node, cliView, cmd, lower);
  if (sharedResult.handled) {
    state.cliMode = cliView.mode;
    state.cliInterface = cliView.iface || state.cliInterface;
    state.cliVlan = cliView.vlan || null;
    state.cliAcl = cliView.acl || null;
    state.cliRip = cliView.rip || null;
    state.cliOspf = cliView.ospf || null;
    state.cliArea = cliView.area || null;
    if (sharedResult.error) {
      addTerminal(sharedResult.error, "bad");
      updatePrompt();
      return;
    }
    if (sharedResult.warning) addTerminal(sharedResult.warning, "warn");
  } else if (applyUndoConfigCommand(node, cliView, cmd, lower)) {
    state.cliMode = cliView.mode;
    state.cliVlan = cliView.vlan || null;
  } else if (lower.startsWith("sysname ")) {
    node.name = cmd.slice(8).trim() || node.name;
  } else if (state.cliMode === "interface" && lower === "shutdown") {
    const iface = findExistingInterface(node, state.cliInterface);
    if (!iface) return addTerminal(`Error: interface ${state.cliInterface} not found.`, "bad");
    iface.status = "down";
  } else if (state.cliMode === "interface" && lower === "undo shutdown") {
    const iface = findExistingInterface(node, state.cliInterface);
    if (!iface) return addTerminal(`Error: interface ${state.cliInterface} not found.`, "bad");
    iface.status = "up";
  } else if (state.cliMode === "interface" && lower === "arp broadcast enable") {
    const iface = findExistingInterface(node, state.cliInterface);
    if (!iface) return addTerminal(`Error: interface ${state.cliInterface} not found.`, "bad");
    iface.arpBroadcast = true;
  } else if (state.cliMode === "interface" && lower === "dhcp select global") {
    const iface = findExistingInterface(node, state.cliInterface);
    if (!iface) return addTerminal(`Error: interface ${state.cliInterface} not found.`, "bad");
    iface.dhcpSelect = "global";
    node.dhcpEnabled = true;
  } else if (lower === "dhcp enable") {
    node.dhcpEnabled = true;
  } else if (lower.startsWith("ip pool ")) {
    state.cliPool = cmd.slice(8).trim();
    getDhcpPool(node, state.cliPool);
    state.cliMode = "ip-pool";
  } else if (state.cliMode === "ip-pool" && lower.startsWith("network ")) {
    setPoolNetwork(getDhcpPool(node, state.cliPool), cmd);
  } else if (state.cliMode === "ip-pool" && lower.startsWith("gateway-list ")) {
    getDhcpPool(node, state.cliPool).gateway = cmd.slice(13).trim();
  } else if (state.cliMode === "ip-pool" && lower.startsWith("dns-list ")) {
    getDhcpPool(node, state.cliPool).dns = cmd.slice(9).trim();
  } else if (lower === "aaa") {
    node.aaaEnabled = true;
    state.cliMode = "aaa";
  } else if (state.cliMode === "aaa" && lower.startsWith("local-user ")) {
    applyLocalUserCommand(node, cmd);
  } else if (lower.startsWith("user-interface ")) {
    state.cliUserInterface = cmd.slice(15).trim();
    getUserInterface(node, state.cliUserInterface);
    state.cliMode = "user-interface";
  } else if (state.cliMode === "user-interface" && lower.startsWith("authentication-mode ")) {
    getUserInterface(node, state.cliUserInterface).authenticationMode = cmd.split(/\s+/).pop();
  } else if (lower === "bpdu enable") {
    node.bpduEnabled = true;
    node.protocols.STP = true;
  } else if (lower.startsWith("wlan")) {
    node.protocols.WLAN = true;
  } else if (applyTutorialCommand(node, { mode: state.cliMode, iface: state.cliInterface }, cmd, lower)) {
    // handled by shared tutorial command shim
  } else {
    addTerminal("Error: incomplete or unknown command.", "bad");
    return;
  }
  syncEditedConfig(node, before);
  addTerminal("Info: command executed successfully.", "ok");
  log("ok", "CLI", `${node.name}: ${cmd}`);
  updatePrompt();
  renderAll();
}

function pingCommand(target, source) {
  const targetInfo = findEndpointTargetInfo(target, source);
  const dest = targetInfo?.node;
  if (!dest) return addTerminal(`Error: ${target} not found.`, "bad");
  const packet = runPing(source.id, dest.id, { destIp: targetInfo.ip });
  const text = ["pc", "client", "server"].includes(source.type)
    ? formatPcPing(packet, dest, target)
    : formatVrpPing(packet, dest);
  addTerminal(text, packet.result === "Success" ? "ok" : "bad");
}

function tracertCommand(target, source) {
  const targetInfo = findEndpointTargetInfo(target, source);
  const dest = targetInfo?.node;
  if (!dest) return addTerminal(`Error: ${target} not found.`, "bad");
  const trace = runTracert(source.id, dest.id, { destIp: targetInfo.ip });
  const text = isEndpointNode(source)
    ? formatPcTracert(trace, dest, target)
    : formatVrpTracert(trace, dest, target);
  addTerminal(text, trace.result === "Success" ? "ok" : "bad");
}

function pathLatencyBetween(path, fromIndex, toIndex) {
  let delay = 0;
  for (let i = fromIndex; i < toIndex; i += 1) {
    const link = linkBetween(path[i], path[i + 1]);
    delay += Number(link?.latency) || 1;
  }
  return Math.max(1, delay);
}

function buildTracertProbes(pathPrefix, baseDelay, returnPath) {
  return buildIcmpProbes(pathPrefix, returnPath, baseDelay, 3, 2);
}

function collectPartialTracertHops(source, dest, normalizedFlow) {
  const hops = [];
  const reachedPath = [source.id];
  const segments = [];
  const visitedL3 = new Set([source.id]);
  let current = source;
  let failReason = "";
  const ripTables = computeRipRoutingTables();
  for (let step = 0; step < 30; step += 1) {
    const srcIface = current === source && !isRoutingNode(current)
      ? current.interfaces.find((item) => item.ip === normalizedFlow.sourceIp)
      : null;
    const allowedLocal = srcIface ? [srcIface] : null;
    const candidates = discoverL2Reachable(current, allowedLocal, (node) => node.id !== current.id && (node.id === dest.id || isRoutingNode(node)));
    const chosen = candidates.find((cand) => {
      const target = cand.targetNode;
      if (visitedL3.has(target.id)) return false;
      if (!isRoutingNode(current)) {
        if (target.id === dest.id && sameSubnet(normalizedFlow.sourceIp, srcIface.mask, normalizedFlow.destIp)) {
          return cand.rxIface.ip === normalizedFlow.destIp;
        }
        return isRoutingNode(target) && cand.rxIface.ip === current.gateway;
      }
      if (target.id === dest.id && cand.rxIface.ip === normalizedFlow.destIp) return true;
      const best = bestRouteNextHops(current, normalizedFlow.destIp, ripTables);
      if (best.size) return best.has(cand.rxIface.ip);
      return isRoutingNode(target) && ["ISIS", "BGP"].some((proto) => current.protocols?.[proto] && target.protocols?.[proto]);
    });
    if (!chosen) {
      failReason = !isRoutingNode(current)
        ? `${current.name} 缺少可用默认网关`
        : `${current.name} 缺少到 ${normalizedFlow.destIp} 的可用直连、动态或静态路由`;
      break;
    }
    const segPath = chosen.pathFragment;
    const candidatePath = reachedPath.concat(segPath.slice(1));
    segments.push({ start: reachedPath.length - 1, end: candidatePath.length - 1, txIface: chosen.txIface, rxIface: chosen.rxIface });
    const aclBlock = aclBlocksPath(source, chosen.targetNode, candidatePath, normalizedFlow, { count: false, segments });
    if (aclBlock) {
      failReason = formatAclBlockReason(aclBlock);
      break;
    }
    // 中间三层跳点必须能把 ICMP 超时包回传给源设备，否则该跳表现为 * * *
    if (chosen.targetNode.id !== dest.id) {
      const hopReturnFlow = {
        protocol: "icmp",
        icmpType: "time-exceeded",
        sourceIp: chosen.rxIface.ip,
        destIp: normalizedFlow.sourceIp
      };
      const hopRetPath = findPath(chosen.targetNode.id, source.id, hopReturnFlow);
      const hopRetAcl = hopRetPath.length ? aclBlocksPath(chosen.targetNode, source, hopRetPath, hopReturnFlow, { count: false }) : null;
      if (!hopRetPath.length || hopRetAcl) {
        const revReason = hopRetAcl
          ? formatAclBlockReason(hopRetAcl)
          : (routeFailureReason([...candidatePath].reverse(), hopReturnFlow) || "无可用返回路径");
        failReason = `返回路径：${revReason}`;
        break;
      }
    }
    reachedPath.push(...segPath.slice(1));
    visitedL3.add(chosen.targetNode.id);
    const delay = pathLatencyBetween(reachedPath, 0, reachedPath.length - 1);
    hops.push({
      hop: hops.length + 1,
      nodeId: chosen.targetNode.id,
      name: chosen.targetNode.name,
      ip: chosen.targetNode.id === dest.id ? normalizedFlow.destIp : chosen.rxIface.ip,
      probes: buildTracertProbes(reachedPath, delay)
    });
    if (chosen.targetNode.id === dest.id) break;
    current = chosen.targetNode;
  }
  return { hops, reachedPath, failReason };
}

function runTracert(sourceId, destId, options = {}) {
  const source = getNode(sourceId);
  const dest = getNode(destId);
  const flow = { protocol: "icmp", icmpType: "echo", ...options };
  const normalizedFlow = normalizeFlowIps(source, dest, flow);
  const status = endpointReachabilityStatus(sourceId, destId, { ...flow, countAcl: true });
  const hops = [];
  let path = status.path || [];
  let reason = status.reason || "";

  if (status.ok && path.length >= 2) {
    const analyzed = analyzePathSegments(path, normalizedFlow);
    analyzed.segments.forEach((seg) => {
      const targetNode = getNode(path[seg.end]);
      const prefixPath = path.slice(0, seg.end + 1);
      const delay = pathLatencyBetween(path, 0, seg.end);
      hops.push({
        hop: hops.length + 1,
        nodeId: targetNode.id,
        name: targetNode.name,
        ip: targetNode.id === destId ? normalizedFlow.destIp : seg.rxIface.ip,
        probes: buildTracertProbes(prefixPath, delay, targetNode.id === destId ? status.returnPath : undefined)
      });
    });
  } else if (state.running && source?.running && activeIpInterface(source.interfaces.find((i) => i.ip === normalizedFlow.sourceIp))) {
    const partial = collectPartialTracertHops(source, dest, normalizedFlow);
    hops.push(...partial.hops);
    if (partial.reachedPath.length > 1) path = partial.reachedPath;
    if (!reason) reason = partial.failReason || "目标不可达";
    hops.push({ hop: hops.length + 1, timeout: true, reason });
  } else {
    if (!reason) reason = pingFailureReason(source, dest, path, false);
    hops.push({ hop: 1, timeout: true, reason });
  }

  for (const hop of hops) {
    if (!hop.probes?.some((probe) => probe.ok)) hop.timeout = true;
  }
  const lastHop = hops.at(-1);
  const reached = status.ok && lastHop?.nodeId === destId && !lastHop.timeout;
  if (status.ok && !reached) {
    reason = totalLossReason(path, status.returnPath) || "目标未响应";
    if (lastHop) lastHop.reason = reason;
  }
  const result = reached ? "Success" : "Failed";
  const totalDelay = reached ? pathLatencyBetween(path, 0, path.length - 1) : 0;
  const packet = {
    id: state.counters.packet++,
    time: new Date().toLocaleTimeString(),
    source: source?.name || "?",
    dest: dest?.name || "?",
    sourceIp: normalizedFlow.sourceIp,
    destIp: normalizedFlow.destIp,
    protocol: "TRACERT",
    path: path.map((id) => getNode(id)?.name).join(" -> "),
    pathIds: [...path],
    result,
    reason,
    delay: totalDelay,
    hops
  };
  state.packets.unshift(packet);
  state.packets = state.packets.slice(0, 240);
  flashPath(path);
  log(result === "Success" ? "ok" : "bad", "TRACERT", `${packet.source} -> ${packet.dest}: ${packet.result}${reason ? ` (${reason})` : ""}`);
  renderAll();
  return packet;
}

function formatVrpTracert(trace, dest, targetLabel = "") {
  const destIp = trace.destIp || primaryIp(dest) || "0.0.0.0";
  const lines = [
    `traceroute to ${targetLabel || dest?.name || destIp}(${destIp}), max hops: 30, packet length: 40, press CTRL_C to break`
  ];
  (trace.hops || []).forEach((h) => {
    if (h.timeout) {
      lines.push(` ${String(h.hop).padStart(2)}  *  *  *${h.reason ? ` (${h.reason})` : ""}`);
    } else {
      const times = h.probes.map((p) => (p.ok ? `${p.time} ms` : "*")).join("  ");
      lines.push(` ${String(h.hop).padStart(2)} ${h.ip} ${times}`);
    }
  });
  return lines.join("\n");
}

function formatPcTracert(trace, dest, targetLabel = "") {
  const destIp = trace.destIp || primaryIp(dest) || "0.0.0.0";
  const header = targetLabel && targetLabel !== destIp
    ? `Tracing route to ${targetLabel} [${destIp}] over a maximum of 30 hops:`
    : `Tracing route to ${destIp} over a maximum of 30 hops:`;
  const lines = [header, ""];
  (trace.hops || []).forEach((h) => {
    if (h.timeout) {
      lines.push(` ${String(h.hop).padStart(2)}     *        *        *     Request timed out.${h.reason ? ` (${h.reason})` : ""}`);
    } else {
      const times = h.probes.map((p) => (p.ok ? `${String(p.time).padStart(4)} ms` : "      *")).join("  ");
      lines.push(` ${String(h.hop).padStart(2)}  ${times}  ${h.ip}`);
    }
  });
  lines.push("", trace.result === "Success" ? "Trace complete." : `Trace failed: ${trace.reason || "Destination unreachable"}`);
  return lines.join("\n");
}

function runPing(sourceId, destId, options = {}) {
  const source = getNode(sourceId);
  const dest = getNode(destId);
  const flow = normalizeFlowIps(source, dest, { protocol: "icmp", icmpType: "echo", ...options });
  const status = endpointReachabilityStatus(sourceId, destId, { ...flow, countAcl: true });
  const path = status.path || [];
  const up = status.ok;
  const delay = up ? path.reduce((sum, nodeId, idx) => {
    const next = path[idx + 1];
    if (!next) return sum;
    const link = linkBetween(nodeId, next, linkUsableForTraffic);
    return sum + (link?.latency || 1);
  }, 1) : 0;
  const probes = up ? buildPingProbes(path, delay, isEndpointNode(source) ? 4 : 5, status.returnPath) : [];
  const received = probes.filter((probe) => probe.ok).length;
  const lossPercent = up ? Math.round((1 - received / Math.max(1, probes.length)) * 100) : 100;
  const result = up && received > 0 ? "Success" : "Failed";
  let reason = up ? "" : (status.reason || pingFailureReason(source, dest, path, false));
  if (up && lossPercent) reason = received ? `部分丢包 ${lossPercent}%` : totalLossReason(path, status.returnPath) || "目标未响应";
  const packet = {
    id: state.counters.packet++,
    time: new Date().toLocaleTimeString(),
    source: source?.name || "?",
    dest: dest?.name || "?",
    sourceIp: flow.sourceIp || primaryIp(source),
    destIp: flow.destIp || primaryIp(dest),
    protocol: "ICMP",
    path: path.map((id) => getNode(id)?.name).join(" -> "),
    pathIds: [...path],
    result,
    reason,
    delay: received ? delay : 0,
    probes
  };
  state.packets.unshift(packet);
  state.packets = state.packets.slice(0, 240);
  flashPath(path);
  log(result === "Success" ? "ok" : "bad", "PING", `${packet.source} -> ${packet.dest}: ${packet.result}${reason ? ` (${reason})` : ""}`);
  renderAll();
  return packet;
}

function buildPingProbes(path, baseDelay = 1, count = 5, returnPath) {
  return buildIcmpProbes(path, returnPath, baseDelay, count, 3);
}

function buildIcmpProbes(path, returnPath, baseDelay, count, delayCycle) {
  // 取往返较差一侧，避免对称路径重复折算。按比例均匀分配响应，非全丢至少保留一次响应。
  const loss = Math.max(pathLossPercent(path), pathLossPercent(returnPath));
  const replies = loss === 100 ? 0 : Math.max(1, Math.round(count * (100 - loss) / 100));
  const repliesThrough = (n) => Math.round(n * replies / count);
  return Array.from({ length: count }, (_, index) => ({
    ok: repliesThrough(index + 1) > repliesThrough(index),
    time: Math.max(1, Math.round(baseDelay + index % delayCycle))
  }));
}

function totalLossReason(path, returnPath) {
  if (pathLossPercent(path) === 100) return "链路丢包 100%";
  if (pathLossPercent(returnPath) === 100) return "返回路径：链路丢包 100%";
  return "";
}

function pathLossPercent(path = []) {
  let passRate = 1;
  path.forEach((nodeId, index) => {
    const next = path[index + 1];
    if (!next) return;
    const link = linkBetween(nodeId, next, linkUsableForTraffic);
    const loss = clamp(Number(link?.loss) || 0, 0, 100) / 100;
    passRate *= (1 - loss);
  });
  // 多段部分丢包叠加后可能四舍五入为 100%，但这不代表链路完全不可用。
  return passRate > 0 ? Math.min(99, Math.round((1 - passRate) * 100)) : 100;
}

function pingFailureReason(source, dest, path, returnRouteOk = true) {
  if (!state.running) return "仿真未运行";
  if (!source?.running) return "源设备未启动";
  if (!dest?.running) return "目的设备未启动";
  if (!path.length) return "没有可达链路或路由";
  if (!returnRouteOk) return "返回路径缺少网关或静态路由";
  return "未知网络错误";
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
  ids.forEach((id) => flashingLinks.add(id));
  renderLinks();
  setTimeout(() => {
    ids.forEach((id) => flashingLinks.delete(id));
    renderLinks();
  }, 1700);
}

function findPath(sourceId, destId, options = {}, trace = null) {
  if (!sourceId || !destId || sourceId === destId) return [];
  const source = getNode(sourceId);
  const dest = getNode(destId);
  if (!source?.running || !dest?.running) return [];
  const sourceIp = options.sourceIp || primaryIp(source);
  const destIp = options.destIp || primaryIp(dest);
  const src = source.interfaces.find((iface) => iface.ip === sourceIp);
  const dst = dest.interfaces.find((iface) => iface.ip === destIp);
  if (!activeIpInterface(src) || !activeIpInterface(dst) || sourceIp === destIp) return [];

  const direct = sameSubnet(sourceIp, src.mask, destIp) && sameSubnet(destIp, dst.mask, sourceIp);
  const ripTables = options.ripTables || computeRipRoutingTables();
  // 外层按三层跳做 BFS，每跳内部由 discoverL2Reachable 做带 (nodeId, VLAN, tagged) 状态的二层 BFS。
  const queue = [{ nodeId: sourceId, path: [sourceId], visitedL3: new Set([sourceId]) }];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    const left = getNode(current.nodeId);
    const allowedLocal = !isRoutingNode(left) ? [src] : null;
    const reachable = discoverL2Reachable(
      left,
      allowedLocal,
      (node) => node.id !== left.id && (node.id === destId || isRoutingNode(node))
    );
    for (const cand of reachable) {
      const right = cand.targetNode;
      if (current.visitedL3.has(right.id)) continue;
      if (!isRoutingNode(left)) {
        if (sameSubnet(sourceIp, src.mask, destIp)) {
          if (right.id !== destId) continue;
        } else {
          if (!isRoutingNode(right) || cand.rxIface.ip !== left.gateway) continue;
        }
      }
      if (right.id === destId) {
        if (!isRoutingNode(right) && cand.rxIface !== dst) continue;
        if (!isRoutingNode(right) && !sameSubnet(destIp, dst.mask, sourceIp)) {
          if (!isRoutingNode(left) || cand.txIface.ip !== right.gateway) continue;
        }
        const fullPath = current.path.concat(cand.pathFragment.slice(1));
        const analyzed = analyzePathSegments(fullPath, { ...options, ripTables });
        if (!analyzed.reason) {
          if (trace) Object.assign(trace, analyzed);
          return fullPath;
        }
        continue;
      }
      if (direct) continue;
      if (isRoutingNode(left)) {
        const best = bestRouteNextHops(left, destIp, ripTables);
        const hasExact = best.has(cand.rxIface.ip);
        const hasDynamic = !best.size && ["ISIS", "BGP"].some((proto) => left.protocols?.[proto] && right.protocols?.[proto]);
        if (!hasExact && !hasDynamic) continue;
      }
      const nextVisited = new Set(current.visitedL3);
      nextVisited.add(right.id);
      queue.push({
        nodeId: right.id,
        path: current.path.concat(cand.pathFragment.slice(1)),
        visitedL3: nextVisited
      });
    }
  }
  return [];
}

function findTrafficPath(sourceId, destId) {
  return findPathByLinkPredicate(sourceId, destId, linkUsableForTraffic);
}

function findPhysicalPath(sourceId, destId) {
  return findPathByLinkPredicate(sourceId, destId, (link) => linkEffectiveStatus(link) === "up");
}

function findPathByLinkPredicate(sourceId, destId, predicate, accept = null) {
  if (!sourceId || !destId) return [];
  const queue = [[sourceId]];
  const seen = new Set([sourceId]);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const path = queue[cursor];
    const last = path[path.length - 1];
    if (last === destId) {
      if (!accept || accept(path)) return path;
      continue;
    }
    if (path.length > 1 && isEndpointNode(getNode(last))) continue;
    linksOf(last, predicate).forEach((link) => {
      const next = link.a === last ? link.b : link.a;
      const node = getNode(next);
      if (!node?.running || (accept ? !pathCanVisit(path, next, node) : seen.has(next))) return;
      seen.add(next);
      queue.push(path.concat(next));
    });
  }
  return [];
}

function firstTrafficBlock(path = []) {
  for (let index = 0; index < path.length - 1; index += 1) {
    const current = path[index];
    const next = path[index + 1];
    const link = linkBetween(current, next);
    if (!link) continue;
    const diagnostic = linkDiagnostic(link);
    if (diagnostic.traffic !== "up") return diagnostic;
  }
  return null;
}

function pathCanVisit(path, nextId, node) {
  const previous = path.lastIndexOf(nextId);
  if (previous < 0) return true;
  // 单臂路由可以在经过三层设备之后再次经过同一交换机，二层环路则不行。
  return ["switch", "hub"].includes(node.type) && path.indexOf(nextId) === previous
    && path.slice(previous + 1).some((id) => isRoutingNode(getNode(id)));
}

function linkUsableForTraffic(link) {
  if (linkEffectiveStatus(link) !== "up") return false;
  if (/^console$/i.test(String(link.cable || ""))) return false;
  return linkVlanCompatible(link);
}

function linkDiagnostic(link) {
  const a = getNode(link.a);
  const b = getNode(link.b);
  if (!a || !b) return { physical: "down", traffic: "blocked", reason: "端点设备不存在" };
  if (link.status !== "up") return { physical: "down", traffic: "blocked", reason: "链路被手动关闭" };
  if (!a.running || !b.running) return { physical: "down", traffic: "blocked", reason: "链路两端设备需要启动" };
  const aPort = findExistingInterface(a, link.aPort);
  const bPort = findExistingInterface(b, link.bPort);
  if (aPort?.status === "down") return { physical: "down", traffic: "blocked", reason: `${a.name} ${aPort.name} 已 shutdown` };
  if (bPort?.status === "down") return { physical: "down", traffic: "blocked", reason: `${b.name} ${bPort.name} 已 shutdown` };
  if (/^console$/i.test(String(link.cable || ""))) return { physical: "up", traffic: "blocked", reason: "Console 线缆只用于管理口，不承载业务数据" };
  if (!linkVlanCompatible(link)) return { physical: "up", traffic: "blocked", reason: `VLAN 不匹配（${a.name}:${formatAllowedVlans(aPort, a)} / ${b.name}:${formatAllowedVlans(bPort, b)}）` };
  return { physical: "up", traffic: "up", reason: "业务流量可通过" };
}

function formatAllowedVlans(iface, node) {
  if (!iface) return "Auto";
  const linkType = String(iface.linkType || "access").toLowerCase();
  if (linkType === "hybrid") {
    const u = iface.hybridUntagged?.length ? formatVlanList(iface.hybridUntagged) : "-";
    const t = iface.hybridTagged?.length ? formatVlanList(iface.hybridTagged) : "-";
    return `hybrid(pvid:${interfacePvid(iface)},U:${u},T:${t})`;
  }
  const vlans = [...interfaceAllowedVlans(iface, node)];
  if (!vlans.length) return "无";
  if (vlans.includes("*")) return "all";
  return vlans.join(",");
}

function trunkAllowsVlan(iface, vlan) {
  return listAllowsVlan(trunkVlanList(iface), vlan);
}

function hybridAllowsVlan(iface, vlan) {
  return listAllowsVlan(iface?.hybridUntagged, vlan) || listAllowsVlan(iface?.hybridTagged, vlan);
}

function switchEgressFrame(iface, vlan) {
  const v = parseVlanId(vlan || "1");
  if (!v) return null;
  const linkType = String(iface?.linkType || "access").toLowerCase();
  if (linkType === "hybrid") {
    if (listAllowsVlan(iface.hybridUntagged, v)) return { vlan: v, tagged: false };
    if (listAllowsVlan(iface.hybridTagged, v)) return { vlan: v, tagged: true };
    return null;
  }
  if (linkType === "trunk") {
    if (!trunkAllowsVlan(iface, v)) return null;
    return { vlan: v, tagged: v !== interfacePvid(iface) };
  }
  const pvid = String(iface?.vlan || "1");
  return v === pvid ? { vlan: pvid, tagged: false } : null;
}

function switchIngressVlan(node, iface, frame, srcMac = "", peerNode = null, peerIface = null) {
  const linkType = String(iface?.linkType || "access").toLowerCase();
  if (frame.tagged) {
    const v = String(frame.vlan || "");
    if (!v) return null;
    if (linkType === "hybrid") return hybridAllowsVlan(iface, v) ? v : null;
    if (linkType === "trunk") return trunkAllowsVlan(iface, v) ? v : null;
    return null;
  }
  if (peerNode && ["switch", "l3switch"].includes(peerNode.type)
    && String(peerIface?.linkType || "access").toLowerCase() === "access" && linkType === "access") {
    if (String(peerIface.vlan || "1") !== String(iface.vlan || "1")) return null;
  }
  if (peerNode && isEndpointNode(peerNode) && !peerIface?.dot1q
    && String(peerIface?.vlan || "1") !== "1" && linkType === "access") {
    if (String(peerIface.vlan) !== String(iface.vlan || "1")) return null;
  }
  if (linkType === "hybrid") {
    if (iface.macVlanEnabled && srcMac) {
      const hit = ensureMacVlans(node).find((item) => normalizeMac(item.mac) === srcMac);
      if (hit) return hybridAllowsVlan(iface, hit.vlan) ? String(hit.vlan) : null;
    }
    const pvid = interfacePvid(iface);
    return hybridAllowsVlan(iface, pvid) ? pvid : null;
  }
  if (linkType === "trunk") {
    const pvid = interfacePvid(iface);
    return trunkAllowsVlan(iface, pvid) ? pvid : null;
  }
  return parseVlanId(iface?.vlan || "1") || null;
}

// 教学模型：无线接入与 Cloud 仅透传原帧，不做隐含的 VLAN 改写或三层路由。
function isFrameRelayNode(node) {
  return ["hub", "ap", "ac", "cloud"].includes(node?.type);
}

function sampleFramesFromPort(node, iface) {
  if (!node || !iface) return [];
  if (isFrameRelayNode(node)) return [{ vlan: null, tagged: false }, { vlan: "*", tagged: true }];
  if (["switch", "l3switch"].includes(node.type)) {
    const linkType = String(iface.linkType || "access").toLowerCase();
    if (linkType === "hybrid") {
      const frames = [];
      const u = iface.hybridUntagged || [];
      const t = iface.hybridTagged || [];
      if (u.length) frames.push({ vlan: null, tagged: false });
      for (const v of t) frames.push({ vlan: String(v), tagged: true });
      return frames;
    }
    if (linkType === "trunk") {
      const pvid = interfacePvid(iface);
      const allow = trunkVlanList(iface);
      const frames = [];
      const native = listAllowsVlan(allow, pvid);
      if (native) frames.push({ vlan: pvid, tagged: false });
      for (const v of native ? removeVlans(allow, [pvid]) : allow) frames.push({ vlan: String(v), tagged: true });
      return frames;
    }
    return [{ vlan: String(iface.vlan || "1"), tagged: false }];
  }
  const parent = `${normalizeInterfaceName(iface.name)}.`;
  const subs = (node.interfaces || []).filter((item) => item.dot1q && item.status !== "down" && normalizeInterfaceName(item.name).startsWith(parent));
  if (subs.length) return subs.map((item) => ({ vlan: String(item.dot1q), tagged: true }));
  if (iface.dot1q) return [{ vlan: String(iface.dot1q), tagged: true }];
  return [{ vlan: null, tagged: false }];
}

function portAcceptsSampleFrame(node, iface, frame, peerNode, peerIface) {
  if (!node || !iface) return false;
  if (isFrameRelayNode(node)) return true;
  if (["switch", "l3switch"].includes(node.type)) {
    if (frame.tagged && (frame.vlan === "*" || String(frame.vlan).includes("-"))) {
      // 仅链路诊断帧可以代表整个区间。与对端允许列表取交集，不把区间当作单个 VID 或通配符。
      const sent = vlanBounds(frame.vlan);
      const linkType = String(iface.linkType || "access").toLowerCase();
      const allowed = linkType === "trunk" ? trunkVlanList(iface)
        : linkType === "hybrid" ? [...(iface.hybridTagged || []), ...(iface.hybridUntagged || [])] : [];
      return allowed.some((token) => {
        const received = vlanBounds(token);
        return sent && received && sent[0] <= received[1] && received[0] <= sent[1];
      });
    }
    const mac = isEndpointNode(peerNode) || isRoutingNode(peerNode) ? nodeMac(peerNode) : "";
    if (switchIngressVlan(node, iface, frame, mac, peerNode, peerIface) !== null) return true;
    // 当 hybrid 开启了 mac-vlan 时，允许任意已绑定 MAC 的无标签帧通过链路诊断。
    if (!frame.tagged && String(iface.linkType || "").toLowerCase() === "hybrid" && iface.macVlanEnabled) {
      return ensureMacVlans(node).some((item) => hybridAllowsVlan(iface, item.vlan));
    }
    return false;
  }
  const parent = `${normalizeInterfaceName(iface.name)}.`;
  const subs = (node.interfaces || []).filter((item) => item.dot1q && item.status !== "down" && normalizeInterfaceName(item.name).startsWith(parent));
  if (subs.length) {
    if (frame.tagged) return subs.some((item) => listAllowsVlan([frame.vlan], item.dot1q));
    return activeIpInterface(iface);
  }
  if (iface.dot1q) return frame.tagged && listAllowsVlan([frame.vlan], iface.dot1q);
  if (frame.tagged) return false;
  if (isEndpointNode(node) && String(iface.vlan || "1") !== "1" && peerNode && ["switch", "l3switch"].includes(peerNode.type)
    && String(peerIface?.linkType || "access").toLowerCase() === "access") {
    return String(iface.vlan) === String(peerIface.vlan || "1");
  }
  return true;
}

function linkVlanCompatible(link) {
  const a = getNode(link.a);
  const b = getNode(link.b);
  const aIface = a ? findExistingInterface(a, link.aPort) : null;
  const bIface = b ? findExistingInterface(b, link.bPort) : null;
  if (!aIface || !bIface) return false;
  const ab = sampleFramesFromPort(a, aIface).some((f) => portAcceptsSampleFrame(b, bIface, f, a, aIface));
  const ba = sampleFramesFromPort(b, bIface).some((f) => portAcceptsSampleFrame(a, aIface, f, b, bIface));
  return ab && ba;
}

function interfaceAllowedVlans(iface, node = null) {
  if (iface.dot1q) return new Set([String(iface.dot1q)]);
  const parent = `${normalizeInterfaceName(iface.name)}.`;
  const subInterfaces = node?.interfaces?.filter((item) => item.dot1q && normalizeInterfaceName(item.name).startsWith(parent)) || [];
  if (subInterfaces.length) return new Set(subInterfaces.filter((item) => item.status !== "down").map((item) => String(item.dot1q)));
  const linkType = String(iface.linkType || "access").toLowerCase();
  if (linkType === "hybrid") {
    return new Set([...(iface.hybridUntagged || []), ...(iface.hybridTagged || [])].map((item) => (String(item).toLowerCase() === "all" ? "*" : String(item))));
  }
  if (linkType === "trunk") {
    return new Set(trunkVlanList(iface).map((item) => String(item).toLowerCase() === "all" ? "*" : String(item)));
  }
  return new Set([String(iface.vlan || "1")]);
}

function activeIpInterface(iface) {
  return Boolean(iface && iface.status !== "down" && validInterfaceAddress(iface.ip, iface.mask));
}

function validUnicastIpv4(ip) {
  if (!validIpv4(ip) || /(?:^|\.)0\d/.test(ip)) return false;
  const first = ipToNumber(ip) >>> 24;
  return first > 0 && first !== 127 && first < 224;
}

function validInterfaceAddress(address, mask) {
  if (!validUnicastIpv4(address) || !validMask(mask)) return false;
  const prefix = maskToPrefix(mask == null || mask === "" ? "24" : String(mask));
  if (prefix === 0) return false;
  if (prefix >= 31) return true;
  const ip = ipToNumber(address);
  const hostMask = 0xffffffff >>> prefix;
  const host = (ip & hostMask) >>> 0;
  return host !== 0 && host !== hostMask;
}

function txCandidatesFromLink(node, link, allowedIfaces = null) {
  const portName = link.a === node.id ? link.aPort : link.bPort;
  const port = findExistingInterface(node, portName);
  if (!port || port.status === "down") return [];
  const portNorm = normalizeInterfaceName(port.name);
  const pool = allowedIfaces || node.interfaces.filter(activeIpInterface);
  const list = [];
  pool.forEach((iface) => {
    if (!activeIpInterface(iface)) return;
    const name = normalizeInterfaceName(iface.name);
    if (name === portNorm) {
      list.push({ txIface: iface, frame: iface.dot1q ? { vlan: String(iface.dot1q), tagged: true } : { vlan: null, tagged: false } });
      return;
    }
    if (iface.dot1q && name.startsWith(`${portNorm}.`)) {
      list.push({ txIface: iface, frame: { vlan: String(iface.dot1q), tagged: true } });
      return;
    }
    if (node.type === "l3switch") {
      const vlan = name.match(/^vlanif(\d+)$/)?.[1];
      if (vlan) {
        const frame = switchEgressFrame(port, vlan);
        if (frame) list.push({ txIface: iface, frame });
      }
    }
  });
  return list;
}

function rxCandidatesOnLink(node, link, frame, srcMac, prevNode, prevIface, allowedIfaces = null) {
  const portName = link.a === node.id ? link.aPort : link.bPort;
  const port = findExistingInterface(node, portName);
  if (!port || port.status === "down") return [];
  const portNorm = normalizeInterfaceName(port.name);
  const pool = allowedIfaces || node.interfaces.filter(activeIpInterface);
  const hits = [];
  if (node.type === "l3switch") {
    if (!frame.tagged) {
      const phys = pool.find((iface) => activeIpInterface(iface) && normalizeInterfaceName(iface.name) === portNorm);
      if (phys) hits.push(phys);
    }
    const inVlan = switchIngressVlan(node, port, frame, srcMac, prevNode, prevIface);
    if (inVlan) {
      pool.forEach((iface) => {
        if (!activeIpInterface(iface)) return;
        const match = normalizeInterfaceName(iface.name).match(/^vlanif(\d+)$/);
        if (match && match[1] === inVlan) hits.push(iface);
      });
    }
    return hits;
  }
  if (frame.tagged) {
    pool.forEach((iface) => {
      if (!activeIpInterface(iface) || String(iface.dot1q || "") !== String(frame.vlan)) return;
      const name = normalizeInterfaceName(iface.name);
      if (name === portNorm || name.startsWith(`${portNorm}.`)) hits.push(iface);
    });
    return hits;
  }
  if (isEndpointNode(node) && String(port.vlan || "1") !== "1" && prevNode && ["switch", "l3switch"].includes(prevNode.type)
    && String(prevIface?.linkType || "access").toLowerCase() === "access" && String(port.vlan) !== String(prevIface.vlan || "1")) {
    return [];
  }
  const phys = pool.find((iface) => activeIpInterface(iface) && normalizeInterfaceName(iface.name) === portNorm && !iface.dot1q);
  if (phys) hits.push(phys);
  return hits;
}

// 带 (nodeId, VLAN, tagged) 状态的纯二层 BFS：从 startNode 出发，发现所有经直连或交换机/Hub 可达的候选目标节点与接口对。
function discoverL2Reachable(startNode, allowedLocal, targetPredicate) {
  const results = [];
  const seenTargets = new Set();
  const srcMac = nodeMac(startNode);
  const queue = [];
  const visitedL2 = new Set();

  linksOf(startNode.id, linkUsableForTraffic).forEach((link) => {
    const nextId = link.a === startNode.id ? link.b : link.a;
    const nextNode = getNode(nextId);
    if (!nextNode?.running) return;
    const prevIface = findExistingInterface(startNode, link.a === startNode.id ? link.aPort : link.bPort);
    txCandidatesFromLink(startNode, link, allowedLocal).forEach(({ txIface, frame }) => {
      queue.push({
        txIface,
        frame,
        prevNode: startNode,
        prevIface,
        link,
        node: nextNode,
        path: [startNode.id, nextId]
      });
    });
  });

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const item = queue[cursor];
    const { txIface, frame, prevNode, prevIface, link, node, path } = item;
    if (targetPredicate(node)) {
      rxCandidatesOnLink(node, link, frame, srcMac, prevNode, prevIface).forEach((rxIface) => {
        if (!adjacentInterfaces(txIface, rxIface)) return;
        const key = `${node.id}|${txIface.name}|${rxIface.name}`;
        if (seenTargets.has(key)) return;
        seenTargets.add(key);
        results.push({ targetNode: node, txIface, rxIface, pathFragment: path });
      });
    }
    if (isFrameRelayNode(node)) {
      const stateKey = `${txIface.name}|${node.id}|${frame.vlan ?? ""}|${frame.tagged ? 1 : 0}`;
      if (visitedL2.has(stateKey)) continue;
      visitedL2.add(stateKey);
      linksOf(node.id, linkUsableForTraffic).forEach((outLink) => {
        if (outLink.id === link.id) return;
        const nextId = outLink.a === node.id ? outLink.b : outLink.a;
        const nextNode = getNode(nextId);
        if (!nextNode?.running || path.includes(nextId)) return;
        const outPort = findExistingInterface(node, outLink.a === node.id ? outLink.aPort : outLink.bPort);
        queue.push({ txIface, frame, prevNode: node, prevIface: outPort, link: outLink, node: nextNode, path: path.concat(nextId) });
      });
      continue;
    }
    if (["switch", "l3switch"].includes(node.type)) {
      const inPort = findExistingInterface(node, link.a === node.id ? link.aPort : link.bPort);
      const inVlan = switchIngressVlan(node, inPort, frame, srcMac, prevNode, prevIface);
      if (!inVlan) continue;
      const stateKey = `${txIface.name}|${node.id}|${inVlan}`;
      if (visitedL2.has(stateKey)) continue;
      visitedL2.add(stateKey);
      linksOf(node.id, linkUsableForTraffic).forEach((outLink) => {
        if (outLink.id === link.id) return;
        const nextId = outLink.a === node.id ? outLink.b : outLink.a;
        const nextNode = getNode(nextId);
        if (!nextNode?.running || path.includes(nextId)) return;
        const outPort = findExistingInterface(node, outLink.a === node.id ? outLink.aPort : outLink.bPort);
        const outFrame = switchEgressFrame(outPort, inVlan);
        if (!outFrame) return;
        queue.push({ txIface, frame: outFrame, prevNode: node, prevIface: outPort, link: outLink, node: nextNode, path: path.concat(nextId) });
      });
    }
  }
  return results;
}

function adjacentInterfaces(left, right) {
  return left.ip !== right.ip && sameSubnet(left.ip, left.mask, right.ip) && sameSubnet(right.ip, right.mask, left.ip);
}

function evaluateL2Segment(nodes, start, end, allowedLocal = null, allowedRemote = null) {
  const left = nodes[start];
  const right = nodes[end];
  const firstLink = linkBetween(left.id, nodes[start + 1].id);
  if (!firstLink) return { pairs: [], l2Delivered: false };
  const srcMac = nodeMac(left);
  const pairs = [];
  let l2Delivered = false;
  for (const { txIface, frame: initFrame } of txCandidatesFromLink(left, firstLink, allowedLocal)) {
    let frame = initFrame;
    const ingress = [];
    let prevNode = left;
    let prevIface = findExistingInterface(left, firstLink.a === left.id ? firstLink.aPort : firstLink.bPort);
    let ok = true;
    for (let k = start + 1; k < end; k += 1) {
      const mid = nodes[k];
      const inLink = linkBetween(nodes[k - 1].id, mid.id);
      const outLink = linkBetween(mid.id, nodes[k + 1].id);
      if (!inLink || !outLink) { ok = false; break; }
      const inPort = findExistingInterface(mid, inLink.a === mid.id ? inLink.aPort : inLink.bPort);
      const outPort = findExistingInterface(mid, outLink.a === mid.id ? outLink.aPort : outLink.bPort);
      if (isFrameRelayNode(mid)) {
        prevNode = mid;
        prevIface = outPort;
        continue;
      }
      if (!["switch", "l3switch"].includes(mid.type)) { ok = false; break; }
      const inVlan = switchIngressVlan(mid, inPort, frame, srcMac, prevNode, prevIface);
      if (!inVlan) { ok = false; break; }
      ingress.push({ node: mid, port: inPort, vlan: inVlan });
      frame = switchEgressFrame(outPort, inVlan);
      if (!frame) { ok = false; break; }
      prevNode = mid;
      prevIface = outPort;
    }
    if (!ok) continue;
    const lastLink = linkBetween(nodes[end - 1].id, right.id);
    if (!lastLink) continue;
    const hits = rxCandidatesOnLink(right, lastLink, frame, srcMac, prevNode, prevIface, allowedRemote);
    if (hits.length) l2Delivered = true;
    hits.forEach((rxIface) => {
      if (!adjacentInterfaces(txIface, rxIface)) return;
      const vlan = normalizeInterfaceName(rxIface.name).match(/^vlanif(\d+)$/)?.[1];
      const port = vlan && interfaceToward(right, nodes[end - 1].id);
      pairs.push({ local: txIface, remote: rxIface, ingress: port ? [...ingress, { node: right, port, vlan }] : ingress });
    });
  }
  return { pairs, l2Delivered };
}

function analyzePathSegments(path, options = {}) {
  if (path.length < 2) return { reason: "没有可达链路路径", segments: [] };
  const nodes = path.map(getNode);
  const source = nodes[0];
  const dest = nodes[nodes.length - 1];
  const sourceIp = options.sourceIp || primaryIp(source);
  const destIp = options.destIp || primaryIp(dest);
  const src = source.interfaces.find((iface) => iface.ip === sourceIp);
  const dst = dest.interfaces.find((iface) => iface.ip === destIp);
  if (!activeIpInterface(src)) return { reason: `${source.name} 没有可用的源 IP 地址`, segments: [] };
  if (!activeIpInterface(dst)) return { reason: `${dest.name} 没有可用的目的 IP 地址`, segments: [] };
  if (sourceIp === destIp) return { reason: "源和目的 IP 地址重复", segments: [] };

  const ripTables = options.ripTables || computeRipRoutingTables();
  const direct = sameSubnet(sourceIp, src.mask, destIp) && sameSubnet(destIp, dst.mask, sourceIp);
  const segments = [];
  let start = 0;
  let skippedL3Reason = "";
  for (let i = 1; i < nodes.length; i += 1) {
    const link = linkBetween(path[i - 1], path[i]);
    if (!link) return { reason: "链路不存在", segments };
    const left = nodes[start];
    const right = nodes[i];
    if (i < nodes.length - 1) {
      if (!isRoutingNode(right)) continue;
      if (right.type === "l3switch" && (direct || !right.interfaces.some(activeIpInterface))) continue;
      if (direct) return { reason: "同网段终端不在同一二层网络", segments };
    }

    const allowedLocal = !isRoutingNode(left) ? [src] : null;
    const allowedRemote = !isRoutingNode(right) ? [dst] : null;
    const { pairs, l2Delivered } = evaluateL2Segment(nodes, start, i, allowedLocal, allowedRemote);
    // 中途的三层交换机只有在本报文明确选它作网关/下一跳时才终止二层段。
    // 管理 Vlanif（即使和业务口同网段）不能劫持去往别处的流量。
    if (right.type === "l3switch" && i < nodes.length - 1) {
      const nextHops = isRoutingNode(left) ? bestRouteNextHops(left, destIp, ripTables) : new Set([left.gateway]);
      if (!pairs.some(pair => nextHops.has(pair.remote.ip)) &&
          !(isRoutingNode(left) && !nextHops.size && pairs.length && dynamicRouteAlongPath(left, destIp, nodes, start))) {
        if (pairs.length && !skippedL3Reason) {
          skippedL3Reason = isRoutingNode(left)
            ? `${left.name} 缺少到 ${destIp} 的可用直连、动态或静态路由`
            : `${left.name} 缺少可用默认网关`;
        }
        continue;
      }
    }
    if (!l2Delivered) return { reason: skippedL3Reason || "二层路径没有共同放行的 VLAN", segments };

    let filtered = pairs;
    if (!isRoutingNode(left) && !sameSubnet(sourceIp, src.mask, destIp)) {
      filtered = filtered.filter((pair) => isRoutingNode(right) && pair.remote.ip === left.gateway);
      if (!filtered.length) return { reason: `${left.name} 缺少可用默认网关`, segments };
    }
    if (!isRoutingNode(right) && !sameSubnet(destIp, dst.mask, sourceIp)) {
      filtered = filtered.filter((pair) => isRoutingNode(left) && pair.local.ip === right.gateway);
      if (!filtered.length) return { reason: `${right.name} 缺少可用返回网关`, segments };
    }
    if (!filtered.length) return { reason: `${left.name} 与 ${right.name} 没有同 VLAN、同网段的可用接口`, segments };
    // 与选路绑定同一对接口，避免共享 Trunk 上把另一子接口的 ACL 应用于本帧。
    const selected = filtered.find(pair => pair.remote.ip === destIp) ||
      filtered.find(pair => !isRoutingNode(left) || nodeCanRouteTo(left, destIp, [pair.remote], nodes, start, ripTables));
    if (!selected) {
      return { reason: `${left.name} 缺少到 ${destIp} 的可用直连、动态或静态路由`, segments };
    }
    segments.push({ start, end: i, txIface: selected.local, rxIface: selected.remote, ingress: selected.ingress });
    start = i;
    skippedL3Reason = "";
  }
  return { reason: "", segments };
}

function routeFailureReason(path, options = {}) {
  return analyzePathSegments(path, options).reason;
}

function normalizeFlowIps(source, dest, flow = {}) {
  const destIp = flow.destIp || primaryIp(dest);
  let sourceIp = flow.sourceIp;
  if (!sourceIp && source?.running && dest?.running && destIp && isRoutingNode(source)) {
    const peers = discoverL2Reachable(source, null, n => n === dest || isRoutingNode(n));
    const direct = peers.find(p => p.targetNode === dest && p.rxIface.ip === destIp);
    const best = direct ? null : bestRouteNextHops(source, destIp, flow.ripTables);
    sourceIp = (direct || peers.find(p => best.has(p.rxIface.ip)))?.txIface.ip;
  }
  return { ...flow, sourceIp: sourceIp || primaryIp(source), destIp };
}

function formatAclBlockReason(block) {
  if (!block) return "";
  return `ACL ${block.aclId} 在 ${block.node.name}:${block.iface?.name || "接口"} ${block.direction} 拒绝`;
}

function isRoutingNode(node) {
  return ["router", "l3switch", "firewall"].includes(node?.type);
}

function networkAddressOf(ip, mask) {
  const prefix = maskToPrefix(mask || "255.255.255.0");
  const maskNum = prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const num = (ipToNumber(ip) & maskNum) >>> 0;
  return `${(num >>> 24) & 255}.${(num >>> 16) & 255}.${(num >>> 8) & 255}.${num & 255}`;
}

function ripInterfaceSilent(node, iface) {
  const silent = ensureRipStore(node).silentInterfaces;
  if (!silent.length) return false;
  const norm = normalizeInterfaceName(iface.name);
  return silent.some((item) => item === "all" || normalizeInterfaceName(item) === norm);
}

function interfaceLinkOperational(node, iface) {
  if (!activeIpInterface(iface)) return false;
  if (/^(vlanif|loopback|null)/i.test(iface.name)) return true;
  const physical = normalizeInterfaceName(iface.name.split(".")[0]);
  const links = linksOf(node.id).filter((link) => normalizeInterfaceName(link.a === node.id ? link.aPort : link.bPort) === physical);
  return !links.length || links.some(linkUsableForTraffic);
}

function ripInterfaceDeclared(node, iface) {
  // 有接线时按物理/子接口的可用链路宣告；有意不接线的教学 LAN 仍保持可宣告。
  if (!interfaceLinkOperational(node, iface)) return false;
  const rip = ensureRipStore(node);
  if (!rip.networks.length) return false;
  return rip.networks.some((net) => {
    const info = classfulInfo(net);
    return info && ipInNetwork(iface.ip, info.major, info.mask);
  });
}

function ripCanReceiveFrom(sender, receiver) {
  const sv = ensureRipStore(sender).version;
  const rv = ensureRipStore(receiver).version;
  const sendVers = sv === "2" ? [2] : [1];
  const recvVers = rv === "2" ? [2] : (rv === "1" ? [1] : [1, 2]);
  return sendVers.some((v) => recvVers.includes(v));
}

function computeRipRoutingTables() {
  const tables = new Map();
  const ripNodes = state.nodes.filter((n) => n.running && isRoutingNode(n) && n.protocols?.RIP && ensureRipStore(n).networks.length);
  if (!ripNodes.length) return tables;

  // 1) 初始化各路由器在 RIP 中宣告的直连网段（cost = 0）
  const localNets = new Map();
  ripNodes.forEach((node) => {
    const routeMap = new Map();
    const owned = new Set();
    node.interfaces.forEach((iface) => {
      if (!activeIpInterface(iface)) return;
      const prefix = maskToPrefix(iface.mask || "24");
      const dest = networkAddressOf(iface.ip, iface.mask || "24");
      const mask = maskToDotted(prefix);
      const key = `${dest}/${prefix}`;
      owned.add(key);
      if (ripInterfaceDeclared(node, iface)) {
        routeMap.set(key, [{ dest, mask, prefix, cost: 0, nextHop: "", outIface: iface.name, learnedFrom: node.id, direct: true }]);
      }
    });
    localNets.set(node.id, owned);
    tables.set(node.id, routeMap);
  });

  // 2) 通过纯二层带 VLAN BFS 发现 RIP 邻居（避免调用 findPath 造成递归）
  const adjacencies = [];
  const ripIdSet = new Set(ripNodes.map((n) => n.id));
  ripNodes.forEach((node) => {
    const declaredIfaces = node.interfaces.filter((i) => ripInterfaceDeclared(node, i) && !ripInterfaceSilent(node, i));
    if (!declaredIfaces.length) return;
    const peers = discoverL2Reachable(node, declaredIfaces, (cand) => cand.id !== node.id && ripIdSet.has(cand.id));
    peers.forEach(({ targetNode, txIface, rxIface }) => {
      if (!ripInterfaceDeclared(targetNode, rxIface) || ripInterfaceSilent(targetNode, rxIface)) return;
      if (!ripCanReceiveFrom(targetNode, node)) return;
      adjacencies.push({ receiver: node, sender: targetNode, outIface: txIface, nextHop: rxIface.ip, linkIface: rxIface });
    });
  });

  // 3) Bellman-Ford 距离矢量松弛（最大有效跳数 15，支持水平分割与 ECMP）
  for (let round = 0; round < 16; round += 1) {
    let changed = false;
    adjacencies.forEach(({ receiver, sender, outIface, nextHop, linkIface }) => {
      const senderTable = tables.get(sender.id);
      const recvTable = tables.get(receiver.id);
      const recvOwned = localNets.get(receiver.id);
      const senderVer = ensureRipStore(sender).version;
      const linkMajor = classfulInfo(linkIface.ip)?.major || "";
      senderTable.forEach((entries) => {
        entries.forEach((entry) => {
          if (entry.learnedFrom === receiver.id) return; // 水平分割
          const newCost = entry.cost + 1;
          if (newCost > 15) return;
          let dest = entry.dest;
          let mask = entry.mask;
          let prefix = entry.prefix;
          // RIPv1（或未配置 undo summary 时的 v1 发送）跨主类网段按主类边界通告
          if (senderVer !== "2") {
            const info = classfulInfo(dest);
            if (info && info.major !== linkMajor) {
              dest = info.major;
              mask = info.mask;
              prefix = info.prefix;
            }
          }
          const key = `${dest}/${prefix}`;
          if (recvOwned.has(key)) return;
          const candidate = { dest, mask, prefix, cost: newCost, nextHop, outIface: outIface.name, learnedFrom: sender.id, direct: false };
          const existing = recvTable.get(key);
          if (!existing || newCost < existing[0].cost) {
            recvTable.set(key, [candidate]);
            changed = true;
          } else if (newCost === existing[0].cost && !existing.some((item) => item.nextHop === nextHop && item.outIface === outIface.name)) {
            existing.push(candidate);
            changed = true;
          }
        });
      });
    });
    if (!changed) break;
  }
  return tables;
}

function computeRipRoutesForNode(nodeId, ripTables = null) {
  const table = (ripTables || computeRipRoutingTables()).get(nodeId);
  if (!table) return [];
  const routes = [];
  table.forEach((entries) => {
    entries.forEach((entry) => {
      if (!entry.direct) routes.push(entry);
    });
  });
  return routes.sort((a, b) => a.dest.localeCompare(b.dest) || a.prefix - b.prefix);
}

function setOspfCost(iface, lower) {
  const cost = Number(lower.match(/^ospf cost (\d+)$/)?.[1]);
  if (!iface || !(cost >= 1 && cost <= 65535)) return false;
  iface.ospfCost = cost;
  return true;
}

function ospfAreaId(area) {
  const text = String(area ?? "0");
  if (validIpv4(text)) return ipToNumber(text);
  return /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : null;
}

function ospfAreaFor(node, iface) {
  const ospf = node.ospf;
  if (iface.ospf) return ospfAreaId(iface.ospf.area);
  const match = ospf.networks.find(rule => validIpv4(rule.network) &&
    (rule.wildcard === "0" || validIpv4(rule.wildcard)) && ipMatchesWildcard(iface.ip, rule.network, rule.wildcard));
  if (match) return ospfAreaId(match.area);
  // 兼容早期只保存 OSPF 勾选状态的实验；一旦存在显式配置，未宣告的口不参加。
  if (!ospf.process && !ospf.networks.length && !ospf.areas.length && !node.interfaces.some(p => p.ospf)) return 0;
  return null;
}

// 每次选路只建立一次邻接图。缓存键是本次路由计算的快照，不跨命令复用。
const ospfSnapshots = new WeakMap();
function ospfTopology(snapshot) {
  if (snapshot && ospfSnapshots.has(snapshot)) return ospfSnapshots.get(snapshot);
  const graph = new Map();
  for (const node of state.nodes) {
    if (!node.running || !isRoutingNode(node) || !node.protocols.OSPF) continue;
    const areas = new Map();
    for (const iface of node.interfaces.filter((iface) => interfaceLinkOperational(node, iface))) {
      const area = ospfAreaFor(node, iface);
      if (area !== null) areas.set(iface, area);
    }
    if (areas.size) graph.set(node.id, { node, areas, edges: [], routes: null });
  }
  for (const { node, areas, edges } of graph.values()) {
    const peers = discoverL2Reachable(node, [...areas.keys()], n => graph.has(n.id));
    for (const { targetNode, txIface, rxIface } of peers) {
      const target = graph.get(targetNode.id);
      const area = areas.get(txIface);
      if (area !== target.areas.get(rxIface) || maskToPrefix(txIface.mask) !== maskToPrefix(rxIface.mask)) continue;
      if (node.ospf.routerId && node.ospf.routerId === targetNode.ospf.routerId) continue;
      edges.push({ target, area, txIface, rxIface });
    }
  }
  // 单向能到达不能建立邻接（例如 Hybrid 只放行一个方向）。
  for (const vertex of graph.values()) {
    vertex.edges = vertex.edges.filter(e => e.target.edges.some(r => r.target === vertex && r.txIface === e.rxIface && r.rxIface === e.txIface));
  }
  if (snapshot) ospfSnapshots.set(snapshot, graph);
  return graph;
}

function ospfRoutes(node, snapshot = null) {
  if (!node.protocols.OSPF || !node.running) return [];
  const root = ospfTopology(snapshot).get(node.id);
  if (!root) return [];
  if (root.routes) return root.routes;
  const routes = new Map();
  const cost = iface => Number(iface.ospfCost) > 0 ? Number(iface.ospfCost) : 1;
  const prefixKey = iface => `${networkAddressOf(iface.ip, iface.mask)}/${maskToPrefix(iface.mask)}`;
  const local = new Set(node.interfaces.filter((iface) => interfaceLinkOperational(node, iface)).map(prefixKey));
  const queue = root.edges.map(edge => ({ edge, first: edge, distance: cost(edge.txIface) }));
  const visited = new Set();
  while (queue.length) {
    queue.sort((a, b) => b.distance - a.distance);
    const { edge, first, distance } = queue.pop();
    const vertex = edge.target;
    const nextHop = first.rxIface.ip;
    const id = `${vertex.node.id}|${edge.area}|${nextHop}`;
    if (visited.has(id)) continue;
    visited.add(id);
    // 简化的区域约束：不同非骨干区不直接互传。
    const canReach = area => area === edge.area || area === 0 || edge.area === 0;
    for (const [iface, area] of vertex.areas) {
      const key = prefixKey(iface);
      if (local.has(key) || !canReach(area)) continue;
      const entry = { dest: networkAddressOf(iface.ip, iface.mask), mask: iface.mask, prefix: maskToPrefix(iface.mask),
        cost: distance + cost(iface), nextHop, outIface: first.txIface.name };
      const best = routes.get(key);
      if (!best || entry.cost < best[0].cost) routes.set(key, [entry]);
      else if (entry.cost === best[0].cost && !best.some(r => r.nextHop === nextHop)) best.push(entry);
    }
    for (const e of vertex.edges) {
      if (e.target !== root && canReach(e.area)) queue.push({ edge: e, first, distance: distance + cost(e.txIface) });
    }
  }
  root.routes = [...routes.values()].flat();
  return root.routes;
}

function ospfRouteLines(node) {
  return ospfRoutes(node).map(r => `${r.dest}/${r.prefix} OSPF Pre 10 Cost ${r.cost} via ${r.nextHop} ${r.outIface}`);
}

function displayOspfText(node, command) {
  if (command === "display ospf routing") return ospfRouteLines(node).join("\n") || "No OSPF route found.";
  const peers = ospfTopology().get(node.id)?.edges || [];
  return [`OSPF Process ${node.ospf.process || 1} with Router ID ${node.ospf.routerId || primaryIp(node) || "0.0.0.0"}`,
    ...(peers.length ? peers.map(e => `${e.target.node.name} Full ${e.rxIface.ip} ${e.txIface.name} Area ${e.area}`) : ["No peer found."])
  ].join("\n");
}

function bestRouteNextHops(node, destIp, ripTables = null) {
  const candidates = [];
  (node.routes || []).forEach((route) => {
    if (!routeMatchesIp(route, destIp) || !staticRouteNextHopUsable(node, route, ripTables)) return;
    candidates.push({ prefix: maskToPrefix(route.mask), pref: staticPreference(route), cost: 0, nextHop: route.nextHop });
  });
  computeRipRoutesForNode(node.id, ripTables).forEach((route) => {
    if (ipInNetwork(destIp, route.dest, route.mask)) {
      candidates.push({ prefix: route.prefix, pref: 100, cost: route.cost, nextHop: route.nextHop });
    }
  });
  for (const route of ospfRoutes(node, ripTables)) {
    if (ipInNetwork(destIp, route.dest, route.mask)) {
      candidates.push({ prefix: route.prefix, pref: 10, cost: route.cost, nextHop: route.nextHop });
    }
  }
  if (!candidates.length) return new Set();
  candidates.sort((a, b) => (b.prefix - a.prefix) || (a.pref - b.pref) || (a.cost - b.cost));
  const top = candidates[0];
  return new Set(
    candidates
      .filter((c) => c.prefix === top.prefix && c.pref === top.pref && c.cost === top.cost)
      .map((c) => c.nextHop)
  );
}

function nodeCanRouteTo(node, destIp, peers, pathNodes, index, ripTables = null) {
  if (peers.some((iface) => iface.ip === destIp)) return true;
  const best = bestRouteNextHops(node, destIp, ripTables);
  if (best.size) return peers.some((peer) => best.has(peer.ip));
  if (dynamicRouteAlongPath(node, destIp, pathNodes, index)) return true;
  return false;
}

function dynamicRouteAlongPath(node, destIp, pathNodes = [], index = 0) {
  const routed = pathNodes.slice(index).filter((item) => isRoutingNode(item) && item.interfaces.some(activeIpInterface));
  if (!routed.length) return false;
  return ["ISIS", "BGP"].some((protocol) =>
    node.protocols?.[protocol]
    && routed.every((item) => item.protocols?.[protocol])
    && routed.some((item) => item.interfaces.some((iface) => activeIpInterface(iface) && sameSubnet(iface.ip, iface.mask, destIp)))
  );
}

function routeMatchesIp(route, ip) {
  if (!route?.dest || !route?.mask) return false;
  return ipInNetwork(ip, route.dest, route.mask);
}

const nextHopReachabilitySnapshots = new WeakMap();
function reachableRoutingNextHops(node, snapshot) {
  let cache = snapshot ? nextHopReachabilitySnapshots.get(snapshot) : null;
  if (cache?.has(node.id)) return cache.get(node.id);
  const set = new Set(
    discoverL2Reachable(node, null, (cand) => cand.id !== node.id && isRoutingNode(cand))
      .map((item) => item.rxIface.ip)
  );
  if (snapshot) {
    if (!cache) { cache = new Map(); nextHopReachabilitySnapshots.set(snapshot, cache); }
    cache.set(node.id, set);
  }
  return set;
}

function staticRouteNextHopUsable(node, route, snapshot = null) {
  if (!node?.running || !routeDisplayable(route)) return false;
  const locals = node.interfaces
    .filter((iface) => interfaceLinkOperational(node, iface) && sameSubnet(iface.ip, iface.mask, route.nextHop));
  if (!locals.length) return false;
  // 孤立无接线的教学单机保留配置态静态候选；接入真实拓扑时校验二层邻居下一跳实际可达。
  const hasUnwiredCandidate = locals.some((iface) => {
    if (/^(vlanif|loopback|null)/i.test(iface.name)) return !linksAt(node.id).length;
    const physical = normalizeInterfaceName(iface.name.split(".")[0]);
    return !linksOf(node.id).some((link) => normalizeInterfaceName(link.a === node.id ? link.aPort : link.bPort) === physical);
  });
  if (hasUnwiredCandidate) return true;
  return reachableRoutingNextHops(node, snapshot).has(route.nextHop);
}

function startSimulation() {
  const wasRunning = state.running;
  const targets = powerTargetNodes();
  if (!wasRunning) {
    state.seconds = 0;
    $("clock").textContent = formatClock(state.seconds);
  }
  targets.forEach((n) => (n.running = true));
  syncSimulationStateFromDevices();
  log("ok", "SIM", `启动 ${targets.length} 台设备`);
  renderAll();
}

function pauseSimulation() {
  const targets = powerTargetNodes();
  targets.forEach((n) => (n.running = false));
  syncSimulationStateFromDevices();
  log("warn", "SIM", `暂停 ${targets.length} 台设备`);
  renderAll();
}

function powerTargetNodes() {
  if (state.multiSelected.length) return state.multiSelected.map(getNode).filter(Boolean);
  if (state.selected?.kind === "node") return [getNode(state.selected.id)].filter(Boolean);
  return state.nodes;
}

function setNodePower(node, running) {
  node.running = running;
  syncSimulationStateFromDevices();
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
  $("stateBadge").textContent = state.running ? "Running" : "Stopped";
  $("stateBadge").classList.toggle("running", state.running);
}

function resetCliView(nodeId) {
  state.cliNodeId = nodeId;
  state.cliMode = "user";
  state.cliInterface = state.cliVlan = state.cliOspf = state.cliArea = state.cliAcl = state.cliRip = null;
  state.cliPool = state.cliUserInterface = null;
}

function resetDeviceSession() {
  // 切换项目时即使新设备恰好同 ID，旧窗口的回调也不能继续编辑旧对象。
  document.querySelectorAll("[data-endpoint-window], [data-vrp-window]").forEach((win) => win.remove());
  resetCliView();
  state.pendingLink = state.pendingPing = state.contextPingSource = null;
}

function loadTemplate(name) {
  const title = {
    campus: "EnterpriseCampus.lab",
    datacenter: "DataCenter.lab",
    wlan: "WLAN.lab",
    empty: "Untitled.lab",
    "lab-ospf": "OSPF实验.lab",
    "lab-acl": "ACL实验.lab",
    "lab-trunk-stick": "Trunk和单臂路由实验.lab",
    "lab-static": "静态路由实验.lab"
  }[name] || "Untitled.lab";
  // addDevice 会触发历史快照和自动保存，必须在构建拓扑之前切换项目身份。
  state.project = newProject(title);
  resetDeviceSession();
  state.events = [];
  updateProjectTitle();
  state.nodes = [];
  state.links = [];
  state.annotations = [];
  state.packets = [];
  state.selected = null;
  state.multiSelected = [];
  state.multiAnnotations = [];
  flashingLinks.clear();
  state.counters = { node: 1, link: 1, packet: 1, text: 1 };
  if (name === "empty") {
    log("info", "TEMPLATE", "创建空白拓扑");
    return renderAll();
  }
  const add = (type, x, y, options) => addDevice(type, { x, y }, { ...options, running: state.running });
  const setIp = (node, ifaceName, ip, mask = "24", extra = {}) => Object.assign(findInterfaceByName(node, ifaceName), { ip, mask, ...extra });
  const addRoute = (node, dest, mask, nextHop) => node.routes.push({ dest, mask, nextHop });
  if (name === "campus") {
    const pc1 = add("pc", 180, 250, { name: "PC1" });
    const pc2 = add("pc", 180, 420, { name: "PC2" });
    const sw = add("switch", 420, 335, { name: "Access_SW" });
    const core = add("l3switch", 690, 335, { name: "Core_SW", protocols: { ...defaultProtocols("l3switch"), VLAN: true, OSPF: true, STP: true } });
    const ar = add("router", 950, 335, { name: "AR_Border", protocols: { ...defaultProtocols("router"), OSPF: true } });
    const fw = add("firewall", 1210, 335, { name: "USG_FW", protocols: { ...defaultProtocols("firewall"), ACL: true } });
    const sv = add("server", 690, 545, { name: "Server1" });
    sw.protocols.VLAN = true;
    sw.vlans = ["10", "20"];
    core.vlans = ["10", "20", "100"];
    sw.interfaces[0].vlan = "10";
    sw.interfaces[1].vlan = "20";
    core.interfaces[2].vlan = "100";
    for (const port of [sw.interfaces[2], core.interfaces[0]]) {
      Object.assign(port, { linkType: "trunk", trunkAllow: ["10", "20"] });
    }
    for (const [host, vlan, prefix] of [[pc1, "10", "192.168.10"], [pc2, "20", "192.168.20"], [sv, "100", "10.10.100"]]) {
      setIp(host, "Ethernet0/0/1", `${prefix}.10`);
      host.gateway = `${prefix}.1`;
      setIp(core, `Vlanif${vlan}`, host.gateway);
    }
    addLink(pc1.id, sw.id); addLink(pc2.id, sw.id); addLink(sw.id, core.id); addLink(core.id, ar.id); addLink(ar.id, fw.id); addLink(core.id, sv.id);
  }
  if (name === "datacenter") {
    const border = add("router", 1040, 250, { name: "DC_Border" });
    const fw = add("firewall", 800, 250, { name: "DC_FW" });
    const spine1 = add("l3switch", 560, 180, { name: "Spine1" });
    const spine2 = add("l3switch", 560, 320, { name: "Spine2" });
    const leaf1 = add("switch", 320, 180, { name: "Leaf1" });
    const leaf2 = add("switch", 320, 320, { name: "Leaf2" });
    const app = add("server", 120, 160, { name: "AppSrv" });
    const db = add("server", 120, 340, { name: "DbSrv" });
    [spine1, spine2, leaf1, leaf2].forEach((n) => { n.protocols.VLAN = true; n.protocols.STP = true; });
    setIp(border, "GE0/0/0", "172.20.0.1", "30");
    setIp(fw, "GE0/0/0", "172.20.0.2", "30");
    addRoute(border, "10.20.0.0", "24", "172.20.0.2");
    for (const [i, spine, server] of [[1, spine1, app], [2, spine2, db]]) {
      // 独立的上联和服务器网段，避免把两条防火墙链路桥进服务器 VLAN。
      spine.interfaces[0].vlan = String(100 + i);
      spine.vlans = ["1", String(100 + i)];
      setIp(fw, `GE1/0/${i - 1}`, `172.20.${i}.1`, "30");
      setIp(spine, `Vlanif${100 + i}`, `172.20.${i}.2`, "30");
      setIp(spine, "Vlanif1", `10.20.0.${i}`);
      setIp(server, "Ethernet0/0/1", `10.20.0.${i * 10}`);
      server.gateway = `10.20.0.${i}`;
      addRoute(spine, "0.0.0.0", "0", `172.20.${i}.1`);
      addRoute(fw, "10.20.0.0", "24", `172.20.${i}.2`);
    }
    ensureServerServices(app).http.enabled = true;
    app.protocols.HTTP = true;
    addLink(border.id, fw.id); addLink(fw.id, spine1.id); addLink(fw.id, spine2.id); addLink(spine1.id, leaf1.id); addLink(spine1.id, leaf2.id); addLink(spine2.id, leaf1.id); addLink(spine2.id, leaf2.id); addLink(leaf1.id, app.id); addLink(leaf2.id, db.id);
  }
  if (name === "wlan") {
    const cloud = add("cloud", 1160, 300, { name: "Internet" });
    const ar = add("router", 930, 300, { name: "AR_WAN" });
    const ac = add("ac", 680, 300, { name: "AC6605", protocols: { ...defaultProtocols("ac"), CAPWAP: true, WLAN: true, VLAN: true } });
    const sw = add("switch", 430, 300, { name: "PoE_SW", protocols: { ...defaultProtocols("switch"), VLAN: true, STP: true } });
    const ap1 = add("ap", 190, 190, { name: "AP_Office" });
    const ap2 = add("ap", 190, 420, { name: "AP_Guest" });
    const pc = add("pc", 150, 65, { name: "Wireless_Client", model: "STA" });
    const guest = add("pc", 150, 555, { name: "Guest_Client", model: "STA" });
    const web = add("server", 1410, 300, { name: "WLAN_Server" });
    setIp(ar, "GE0/0/0", "203.0.113.1");
    setIp(ar, "GE0/0/1", "192.168.50.1");
    setIp(web, "Ethernet0/0/1", "203.0.113.10");
    web.gateway = "203.0.113.1";
    ensureServerServices(web).http.enabled = true;
    web.protocols.HTTP = true;
    addLink(cloud.id, ar.id); addLink(ar.id, ac.id); addLink(ac.id, sw.id);
    for (const [ap, host, suffix] of [[ap1, pc, 10], [ap2, guest, 20]]) {
      setIp(host, "WLAN0", `192.168.50.${suffix}`);
      host.gateway = "192.168.50.1";
      host.notes = "无线接入按二层桥接模拟；可 ping 203.0.113.10 验证完整路径。";
      addLink(sw.id, ap.id, { bPort: "GE0/0/0" });
      addLink(ap.id, host.id, { aPort: "WLAN-Radio0", bPort: "WLAN0", cable: "Wireless" });
    }
    addLink(cloud.id, web.id);
  }
  if (name === "lab-ospf") {
    state.stage = normalizeStageSize({ width: 2200, height: 1300 });
    const pc1 = add("pc", 120, 260, { name: "PC_A" });
    const pc2 = add("pc", 1780, 260, { name: "PC_B" });
    const r1 = add("router", 430, 250, { name: "AR1", protocols: { ...defaultProtocols("router"), OSPF: true } });
    const r2 = add("router", 860, 250, { name: "AR2", protocols: { ...defaultProtocols("router"), OSPF: true } });
    const r3 = add("router", 1290, 250, { name: "AR3", protocols: { ...defaultProtocols("router"), OSPF: true } });
    setIp(pc1, "Ethernet0/0/1", "192.168.10.10", "24"); pc1.gateway = "192.168.10.1";
    setIp(pc2, "Ethernet0/0/1", "192.168.30.10", "24"); pc2.gateway = "192.168.30.1";
    setIp(r1, "GE0/0/0", "192.168.10.1", "24"); setIp(r1, "GE0/0/1", "10.0.12.1", "30");
    setIp(r2, "GE0/0/0", "10.0.12.2", "30"); setIp(r2, "GE0/0/1", "10.0.23.1", "30");
    setIp(r3, "GE0/0/0", "10.0.23.2", "30"); setIp(r3, "GE0/0/1", "192.168.30.1", "24");
    [r1, r2, r3].forEach((r, index) => {
      r.ospf.process = "1";
      r.ospf.routerId = `1.1.1.${index + 1}`;
      r.ospf.areas = ["0.0.0.0"];
      r.ospf.networks = r.interfaces.filter((i) => i.ip).map((i) => ({ area: "0.0.0.0", network: i.ip, wildcard: "0.0.0.0" }));
      r.notes = "已预配置 OSPF area 0；验证 PC_A ping PC_B。";
    });
    addLink(pc1.id, r1.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/0", cable: "Copper" });
    addLink(r1.id, r2.id, { aPort: "GE0/0/1", bPort: "GE0/0/0", cable: "Copper" });
    addLink(r2.id, r3.id, { aPort: "GE0/0/1", bPort: "GE0/0/0", cable: "Copper" });
    addLink(r3.id, pc2.id, { aPort: "GE0/0/1", bPort: "Ethernet0/0/1", cable: "Copper" });
  }
  if (name === "lab-acl") {
    state.stage = normalizeStageSize({ width: 2000, height: 1200 });
    const pcAllow = add("pc", 120, 220, { name: "PC_Allow" });
    const pcBlock = add("pc", 120, 420, { name: "PC_Block" });
    const sw = add("switch", 390, 320, { name: "Access_SW", protocols: { ...defaultProtocols("switch"), VLAN: true } });
    const ar = add("router", 760, 320, { name: "AR_ACL", protocols: { ...defaultProtocols("router"), ACL: true, Static: true } });
    const server = add("server", 1180, 320, { name: "Web_Server" });
    setIp(pcAllow, "Ethernet0/0/1", "192.168.10.10", "24"); pcAllow.gateway = "192.168.10.1";
    setIp(pcBlock, "Ethernet0/0/1", "192.168.10.20", "24"); pcBlock.gateway = "192.168.10.1";
    setIp(ar, "GE0/0/0", "192.168.10.1", "24"); setIp(ar, "GE0/0/1", "10.10.10.1", "24");
    setIp(server, "Ethernet0/0/1", "10.10.10.10", "24"); server.gateway = "10.10.10.1";
    ensureServerServices(server).http.enabled = true; server.protocols.HTTP = true;
    ar.notes = "ACL 3000 样板：允许 192.168.10.10 访问服务器，拒绝 192.168.10.20。可在 AR_ACL 上继续补充 acl/traffic-filter。";
    ar.aclRules = ["rule permit ip source 192.168.10.10 0 destination 10.10.10.10 0", "rule deny ip source 192.168.10.20 0 destination 10.10.10.10 0"];
    ensureAclStore(ar);
    findInterfaceByName(ar, "GE0/0/1").trafficFilters = { outbound: "3000" };
    addLink(pcAllow.id, sw.id, { cable: "Copper" }); addLink(pcBlock.id, sw.id, { cable: "Copper" });
    addLink(sw.id, ar.id, { aPort: "GE0/0/3", bPort: "GE0/0/0", cable: "Copper" });
    addLink(ar.id, server.id, { aPort: "GE0/0/1", bPort: "Ethernet0/0/1", cable: "Copper" });
  }
  if (name === "lab-trunk-stick") {
    state.stage = normalizeStageSize({ width: 1900, height: 1200 });
    const pc10 = add("pc", 120, 210, { name: "PC_VLAN10" });
    const pc20 = add("pc", 120, 430, { name: "PC_VLAN20" });
    const sw = add("switch", 480, 320, { name: "S5700", protocols: { ...defaultProtocols("switch"), VLAN: true, STP: true } });
    const ar = add("router", 860, 320, { name: "AR_Stick", protocols: { ...defaultProtocols("router"), Static: true } });
    setIp(pc10, "Ethernet0/0/1", "192.168.10.10", "24"); pc10.gateway = "192.168.10.1";
    setIp(pc20, "Ethernet0/0/1", "192.168.20.10", "24"); pc20.gateway = "192.168.20.1";
    sw.vlans = ["10", "20"];
    findInterfaceByName(sw, "GE0/0/1").vlan = "10";
    findInterfaceByName(sw, "GE0/0/2").vlan = "20";
    Object.assign(findInterfaceByName(sw, "GE0/0/3"), { linkType: "trunk", trunkAllow: ["10", "20"] });
    setIp(ar, "GE0/0/0.10", "192.168.10.1", "24", { dot1q: "10" });
    setIp(ar, "GE0/0/0.20", "192.168.20.1", "24", { dot1q: "20" });
    sw.notes = "GE0/0/1 access VLAN10，GE0/0/2 access VLAN20，GE0/0/3 trunk allow-pass vlan 10 20。";
    ar.notes = "单臂路由子接口已预置：GE0/0/0.10 dot1q 10、GE0/0/0.20 dot1q 20。";
    addLink(pc10.id, sw.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/1", cable: "Copper" });
    addLink(pc20.id, sw.id, { aPort: "Ethernet0/0/1", bPort: "GE0/0/2", cable: "Copper" });
    addLink(sw.id, ar.id, { aPort: "GE0/0/3", bPort: "GE0/0/0", cable: "Copper" });
  }
  if (name === "lab-static") {
    state.stage = normalizeStageSize({ width: 2100, height: 1200 });
    const pc1 = add("pc", 120, 320, { name: "PC_Left" });
    const r1 = add("router", 430, 320, { name: "AR_Left", protocols: { ...defaultProtocols("router"), Static: true } });
    const r2 = add("router", 860, 320, { name: "AR_Right", protocols: { ...defaultProtocols("router"), Static: true } });
    const pc2 = add("pc", 1230, 320, { name: "PC_Right" });
    setIp(pc1, "Ethernet0/0/1", "192.168.1.10", "24"); pc1.gateway = "192.168.1.1";
    setIp(pc2, "Ethernet0/0/1", "192.168.2.10", "24"); pc2.gateway = "192.168.2.1";
    setIp(r1, "GE0/0/0", "192.168.1.1", "24"); setIp(r1, "GE0/0/1", "10.0.0.1", "30");
    setIp(r2, "GE0/0/0", "10.0.0.2", "30"); setIp(r2, "GE0/0/1", "192.168.2.1", "24");
    addRoute(r1, "192.168.2.0", "255.255.255.0", "10.0.0.2");
    addRoute(r2, "192.168.1.0", "255.255.255.0", "10.0.0.1");
    r1.notes = "已配置到 192.168.2.0/24 的静态路由，验证 PC_Left ping PC_Right。";
    r2.notes = "已配置到 192.168.1.0/24 的静态路由，验证 PC_Right ping PC_Left。";
    addLink(pc1.id, r1.id, { cable: "Copper" }); addLink(r1.id, r2.id, { cable: "Copper" }); addLink(r2.id, pc2.id, { cable: "Copper" });
  }
  log("ok", "TEMPLATE", `加载 ${name} 拓扑模板`);
  renderAll();
}

function renderLabs() {
  $("labProgress").textContent = `${labTemplates.length}套`;
  $("labList").innerHTML = labTemplates.map((lab) => `
    <div class="lab-item">
      <strong>${lab.title}</strong>
      <span>${lab.desc}</span>
      <button data-lab-template="${lab.id}">加载</button>
    </div>`).join("");
  document.querySelectorAll("[data-lab-template]").forEach((btn) => {
    btn.addEventListener("click", () => loadTemplate(btn.dataset.labTemplate));
  });
}

function renderProtocols() {
  const names = ["VLAN", "STP", "OSPF", "RIP", "NAT", "ACL", "WLAN", "CAPWAP", "VRRP", "IPSec"];
  const enabled = new Set(enabledProtocols());
  $("protocolBadges").innerHTML = names.map((p) => `<span class="badge ${enabled.has(p) ? "enabled" : ""}">${p}</span>`).join("");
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
      state.selected = { kind: "node", id: item.dataset.ipNode };
      state.multiSelected = [];
      state.multiAnnotations = [];
      renderAll();
      centerNode(item.dataset.ipNode);
    });
  });
  bindHealthActions();
}

function bindHealthActions() {
  document.querySelectorAll("[data-health-node]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selected = { kind: "node", id: btn.dataset.healthNode };
      state.multiSelected = [];
      state.multiAnnotations = [];
      centerNode(btn.dataset.healthNode);
      renderAll();
    });
  });
  document.querySelectorAll("[data-health-link]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selected = { kind: "link", id: btn.dataset.healthLink };
      state.multiSelected = [];
      state.multiAnnotations = [];
      centerLink(btn.dataset.healthLink);
      renderAll();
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
  $("eventLog").innerHTML = state.events.slice(0, 160).map((e) => `<div class="event"><span>${escapeHtml(e.time)}</span><span class="level-${escapeHtml(e.level)}">${escapeHtml(e.source)}</span><span>${escapeHtml(e.message)}</span></div>`).join("");
}

function addTerminal(text, cls = "") {
  const line = document.createElement("div");
  if (cls) line.className = cls;
  line.textContent = text;
  $("terminal").appendChild(line);
  $("terminal").scrollTop = $("terminal").scrollHeight;
}

function updatePrompt() {
  $("prompt").textContent = promptText();
}

function promptText() {
  const node = state.selected?.kind === "node" ? getNode(state.selected.id) : null;
  if (!node) return "<Lab>";
  if (state.cliMode === "interface") return `[${node.name}-${state.cliInterface}]`;
  if (state.cliMode === "vlan") return `[${node.name}-vlan${state.cliVlan}]`;
  if (state.cliMode === "ospf-area") return `[${node.name}-ospf-${state.cliOspf}-area-${state.cliArea}]`;
  if (state.cliMode === "ospf") return `[${node.name}-ospf-${state.cliOspf}]`;
  if (state.cliMode === "rip") return `[${node.name}-rip-${state.cliRip}]`;
  if (state.cliMode === "acl") return `[${node.name}-acl-${state.cliAcl}]`;
  if (state.cliMode === "ip-pool") return `[${node.name}-ip-pool-${state.cliPool}]`;
  if (state.cliMode === "aaa") return `[${node.name}-aaa]`;
  if (state.cliMode === "user-interface") return `[${node.name}-ui-${state.cliUserInterface}]`;
  if (state.cliMode === "system") return `[${node.name}]`;
  return `<${node.name}>`;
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

function setZoom(value) {
  state.zoom = clamp(Number(value.toFixed(2)), 0.5, 1.6);
  $("stage").style.transform = `scale(${state.zoom})`;
  $("zoomLabel").textContent = `${Math.round(state.zoom * 100)}%`;
  saveUiState();
}

function zoomAtViewportPoint(value, localX, localY) {
  const viewport = $("stageViewport");
  const oldZoom = state.zoom;
  const nextZoom = clamp(Number(value.toFixed(2)), 0.5, 1.6);
  if (nextZoom === oldZoom) return;
  const anchorX = (viewport.scrollLeft + localX) / oldZoom;
  const anchorY = (viewport.scrollTop + localY) / oldZoom;
  setZoom(nextZoom);
  viewport.scrollLeft = anchorX * state.zoom - localX;
  viewport.scrollTop = anchorY * state.zoom - localY;
  saveUiState();
}

function zoomAtViewportCenter(value) {
  const viewport = $("stageViewport");
  zoomAtViewportPoint(value, viewport.clientWidth / 2, viewport.clientHeight / 2);
}

function zoomWithWheel(event) {
  const mostlyVertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX) * 1.35;
  const explicitZoom = event.ctrlKey || event.metaKey;
  if (!explicitZoom && (!mostlyVertical || event.shiftKey)) return;
  event.preventDefault();
  const viewport = $("stageViewport");
  const rect = viewport.getBoundingClientRect();
  const localX = event.clientX - rect.left;
  const localY = event.clientY - rect.top;
  const step = explicitZoom ? 0.06 : 0.08;
  zoomAtViewportPoint(state.zoom + (event.deltaY > 0 ? -step : step), localX, localY);
}

function startStagePan(event) {
  if (event.button !== 1) return;
  event.preventDefault();
  $("stageViewport").classList.add("panning");
  stagePan = {
    x: event.clientX,
    y: event.clientY,
    left: $("stageViewport").scrollLeft,
    top: $("stageViewport").scrollTop
  };
}

function onStagePan(event) {
  if (!stagePan) return;
  const viewport = $("stageViewport");
  viewport.scrollLeft = stagePan.left - (event.clientX - stagePan.x);
  viewport.scrollTop = stagePan.top - (event.clientY - stagePan.y);
}

function stopStagePan() {
  if (stagePan) saveUiState();
  stagePan = null;
  $("stageViewport").classList.remove("panning");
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
    syncBottomPanelButton();
  }
  consoleResize = {
    y: event.clientY,
    height: rect.height
  };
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
  saveUiState();
}

function togglePanel(side) {
  const workspace = document.querySelector(".workspace");
  const cls = side === "left" ? "left-collapsed" : "right-collapsed";
  workspace.classList.toggle(cls);
  $(side === "left" ? "toggleLeftPanel" : "toggleRightPanel").classList.toggle("active", workspace.classList.contains(cls));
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
  const btn = $("toggleBottomPanel");
  btn.textContent = collapsed ? "展开" : "收起";
  btn.classList.toggle("active", collapsed);
}

function saveUiState() {
  const workspace = document.querySelector(".workspace");
  const viewport = $("stageViewport");
  const shell = document.querySelector(".app-shell");
  const currentConsoleHeight = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue("--console-height"), 10) || 190;
  const consoleHeight = shell.classList.contains("bottom-collapsed")
    ? currentConsoleHeight
    : Math.round(document.querySelector(".bottom-console").getBoundingClientRect().height);
  localStorage.setItem(UI_STATE_KEY, JSON.stringify({
    consoleHeight,
    zoom: state.zoom,
    stageScrollLeft: viewport.scrollLeft,
    stageScrollTop: viewport.scrollTop,
    leftCollapsed: workspace.classList.contains("left-collapsed"),
    rightCollapsed: workspace.classList.contains("right-collapsed"),
    bottomCollapsed: shell.classList.contains("bottom-collapsed"),
    openWindows: collectOpenWindows()
  }));
}

function scheduleUiStateSave() {
  clearTimeout(uiStateTimer);
  uiStateTimer = setTimeout(saveUiState, 180);
}

function loadUiState() {
  try {
    const data = JSON.parse(localStorage.getItem(UI_STATE_KEY) || "{}");
    if (data.consoleHeight) {
      const max = Math.floor(window.innerHeight * 0.62);
      document.documentElement.style.setProperty("--console-height", `${clamp(Number(data.consoleHeight), 130, max)}px`);
    }
    if (data.zoom) {
      state.zoom = clamp(Number(data.zoom), 0.5, 1.6);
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
  } catch {
    localStorage.removeItem(UI_STATE_KEY);
  }
}

function collectOpenWindows() {
  return Array.from(document.querySelectorAll("[data-endpoint-window], [data-vrp-window]")).map((win) => ({
    kind: win.dataset.endpointWindow ? "endpoint" : "vrp",
    id: win.dataset.endpointWindow || win.dataset.vrpWindow,
    left: parseFloat(win.style.left) || win.getBoundingClientRect().left,
    top: parseFloat(win.style.top) || win.getBoundingClientRect().top
  }));
}

function restoreOpenWindows() {
  state.pendingOpenWindows.forEach((item) => {
    if (!getNode(item.id)) return;
    item.kind === "endpoint" ? openEndpointWindow(item.id) : openNetworkDeviceWindow(item.id);
    const safeId = CSS.escape(String(item.id));
    const selector = item.kind === "endpoint" ? `[data-endpoint-window="${safeId}"]` : `[data-vrp-window="${safeId}"]`;
    const win = document.querySelector(selector);
    if (win) {
      win.style.left = `${clamp(Number(item.left) || 160, 0, window.innerWidth - 120)}px`;
      win.style.top = `${clamp(Number(item.top) || 120, 0, window.innerHeight - 80)}px`;
    }
  });
  saveUiState();
}

function syncOpenWindows() {
  document.querySelectorAll("[data-endpoint-window], [data-vrp-window]").forEach((win) => {
    const id = win.dataset.endpointWindow || win.dataset.vrpWindow;
    const node = getNode(id);
    if (!node) {
      win.remove();
      return;
    }
    const title = win.querySelector(".window-titlebar strong");
    if (title) {
      title.textContent = win.dataset.endpointWindow ? `${node.name} - ${node.model} 配置` : `${node.name} - VRP Console`;
    }
    const activeTab = win.querySelector("[data-window-tab].active")?.dataset.windowTab;
    if (!node.running && win.dataset.vrpWindow && activeTab === "console") activateWindowTab(win, "summary");
    if (!node.running && win.dataset.endpointWindow && ["cmd", "client"].includes(activeTab)) activateWindowTab(win, "config");
  });
}

function activateWindowTab(win, tabName) {
  win.querySelectorAll("[data-window-tab]").forEach((tab) => tab.classList.toggle("active", tab.dataset.windowTab === tabName));
  win.querySelectorAll("[data-window-panel]").forEach((panel) => (panel.hidden = panel.dataset.windowPanel !== tabName));
}

function closeNodeWindows(id) {
  document.querySelector(`[data-endpoint-window="${id}"]`)?.remove();
  document.querySelector(`[data-vrp-window="${id}"]`)?.remove();
  saveUiState();
}

function handleGlobalHotkeys(event) {
  const tag = event.target?.tagName?.toLowerCase();
  const editable = tag === "input" || tag === "textarea" || event.target?.isContentEditable;
  if (!editable && (event.key === "?" || (event.key === "/" && event.shiftKey))) {
    event.preventDefault();
    window.EnspEnhancements?.showShortcutsPanel?.();
    return;
  }
  if (!editable && (event.key === "Delete" || event.key === "Backspace")) {
    event.preventDefault();
    deleteSelection();
    return;
  }
  if (!editable && event.key === "Escape") {
    event.preventDefault();
    cancelCurrentAction();
    return;
  }
  if (!(event.ctrlKey || event.metaKey)) return;
  if (editable) return;
  const key = event.key.toLowerCase();
  if (key === "a") {
    event.preventDefault();
    selectAllDevices();
  }
  if (key === "c") {
    event.preventDefault();
    copySelection();
  }
  if (key === "v") {
    event.preventDefault();
    pasteSelection();
  }
  if (key === "z") {
    event.preventDefault();
    event.shiftKey ? redoTopology() : undoTopology();
  }
  if (key === "y") {
    event.preventDefault();
    redoTopology();
  }
  if (key === "s") {
    event.preventDefault();
    saveProject();
  }
  if (key === "+" || key === "=") {
    event.preventDefault();
    zoomAtViewportCenter(state.zoom + 0.1);
  }
  if (key === "-" || key === "_") {
    event.preventDefault();
    zoomAtViewportCenter(state.zoom - 0.1);
  }
  if (key === "0") {
    event.preventDefault();
    fitStage();
  }
}

function selectedNodeIds() {
  if (state.multiSelected.length) return [...state.multiSelected];
  if (state.selected?.kind === "node") return [state.selected.id];
  return [];
}

function selectedItemCount() {
  return state.multiSelected.length + state.multiAnnotations.length;
}

function normalizeMultiSelection() {
  const total = selectedItemCount();
  if (total === 1) {
    state.selected = state.multiSelected.length
      ? { kind: "node", id: state.multiSelected[0] }
      : { kind: "annotation", id: state.multiAnnotations[0] };
    state.multiSelected = [];
    state.multiAnnotations = [];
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
  const idMap = new Map();
  const pastedIds = [];
  state.clipboard.nodes.forEach((node) => {
    const clone = JSON.parse(JSON.stringify(node));
    clone.id = `n${state.counters.node++}`;
    clone.name = uniqueNodeName(`${node.name}_copy`);
    clone.x = clamp(node.x + 80, 16, maxNodeX());
    clone.y = clamp(node.y + 80, 16, maxNodeY());
    idMap.set(node.id, clone.id);
    pastedIds.push(clone.id);
    state.nodes.push(clone);
  });
  state.clipboard.links.forEach((link) => {
    if (!idMap.has(link.a) || !idMap.has(link.b)) return;
    const clone = JSON.parse(JSON.stringify(link));
    clone.id = `l${state.counters.link++}`;
    clone.a = idMap.get(link.a);
    clone.b = idMap.get(link.b);
    state.links.push(clone);
  });
  state.selected = null;
  state.multiSelected = pastedIds;
  state.multiAnnotations = [];
  log("info", "HOTKEY", `粘贴 ${pastedIds.length} 台设备`);
  renderAll();
}

function selectAllDevices() {
  state.selected = null;
  state.multiSelected = state.nodes.map((node) => node.id);
  state.multiAnnotations = [];
  renderAll();
  toast(`已选择 ${state.multiSelected.length} 台设备。`);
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
  document.querySelector(".link-dialog")?.remove();
  state.pendingLink = null;
  state.pendingPing = null;
  state.selected = null;
  state.multiSelected = [];
  state.multiAnnotations = [];
  setTool("select");
  renderAll();
}

function undoTopology() {
  if (state.history.length < 2) return toast("没有可撤销的操作。");
  state.redoHistory.push(state.history.pop());
  const previous = JSON.parse(state.history[state.history.length - 1]);
  state.historyRestoring = true;
  hydrate(previous);
  state.historyRestoring = false;
  state.lastHistoryJson = JSON.stringify(serialize());
  toast("已撤销上一步。");
}

function redoTopology() {
  if (!state.redoHistory.length) return toast("没有可重做的操作。");
  const nextJson = state.redoHistory.pop();
  state.history.push(nextJson);
  state.historyRestoring = true;
  hydrate(JSON.parse(nextJson));
  state.historyRestoring = false;
  state.lastHistoryJson = JSON.stringify(serialize());
  toast("已重做。");
}

function recordHistory() {
  if (state.historyRestoring) return;
  const json = JSON.stringify(serialize());
  if (json === state.lastHistoryJson) return;
  state.history.push(json);
  if (state.history.length > 80) state.history.shift();
  state.redoHistory = [];
  state.lastHistoryJson = json;
}

function uniqueNodeName(base) {
  let name = base;
  let index = 2;
  while (state.nodes.some((node) => node.name === name)) {
    name = `${base}${index++}`;
  }
  return name;
}

function fitStage() {
  const viewport = $("stageViewport");
  const next = Math.min(viewport.clientWidth / state.stage.width, viewport.clientHeight / state.stage.height) * 0.94;
  setZoom(clamp(next, 0.5, 1.6));
  $("stageViewport").scrollTo({ left: 0, top: 0, behavior: "smooth" });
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
  return error && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.code === 22 || error.code === 1014);
}

// 写入历史项目列表；超出 localStorage 配额时从最旧的项目开始淘汰，返回被淘汰的数量
function writeSavedProjects(projects) {
  const list = projects.slice(0, MAX_SAVED_PROJECTS);
  let evicted = projects.length - list.length;
  while (list.length) {
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
      return evicted;
    } catch (error) {
      if (!isQuotaError(error) || list.length === 1) throw error;
      list.pop();
      evicted += 1;
    }
  }
  return evicted;
}

function newProject(name) {
  return { id: slugId(name), name, createdAt: new Date().toISOString(), updatedAt: "" };
}

function saveProject() {
  state.project.name = $("projectNameInput")?.value?.trim() || state.project.name || "Untitled.lab";
  state.project.id = state.project.id || slugId(state.project.name);
  state.project.updatedAt = new Date().toISOString();
  const data = serialize();
  const json = JSON.stringify(data);
  let evicted = 0;
  try {
    const projects = savedProjects().filter((p) => p.id !== state.project.id);
    projects.unshift({
      id: state.project.id,
      name: state.project.name,
      createdAt: state.project.createdAt,
      updatedAt: state.project.updatedAt,
      data
    });
    // 历史列表比自动保存更占空间，先写历史，失败时淘汰旧项目
    evicted = writeSavedProjects(projects);
    localStorage.setItem(STORAGE_KEY, json);
  } catch (error) {
    updateProjectTitle("Save failed");
    toast(isQuotaError(error)
      ? "保存失败：浏览器存储空间不足。可删除历史项目、减少服务器目录文件，或使用“下载”导出。"
      : `保存失败：${error?.message || error}`);
    log("bad", "SAVE", `Project save failed: ${error?.message || error}`);
    return;
  }
  updateProjectTitle("Saved");
  toast(evicted > 0 ? `项目已保存。因存储空间或数量限制，已移除 ${evicted} 个最旧的历史项目。` : "项目已持久化保存。");
  log("ok", "SAVE", `Project saved: ${state.project.name}`);
  renderInspector();
}

function saveProjectCopy() {
  const name = $("projectNameInput")?.value?.trim() || `${state.project.name || "Untitled"}.copy`;
  state.project = newProject(name);
  saveProject();
}

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return false;
    hydrate(JSON.parse(raw));
    log("ok", "SAVE", "已恢复上次保存的项目");
    return true;
  } catch {
    return false;
  }
}

function scheduleAutosave(immediate = false) {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      // 内容未变化时跳过写入：先比对不含时间戳的序列化结果，避免每次渲染都重写整份 localStorage
      const previousUpdatedAt = state.project.updatedAt;
      state.project.updatedAt = "";
      const probe = JSON.stringify(serialize());
      state.project.updatedAt = previousUpdatedAt;
      if (probe === lastAutosaveProbe) return;
      state.project.updatedAt = new Date().toISOString();
      const json = JSON.stringify(serialize());
      localStorage.setItem(STORAGE_KEY, json);
      lastAutosaveProbe = probe;
      updateProjectTitle("Auto-saved");
    } catch (error) {
      updateProjectTitle(isQuotaError(error) ? "Storage full" : "Save failed");
    }
  }, immediate ? 0 : 650);
}

function savedProjects() {
  try {
    return JSON.parse(localStorage.getItem(PROJECTS_KEY) || "[]");
  } catch {
    return [];
  }
}

function loadSelectedProject() {
  const id = $("projectSelect")?.value;
  if (!id) return toast("请先选择一个历史项目。");
  const project = savedProjects().find((p) => p.id === id);
  if (!project) return toast("没有找到该项目。");
  hydrate({ ...project.data, project: { ...project.data.project, id: project.id } });
  log("ok", "LOAD", `Loaded project: ${project.name}`);
  toast(`已加载 ${project.name}`);
}

function deleteSelectedProject() {
  const id = $("projectSelect")?.value;
  if (!id) return toast("请先选择一个历史项目。");
  const projects = savedProjects().filter((p) => p.id !== id);
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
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
  state.project.updatedAt = new Date().toISOString();
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ensp-web-lab.json";
  a.click();
  URL.revokeObjectURL(a.href);
  log("ok", "EXPORT", "导出 JSON 项目");
}

async function exportEnsPFolder() {
  if (!("showDirectoryPicker" in window)) {
    toast("当前浏览器不支持直接写入文件夹，请使用 Chrome/Edge 并通过 localhost 打开。");
    return;
  }
  try {
    const baseName = safeFileName(cleanFileName(state.project.name || "123456")) || "123456";
    const root = await window.showDirectoryPicker({ mode: "readwrite" });
    const projectDir = root.name === baseName ? root : await root.getDirectoryHandle(baseName, { create: true });
    await requireEmptyExportDirectory(projectDir);
    const idMap = ensureEnsPExportIds();
    scheduleAutosave(true);
    await writeTextFile(projectDir, `${baseName}.topo`, buildEnsPTopoXml(baseName, idMap));
    for (const node of state.nodes) {
      const dir = await projectDir.getDirectoryHandle(idMap.get(node.id), { create: true });
      await requireEmptyExportDirectory(dir);
      if (["pc", "client", "server"].includes(node.type)) {
        await writeTextFile(dir, "PC.xml", buildPcXml(node));
      } else {
        await writeBlobFile(dir, "vrpcfg.zip", createStoredZip([{ name: "vrpcfg.cfg", content: buildConfig(node) }]));
      }
    }
    toast(`已导出工程文件夹：${baseName}`);
    log("ok", "EXPORT", `导出 eNSP 工程文件夹 ${baseName}`);
  } catch (error) {
    if (error?.name !== "AbortError") toast(`导出工程失败：${error.message || error}`);
  }
}

async function writeTextFile(dirHandle, fileName, text) {
  return writeBlobFile(dirHandle, fileName, new Blob([text], { type: "text/plain;charset=utf-8" }));
}

async function requireEmptyExportDirectory(dirHandle) {
  if (typeof dirHandle.keys !== "function") throw new Error("无法确认目标目录为空，请更换导出目录。");
  for await (const entry of dirHandle.keys()) {
    throw new Error(`目录“${dirHandle.name}”非空，为避免覆盖已有文件，请选择空目录或更改项目名称。`);
  }
}

async function writeBlobFile(dirHandle, fileName, blob) {
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

function ensureEnsPExportIds() {
  const used = new Set();
  state.nodes.forEach((node) => {
    if (!isEnsPGuid(node.enspId) || used.has(node.enspId)) node.enspId = createEnsPGuid();
    used.add(node.enspId);
  });
  return new Map(state.nodes.map((node) => [node.id, node.enspId]));
}

function buildEnsPTopoXml(projectName, idMap = new Map()) {
  let consolePort = 2000;
  const devs = state.nodes.map((node) => {
    const iface = node.interfaces.find((item) => item.ip) || {};
    const exportId = idMap.get(node.id) || node.id;
    const mac = node.mac || node.systemMac || fakeMac(node.id);
    const settings = ensPDeviceSettings(node, iface, mac);
    const slots = ensPDeviceSlots(node);
    const comPort = isEndpointNode(node) ? "0" : String(consolePort++);
    return `        <dev id="${escapeXml(exportId)}" name="${escapeXml(node.name)}" poe="0" model="${escapeXml(node.model)}" settings="${escapeXml(settings)}" system_mac="${escapeXml(mac)}" com_port="${comPort}" bootmode="0" cx="${Number(node.x).toFixed(6)}" cy="${Number(node.y).toFixed(6)}" edit_left="${Math.round(Number(node.x) + 27)}" edit_top="${Math.round(Number(node.y) + 54)}">\n${slots}\n        </dev>`;
  }).join("\n");
  const lines = state.links.map((link) => {
    const a = getNode(link.a);
    const b = getNode(link.b);
    const ap = nodeAnchorPoint(a, b);
    const bp = nodeAnchorPoint(b, a);
    return `        <line srcDeviceID="${escapeXml(idMap.get(link.a) || link.a)}" destDeviceID="${escapeXml(idMap.get(link.b) || link.b)}">\n            <interfacePair lineName="${escapeXml(normalizeCableName(link.cable))}" srcIndex="${enspPortIndex(a, link.aPort)}" srcBoundRectIsMoved="0" srcBoundRect_X="${ap.x.toFixed(6)}" srcBoundRect_Y="${ap.y.toFixed(6)}" srcOffset_X="0.000000" srcOffset_Y="0.000000" tarIndex="${enspPortIndex(b, link.bPort)}" tarBoundRectIsMoved="0" tarBoundRect_X="${bp.x.toFixed(6)}" tarBoundRect_Y="${bp.y.toFixed(6)}" tarOffset_X="0.000000" tarOffset_Y="0.000000" />\n        </line>`;
  }).join("\n");
  const tips = state.annotations.map((note) => {
    const left = Math.round(note.x);
    const top = Math.round(note.y);
    const right = left + Math.max(70, String(note.text || "").length * 8);
    const bottom = top + 17;
    return `        <txttip left="${left}" top="${top}" right="${right}" bottom="${bottom}" content="${escapeXml(note.text)}" fontname="Consolas" fontstyle="0" editsize="100" txtcolor="-16777216" txtbkcolor="-7278960" charset="1" />`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UNICODE" ?>\n<topo version="1.3.00.100">\n    <devices>\n${devs}\n    </devices>\n    <lines>\n${lines}\n    </lines>\n    <shapes />\n    <txttips>\n${tips}\n    </txttips>\n</topo>\n`;
}

function isEnsPGuid(value) {
  return /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(String(value || ""));
}

function isEndpointNode(node) {
  return ["pc", "client", "server"].includes(node?.type);
}

function ensPDeviceSettings(node, iface, mac) {
  if (!isEndpointNode(node)) return "";
  const ip = iface.ip || "0.0.0.0";
  const mask = maskToDotted(iface.mask || "0");
  const gateway = node.gateway || "0.0.0.0";
  const dns = node.dns || "0.0.0.0";
  return [
    "-domain 0",
    `-eth ${mac}`,
    `-ipaddr ${ip}`,
    `-ipmask ${mask}`,
    `-gateway ${gateway}`,
    "-ipv6addr 2000::2",
    "-ipv6gateway 2000::1",
    "-prefixlen 64",
    `-ipv4dns ${dns}`,
    "-ipv6dns 3000::1",
    "-dnslist NULL"
  ].join(" ");
}

function ensPDeviceSlots(node) {
  const ports = node.interfaces?.length ? node.interfaces : [{ name: "Ethernet0/0/1" }];
  const grouped = new Map();
  ports.forEach((port) => {
    const display = ensPInterfaceDisplayName(node, port.name);
    grouped.set(display, (grouped.get(display) || 0) + 1);
  });
  const interfaces = Array.from(grouped.entries()).map(([name, count]) => `                <interface sztype="Ethernet" interfacename="${escapeXml(name)}" count="${count}" />`).join("\n");
  return `            <slot number="slot17" isMainBoard="1">\n${interfaces}\n            </slot>`;
}

function ensPInterfaceDisplayName(node, portName) {
  if (isEndpointNode(node)) return "Ethernet";
  const text = String(portName || "");
  if (/^10GE/i.test(text)) return "10GE";
  if (/^(GE|GigabitEthernet)/i.test(text)) return "GE";
  if (/^Serial/i.test(text)) return "Serial";
  if (/^(Eth|Ethernet)/i.test(text)) return "Ethernet";
  if (/^(WLAN|Wlan)/i.test(text)) return "WLAN";
  const stripped = text.replace(/[0-9/.\-]+$/g, "");
  return stripped || "GE";
}

function nodeAnchorPoint(node, other) {
  if (!node) return { x: 0, y: 0 };
  const cx = Number(node.x) + 48;
  const cy = Number(node.y) + 37;
  if (!other) return { x: cx, y: cy };
  const ox = Number(other.x) + 48;
  const oy = Number(other.y) + 37;
  const angle = Math.atan2(oy - cy, ox - cx);
  return { x: cx + Math.cos(angle) * 44, y: cy + Math.sin(angle) * 36 };
}

function normalizeCableName(cable) {
  const text = String(cable || "Copper").toLowerCase();
  if (text.includes("serial")) return "Serial";
  if (text.includes("fiber") || text.includes("optical")) return "Fiber";
  return "Copper";
}

function createEnsPGuid() {
  const uuid = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const value = Math.random() * 16 | 0;
    return (ch === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
  const parts = uuid.split("-");
  if (parts.length !== 5) return uuid;
  return [parts[0], parts[1], parts[2].toLowerCase(), parts[3], parts[4]].map((part, index) => index === 2 ? part : part.toUpperCase()).join("-");
}

function createStoredZip(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    localParts.push(local, data);
    centralParts.push(central);
    offset += local.length + data.length;
  });
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  return new Blob([...localParts, ...centralParts, end], { type: "application/zip" });
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = (crc >>> 8) ^ crc32Table()[(crc ^ bytes[index]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function crc32Table() {
  if (crc32Table.cache) return crc32Table.cache;
  crc32Table.cache = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });
  return crc32Table.cache;
}

function buildPcXml(node) {
  const iface = node.interfaces[0] || {};
  const mac = node.mac || node.systemMac || fakeMac(node.id);
  return `<?xml version="1.0" ?>\n<PC>\n  <FrameCfg>\n    <NetCardNode>\n      <domain>0</domain>\n      <eth>${escapeXml(mac)}</eth>\n      <ipaddr>${escapeXml(iface.ip || "0.0.0.0")}</ipaddr>\n      <ipmask>${escapeXml(maskToDotted(iface.mask || "0"))}</ipmask>\n      <gateway>${escapeXml(node.gateway || "0.0.0.0")}</gateway>\n      <ipv6addr>2000::2</ipv6addr>\n      <ipv6gateway>2000::1</ipv6gateway>\n      <ipv4dns>${escapeXml(node.dns || "0.0.0.0")}</ipv4dns>\n      <ipv6dns>3000::1</ipv6dns>\n    </NetCardNode>\n    <Ping>\n      <pingipv4>0.0.0.0</pingipv4>\n      <pingipv6>2000::1</pingipv6>\n      <pingtimes>0</pingtimes>\n    </Ping>\n  </FrameCfg>\n</PC>\n`;
}

function enspPortIndex(node, portName) {
  if (isEndpointNode(node) || ["cloud", "hub"].includes(node?.type)) {
    const index = node.interfaces.findIndex((p) => normalizeInterfaceName(p.name) === normalizeInterfaceName(portName));
    return String(Math.max(0, index));
  }
  const match = String(portName || "").match(/(\d+)$/);
  return match ? match[1] : "0";
}

function maskToDotted(mask) {
  const text = String(mask || "");
  if (text.includes(".")) return text;
  const prefix = Number(text);
  if (!Number.isFinite(prefix)) return text;
  const bits = "1".repeat(clamp(prefix, 0, 32)).padEnd(32, "0");
  return bits.match(/.{8}/g).map((chunk) => parseInt(chunk, 2)).join(".");
}

function safeFileName(name) {
  return String(name || "123456").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/\s+/g, "_").slice(0, 80);
}

function escapeXml(text) {
  return String(text ?? "").replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch]);
}

async function importProject(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.name.toLowerCase().endsWith(".zip")) {
      await importEnsPZip(file);
      return;
    }
    const imported = parseImportedTopology(await readFileTextSmart(file), file.name);
    if (imported.mode === "native") {
      hydrate(imported.data);
    } else if (imported.mode === "config-bundle") {
      applyConfigBundle(imported);
    } else {
      applyImportedTopology(imported, file.name);
    }
    log("ok", "IMPORT", `导入 ${file.name}`);
    renderAll();
  } catch {
    toast("导入失败：文件结构无法识别。");
  }
}

async function importEnsPZip(file) {
  const entries = await readZipEntries(file);
  const topoEntry = entries.find((entry) => entry.name.toLowerCase().endsWith(".topo"));
  if (!topoEntry) {
    toast("压缩包中没有找到 .topo 文件。");
    return;
  }
  const imported = parseImportedTopology(decodeSmartText(topoEntry.data), topoEntry.name);
  const idMap = applyImportedTopology(imported, topoEntry.name);
  const configCounts = await applyEnsPZipConfigs(entries, idMap);
  log("ok", "IMPORT", `eNSP ZIP 工程已导入：${file.name}`);
  toast(`ZIP 工程导入完成：${state.nodes.length} 台设备，${state.links.length} 条链路，${configCounts.pc} 份终端配置，${configCounts.vrp} 份 VRP 配置。`);
  renderAll();
}

async function applyEnsPZipConfigs(entries, idMap) {
  const counts = { pc: 0, vrp: 0 };
  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    const deviceId = parentFolderNameFromPath(entry.name);
    const node = getNode(idMap.get(deviceId));
    if (!node) continue;
    if (lower.endsWith("/pc.xml") || lower.endsWith("\\pc.xml") || lower.endsWith("pc.xml")) {
      const pc = parsePcXml(decodeSmartText(entry.data));
      applyPcConfig(node, pc);
      counts.pc += 1;
    }
    if (lower.endsWith("/vrpcfg.zip") || lower.endsWith("\\vrpcfg.zip") || lower.endsWith("vrpcfg.zip")) {
      const cfg = await readZipEntryTextFromBytes(entry.data, "vrpcfg.cfg");
      if (cfg) {
        applyVrpConfig(node, cfg);
        counts.vrp += 1;
      }
    }
    if (lower.endsWith("/vrpcfg.cfg") || lower.endsWith("\\vrpcfg.cfg") || lower.endsWith("vrpcfg.cfg")) {
      applyVrpConfig(node, decodeSmartText(entry.data));
      counts.vrp += 1;
    }
  }
  return counts;
}

async function importEnsPFolder(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  if (!files.length) return;
  try {
    const topoFile = files.find((file) => file.name.toLowerCase().endsWith(".topo"));
    if (!topoFile) {
      toast("没有找到 .topo 文件。请选择 eNSP 工程根目录。");
      return;
    }
    const topoText = await readFileTextSmart(topoFile);
    const imported = parseImportedTopology(topoText, topoFile.name);
    const idMap = applyImportedTopology(imported, topoFile.name);
    const configCounts = await applyEnsPDeviceConfigs(files, idMap);
    log("ok", "IMPORT", `eNSP 工程已导入：${topoFile.name}`);
    toast(`eNSP 工程导入完成：${state.nodes.length} 台设备，${state.links.length} 条链路，${configCounts.pc} 份终端配置，${configCounts.vrp} 份 VRP 配置。`);
    renderAll();
  } catch (error) {
    console.error(error);
    toast("eNSP 工程导入失败，请检查文件夹结构。");
  }
}

async function applyEnsPDeviceConfigs(files, idMap) {
  const counts = { pc: 0, vrp: 0 };
  for (const file of files) {
    const deviceId = parentFolderName(file);
    const node = getNode(idMap.get(deviceId));
    if (!node) continue;
    if (file.name.toLowerCase() === "pc.xml") {
      applyPcConfig(node, parsePcXml(await readFileTextSmart(file)));
      counts.pc += 1;
    }
    if (file.name.toLowerCase() === "vrpcfg.zip") {
      const cfg = await readZipEntryText(file, "vrpcfg.cfg");
      if (cfg) {
        applyVrpConfig(node, cfg);
        counts.vrp += 1;
      }
    }
    if (file.name.toLowerCase() === "vrpcfg.cfg") {
      applyVrpConfig(node, await readFileTextSmart(file));
      counts.vrp += 1;
    }
  }
  return counts;
}

function applyPcConfig(node, pc) {
  if (pc.ipaddr) {
    node.interfaces[0].ip = pc.ipaddr;
    node.interfaces[0].mask = pc.ipmask || "";
  }
  node.gateway = pc.gateway || node.gateway || "";
  node.mac = pc.eth || node.mac || "";
  node.dns = pc.ipv4dns || node.dns || "";
  node.notes = [node.gateway ? `Gateway: ${node.gateway}` : "", node.mac ? `MAC: ${node.mac}` : ""].filter(Boolean).join("\n");
}

function applyVrpConfig(node, cfg) {
  node.rawConfig = cfg;
  parseConfig(node, cfg);
}

function parsePcXml(raw) {
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  const value = (tag) => doc.getElementsByTagName(tag)[0]?.textContent?.trim() || "";
  return {
    eth: value("eth"),
    ipaddr: value("ipaddr"),
    ipmask: value("ipmask"),
    gateway: value("gateway"),
    ipv4dns: value("ipv4dns"),
    ipv6addr: value("ipv6addr"),
    ipv6gateway: value("ipv6gateway")
  };
}

function parentFolderName(file) {
  const path = file.webkitRelativePath || file.name;
  return parentFolderNameFromPath(path);
}

function parentFolderNameFromPath(path) {
  const parts = path.split(/[\\/]/);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

async function readZipEntryText(file, entryName) {
  return readZipEntryTextFromBytes(new Uint8Array(await file.arrayBuffer()), entryName);
}

async function readZipEntryTextFromBytes(bytes, entryName) {
  const entries = await readZipEntriesFromBytes(bytes);
  const entry = entries.find((item) => item.name.replace(/\\/g, "/").endsWith(entryName));
  return entry ? decodeSmartText(entry.data) : "";
}

async function readZipEntries(file) {
  return readZipEntriesFromBytes(new Uint8Array(await file.arrayBuffer()));
}

async function readZipEntriesFromBytes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const entries = [];
  while (offset + 30 < bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    const data = bytes.slice(dataStart, dataStart + compressedSize);
    if (compressedSize && !name.endsWith("/")) {
      entries.push({
        name,
        data: method === 0 ? data : await inflateDeflateRaw(data)
      });
    }
    offset = dataStart + compressedSize;
  }
  return entries;
}

async function inflateDeflateRaw(data) {
  if (!("DecompressionStream" in window)) {
    throw new Error("This browser does not support zip deflate decompression.");
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function decodeConfigText(bytes) {
  // 本平台下载的 JSON、拓扑与配置为 UTF-8，先严格辨认，再兼容旧工程的 GBK。
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("gb18030").decode(bytes);
  }
}

function decodeSmartText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const zeroCount = bytes.slice(0, Math.min(bytes.length, 80)).filter((value) => value === 0).length;
  if (zeroCount > 8) return new TextDecoder("utf-16le").decode(bytes);
  return decodeConfigText(bytes);
}

async function readFileTextSmart(file) {
  return decodeSmartText(new Uint8Array(await file.arrayBuffer()));
}

function parseImportedTopology(text, fileName = "Imported.lab") {
  const raw = text.trim();
  if (!raw) throw new Error("empty import");
  try {
    return parseJsonTopology(JSON.parse(raw), fileName);
  } catch {
    if (raw.startsWith("<")) return parseXmlTopology(raw, fileName);
    const configBundle = parseVrpTranscriptBundle(raw, fileName);
    if (configBundle) return configBundle;
    return parseTextTopology(raw, fileName);
  }
}

function parseVrpTranscriptBundle(raw, fileName) {
  if (!/(^|\n)\s*(<[^>]+>|\[[^\]]+\])\s*(system-view|sysname|interface|ip route-static|acl|rule|traffic-filter)/i.test(raw)) return null;
  const configs = new Map();
  let currentName = "";
  const ensure = (name) => {
    const clean = String(name || "").trim();
    if (!clean || /^huawei$/i.test(clean)) return null;
    if (!configs.has(clean)) configs.set(clean, []);
    return configs.get(clean);
  };
  raw.split(/\r?\n/).forEach((line) => {
    const promptMatch = line.match(/^\s*<([^>]+)>\s*(.*)$/) || line.match(/^\s*\[([^\]-]+)(?:-[^\]]*)?\]\s*(.*)$/);
    const command = normalizeConfigLine(line);
    if (!command) return;
    if (promptMatch) {
      const promptName = promptMatch[1].trim();
      if (!/^huawei$/i.test(promptName)) currentName = promptName;
    }
    const sysname = command.match(/^sysname\s+(.+)$/i)?.[1]?.trim();
    if (sysname) currentName = sysname;
    const bucket = ensure(currentName);
    if (bucket) bucket.push(command);
  });
  if (!configs.size) return null;
  return {
    mode: "config-bundle",
    projectName: cleanFileName(fileName),
    configs: Array.from(configs.entries()).map(([name, lines]) => ({ name, config: lines.join("\n") })),
    endpoints: parseEndpointConfigsFromText(raw),
    dnsRecords: parseDnsHintsFromText(raw)
  };
}

function applyConfigBundle(imported) {
  const cols = Math.ceil(Math.sqrt(imported.configs.length || 1));
  imported.configs.forEach((item, index) => {
    let node = state.nodes.find((candidate) => candidate.name.toLowerCase() === item.name.toLowerCase());
    if (!node) {
      node = addDevice("router", { x: 160 + (index % cols) * 190, y: 140 + Math.floor(index / cols) * 150 }, { name: item.name, model: "AR2220", running: state.running });
    }
    applyVrpConfig(node, item.config);
  });
  applyEndpointConfigBundle(imported.endpoints || [], imported.configs.length, imported.dnsRecords || []);
  log("ok", "IMPORT", `导入 VRP 配置记录：${imported.configs.length} 台设备，终端 ${imported.endpoints?.length || 0} 台`);
  toast(`已导入配置记录：${imported.configs.length} 台网络设备，${imported.endpoints?.length || 0} 台终端。`);
  renderAll();
}

function parseEndpointConfigsFromText(raw) {
  const endpoints = new Map();
  const lines = String(raw || "").split(/\r?\n/);
  lines.forEach((line) => {
    const name = line.match(/((?:Client|PC|Server)\s*\d+)/i)?.[1]?.replace(/\s+/g, "");
    if (!name) return;
    const ips = line.match(/(?:\d{1,3}\.){3}\d{1,3}/g) || [];
    if (!ips.length) return;
    const isServer = /^Server/i.test(name);
    if (!isServer && ips.length < 2) return;
    const score = ips.length + (/\bIP\s*[:：]/i.test(line) ? 3 : 0) + (/gateway|网关/i.test(line) ? 1 : 0) + (/dns/i.test(line) ? 1 : 0);
    const key = name.toLowerCase();
    if ((endpoints.get(key)?.score || 0) > score) return;
    endpoints.set(key, {
      name,
      type: isServer ? "server" : "client",
      ip: ips[0],
      mask: ips[1] || "255.255.255.0",
      gateway: ips[2] || "",
      dns: ips[3] || "",
      score
    });
  });
  return Array.from(endpoints.values()).map(({ score, ...item }) => item);
}

function parseDnsHintsFromText(raw) {
  const domains = [...new Set((String(raw || "").match(/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+){2,}\b/gi) || [])
    .map((item) => item.toLowerCase())
    .filter((item) => !/^\d+\.\d+\.\d+/.test(item)))];
  return domains.map((host) => ({ host, ip: "" }));
}

function applyEndpointConfigBundle(endpoints, offset = 0, dnsRecords = []) {
  if (!Array.isArray(endpoints) || !endpoints.length) return;
  const server2 = endpoints.find((item) => /^server\s*2$/i.test(item.name));
  const dnsHost = endpoints.find((item) => item.type === "server")?.name || "";
  endpoints.forEach((item, index) => {
    let node = state.nodes.find((candidate) => candidate.name.toLowerCase() === item.name.toLowerCase());
    if (!node) {
      node = addDevice(item.type, { x: 120 + (index % 4) * 170, y: 520 + Math.floor((index + offset) / 4) * 130 }, { name: item.name, running: state.running });
    }
    const iface = node.interfaces[0] || findInterfaceByName(node, "Ethernet0/0/1");
    iface.ip = item.ip;
    iface.mask = item.mask;
    node.gateway = item.gateway || node.gateway || "";
    node.dns = item.dns || node.dns || "";
    if (node.type === "server") {
      const services = ensureServerServices(node);
      services.http.enabled = true;
      services.ftp.enabled = true;
      if (node.dns || node.name === dnsHost) {
        services.dns.enabled = true;
        services.dns.records[`www.${node.name.toLowerCase()}.local`] = item.ip;
        dnsRecords.forEach((record) => {
          const ip = record.ip || server2?.ip || item.ip;
          if (record.host && ip) services.dns.records[record.host] = ip;
        });
      }
      node.protocols.HTTP = true;
      node.protocols.FTP = true;
      node.protocols.DNS = services.dns.enabled;
    }
    updateEndpointNotes(node);
  });
}

function parseJsonTopology(data, fileName) {
  if (Array.isArray(data.nodes) && data.nodes.every((n) => Array.isArray(n.interfaces))) {
    return { mode: "native", data };
  }
  const nodes = data.nodes || data.devices || data.vertices || data.topology?.nodes || data.topology?.devices;
  const links = data.links || data.edges || data.connections || data.topology?.links || data.topology?.edges;
  if (!Array.isArray(nodes)) throw new Error("json topology missing nodes");
  return {
    mode: "topology",
    projectName: data.project?.name || data.name || cleanFileName(fileName),
    nodes: nodes.map((node, index) => normalizeImportedNode(node, index)),
    links: Array.isArray(links) ? links.map(normalizeImportedLink).filter(Boolean) : []
  };
}

function parseXmlTopology(raw, fileName) {
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  const ensp = parseEnsPTopoDocument(doc, fileName);
  if (ensp) return ensp;
  const elements = Array.from(doc.getElementsByTagName("*"));
  const nodeElements = elements.filter((el) => {
    const tag = el.tagName.toLowerCase();
    return ["node", "device", "router", "switch", "firewall", "pc", "server", "cloud", "ap", "ac"].some((name) => tag.includes(name)) && (attr(el, "name") || attr(el, "id"));
  });
  const linkElements = elements.filter((el) => {
    const tag = el.tagName.toLowerCase();
    return ["link", "edge", "connection", "line", "cable"].some((name) => tag.includes(name));
  });
  return {
    mode: "topology",
    projectName: cleanFileName(fileName),
    nodes: nodeElements.map((el, index) => normalizeImportedNode({
      id: attr(el, "id") || attr(el, "uuid") || attr(el, "name"),
      name: attr(el, "name") || attr(el, "label") || attr(el, "id"),
      type: attr(el, "type") || attr(el, "deviceType") || attr(el, "class") || el.tagName,
      model: attr(el, "model"),
      x: attr(el, "x") || attr(el, "left"),
      y: attr(el, "y") || attr(el, "top"),
      ip: attr(el, "ip") || attr(el, "address")
    }, index)),
    links: linkElements.map((el) => normalizeImportedLink({
      source: attr(el, "source") || attr(el, "src") || attr(el, "from") || attr(el, "a") || attr(el, "start") || attr(el, "sourceId"),
      target: attr(el, "target") || attr(el, "dst") || attr(el, "to") || attr(el, "b") || attr(el, "end") || attr(el, "targetId"),
      aPort: attr(el, "sourcePort") || attr(el, "aPort") || attr(el, "fromPort"),
      bPort: attr(el, "targetPort") || attr(el, "bPort") || attr(el, "toPort"),
      cable: attr(el, "type") || attr(el, "cable")
    })).filter(Boolean)
  };
}

function parseEnsPTopoDocument(doc, fileName) {
  const devs = Array.from(doc.getElementsByTagName("dev"));
  if (!devs.length) return null;
  const devById = new Map();
  const nodes = devs.map((dev, index) => {
    const id = attr(dev, "id");
    const model = attr(dev, "model");
    const settings = parseEnsPSettings(attr(dev, "settings"));
    const node = normalizeImportedNode({
      id,
      enspId: id,
      name: attr(dev, "name") || id,
      type: model,
      model,
      x: attr(dev, "cx"),
      y: attr(dev, "cy"),
      ip: settings.ipaddr ? `${settings.ipaddr}/${settings.ipmask || ""}` : ""
    }, index);
    node.gateway = settings.gateway || "";
    node.systemMac = attr(dev, "system_mac");
    node.model = model;
    devById.set(id, { dev, node });
    return node;
  });
  const links = Array.from(doc.getElementsByTagName("line")).map((line) => {
    const pair = line.getElementsByTagName("interfacePair")[0];
    const source = attr(line, "srcDeviceID");
    const target = attr(line, "destDeviceID");
    return normalizeImportedLink({
      source,
      target,
      aPort: enspPortName(devById.get(source)?.node, attr(pair, "srcIndex")),
      bPort: enspPortName(devById.get(target)?.node, attr(pair, "tarIndex")),
      cable: attr(pair, "lineName") || "Copper"
    });
  }).filter(Boolean);
  const annotations = Array.from(doc.getElementsByTagName("txttip")).map((tip, index) => {
    const text = attr(tip, "content").trim();
    if (!text) return null;
    return {
      id: `t${index + 1}`,
      text,
      x: Number(attr(tip, "left")) || 80,
      y: Number(attr(tip, "top")) || 80
    };
  }).filter(Boolean);
  return {
    mode: "topology",
    source: "ensp",
    projectName: cleanFileName(fileName),
    nodes,
    links,
    annotations
  };
}

function parseTextTopology(raw, fileName) {
  const nodes = new Map();
  const links = [];
  raw.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#") && !line.startsWith("//")).forEach((line, index) => {
    const csv = line.split(",").map((part) => part.trim());
    if (/^(node|device)$/i.test(csv[0]) && csv.length >= 2) {
      const node = normalizeImportedNode({ id: csv[1], name: csv[1], type: csv[2], x: csv[3], y: csv[4], ip: csv[5] }, index);
      nodes.set(node.id, node);
      return;
    }
    if (/^(link|edge|connection)$/i.test(csv[0]) && csv.length >= 3) {
      links.push(normalizeImportedLink({ source: csv[1], target: csv[2], aPort: csv[3], bPort: csv[4], cable: csv[5] }));
      ensureTextNode(nodes, csv[1]);
      ensureTextNode(nodes, csv[2]);
      return;
    }
    const edge = line.replace(/;$/, "").split(/\s*(?:-->|---|--|<->|->)\s*/);
    if (edge.length >= 2) {
      const left = parseEndpoint(edge[0]);
      const right = parseEndpoint(edge[1]);
      nodes.set(left.id, normalizeImportedNode(left, nodes.size));
      nodes.set(right.id, normalizeImportedNode(right, nodes.size));
      links.push(normalizeImportedLink({ source: left.id, target: right.id }));
    } else {
      const node = normalizeImportedNode(parseEndpoint(line), nodes.size);
      nodes.set(node.id, node);
    }
  });
  if (!nodes.size) throw new Error("text topology empty");
  return { mode: "topology", projectName: cleanFileName(fileName), nodes: Array.from(nodes.values()), links };
}

function applyImportedTopology(imported, fileName) {
  resetDeviceSession();
  state.nodes = [];
  state.links = [];
  state.annotations = [];
  state.packets = [];
  state.events = [];
  state.selected = null;
  state.multiSelected = [];
  state.multiAnnotations = [];
  flashingLinks.clear();
  state.counters = { node: 1, link: 1, packet: 1, text: 1 };
  state.project = newProject(imported.projectName || cleanFileName(fileName));
  const withLayout = layoutImportedNodes(imported.nodes);
  const idMap = new Map();
  withLayout.forEach((node) => {
    const created = addDevice(node.type, { x: node.x, y: node.y }, { name: node.name, running: state.running });
    created.model = node.model || created.model;
    created.enspId = isEnsPGuid(node.enspId) ? node.enspId : created.enspId;
    created.gateway = node.gateway || "";
    created.mac = node.systemMac || "";
    created.notes = [created.gateway ? `Gateway: ${created.gateway}` : "", created.mac ? `MAC: ${created.mac}` : ""].filter(Boolean).join("\n");
    if (node.ip) {
      const [ip, mask] = String(node.ip).split("/");
      created.interfaces[0].ip = ip;
      created.interfaces[0].mask = mask || "";
    }
    idMap.set(node.id, created.id);
    idMap.set(node.name, created.id);
  });
  imported.links.forEach((link) => {
    const a = idMap.get(link.source);
    const b = idMap.get(link.target);
    if (a && b) addLink(a, b, { aPort: link.aPort, bPort: link.bPort, cable: link.cable || "Auto" });
  });
  if (Array.isArray(imported.annotations)) {
    state.annotations = imported.annotations.map((note) => ({
      id: note.id,
      text: String(note.text || "文本标注"),
      x: clamp(Number(note.x) || 80, 0, state.stage.width - 40),
      y: clamp(Number(note.y) || 80, 0, state.stage.height - 24)
    }));
    state.counters.text = restoreItemIds(state.annotations, "t");
  }
  updateProjectTitle();
  toast(`已导入拓扑：${withLayout.length} 台设备，${state.links.length} 条链路。`);
  return idMap;
}

function serialize() {
  return {
    version: 2,
    project: state.project,
    stage: state.stage,
    nodes: state.nodes,
    links: state.links.map(serializeLink),
    annotations: state.annotations,
    packets: state.packets.slice(0, 80),
    events: state.events.slice(0, 120),
    counters: state.counters,
    seconds: state.seconds
  };
}

// 先找出稀疏 ID 的最大编号，再给缺失/重复项分配新号，避免抢占后面的合法 ID。
// 节点、链路、标注使用带前缀的字符串；报文使用数字。
function restoreItemIds(items, prefix, savedCounter, idMap = null) {
  // 异常大数可能导致 ++ 不再递增，旧编号与计数器使用相同的取值范围。
  const validNumber = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  const saved = Number(savedCounter);
  let next = Math.max(items.length + 1, validNumber(saved) ? saved : 1);
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  const normalized = items.map((item) => {
    const raw = String(item.id ?? "");
    if (!SAFE_ID_PATTERN.test(raw)) return null;
    const match = raw.match(pattern);
    if (!match) return prefix ? raw : null;
    const n = Number(match[1]);
    if (!validNumber(n)) return null;
    next = Math.max(next, n + 1);
    return prefix ? raw : n;
  });
  const used = new Set();
  items.forEach((item, index) => {
    const raw = String(item.id ?? "");
    let id = normalized[index];
    if (id === null || used.has(id)) id = prefix ? `${prefix}${next++}` : next++;
    used.add(id);
    if (idMap && !idMap.has(raw)) idMap.set(raw, id);
    item.id = id;
  });
  return next;
}

function hydrate(data) {
  if (!data || typeof data !== "object") throw new Error("项目数据无效");
  const project = data.project && typeof data.project === "object" ? data.project : {};
  state.project = {
    ...project,
    id: /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(String(project.id ?? "")) ? String(project.id) : slugId(project.name),
    name: String(project.name || "EnterpriseCampus.lab"),
    createdAt: String(project.createdAt || new Date().toISOString()),
    updatedAt: String(project.updatedAt || "")
  };
  const savedCounters = data.counters || {};
  const idMap = new Map();
  const rows = (list) => (Array.isArray(list) ? list : []).filter((item) => item && typeof item === "object");
  state.nodes = rows(data.nodes).map((node) => ({ ...node }));
  const nodeCounter = restoreItemIds(state.nodes, "n", savedCounters.node, idMap);
  state.nodes.forEach(migrateSavedNode);
  state.stage = normalizeStageSize(data.stage);
  state.links = rows(data.links).map((link) => sanitizeLink(serializeLink(link), idMap));
  rebuildLinkIndex();
  state.annotations = rows(data.annotations).map((note) => ({
    ...note,
    text: String(note.text ?? ""),
    x: finiteNumber(note.x, 80),
    y: finiteNumber(note.y, 80)
  }));
  state.packets = rows(data.packets).map((packet) => ({
    ...packet,
    pathIds: Array.isArray(packet.pathIds) ? packet.pathIds.map((id) => idMap.get(String(id)) ?? id) : []
  }));
  state.events = rows(data.events);
  state.counters = {
    node: nodeCounter,
    link: restoreItemIds(state.links, "l", savedCounters.link),
    packet: restoreItemIds(state.packets, "", savedCounters.packet),
    text: restoreItemIds(state.annotations, "t", savedCounters.text)
  };
  state.seconds = finiteNumber(data.seconds, 0);
  resetDeviceSession();
  state.selected = null;
  state.multiSelected = [];
  state.multiAnnotations = [];
  flashingLinks.clear();
  state.running = false;
  pauseSimulation();
  updateProjectTitle();
  renderAll();
}

function migrateSavedNode(node) {
  if (node.type === "pc" && String(node.model || "").toLowerCase() === "client") {
    node.type = "client";
    node.model = "Client";
    node.protocols = { ...(node.protocols || {}), "HTTP Client": false };
  }
  node.name = String(node.name ?? node.id);
  node.model = String(node.model ?? "");
  node.x = finiteNumber(node.x, 80);
  node.y = finiteNumber(node.y, 80);
  node.interfaces = Array.isArray(node.interfaces) ? node.interfaces.filter((p) => p && typeof p === "object") : [];
  node.protocols = node.protocols || {};
  node.routes = node.routes || [];
  node.natAddressGroups = Array.isArray(node.natAddressGroups) ? node.natAddressGroups : [];
  node.vlans = node.vlans || [];
  node.ospf = node.ospf || { process: "", routerId: "", areas: [], networks: [] };
  node.ospf.areas = node.ospf.areas || [];
  node.ospf.networks = node.ospf.networks || [];
  node.ospf.process = node.ospf.process || "";
  node.ospf.routerId = node.ospf.routerId || "";
  ensureRipStore(node);
  ensureMacVlans(node);
  node.dhcpPools = node.dhcpPools || [];
  node.dhcpEnabled = node.dhcpEnabled || false;
  node.aaaEnabled = node.aaaEnabled || false;
  node.users = node.users || [];
  node.userInterfaces = node.userInterfaces || [];
  node.bpduEnabled = node.bpduEnabled || false;
  node.stp = node.stp || { enabled: false, mode: "", priority: "", root: "" };
  node.securityZones = node.securityZones || (node.type === "firewall" ? ["trust", "untrust", "dmz"] : []);
  node.trunkPorts = node.trunkPorts || [];
  node.modeCommand = node.modeCommand || "";
  (node.interfaces || []).forEach((p) => {
    ensureInterfaceFields(p);
  });
  ensureAclStore(node);
  if (node.type === "server") ensureServerServices(node);
  return node;
}

function serializeLink(link) {
  const { flash, ...stable } = link;
  return stable;
}

function finiteNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

// 端点跟随节点 ID 映射；链路自身的 ID 统一由 restoreItemIds 校验、去重。
function sanitizeLink(link, idMap) {
  return {
    ...link,
    a: idMap.get(String(link.a ?? "")) ?? String(link.a ?? ""),
    b: idMap.get(String(link.b ?? "")) ?? String(link.b ?? ""),
    aPort: String(link.aPort ?? ""),
    bPort: String(link.bPort ?? ""),
    status: link.status === "down" ? "down" : "up",
    cable: String(link.cable || "Auto"),
    bandwidth: Math.max(1, finiteNumber(link.bandwidth, 1000)),
    latency: Math.max(0, finiteNumber(link.latency, 1)),
    loss: clamp(finiteNumber(link.loss, 0), 0, 100)
  };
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
  renderAll();
}

function enabledProtocols() {
  const set = new Set();
  state.nodes.forEach((n) => Object.entries(n.protocols || {}).forEach(([p, v]) => v && set.add(p)));
  return [...set];
}

function freePort(node) {
  const used = usedPorts(node.id);
  return node.interfaces.find((p) => isPhysicalPort(p) && !used.has(normalizeInterfaceName(p.name)))?.name || "";
}

function linkEffectiveStatus(link) {
  const a = getNode(link.a);
  const b = getNode(link.b);
  if (!a || !b || link.status !== "up" || !a.running || !b.running) return "down";
  const aPort = findExistingInterface(a, link.aPort);
  const bPort = findExistingInterface(b, link.bPort);
  if (aPort?.status === "down" || bPort?.status === "down") return "down";
  return "up";
}

function findExistingInterface(node, name) {
  const normalized = normalizeInterfaceName(name);
  return node.interfaces.find((iface) => normalizeInterfaceName(iface.name) === normalized);
}

function inferRoutes(node) {
  return node.interfaces.filter(activeIpInterface).map((i) => `${networkOf(i.ip, i.mask)} Direct ${i.name}`);
}

function learnDeliveredFrames(path, segments) {
  const learn = (node, type, key, row) => {
    if (!learnedTables.has(node)) learnedTables.set(node, { mac: new Map(), arp: new Map() });
    const table = learnedTables.get(node)[type];
    table.delete(key);
    table.set(key, { ...row, time: state.seconds });
    if (table.size > 512) table.delete(table.keys().next().value);
  };
  for (const { start, end, txIface, rxIface, ingress } of segments) {
    const src = getNode(path[start]), peer = getNode(path[end]);
    for (const { node, port, vlan } of ingress) {
      const mac = nodeMac(src);
      if (mac && port) learn(node, "mac", `${vlan}/${mac}`, { mac, vlan, port, peer: src });
    }
    // ARP 只记录同一二层段的下一跳，不把远端主机或路由器其他口当作直接邻居。
    if (!/^serial/i.test(txIface.name)) {
      learn(src, "arp", rxIface.ip, { mac: nodeMac(peer), ip: rxIface.ip, port: txIface, peer });
    }
  }
}

function macPortAllowsVlan(node, port, vlan) {
  const type = String(port?.linkType || "access").toLowerCase();
  if (type === "trunk") return trunkAllowsVlan(port, vlan);
  if (type === "hybrid") {
    return hybridAllowsVlan(port, vlan) || (port.macVlanEnabled && ensureMacVlans(node).some((item) => String(item.vlan) === String(vlan)));
  }
  return String(port?.vlan || "1") === String(vlan);
}

function learnedRows(node, type) {
  const table = learnedTables.get(node)?.[type];
  if (!table || !node.running) return [];
  for (const [key, row] of table) {
    if (state.seconds - row.time >= 300 || state.seconds < row.time || !row.peer.running ||
        getNode(row.peer.id) !== row.peer || nodeMac(row.peer) !== row.mac || row.port.status === "down" ||
        (type === "mac" && (!macPortAllowsVlan(node, row.port, row.vlan) || !linksOf(node.id, linkUsableForTraffic).some(link =>
          findExistingInterface(node, link.a === node.id ? link.aPort : link.bPort) === row.port))) ||
        (type === "arp" && (!activeIpInterface(row.port) || !row.peer.interfaces.some(p => p.ip === row.ip && activeIpInterface(p))))) {
      table.delete(key);
    }
  }
  return [...table.values()];
}

function macTable(node) {
  return learnedRows(node, "mac").map(({ mac, vlan, port, peer }) =>
    `${formatVrpMac(mac).padEnd(18)} VLAN ${String(vlan).padEnd(4)} ${port.name.padEnd(12)} dynamic ${peer.name}`);
}

function arpTable(node) {
  return learnedRows(node, "arp").map(({ ip, mac, peer }) =>
    `${ip.padEnd(16)} ${formatVrpMac(mac).padEnd(18)} ${peer.name}`);
}

function fakeMac(seed) {
  let hash = 0x45d9;
  for (const ch of String(seed || "")) hash = (hash * 131 + ch.charCodeAt(0)) & 0xffffff;
  const hex = hash.toString(16).padStart(6, "0");
  return `54-45-00-${hex.slice(0, 2)}-${hex.slice(2, 4)}-${hex.slice(4, 6)}`.toUpperCase();
}

function normalizeImportedNode(node, index = 0) {
  const id = String(node.id || node.name || `imported-${index + 1}`).trim();
  const name = String(node.name || node.label || node.hostname || id).trim();
  return {
    id,
    enspId: node.enspId || node.ensPId || node.guid || "",
    name,
    type: normalizeDeviceType(node.type || node.kind || node.category || node.model || name),
    model: node.model || "",
    gateway: node.gateway || "",
    systemMac: node.systemMac || node.mac || "",
    x: Number(node.x ?? node.left),
    y: Number(node.y ?? node.top),
    ip: node.ip || node.address || node.managementIp || ""
  };
}

function normalizeImportedLink(link) {
  const source = String(link.source || link.src || link.from || link.a || link.start || link.sourceId || "").trim();
  const target = String(link.target || link.dst || link.to || link.b || link.end || link.targetId || "").trim();
  if (!source || !target) return null;
  return {
    source,
    target,
    aPort: link.aPort || link.sourcePort || link.fromPort || "",
    bPort: link.bPort || link.targetPort || link.toPort || "",
    cable: normalizeCable(link.cable || link.type || "Auto")
  };
}

function normalizeDeviceType(value) {
  const text = String(value || "").toLowerCase();
  if (/(usg|firewall|fw|防火墙)/.test(text)) return "firewall";
  if (/(l3|s7700|core|三层)/.test(text)) return "l3switch";
  if (/(switch|s57|s37|交换)/.test(text)) return "switch";
  if (/(router|ar|路由)/.test(text)) return "router";
  if (/(server|srv|服务器)/.test(text)) return "server";
  if (/(client|httpclient|客户端)/.test(text)) return "client";
  if (/(cloud|internet|wan|公网|云)/.test(text)) return "cloud";
  if (/(ac|controller|控制器)/.test(text)) return "ac";
  if (/(ap|access.?point)/.test(text)) return "ap";
  if (/(hub|集线器)/.test(text)) return "hub";
  return "pc";
}

function normalizeCable(value) {
  const text = String(value || "Auto").toLowerCase();
  if (/wireless|无线/.test(text)) return "Wireless";
  if (/copper|铜/.test(text)) return "Copper";
  if (/fiber|光/.test(text)) return "Fiber";
  if (/serial|串/.test(text)) return "Serial";
  if (/console|控制/.test(text)) return "Console";
  if (/ether|ge|fast|电/.test(text)) return "Ethernet";
  return "Auto";
}

function parseEnsPSettings(settings) {
  const result = {};
  const matches = String(settings || "").matchAll(/-([a-zA-Z0-9_]+)\s+([^\s]+)/g);
  for (const match of matches) result[match[1]] = match[2] === "NULL" ? "" : match[2];
  return result;
}

function enspPortName(node, indexValue) {
  const index = Number(indexValue || 0);
  if (!node) return "";
  const ports = deviceInfo(node.type, node.model).ports;
  if (isEndpointNode(node) || ["cloud", "hub"].includes(node.type)) return ports[index] || "";
  const physical = ports.find((name) => /^(?:10|40)?GE/i.test(name) && name.endsWith(`/${index}`));
  if (physical) return physical;
  if (["router", "l3switch", "switch", "firewall", "ac", "ap"].includes(node.type)) return `GE0/0/${index}`;
  return "";
}

function cleanFileName(fileName) {
  return String(fileName || "Imported.lab").split(/[\\/]/).pop().replace(/\.[^.]+$/, "") || "Imported.lab";
}

function parseEndpoint(text) {
  const cleaned = String(text).trim().replace(/^["']|["']$/g, "");
  const matched = cleaned.match(/^([A-Za-z0-9_.-]+)\s*(?:\[|\(|\{)\s*([^\]\)\}]+)\s*(?:\]|\)|\})/);
  if (matched) return { id: matched[1], name: matched[1], type: matched[2] };
  const parts = cleaned.split(/\s+/);
  return { id: parts[0], name: parts[0], type: parts[1] || parts[0] };
}

function ensureTextNode(nodes, name) {
  if (!nodes.has(name)) nodes.set(name, normalizeImportedNode({ id: name, name, type: name }, nodes.size));
}

function layoutImportedNodes(nodes) {
  const cols = Math.ceil(Math.sqrt(nodes.length || 1));
  return nodes.map((node, index) => ({
    ...node,
    x: Number.isFinite(node.x) ? node.x : 130 + (index % cols) * 220,
    y: Number.isFinite(node.y) ? node.y : 120 + Math.floor(index / cols) * 160
  }));
}

function attr(element, name) {
  if (!element) return "";
  const direct = element.getAttribute(name);
  if (direct !== null) return direct;
  const lower = name.toLowerCase();
  const found = Array.from(element.attributes || []).find((a) => a.name.toLowerCase() === lower);
  return found?.value || "";
}

function networkOf(ip, mask) {
  if (!ip) return "0.0.0.0/0";
  const effective = mask || "255.255.255.0";
  if (!validIpv4(ip) || !validMask(effective)) return `${ip}/${maskToPrefix(effective)}`;
  const prefix = maskToPrefix(effective);
  return `${networkAddressOf(ip, effective)}/${prefix}`;
}

function maskToPrefix(mask) {
  if (/^\d+$/.test(String(mask || ""))) return clamp(Number(mask), 0, 32);
  return String(mask || "255.255.255.0").split(".").map(Number).map((n) => n.toString(2).padStart(8, "0")).join("").replace(/0+$/, "").length;
}

function sameSubnet(ip, mask, otherIp) {
  if (!ip || !otherIp) return false;
  return ipInNetwork(otherIp, ip, mask || "255.255.255.0");
}

function validIpv4(ip) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(String(ip)) && String(ip).split(".").every((part) => Number(part) <= 255);
}

function validMask(mask) {
  if (mask == null || mask === "") return true; // 未写掩码时沿用 /24 默认值
  if (/^\d{1,2}$/.test(String(mask))) return Number(mask) <= 32;
  return validIpv4(mask) && maskToDotted(maskToPrefix(mask)) === String(mask);
}

function ipInNetwork(ip, networkIp, mask) {
  if (!validIpv4(ip) || !validIpv4(networkIp) || !validMask(mask)) return false;
  const prefix = maskToPrefix(mask || "255.255.255.0");
  const maskNum = prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipToNumber(ip) & maskNum) === (ipToNumber(networkIp) & maskNum);
}

function neighborNodes(id) {
  return linksOf(id, linkUsableForTraffic).map((l) => getNode(l.a === id ? l.b : l.a)).filter(Boolean);
}

function findInterfaceByName(node, name) {
  const normalized = normalizeInterfaceName(name);
  let iface = node.interfaces.find((i) => normalizeInterfaceName(i.name) === normalized);
  if (!iface) {
    iface = ensureInterfaceFields({
      name,
      status: "up",
      ip: "",
      mask: "",
      vlan: "",
      linkType: "access",
      desc: ""
    });
    node.interfaces.push(iface);
  }
  return ensureInterfaceFields(iface);
}

function normalizeInterfaceName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/^gigabitethernet/, "ge")
    .replace(/^gig(?=\d)/, "ge")
    .replace(/^gi(?=\d)/, "ge")
    .replace(/^g(?=\d)/, "ge")
    .replace(/^gigabitethernet/, "ge")
    .replace(/^ethernet/, "ethernet")
    .replace(/^eth(?=\d)/, "ethernet")
    .replace(/^e(?=\d)/, "ethernet")
    .replace(/\s+/g, "");
}

function deleteNode(id) {
  const node = getNode(id);
  closeNodeWindows(id);
  state.nodes = state.nodes.filter((n) => n.id !== id);
  state.links = state.links.filter((l) => l.a !== id && l.b !== id);
  rebuildLinkIndex();
  state.selected = null;
  state.multiSelected = state.multiSelected.filter((nodeId) => nodeId !== id);
  log("warn", "DELETE", `删除设备 ${node?.name || id}`);
  renderAll();
}

function deleteLink(id) {
  state.links = state.links.filter((l) => l.id !== id);
  rebuildLinkIndex();
  state.selected = null;
  log("warn", "DELETE", `删除链路 ${id}`);
  renderAll();
}

function deleteAnnotation(id) {
  state.annotations = state.annotations.filter((note) => note.id !== id);
  state.multiAnnotations = state.multiAnnotations.filter((noteId) => noteId !== id);
  state.selected = null;
  log("warn", "DELETE", `删除文本标注 ${id}`);
  renderAll();
}

function log(level, source, message) {
  state.events.unshift({ time: new Date().toLocaleTimeString(), level, source, message });
  state.events = state.events.slice(0, 240);
  renderEvents();
}

function toast(message) {
  const old = document.querySelector(".toast");
  old?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

function deviceInfo(type, model = "") {
  return catalog.find((d) => d.type === type && (!model || d.model === model)) || catalog.find((d) => d.type === type) || catalog[0];
}

function defaultProtocols(type) {
  return Object.fromEntries(deviceInfo(type).protocols.map((p) => [p, false]));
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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatClock(seconds) {
  const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function slugId(text) {
  const slug = String(text || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  // 云端 ID 最多 128 字符。只截短名称，保留完整唯一后缀，避免同毫秒或同前缀冲突。
  const suffix = createEnsPGuid().toLowerCase();
  return `${(slug || "project").slice(0, 127 - suffix.length)}-${suffix}`;
}

init();
