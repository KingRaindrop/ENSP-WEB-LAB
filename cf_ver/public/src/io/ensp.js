(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Utils || !ns.Graph || !ns.Config || !ns.IO?.Codec || !ns.IO?.Archive) {
    throw new Error("EnspLab.IO.Ensp 依赖 Constants、Utils、Graph、Config、IO.Codec 与 IO.Archive。");
  }
  const { deviceInfo } = ns.Constants;
  const {
    cloneData,
    finiteNumber,
    escapeXml,
    safeFileName,
    cleanFileName,
    createEnspGuid,
    isEnspGuid,
    maskToDotted,
    fakeMac,
    normalizeInterfaceName,
    isPhysicalPort,
    isEndpointNode
  } = ns.Utils;
  const { ensureInterface } = ns.Graph;
  const { readServerServices, normalizeServerFiles, isValidServicePort } = ns.Services;
  const { buildConfig, parseConfig } = ns.Config;
  const { decodeSmartText, readFileTextSmart, parentFolderName, parentFolderNameFromPath, attr } = ns.IO.Codec;
  const { createStoredZip, readZipEntryText, readZipEntryTextFromBytes } = ns.IO.Archive;

  // M1.9 eNSP 工程导入/导出适配器：所有导出仅消费单一冻结快照，绝不读取实时全局 state
  function parseEnspSettings(settings) {
    const result = {};
    const matches = String(settings || "").matchAll(/-([a-zA-Z0-9_]+)\s+([^\s]+)/g);
    for (const match of matches) result[match[1]] = match[2] === "NULL" ? "" : match[2];
    return result;
  }

  // D03 按设备型号的有序物理端口清单建立严格可逆映射，消除多槽位与跨接口类型索引碰撞
  function physicalPortList(node) {
    if (!node) return [];
    const seen = new Set();
    const result = [];
    const pushPort = (name) => {
      const clean = String(name || "").trim();
      if (!clean || !isPhysicalPort({ name: clean })) return;
      const key = normalizeInterfaceName(clean);
      if (seen.has(key)) return;
      seen.add(key);
      result.push(clean);
    };
    (deviceInfo(node.type, node.model)?.ports || []).forEach(pushPort);
    (node.interfaces || []).forEach((iface) => pushPort(iface?.name));
    return result;
  }

  // E01 兼容新版有序索引与旧版 v1.1.2/外部 .topo 末位数字索引，避免 S5700/S7700 端口整体偏移
  function getEnspPortName(node, indexValue, explicitPort = "", options = {}) {
    const explicit = String(explicitPort || "").trim();
    if (explicit) return explicit;
    const index = Number(indexValue);
    if (!node || !Number.isInteger(index) || index < 0) return "";
    const ports = physicalPortList(node);
    if (options.legacyIndex && !isEndpointNode(node) && !["cloud", "hub"].includes(node.type)) {
      const suffixMatch = ports.find((name) => /^(?:10|40)?GE/i.test(name) && name.endsWith(`/${index}`));
      if (suffixMatch) return suffixMatch;
    }
    if (index < ports.length) return ports[index];
    if (["router", "l3switch", "switch", "firewall", "ac", "ap"].includes(node.type)) return `GE0/0/${index}`;
    return "";
  }

  function getEnspPortIndex(node, portName) {
    const ports = physicalPortList(node);
    const target = normalizeInterfaceName(portName);
    const index = ports.findIndex((name) => normalizeInterfaceName(name) === target);
    if (index >= 0) return String(index);
    const match = String(portName || "").match(/(\d+)$/);
    return match ? match[1] : "0";
  }

  // D04 保留 Serial / Fiber / Wireless / Console / Ethernet / Auto / Copper 线缆语义
  function normalizeCableName(cable) {
    const text = String(cable || "Copper").toLowerCase();
    if (text.includes("serial") || text.includes("串")) return "Serial";
    if (text.includes("fiber") || text.includes("optical") || text.includes("光")) return "Fiber";
    if (text.includes("wireless") || text.includes("无线")) return "Wireless";
    if (text.includes("console") || text.includes("控制")) return "Console";
    if (text.includes("ether")) return "Ethernet";
    if (text === "auto") return "Auto";
    return "Copper";
  }

  function getEnspInterfaceDisplayName(node, portName) {
    const text = String(portName || "");
    if (/^40GE/i.test(text)) return "40GE";
    if (/^10GE/i.test(text)) return "10GE";
    if (/^(GE|GigabitEthernet)/i.test(text)) return "GE";
    if (/^Serial/i.test(text)) return "Serial";
    if (/^(WLAN|Wlan)/i.test(text)) return "WLAN";
    if (/^ATM/i.test(text)) return "ATM";
    if (/^WAN/i.test(text)) return "WAN";
    if (isEndpointNode(node) || /^(Eth|Ethernet|E\d)/i.test(text)) return "Ethernet";
    const stripped = text.replace(/[0-9/.\-]+$/g, "");
    return stripped || "GE";
  }

  function getEnspInterfaceType(displayName) {
    if (displayName === "Serial") return "Serial";
    if (displayName === "WLAN") return "WLAN";
    if (displayName === "ATM") return "ATM";
    return "Ethernet";
  }

  function buildEnspDeviceSettings(node, iface, mac) {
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

  function buildEnspDeviceSlots(node) {
    // D08 物理槽位仅统计物理接口，不计入子接口（如 GE0/0/0.10）、Vlanif、LoopBack 等逻辑口
    const physical = (node.interfaces || []).filter((p) => isPhysicalPort(p));
    const ports = physical.length ? physical : [{ name: "Ethernet0/0/1" }];
    const grouped = new Map();
    ports.forEach((port) => {
      const display = getEnspInterfaceDisplayName(node, port.name);
      grouped.set(display, (grouped.get(display) || 0) + 1);
    });
    const interfaces = Array.from(grouped.entries()).map(([name, count]) => `                <interface sztype="${escapeXml(getEnspInterfaceType(name))}" interfacename="${escapeXml(name)}" count="${count}" />`).join("\n");
    return `            <slot number="slot17" isMainBoard="1">\n${interfaces}\n            </slot>`;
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

  // D07 / D08 / E06 / E09 多网卡、Server 服务与自定义文件目录写入 PC.xml（支持密码脱敏选项）
  function buildPcXml(node, options = {}) {
    const redactPasswords = Boolean(options.redactPasswords);
    const physical = (node.interfaces || []).filter((p) => isPhysicalPort(p));
    const cards = physical.length ? physical : [{}];
    const mac = node.mac || node.systemMac || fakeMac(node.id);
    const cardXml = cards.map((iface) => [
      "    <NetCardNode>",
      "      <domain>0</domain>",
      iface.name ? `      <portName>${escapeXml(iface.name)}</portName>` : "",
      iface.status === "down" ? "      <portStatus>down</portStatus>" : "",
      `      <eth>${escapeXml(mac)}</eth>`,
      `      <ipaddr>${escapeXml(iface.ip || "0.0.0.0")}</ipaddr>`,
      `      <ipmask>${escapeXml(maskToDotted(iface.mask || "0"))}</ipmask>`,
      `      <gateway>${escapeXml(node.gateway || "0.0.0.0")}</gateway>`,
      "      <ipv6addr>2000::2</ipv6addr>",
      "      <ipv6gateway>2000::1</ipv6gateway>",
      `      <ipv4dns>${escapeXml(node.dns || "0.0.0.0")}</ipv4dns>`,
      "      <ipv6dns>3000::1</ipv6dns>",
      "    </NetCardNode>"
    ].filter(Boolean).join("\n")).join("\n");

    let servicesXml = "";
    if (node.type === "server" && node.services) {
      const srv = readServerServices(node);
      const renderFiles = (files) => (files || []).map((file) =>
        `      <File path="${escapeXml(file.path || file.name || "")}" name="${escapeXml(file.name || "")}" size="${escapeXml(file.size ?? 0)}" type="${escapeXml(file.type || "")}" modified="${escapeXml(file.modified ?? 0)}" truncated="${file.truncated ? "1" : "0"}">${escapeXml(file.content || "")}</File>`
      ).join("\n");
      const httpFilesXml = renderFiles(srv.http?.files);
      const ftpFilesXml = renderFiles(srv.ftp?.files);
      const ftpPassAttr = redactPasswords
        ? `password="" passwordRedacted="1"`
        : `password="${escapeXml(srv.ftp?.password || "")}"`;
      const dnsRecords = Object.entries(srv.dns?.records || {}).map(([host, ip]) =>
        `      <Record host="${escapeXml(host)}" ip="${escapeXml(ip)}" />`
      ).join("\n");
      servicesXml = [
        "  <ServerServices>",
        `    <Http enabled="${srv.http?.enabled ? "1" : "0"}" port="${escapeXml(srv.http?.port ?? 80)}" root="${escapeXml(srv.http?.root || "www")}" folderName="${escapeXml(srv.http?.folderName || "")}">`,
        `      <Index>${escapeXml(srv.http?.index || "")}</Index>`,
        httpFilesXml,
        "    </Http>",
        `    <Ftp enabled="${srv.ftp?.enabled ? "1" : "0"}" port="${escapeXml(srv.ftp?.port ?? 21)}" root="${escapeXml(srv.ftp?.root || "ftp")}" folderName="${escapeXml(srv.ftp?.folderName || "")}" user="${escapeXml(srv.ftp?.user || "admin")}" ${ftpPassAttr}>${ftpFilesXml ? `\n${ftpFilesXml}\n    ` : ""}</Ftp>`,
        `    <Dns enabled="${srv.dns?.enabled ? "1" : "0"}">${dnsRecords ? `\n${dnsRecords}\n    ` : ""}</Dns>`,
        "  </ServerServices>"
      ].filter(Boolean).join("\n") + "\n";
    }

    return `<?xml version="1.0" encoding="UTF-8"?>\n<PC>\n  <FrameCfg>\n${cardXml}\n    <Ping>\n      <pingipv4>0.0.0.0</pingipv4>\n      <pingipv6>2000::1</pingipv6>\n      <pingtimes>0</pingtimes>\n    </Ping>\n  </FrameCfg>\n${servicesXml}</PC>\n`;
  }

  function checkServicePort(key, value) {
    if (!isValidServicePort(value)) throw new Error(`PC.xml ${key.toUpperCase()} 端口必须是 1 到 65535 的整数`);
    return Number(value);
  }

  function parsePcXml(raw, options = {}) {
    const XmlParser = options.DOMParser || root.DOMParser;
    if (typeof XmlParser !== "function") {
      throw new Error("当前运行环境不支持 PC.xml 解析");
    }
    const doc = new XmlParser().parseFromString(raw, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("PC.xml 语法无效，无法读取终端配置");
    const readTag = (parent, tag) => parent?.getElementsByTagName?.(tag)?.[0]?.textContent?.trim() || "";
    const cardNodes = Array.from(doc.getElementsByTagName("NetCardNode") || []);
    const cards = cardNodes.map((card) => ({
      portName: readTag(card, "portName"),
      portStatus: readTag(card, "portStatus").toLowerCase(),
      eth: readTag(card, "eth"),
      ipaddr: readTag(card, "ipaddr"),
      ipmask: readTag(card, "ipmask"),
      gateway: readTag(card, "gateway"),
      ipv4dns: readTag(card, "ipv4dns"),
      ipv6addr: readTag(card, "ipv6addr"),
      ipv6gateway: readTag(card, "ipv6gateway")
    }));
    const first = cards[0] || {
      eth: readTag(doc, "eth"),
      ipaddr: readTag(doc, "ipaddr"),
      ipmask: readTag(doc, "ipmask"),
      gateway: readTag(doc, "gateway"),
      ipv4dns: readTag(doc, "ipv4dns"),
      ipv6addr: readTag(doc, "ipv6addr"),
      ipv6gateway: readTag(doc, "ipv6gateway")
    };
    let services = null;
    const serverElement = doc.getElementsByTagName("ServerServices")?.[0];
    if (serverElement) {
      const httpElement = serverElement.getElementsByTagName("Http")?.[0];
      const ftpElement = serverElement.getElementsByTagName("Ftp")?.[0];
      const dnsElement = serverElement.getElementsByTagName("Dns")?.[0];
      const readFiles = (parent) => Array.from(parent?.getElementsByTagName?.("File") || []).map((f) => ({
        path: attr(f, "path"),
        name: attr(f, "name"),
        size: Number(attr(f, "size")) || 0,
        type: attr(f, "type"),
        modified: Number(attr(f, "modified")) || 0,
        truncated: attr(f, "truncated") === "1",
        content: f.textContent || ""
      })).filter((f) => f.path || f.name);
      const indexElement = httpElement?.getElementsByTagName?.("Index")?.[0];
      const servicePort = (element, key, fallback) => {
        const value = Array.from(element?.attributes || []).find(item => item.name.toLowerCase() === "port")?.value;
        return value == null ? fallback : checkServicePort(key, value.trim());
      };
      const records = {};
      Array.from(dnsElement?.getElementsByTagName?.("Record") || []).forEach((record) => {
        const host = attr(record, "host").trim().toLowerCase();
        const ip = attr(record, "ip").trim();
        if (host && ip) records[host] = ip;
      });
      services = {
        http: {
          enabled: attr(httpElement, "enabled") === "1",
          port: servicePort(httpElement, "http", 80),
          root: attr(httpElement, "root") || "www",
          folderName: attr(httpElement, "folderName") || "",
          index: indexElement ? (indexElement.textContent || "") : (httpElement?.textContent || undefined),
          files: readFiles(httpElement)
        },
        ftp: {
          enabled: attr(ftpElement, "enabled") === "1",
          port: servicePort(ftpElement, "ftp", 21),
          root: attr(ftpElement, "root") || "ftp",
          folderName: attr(ftpElement, "folderName") || "",
          user: attr(ftpElement, "user") || "admin",
          password: attr(ftpElement, "password") || "",
          passwordRedacted: attr(ftpElement, "passwordRedacted") === "1",
          files: readFiles(ftpElement)
        },
        dns: {
          enabled: attr(dnsElement, "enabled") === "1",
          records
        }
      };
    }
    return {
      ...first,
      cards,
      services
    };
  }

  function applyPcConfig(node, pc) {
    if (node.type === "server" && pc.services) {
      for (const key of ["http", "ftp"]) {
        const port = pc.services[key]?.port;
        if (port != null) checkServicePort(key, port);
      }
    }
    const hasExplicitCards = Array.isArray(pc.cards) && pc.cards.length > 0;
    const cards = hasExplicitCards ? pc.cards : [pc];
    // 未接线的扩展网卡不会由 .topo 的链路预建。先保留显式端口，旧式无名记录只按余下物理口顺序匹配。
    const physical = (node.interfaces || []).filter(isPhysicalPort);
    const named = new Set();
    for (const card of cards) {
      if (!card.portName) continue;
      const key = normalizeInterfaceName(card.portName);
      if (!isPhysicalPort({ name: card.portName })) throw new Error(`PC.xml 网卡必须为物理口：${card.portName}`);
      if (named.has(key)) throw new Error(`PC.xml 网卡名称重复：${card.portName}`);
      named.add(key);
    }
    const remaining = physical.filter(port => !named.has(normalizeInterfaceName(port.name)));
    let next = 0;
    // E02 当 PC.xml 给出完整网卡表时，以 PC.xml 为准覆盖并清理空网卡地址，避免首口残留第二口 IP 产生重复 IP
    if (hasExplicitCards) {
      for (const port of physical) {
        port.ip = "";
        port.mask = "";
      }
    }
    cards.forEach((card) => {
      const ip = card.ipaddr && card.ipaddr !== "0.0.0.0" ? card.ipaddr : "";
      const mask = card.ipmask && card.ipmask !== "0.0.0.0" ? card.ipmask : "";
      const target = card.portName ? ensureInterface(node, card.portName) : remaining[next++];
      if (target) {
        // 平铺旧格式可能只包含网关或服务。完整网卡表和显式 0.0.0.0 仍可清空地址。
        if (hasExplicitCards || card.ipaddr) {
          target.ip = ip;
          target.mask = ip ? mask : "";
        }
        if (card.portStatus === "down" || card.portStatus === "up") target.status = card.portStatus;
      }
    });
    // 缺字段沿用 .topo 设置；设备文件显式写出的 0.0.0.0 表示已经清空。
    const previousGateway = node.gateway;
    const previousMac = node.mac;
    node.gateway = pc.gateway === "0.0.0.0" ? "" : pc.gateway || node.gateway || "";
    node.mac = pc.eth || node.mac || "";
    node.dns = pc.ipv4dns === "0.0.0.0" ? "" : pc.ipv4dns || node.dns || "";
    if (node.type === "server" && pc.services) {
      // 先在独立副本中归一化。在活动设备上重复应用同一份配置时保留服务、文件和记录的引用。
      const srv = readServerServices(node);
      srv.http.enabled = Boolean(pc.services.http?.enabled);
      srv.http.port = Number(pc.services.http?.port) || srv.http.port;
      srv.http.root = pc.services.http?.root || srv.http.root;
      srv.http.folderName = pc.services.http?.folderName || "";
      if (pc.services.http?.index != null) srv.http.index = pc.services.http.index;
      if (Array.isArray(pc.services.http?.files)) srv.http.files = normalizeServerFiles(pc.services.http.files);
      srv.ftp.enabled = Boolean(pc.services.ftp?.enabled);
      srv.ftp.port = Number(pc.services.ftp?.port) || srv.ftp.port;
      srv.ftp.root = pc.services.ftp?.root || srv.ftp.root;
      srv.ftp.folderName = pc.services.ftp?.folderName || "";
      srv.ftp.user = pc.services.ftp?.user || srv.ftp.user;
      if (pc.services.ftp?.password !== undefined && !pc.services.ftp?.passwordRedacted) {
        srv.ftp.password = pc.services.ftp.password;
      }
      if (Array.isArray(pc.services.ftp?.files)) srv.ftp.files = normalizeServerFiles(pc.services.ftp.files);
      srv.dns.enabled = Boolean(pc.services.dns?.enabled);
      srv.dns.records = { ...(pc.services.dns?.records || {}) };
      node.protocols = node.protocols || {};
      node.protocols.HTTP = srv.http.enabled;
      node.protocols.FTP = srv.ftp.enabled;
      node.protocols.DNS = srv.dns.enabled;
      if (JSON.stringify(srv) !== JSON.stringify(node.services)) node.services = srv;
    }
    if (node.gateway !== previousGateway || node.mac !== previousMac) {
      node.notes = [node.gateway ? `Gateway: ${node.gateway}` : "", node.mac ? `MAC: ${node.mac}` : ""].filter(Boolean).join("\n");
    }
  }

  // 在冻结快照上生成无碰撞的 eNSP GUID 映射（不直接修改外部活对象）
  function buildExportIdMap(nodes) {
    const used = new Set();
    const idMap = new Map();
    (nodes || []).forEach((node) => {
      let guid = node.enspId;
      if (!isEnspGuid(guid) || used.has(guid)) guid = createEnspGuid();
      used.add(guid);
      idMap.set(node.id, guid);
    });
    return idMap;
  }

  function buildEnspTopologyXml(snapshot, idMap = null) {
    const nodes = snapshot?.nodes || [];
    const links = snapshot?.links || [];
    const annotations = snapshot?.annotations || [];
    const map = idMap || buildExportIdMap(nodes);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    let consolePort = 2000;
    const devices = nodes.map((node) => {
      // E02 仅将首张网卡写入 <dev settings>，避免把第二网卡地址错误映射到首口
      const iface = (node.interfaces || []).find(isPhysicalPort) || {};
      const exportId = map.get(node.id) || node.id;
      const mac = node.mac || node.systemMac || fakeMac(node.id);
      const settings = buildEnspDeviceSettings(node, iface, mac);
      const slots = buildEnspDeviceSlots(node);
      const comPort = isEndpointNode(node) ? "0" : String(consolePort++);
      return `        <dev id="${escapeXml(exportId)}" name="${escapeXml(node.name)}" poe="0" model="${escapeXml(node.model)}" settings="${escapeXml(settings)}" system_mac="${escapeXml(mac)}" com_port="${comPort}" bootmode="0" cx="${Number(node.x).toFixed(6)}" cy="${Number(node.y).toFixed(6)}" edit_left="${Math.round(Number(node.x) + 27)}" edit_top="${Math.round(Number(node.y) + 54)}">\n${slots}\n        </dev>`;
    }).join("\n");
    const usedIndexKeys = new Set();
    const lines = links.map((link) => {
      const a = byId.get(link.a);
      const b = byId.get(link.b);
      const ap = nodeAnchorPoint(a, b);
      const bp = nodeAnchorPoint(b, a);
      const sourceIndex = getEnspPortIndex(a, link.aPort);
      const targetIndex = getEnspPortIndex(b, link.bPort);
      const sourceKey = `${link.a}::${sourceIndex}`;
      const targetKey = `${link.b}::${targetIndex}`;
      if (usedIndexKeys.has(sourceKey)) throw new Error(`导出端口索引冲突：${a?.name || link.a} 端口 ${link.aPort} (index ${sourceIndex})`);
      if (usedIndexKeys.has(targetKey)) throw new Error(`导出端口索引冲突：${b?.name || link.b} 端口 ${link.bPort} (index ${targetIndex})`);
      usedIndexKeys.add(sourceKey);
      usedIndexKeys.add(targetKey);
      const linkStatus = link.status === "down" ? "down" : "up";
      const linkBandwidth = Math.max(1, Number(link.bandwidth) || 1000);
      const linkLatency = Math.max(0, Number.isFinite(Number(link.latency)) ? Number(link.latency) : 1);
      const linkLoss = Math.max(0, Math.min(100, Number(link.loss) || 0));
      // E03 保留链路故障/QoS 扩展属性，保证本平台故障排错实验往返不丢状态
      return `        <line srcDeviceID="${escapeXml(map.get(link.a) || link.a)}" destDeviceID="${escapeXml(map.get(link.b) || link.b)}">\n            <interfacePair lineName="${escapeXml(normalizeCableName(link.cable))}" indexScheme="list" srcIndex="${sourceIndex}" srcPort="${escapeXml(link.aPort || "")}" status="${linkStatus}" bandwidth="${linkBandwidth}" latency="${linkLatency}" loss="${linkLoss}" srcBoundRectIsMoved="0" srcBoundRect_X="${ap.x.toFixed(6)}" srcBoundRect_Y="${ap.y.toFixed(6)}" srcOffset_X="0.000000" srcOffset_Y="0.000000" tarIndex="${targetIndex}" tarPort="${escapeXml(link.bPort || "")}" tarBoundRectIsMoved="0" tarBoundRect_X="${bp.x.toFixed(6)}" tarBoundRect_Y="${bp.y.toFixed(6)}" tarOffset_X="0.000000" tarOffset_Y="0.000000" />\n        </line>`;
    }).join("\n");
    const tips = annotations.map((note) => {
      const left = Math.round(note.x);
      const top = Math.round(note.y);
      const right = left + Math.max(70, String(note.text || "").length * 8);
      const bottom = top + 17;
      return `        <txttip left="${left}" top="${top}" right="${right}" bottom="${bottom}" content="${escapeXml(note.text)}" fontname="Consolas" fontstyle="0" editsize="100" txtcolor="-16777216" txtbkcolor="-7278960" charset="1" />`;
    }).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<topo version="1.3.00.100">\n    <devices>\n${devices}\n    </devices>\n    <lines>\n${lines}\n    </lines>\n    <shapes />\n    <txttips>\n${tips}\n    </txttips>\n</topo>\n`;
  }

  // M1.11 / E06 / E09 原子导出计划：从单份冻结快照一次性生成全部文件并汇总格式限制与密码提示
  function buildEnspExportPlan(snapshot, options = {}) {
    const frozen = cloneData(snapshot);
    const baseName = safeFileName(cleanFileName(frozen.project?.name || "123456")) || "123456";
    const idMap = buildExportIdMap(frozen.nodes);
    const topoXml = buildEnspTopologyXml(frozen, idMap);
    const warnings = [];
    const hasFaultLinks = (frozen.links || []).some((l) =>
      l.status === "down" || Number(l.loss) > 0 || (Number.isFinite(Number(l.latency)) && Number(l.latency) !== 1) || (Number(l.bandwidth) && Number(l.bandwidth) !== 1000)
    );
    if (hasFaultLinks) {
      warnings.push("包含链路故障/时延/丢包/带宽参数（本平台可完整往返，官方 eNSP 可能忽略这些扩展属性；建议同时导出 JSON 备份）");
    }
    if (frozen.nodes?.some(node => isEndpointNode(node) && node.interfaces?.some(port => isPhysicalPort(port) && port.status === "down"))) {
      warnings.push("终端网卡停用状态写入 PC.xml 扩展字段，旧版或官方软件可能忽略；请保留 JSON 备份");
    }
    let hasServerServices = false;
    let hasPlaintextFtpPassword = false;
    const deviceFiles = (frozen.nodes || []).map((node) => {
      const dirId = idMap.get(node.id);
      if (["pc", "client", "server"].includes(node.type)) {
        if (node.type === "server" && node.services) {
          const srv = readServerServices(node);
          if (srv.http?.enabled || srv.ftp?.enabled || srv.dns?.enabled || srv.http?.files?.length || srv.ftp?.files?.length) {
            hasServerServices = true;
          }
          if (!options.redactPasswords && srv.ftp.password) {
            hasPlaintextFtpPassword = true;
          }
        }
        return { dirId, nodeId: node.id, fileName: "PC.xml", kind: "text", content: buildPcXml(node, options) };
      }
      return {
        dirId,
        nodeId: node.id,
        fileName: "vrpcfg.zip",
        kind: "blob",
        content: createStoredZip([{ name: "vrpcfg.cfg", content: buildConfig(node) }])
      };
    });
    if (hasServerServices) {
      warnings.push("包含 Server 服务配置或自定义文件（写入本平台 PC.xml 扩展段，本平台可完整往返，官方 eNSP 仅识别基础网卡字段）");
    }
    if (hasPlaintextFtpPassword) {
      warnings.push("导出的 Server PC.xml 包含明文 FTP 密码，对外分发前请勿使用真实敏感密码或改用脱敏导出");
    }
    return {
      projectId: frozen.project?.id || "",
      baseName,
      topoFileName: `${baseName}.topo`,
      topoXml,
      idMap,
      deviceFiles,
      warnings
    };
  }

  function parseEnspTopologyDocument(doc, fileName, helpers) {
    const devices = Array.from(doc.getElementsByTagName("dev"));
    const isEmptyValidTopo = !devices.length
      && (doc.documentElement?.tagName?.toLowerCase() === "topo" || doc.getElementsByTagName("topo").length > 0)
      && doc.getElementsByTagName("devices").length > 0;
    if (!devices.length && !isEmptyValidTopo) return null;
    const devById = new Map();
    const nodes = devices.map((device, index) => {
      const id = attr(device, "id");
      const model = attr(device, "model");
      const settings = parseEnspSettings(attr(device, "settings"));
      const node = helpers.normalizeImportedNode({
        id,
        enspId: id,
        name: attr(device, "name") || id,
        type: model,
        model,
        x: attr(device, "cx"),
        y: attr(device, "cy"),
        ip: settings.ipaddr && settings.ipaddr !== "0.0.0.0" ? `${settings.ipaddr}/${settings.ipmask || ""}` : ""
      }, index);
      node.gateway = settings.gateway && settings.gateway !== "0.0.0.0" ? settings.gateway : "";
      node.systemMac = attr(device, "system_mac");
      if (isEndpointNode(node)) {
        node.dns = settings.ipv4dns && settings.ipv4dns !== "0.0.0.0" ? settings.ipv4dns : "";
        node.systemMac ||= settings.eth || "";
      }
      node.model = model;
      devById.set(id, { dev: device, node });
      return node;
    });
    const links = Array.from(doc.getElementsByTagName("line")).map((line, index) => {
      const pair = line.getElementsByTagName("interfacePair")[0];
      const source = attr(line, "srcDeviceID");
      const target = attr(line, "destDeviceID");
      const srcPortAttr = attr(pair, "srcPort");
      const tarPortAttr = attr(pair, "tarPort");
      const legacyIndex = !srcPortAttr && !tarPortAttr && attr(pair, "indexScheme") !== "list";
      const normalized = helpers.normalizeImportedLink({
        source,
        target,
        aPort: getEnspPortName(devById.get(source)?.node, attr(pair, "srcIndex"), srcPortAttr, { legacyIndex }),
        bPort: getEnspPortName(devById.get(target)?.node, attr(pair, "tarIndex"), tarPortAttr, { legacyIndex }),
        cable: attr(pair, "lineName") || "Copper",
        status: attr(pair, "status") || "up",
        bandwidth: attr(pair, "bandwidth") ? Number(attr(pair, "bandwidth")) : undefined,
        latency: attr(pair, "latency") !== "" ? Number(attr(pair, "latency")) : undefined,
        loss: attr(pair, "loss") !== "" ? Number(attr(pair, "loss")) : undefined
      });
      if (!normalized) throw new Error(`${fileName}: line[${index}] 缺少有效的 srcDeviceID/destDeviceID`);
      return { ...normalized, _rawIndex: index };
    });
    const annotations = Array.from(doc.getElementsByTagName("txttip")).map((tip, index) => {
      const text = attr(tip, "content").trim();
      if (!text) return null;
      return {
        id: `t${index + 1}`,
        text,
        x: finiteNumber(attr(tip, "left").trim() || 80, 80),
        y: finiteNumber(attr(tip, "top").trim() || 80, 80)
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

  // 与导入入口选用同一份 .topo，只接受其同级设备目录。单独应用配置时没有拓扑，沿用设备目录匹配。
  function projectConfigFiles(files) {
    const items = Array.from(files || []);
    const topology = items.find(file => /\.topo$/i.test(file.name));
    if (!topology) return items;
    const pathParts = file => (file.webkitRelativePath || file.name).split(/[\\/]/).filter(part => part && part !== ".");
    const rootPath = pathParts(topology).slice(0, -1);
    return items.filter(file => {
      const path = pathParts(file);
      return path.length === rootPath.length + 2 && rootPath.every((part, i) => path[i] === part);
    });
  }

  async function applyEnspZipConfigsToCandidate(entries, idMap, candidate, options = {}) {
    const counts = { pc: 0, vrp: 0 };
    const byId = new Map((candidate.nodes || []).map((n) => [n.id, n]));
    for (const entry of projectConfigFiles(entries)) {
      // 和目录导入的 File.name 一样只比对完整文件名，避免把 old-PC.xml、备份 VRP 等当作正本。
      const lowerFileName = entry.name.split(/[\\/]/).pop().toLowerCase();
      const deviceId = parentFolderNameFromPath(entry.name);
      const node = byId.get(idMap.get(deviceId));
      if (!node) continue;
      if (lowerFileName === "pc.xml") {
        const pc = parsePcXml(decodeSmartText(entry.data), options);
        applyPcConfig(node, pc);
        counts.pc += 1;
      }
      if (lowerFileName === "vrpcfg.zip") {
        const configText = await readZipEntryTextFromBytes(entry.data, "vrpcfg.cfg");
        if (configText) {
          node.rawConfig = configText;
          parseConfig(node, configText);
          counts.vrp += 1;
        }
      }
      if (lowerFileName === "vrpcfg.cfg") {
        const configText = decodeSmartText(entry.data);
        node.rawConfig = configText;
        parseConfig(node, configText);
        counts.vrp += 1;
      }
    }
    return counts;
  }

  async function applyEnspDeviceConfigsToCandidate(files, idMap, candidate, options = {}) {
    const counts = { pc: 0, vrp: 0 };
    const byId = new Map((candidate.nodes || []).map((n) => [n.id, n]));
    for (const file of projectConfigFiles(files)) {
      const deviceId = parentFolderName(file);
      const node = byId.get(idMap.get(deviceId));
      if (!node) continue;
      const lowerFileName = String(file.name || "").toLowerCase();
      if (lowerFileName === "pc.xml") {
        applyPcConfig(node, parsePcXml(await readFileTextSmart(file), options));
        counts.pc += 1;
      }
      if (lowerFileName === "vrpcfg.zip") {
        const configText = await readZipEntryText(file, "vrpcfg.cfg");
        if (configText) {
          node.rawConfig = configText;
          parseConfig(node, configText);
          counts.vrp += 1;
        }
      }
      if (lowerFileName === "vrpcfg.cfg") {
        const configText = await readFileTextSmart(file);
        node.rawConfig = configText;
        parseConfig(node, configText);
        counts.vrp += 1;
      }
    }
    return counts;
  }

  ns.IO = ns.IO || {};
  ns.IO.Ensp = {
    parseEnspSettings,
    physicalPortList,
    getEnspPortName,
    getEnspPortIndex,
    normalizeCableName,
    getEnspInterfaceDisplayName,
    getEnspInterfaceType,
    buildEnspDeviceSettings,
    buildEnspDeviceSlots,
    nodeAnchorPoint,
    buildPcXml,
    parsePcXml,
    applyPcConfig,
    buildExportIdMap,
    buildEnspTopologyXml,
    buildEnspExportPlan,
    parseEnspTopologyDocument,
    applyEnspZipConfigsToCandidate,
    applyEnspDeviceConfigsToCandidate,
    // 历史 API 曾将 eNSP 拼作 EnsP；XML 属性和设备字段沿用原格式。
    enspPortName: getEnspPortName,
    enspPortIndex: getEnspPortIndex,
    parseEnsPSettings: parseEnspSettings,
    ensPInterfaceDisplayName: getEnspInterfaceDisplayName,
    ensPInterfaceSzType: getEnspInterfaceType,
    ensPDeviceSettings: buildEnspDeviceSettings,
    ensPDeviceSlots: buildEnspDeviceSlots,
    buildEnsPTopoXml: buildEnspTopologyXml,
    buildEnsPExportPlan: buildEnspExportPlan,
    parseEnsPTopoDocument: parseEnspTopologyDocument,
    applyEnsPZipConfigsToCandidate: applyEnspZipConfigsToCandidate,
    applyEnsPDeviceConfigsToCandidate: applyEnspDeviceConfigsToCandidate
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
