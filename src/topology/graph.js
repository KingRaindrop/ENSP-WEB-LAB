(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils) throw new Error("EnspLab.Graph 依赖 EnspLab.Utils，请检查脚本加载顺序。");
  const { normalizeInterfaceName, isPhysicalPort, ensureInterfaceFields, finiteNumber, clamp } = ns.Utils;

  function computeEndpointSignature(links) {
    let signature = `${links.length}:`;
    for (const link of links) {
      signature += `${link.id}|${link.a}|${link.b};`;
    }
    return signature;
  }

  function createTopologyIndex() {
    let adjacency = null;
    let cachedLinks = null;
    let cachedRevision = -1;
    let cachedSignature = "";

    function getAdjacency(links, networkRev = 0) {
      const currentSignature = computeEndpointSignature(links);
      if (adjacency && cachedLinks === links && cachedRevision === networkRev && cachedSignature === currentSignature) return adjacency;
      const map = new Map();
      for (let i = 0; i < links.length; i += 1) {
        const link = links[i];
        if (!map.has(link.a)) map.set(link.a, []);
        if (!map.has(link.b)) map.set(link.b, []);
        map.get(link.a).push(link);
        map.get(link.b).push(link);
      }
      adjacency = map;
      cachedLinks = links;
      cachedRevision = networkRev;
      cachedSignature = currentSignature;
      return map;
    }

    function invalidate() {
      adjacency = null;
      cachedLinks = null;
      cachedRevision = -1;
      cachedSignature = "";
    }

    return { getAdjacency, invalidate };
  }

  function nodeById(nodes, id) {
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].id === id) return nodes[i];
    }
    return undefined;
  }

  function findInterface(node, name) {
    const normalized = normalizeInterfaceName(name);
    return (node?.interfaces || []).find((iface) => normalizeInterfaceName(iface.name) === normalized);
  }

  function ensureInterface(node, name) {
    let iface = findInterface(node, name);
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

  function linkEffectiveStatus(link, getNode) {
    const a = getNode(link.a);
    const b = getNode(link.b);
    if (!a || !b || link.status !== "up" || !a.running || !b.running) return "down";
    const aPort = findInterface(a, link.aPort);
    const bPort = findInterface(b, link.bPort);
    if (!aPort || !bPort) return "down";
    if (aPort?.status === "down" || bPort?.status === "down") return "down";
    return "up";
  }

  // D02 / E04 双向物理接口族 <-> 线缆兼容矩阵：同时校验线缆对接口以及接口对线缆的限制
  function interfaceMediaKind(node, portName) {
    const port = String(portName || "").trim();
    if (!port) return "ethernet";
    if (!isPhysicalPort({ name: port })) return "logical";
    if (/wlan|radio/i.test(port)) return "wireless";
    if (/^serial/i.test(port)) return "serial";
    if (/^atm/i.test(port)) return "atm";
    if (["ap", "ac"].includes(node?.type) && !/^(?:(?:10|40)?ge|eth|ethernet|e\d|wan)/i.test(port)) return "wireless";
    return "ethernet";
  }

  function linkCableDiagnostic(link, a, b) {
    const cable = String(link?.cable || "Auto").toLowerCase();
    const aPort = String(link?.aPort || "");
    const bPort = String(link?.bPort || "");
    if (cable === "console") {
      return { ok: false, reason: "Console 线缆只用于管理口，不承载业务数据" };
    }
    const aKind = interfaceMediaKind(a, aPort);
    const bKind = interfaceMediaKind(b, bPort);
    if (aKind === "logical" || bKind === "logical") {
      return { ok: false, reason: "逻辑接口不能直接作为物理链路端点" };
    }
    const wiredCables = ["copper", "fiber", "ethernet"];
    if (cable === "serial") {
      const ok = aKind === "serial" && bKind === "serial";
      return ok
        ? { ok: true, reason: "" }
        : { ok: false, reason: "Serial 广域网线缆必须连接双方 Serial 接口" };
    }
    if (cable === "wireless") {
      if (aKind !== "wireless" || bKind !== "wireless") {
        return { ok: false, reason: "Wireless 无线连接仅适用于无线接口之间" };
      }
      const hasInfraNode = ["ap", "ac"].includes(a?.type) || ["ap", "ac"].includes(b?.type);
      return hasInfraNode
        ? { ok: true, reason: "" }
        : { ok: false, reason: "无线终端须通过 AP/AC 无线接口接入，不支持 STA 直连" };
    }
    if (aKind === "serial" || bKind === "serial") {
      if (aKind !== bKind) {
        return { ok: false, reason: "Serial 串口不能直接与非 Serial 以太网/无线接口互联" };
      }
      if (wiredCables.includes(cable)) {
        return { ok: false, reason: "Serial 接口互联必须使用 Serial 或 Auto 线缆" };
      }
      return { ok: true, reason: "" };
    }
    if (aKind === "wireless" || bKind === "wireless") {
      if (wiredCables.includes(cable)) {
        return { ok: false, reason: "无线接口（WLAN/Radio）不能接入 Copper/Fiber/Ethernet 有线线缆" };
      }
      if (aKind !== bKind) {
        return { ok: false, reason: "无线接口不能直接与有线以太网接口互联" };
      }
      const hasInfraNode = ["ap", "ac"].includes(a?.type) || ["ap", "ac"].includes(b?.type);
      return hasInfraNode
        ? { ok: true, reason: "" }
        : { ok: false, reason: "无线终端须通过 AP/AC 无线接口接入，不支持 STA 直连" };
    }
    if (aKind === "atm" || bKind === "atm") {
      if (aKind !== bKind) {
        return { ok: false, reason: "ATM 接口不能直接与非 ATM 以太网/串口/无线接口互联" };
      }
      if (["copper", "ethernet", "serial", "wireless"].includes(cable)) {
        return { ok: false, reason: "ATM 接口互联需使用 Fiber 或 Auto 线缆" };
      }
      return { ok: true, reason: "" };
    }
    return { ok: true, reason: "" };
  }

  function linkDiagnostic(link, getNode) {
    const physical = linkEffectiveStatus(link, getNode);
    if (physical !== "up") return { physical: "down", traffic: "down", reason: "链路或设备接口处于 down 状态" };
    const a = getNode(link.a);
    const b = getNode(link.b);
    const cableDiagnostic = linkCableDiagnostic(link, a, b);
    return cableDiagnostic.ok
      ? { physical: "up", traffic: "up", reason: "" }
      : { physical: "up", traffic: "blocked", reason: cableDiagnostic.reason };
  }

  function linkUsableForTraffic(link, getNode) {
    const diagnostic = linkDiagnostic(link, getNode);
    return diagnostic.physical === "up" && diagnostic.traffic === "up";
  }

  function usedPorts(linksAtNode, nodeId) {
    const used = new Set();
    linksAtNode.forEach((link) => {
      const port = link.a === nodeId ? link.aPort : link.bPort;
      if (port) used.add(normalizeInterfaceName(port));
    });
    return used;
  }

  function freePort(node, linksAtNode) {
    const used = usedPorts(linksAtNode, node.id);
    return (node.interfaces || []).find((p) => isPhysicalPort(p) && !used.has(normalizeInterfaceName(p.name)))?.name || "";
  }

  function interfaceToward(node, peerId, linkBetween) {
    const link = linkBetween(node.id, peerId);
    if (!link) return null;
    return findInterface(node, link.a === node.id ? link.aPort : link.bPort);
  }

  /** @returns {{ok:boolean, code?:string, message?:string, link?:object, diagnostic?:object}} */
  function planLink(project, aId, bId, options = {}, editingId = null) {
    const fail = (code, message) => ({ ok: false, code, message });
    const a = nodeById(project.nodes, aId);
    const b = nodeById(project.nodes, bId);
    if (!a || !b || a === b) return fail("INVALID_ENDPOINT", "需要两台不同且仍在拓扑中的设备。");
    const links = project.links.filter(link => link.id !== editingId);
    if (links.some(l => (l.a === aId && l.b === bId) || (l.a === bId && l.b === aId))) {
      return fail("DUPLICATE_LINK", "这两台设备之间已经存在链路，不能重复连接。");
    }
    const link = {
      a: aId, b: bId, status: options.status === "down" ? "down" : "up",
      cable: options.cable || "Auto",
      bandwidth: Math.max(1, finiteNumber(options.bandwidth, 1000)),
      latency: Math.max(0, finiteNumber(options.latency, 1)),
      loss: clamp(finiteNumber(options.loss, 0), 0, 100)
    };
    for (const [node, key] of [[a, "aPort"], [b, "bPort"]]) {
      const adjacent = links.filter(l => l.a === node.id || l.b === node.id);
      const port = options[key] || freePort(node, adjacent);
      if (!port) return fail("NO_FREE_PORT", `端口容量不足：${node.name} 没有空闲物理接口`);
      const iface = findInterface(node, port);
      if (!iface || !isPhysicalPort(iface)) return fail("INVALID_PORT", `${node.name} 的 ${port} 不是可连接的物理接口`);
      if (usedPorts(adjacent, node.id).has(normalizeInterfaceName(port))) {
        return fail("PORT_OCCUPIED", `端口冲突：${node.name} 的 ${port} 已被占用`);
      }
      link[key] = iface.name;
    }
    // 故障实验、Console 管理线允许保留实体连线，业务能否转发由同一诊断规则决定。
    return { ok: true, link, diagnostic: linkCableDiagnostic(link, a, b) };
  }

  function addLink(project, aId, bId, options) {
    const result = planLink(project, aId, bId, options);
    if (!result.ok) throw Object.assign(new Error(result.message), { code: result.code });
    const link = { id: `l${project.counters.link++}`, ...result.link };
    project.links.push(link);
    return link;
  }

  ns.Graph = {
    planLink,
    addLink,
    createTopologyIndex,
    nodeById,
    findInterface,
    ensureInterface,
    linkEffectiveStatus,
    linkCableDiagnostic,
    linkDiagnostic,
    linkUsableForTraffic,
    usedPorts,
    freePort,
    interfaceToward,
    // 注意：旧 findInterfaceByName 有写入副作用，不能指向只读的 findInterface。
    findExistingInterface: findInterface,
    findInterfaceByName: ensureInterface,
    connect: addLink
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
