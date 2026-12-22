(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  const { deviceInfo } = ns.Constants;
  const { finiteNumber, defaultRipState, ensureInterfaceFields, ensureMacVlans, ensureRipStore } = ns.Utils;
  const { ensureAclStore, resetAclCounters } = ns.Engine.Policy;
  const { defaultServerServices, ensureServerServices, releaseDhcpLease } = ns.Services;

  // 目录、导入和模板共用工厂。坐标来自调用者，不访问画布或项目全局变量。
  function createDeviceObject(type, position = null, options = {}, id = "", existingNodes = []) {
    const info = deviceInfo(type, options.model);
    const count = existingNodes.filter((n) => n.type === type).length + 1;
    const node = {
      id,
      type,
      model: info.model,
      name: options.name || `${info.glyph}${count}`,
      x: position?.x ?? 80,
      y: position?.y ?? 80,
      running: Boolean(options.running),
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
    Object.assign(node, options, { id, type, model: options.model || info.model });
    return migrateSavedNode(node);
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

  function uniqueName(nodes, base) {
    const names = new Set(nodes.map(n => n.name));
    let name = base;
    for (let i = 2; names.has(name); i++) name = `${base}${i}`;
    return name;
  }

  // 不能仅依赖新 ID：导入或手填地址也可能刚好等于下一个默认 MAC。
  function allocateMac(nodes, id) {
    const { fakeMac, nodeMac, normalizeMac } = ns.Utils;
    const taken = new Set(nodes.map(nodeMac));
    let mac = fakeMac(id);
    for (let i = 1; taken.has(normalizeMac(mac)); i++) mac = fakeMac(`${id}:${i}`);
    return mac;
  }

  function cloneDevice(source, id, nodes, stage, resetPorts) {
    const { cloneData, clamp } = ns.Utils;
    const node = cloneData(source);
    // 配置模块在设备工厂之后加载，仅在复制带原文的设备时取用。所有归一化均在副本上进行。
    const before = node.rawConfig && ns.Config.buildStructuredConfig(node);
    node.id = id;
    node.name = uniqueName(nodes, `${source.name}_copy`);
    node.x = clamp(source.x + (resetPorts ? 120 : 80), 16, stage.width - 110);
    node.y = clamp(source.y + (resetPorts ? 90 : 80), 16, stage.height - 90);
    delete node.enspId;
    delete node.pcHistory;
    delete node.vrpHistory;
    resetAclCounters(node);
    releaseDhcpLease(node);
    node.dhcpLease = null;
    node.mac = node.systemMac = allocateMac(nodes, id);
    if (resetPorts) {
      for (const port of node.interfaces) port.ip = port.mask = port.desc = "";
    }
    if (before) ns.Config.syncEditedConfig(node, before);
    return node;
  }

  ns.Devices = { createDeviceObject, migrateSavedNode, cloneDevice, uniqueName, allocateMac };
})(globalThis);
