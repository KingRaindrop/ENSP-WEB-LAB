(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants) throw new Error("EnspLab.Utils 依赖 EnspLab.Constants，请检查脚本加载顺序。");

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function cloneData(value) {
    try {
      return structuredClone(value);
    } catch {
      return JSON.parse(JSON.stringify(value));
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function finiteNumber(value, fallback) {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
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

  function escapeXml(text) {
    return String(text ?? "").replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[ch]);
  }

  function safeFileName(name) {
    return String(name || "123456").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/\s+/g, "_").slice(0, 80);
  }

  function cleanFileName(fileName) {
    return String(fileName || "Imported.lab").split(/[\\/]/).pop().replace(/\.[^.]+$/, "") || "Imported.lab";
  }

  function createEnspGuid() {
    const uuid = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
      const value = Math.random() * 16 | 0;
      return (ch === "x" ? value : (value & 0x3) | 0x8).toString(16);
    });
    const parts = uuid.split("-");
    if (parts.length !== 5) return uuid;
    return [parts[0], parts[1], parts[2].toLowerCase(), parts[3], parts[4]].map((part, index) => index === 2 ? part : part.toUpperCase()).join("-");
  }

  function isEnspGuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || "").trim());
  }

  function slugId(text) {
    const slug = String(text || "project").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const suffix = createEnspGuid().toLowerCase();
    return `${(slug || "project").slice(0, 127 - suffix.length)}-${suffix}`;
  }

  function normalizeStageSize(size = {}) {
    return {
      width: clamp(Number(size?.width) || 1800, 900, 5000),
      height: clamp(Number(size?.height) || 1100, 600, 3200)
    };
  }

  // IPv4 / 掩码 / 网段纯计算
  function ipToNumber(ip) {
    return String(ip).split(".").reduce((value, part) => ((value << 8) + (Number(part) || 0)) >>> 0, 0);
  }

  function ipv4FromNumber(value) {
    const num = value >>> 0;
    return `${(num >>> 24) & 255}.${(num >>> 16) & 255}.${(num >>> 8) & 255}.${num & 255}`;
  }

  function maskToPrefix(mask) {
    if (/^\d+$/.test(String(mask ?? ""))) return clamp(Number(mask), 0, 32);
    return String(mask || "255.255.255.0").split(".").map(Number).map((n) => n.toString(2).padStart(8, "0")).join("").replace(/0+$/, "").length;
  }

  function maskToDotted(mask) {
    const text = String(mask || "");
    if (text.includes(".")) return text;
    const prefix = Number(text);
    if (!Number.isFinite(prefix)) return text;
    const bits = "1".repeat(clamp(prefix, 0, 32)).padEnd(32, "0");
    return bits.match(/.{8}/g).map((chunk) => parseInt(chunk, 2)).join(".");
  }

  function isValidIpv4(ip) {
    return /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(String(ip)) && String(ip).split(".").every((part) => Number(part) <= 255);
  }

  function isValidMask(mask) {
    if (mask == null || mask === "") return true;
    if (/^\d{1,2}$/.test(String(mask))) return Number(mask) <= 32;
    return isValidIpv4(mask) && maskToDotted(maskToPrefix(mask)) === String(mask);
  }

  function isValidUnicastIpv4(ip) {
    if (!isValidIpv4(ip) || /(?:^|\.)0\d/.test(ip)) return false;
    const first = ipToNumber(ip) >>> 24;
    return first > 0 && first !== 127 && first < 224;
  }

  function isValidInterfaceAddress(address, mask) {
    if (!isValidUnicastIpv4(address) || !isValidMask(mask)) return false;
    const prefix = maskToPrefix(mask == null || mask === "" ? "24" : String(mask));
    if (prefix === 0) return false;
    if (prefix >= 31) return true;
    const ip = ipToNumber(address);
    const hostMask = 0xffffffff >>> prefix;
    const host = (ip & hostMask) >>> 0;
    return host !== 0 && host !== hostMask;
  }

  function ipInNetwork(ip, networkIp, mask) {
    if (!isValidIpv4(ip) || !isValidIpv4(networkIp) || !isValidMask(mask)) return false;
    const prefix = maskToPrefix(mask);
    const maskNum = prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ipToNumber(ip) & maskNum) === (ipToNumber(networkIp) & maskNum);
  }

  function sameSubnet(ip, mask, otherIp) {
    if (!ip || !otherIp) return false;
    return ipInNetwork(otherIp, ip, mask);
  }

  function networkAddressOf(ip, mask) {
    const prefix = maskToPrefix(mask);
    const maskNum = prefix <= 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const num = (ipToNumber(ip) & maskNum) >>> 0;
    return `${(num >>> 24) & 255}.${(num >>> 16) & 255}.${(num >>> 8) & 255}.${num & 255}`;
  }

  function networkOf(ip, mask) {
    if (!ip) return "0.0.0.0/0";
    const effective = mask ?? "255.255.255.0";
    if (!isValidIpv4(ip) || !isValidMask(effective)) return `${ip}/${maskToPrefix(effective)}`;
    const prefix = maskToPrefix(effective);
    return `${networkAddressOf(ip, effective)}/${prefix}`;
  }

  function classfulInfo(ip) {
    if (!isValidIpv4(ip)) return null;
    const [a, b, c] = ip.split(".").map(Number);
    if (a >= 1 && a <= 126) return { major: `${a}.0.0.0`, mask: "255.0.0.0", prefix: 8 };
    if (a >= 128 && a <= 191) return { major: `${a}.${b}.0.0`, mask: "255.255.0.0", prefix: 16 };
    if (a >= 192 && a <= 223) return { major: `${a}.${b}.${c}.0`, mask: "255.255.255.0", prefix: 24 };
    return null;
  }

  function ipMatchesWildcard(ip, ruleIp, wildcard = "") {
    if (!ruleIp || String(ruleIp).toLowerCase() === "any") return true;
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(ruleIp)) return false;
    if (!wildcard || wildcard === "0" || wildcard === "0.0.0.0") return ip === ruleIp;
    const ipNum = ipToNumber(ip);
    const ruleNum = ipToNumber(ruleIp);
    const wcNum = ipToNumber(wildcard);
    const mask = (~wcNum) >>> 0;
    return ((ipNum & mask) >>> 0) === ((ruleNum & mask) >>> 0);
  }

  // MAC & 接口规范化
  function fakeMac(seed) {
    let hash = 0x45d9;
    for (const ch of String(seed || "")) hash = (hash * 131 + ch.charCodeAt(0)) & 0xffffff;
    const hex = hash.toString(16).padStart(6, "0");
    return `54-45-00-${hex.slice(0, 2)}-${hex.slice(2, 4)}-${hex.slice(4, 6)}`.toUpperCase();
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

  function normalizeInterfaceName(name) {
    return String(name || "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/^gigabitethernet/, "ge")
      .replace(/^(gig|gi|g)(?=\d)/, "ge")
      .replace(/^(eth|e)(?=\d)/, "ethernet");
  }

  function isPhysicalPort(port) {
    const name = normalizeInterfaceName(port?.name);
    return Boolean(name) && !/^(vlanif|loopback|null|eth-trunk)|\.\d+$/.test(name);
  }

  function isActiveIpInterface(iface) {
    return Boolean(iface && iface.status !== "down" && isValidInterfaceAddress(iface.ip, iface.mask));
  }

  function primaryIp(node) {
    return node?.interfaces?.find(isActiveIpInterface)?.ip || node?.interfaces?.find((iface) => iface.ip)?.ip || "";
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
        priority: item.priority || item.priority === 0 ? String(item.priority) : ""
      }));
    return node.macVlans;
  }

  function ensureInterfaceFields(iface, defaultVlan = "") {
    if (!iface || typeof iface !== "object") return iface;
    iface.ip = iface.ip || "";
    // 显式 /0 不可作为接口地址使用。旧 v2 的数字 0 不能退回空掩码的 /24。
    iface.mask = iface.mask === 0 ? "0" : iface.mask || "";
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

  function isEndpointNode(node) {
    return ["pc", "client", "server"].includes(node?.type);
  }

  // 编辑快照和设备副本也需要剥离动态地址，不能把租约变成静态配置。
  function releaseDhcpLease(client) {
    const lease = client.dhcpLease;
    if (!lease) return false;
    const iface = client.interfaces?.find(item => item.name === lease.ifaceName && item.ip === lease.ip);
    if (iface) {
      iface.ip = "";
      iface.mask = "";
      if (client.gateway === lease.gateway) client.gateway = "";
      if (client.dns === lease.dns) client.dns = "";
    }
    delete client.dhcpLease;
    return Boolean(iface);
  }

  // 终端与撤销、存档共用同一套编辑态定义。协议开关可能影响转发却不改变 VRP 文本。
  function createNodeEditSnapshot(node) {
    const copy = cloneData(node);
    delete copy.running;
    // 动态租约字段本身不进历史，但主动清空非空的池 DNS/网关是可撤销的编辑。
    if (copy.dhcpLease) {
      for (const key of ["gateway", "dns"]) if (copy.dhcpLease[key] && copy[key] === "") copy[key] = null;
    }
    releaseDhcpLease(copy);
    delete copy.dhcpLease;
    delete copy.vrpHistory;
    delete copy.pcHistory;
    if (copy.type === "client") {
      delete copy.clientHost;
      delete copy.clientPort;
      delete copy.clientUrl;
    }
    if (isPlainObject(copy.acls)) {
      for (const acl of Object.values(copy.acls)) {
        if (!Array.isArray(acl?.rules)) continue;
        for (const rule of acl.rules) if (isPlainObject(rule)) rule.matches = 0;
      }
    }
    return copy;
  }

  function isRoutingNode(node) {
    return ["router", "l3switch", "firewall"].includes(node?.type);
  }

  function isFrameRelayNode(node) {
    return ["hub", "ap", "ac", "cloud"].includes(node?.type);
  }

  ns.Utils = {
    isPlainObject,
    cloneData,
    clamp,
    finiteNumber,
    formatClock,
    escapeHtml,
    escapeXml,
    safeFileName,
    cleanFileName,
    createEnspGuid,
    isEnspGuid,
    slugId,
    normalizeStageSize,
    ipToNumber,
    ipv4FromNumber,
    maskToPrefix,
    maskToDotted,
    isValidIpv4,
    isValidMask,
    isValidUnicastIpv4,
    isValidInterfaceAddress,
    ipInNetwork,
    sameSubnet,
    networkAddressOf,
    networkOf,
    classfulInfo,
    ipMatchesWildcard,
    fakeMac,
    normalizeMac,
    formatVrpMac,
    nodeMac,
    normalizeInterfaceName,
    isPhysicalPort,
    isActiveIpInterface,
    primaryIp,
    defaultRipState,
    ensureRipStore,
    ensureMacVlans,
    ensureInterfaceFields,
    releaseDhcpLease,
    createNodeEditSnapshot,
    isEndpointNode,
    isRoutingNode,
    isFrameRelayNode,
    // 兼容旧脚本；内部只调用上方的规范名称。
    createEnsPGuid: createEnspGuid,
    isEnsPGuid: isEnspGuid,
    validIpv4: isValidIpv4,
    validMask: isValidMask,
    validUnicastIpv4: isValidUnicastIpv4,
    validInterfaceAddress: isValidInterfaceAddress,
    activeIpInterface: isActiveIpInterface
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
