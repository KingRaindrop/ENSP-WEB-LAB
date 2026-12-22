(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Graph || !ns.Engine?.L2 || !ns.Engine?.Policy || !ns.Engine?.Routing || !ns.Engine?.Diagnostics || !ns.Services || !ns.Config || !ns.CLI?.Registry) {
    throw new Error("EnspLab.CLI 依赖 Utils、Graph、Engine、Services、Config 与 CLI.Registry。");
  }
  const commandRegistry = ns.CLI.Registry;

  const {
    cloneData,
    createNodeEditSnapshot,
    formatClock,
    maskToPrefix,
    isValidIpv4,
    isValidMask,
    networkOf,
    isActiveIpInterface,
    isPhysicalPort,
    primaryIp,
    isEndpointNode
  } = ns.Utils;
  const { findInterface } = ns.Graph;
  const {
    readMacVlans,
    parseVlanId,
    switchEgressFrame,
    formatVlanList,
    formatVlanBatch,
    trunkVlanList,
    interfacePvid,
    macTable,
    arpTable
  } = ns.Engine.L2;
  const {
    displayAclText,
    displayTrafficFilterText,
    parseAclCounterTarget,
    resetAclCounters
  } = ns.Engine.Policy;
  const {
    readRipStore,
    staticPreference,
    isRouteDisplayable,
    interfaceLinkOperational,
    computeRipRoutesForNode,
    ospfAreaId,
    ospfRouteLines,
    ospfProcessId,
    displayOspfText
  } = ns.Engine.Routing;
  const {
    TRACERT_MAX_HOPS,
    evaluatePing,
    evaluateTracert,
    applyFlowEffects
  } = ns.Engine.Diagnostics;
  const { findEndpointTargetInfo } = ns.Services;
  const {
    isInterfaceArgument,
    localUserConfig,
    getDhcpPool,
    parsePoolName,
    setPoolNetwork,
    parsePoolField,
    findUserInterface,
    readUserInterfaces,
    setAuthenticationMode,
    getUserInterface,
    parseUserInterface,
    parseAclHeader,
    parseAuthenticationMode,
    natCommandHelp,
    isValidNatGroupId,
    natInactiveReason,
    natAddressGroupConfig,
    natOutboundConfig,
    applyLocalUserCommand,
    applyTutorialCommand,
    applyUndoConfigCommand,
    applySharedCliCommand,
    interfaceConfigLines,
    stpConfigLines,
    ripConfig,
    buildStructuredConfig,
    buildConfig,
    syncEditedConfig
  } = ns.Config;

  // M3.4–M3.6 单一数据源委托：注册表、帮助、缩写与接口别名均来自 EnspLab.CLI.Registry
  const COMMAND_REGISTRY = commandRegistry.COMMANDS;
  const {
    getCommandsForView,
    formatHelpLines,
    expandInterfaceAlias,
    expandCliCommand,
    matchCommand,
    validateEntryArgs
  } = commandRegistry;

  function createSession(options = {}) {
    return {
      projectId: options.projectId || "",
      nodeId: options.nodeId || "",
      terminalId: options.terminalId || "",
      mode: options.mode || "user",
      iface: null,
      vlan: null,
      ospf: null,
      area: null,
      acl: null,
      pool: null,
      userInterface: null,
      rip: null,
      history: Array.isArray(options.history) ? options.history : [],
      index: Number.isFinite(options.index) ? options.index : 0
    };
  }

  function clearSubViews(session, keep = "") {
    if (keep !== "interface") session.iface = null;
    if (keep !== "vlan") session.vlan = null;
    if (keep !== "ospf" && keep !== "ospf-area") session.ospf = null;
    if (keep !== "ospf-area") session.area = null;
    if (keep !== "acl") session.acl = null;
    if (keep !== "ip-pool") session.pool = null;
    if (keep !== "user-interface") session.userInterface = null;
    if (keep !== "rip") session.rip = null;
  }

  function resetSession(session, options = {}) {
    if ("projectId" in options) session.projectId = options.projectId || "";
    if ("nodeId" in options) session.nodeId = options.nodeId;
    session.mode = "user";
    clearSubViews(session);
    return session;
  }

  function snapshotView(session) {
    return {
      mode: session.mode || "user",
      iface: session.iface ?? null,
      vlan: session.vlan ?? null,
      ospf: session.ospf ?? null,
      area: session.area ?? null,
      acl: session.acl ?? null,
      pool: session.pool ?? null,
      userInterface: session.userInterface ?? null,
      rip: session.rip ?? null
    };
  }

  // 终端视图不属于编辑快照。撤销或另一个终端删除对象后，不能靠 get-or-create 的写路径复活它。
  const userInterfaceTables = new WeakMap();

  function hasConfigTarget(node, session) {
    switch (session.mode) {
      case "interface": return Boolean(findInterface(node, session.iface));
      case "acl": return Object.hasOwn(node.acls || {}, session.acl);
      case "vlan": return node.vlans?.some(id => String(id) === String(session.vlan));
      case "ip-pool": return node.dhcpPools?.some(pool => pool.name === session.pool);
      case "user-interface": {
        // 原表内拆分后可以沿用已选范围。整表被重读或撤销替换时，仅重新绑定完全等价的目标。
        if (userInterfaceTables.get(session) !== node.userInterfaces) {
          if (!findUserInterface(node, session.userInterface)) return false;
          userInterfaceTables.set(session, node.userInterfaces);
        }
        return readUserInterfaces(node, session.userInterface).length > 0;
      }
      case "aaa": return Boolean(node.aaaEnabled);
      case "rip": return Boolean(node.rip?.process) && Number(node.rip.process) === Number(session.rip);
      case "ospf":
      case "ospf-area":
        return Boolean(node.ospf?.process) && String(node.ospf.process) === String(session.ospf)
          && (session.mode === "ospf" || (session.area != null && ospfAreaId(session.area) !== null
            && node.ospf.areas?.some(area => ospfAreaId(area) === ospfAreaId(session.area))));
      default: return true;
    }
  }

  function stepSystemView(session) {
    session.mode = "system";
    clearSubViews(session);
    return session;
  }

  function stepReturn(session) {
    session.mode = "user";
    clearSubViews(session);
    return session;
  }

  function stepQuit(session) {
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
    return session;
  }

  function vrpPrompt(node, session = {}) {
    if (!node) return "<Lab>";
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

  const missingAclMessage = /^ACL\s+\S+\s+not found\.$/i;

  function classifyVrpConsoleLine(line) {
    const text = String(line || "").trim();
    if (!text) return "";
    if (/^(?:Error:|Warning:|Unrecognized\b)/i.test(text) || missingAclMessage.test(text)) {
      return "vrp-msg-warn";
    }
    if (/^(?:Info:|Enter system view\b|No (?:ACL|traffic-filter|matching|OSPF|peer|configuration|DHCP)\b|Routing Tables:\s*empty$|.*(?:is empty|is not configured)\.$)/i.test(text)) {
      return "vrp-msg-notice";
    }
    return "";
  }

  function inferRoutes(node, snapshot) {
    return (node.interfaces || []).filter(iface => snapshot ? interfaceLinkOperational(snapshot, node, iface) : isActiveIpInterface(iface))
      .map(iface => `${networkOf(iface.ip, iface.mask)} Direct ${iface.name}`);
  }

  function displayInterfaceQuery(node, lowerCommand) {
    const query = lowerCommand.match(/^display (?:ip )?(?:int|interface|port)(?: (.+))?$/);
    if (!query || (query[1] && /^vlan(?:\s|$)/i.test(query[1]))) return null;
    return displayInterfaceText(node, query[1]);
  }

  function findDisplayInterface(node, name) {
    return isInterfaceArgument(node, name) ? findInterface(node, expandInterfaceAlias(name.trim())) : undefined;
  }

  function displayInterfaceText(node, name = "") {
    if (!name || /^(br|brief)$/i.test(name)) {
      return (node.interfaces || []).map((i) => `${i.name.padEnd(18)} ${String(i.ip || "unassigned").padEnd(16)} ${i.status}`).join("\n") || "No interfaces.";
    }
    const iface = findDisplayInterface(node, name);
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

  function displayVlanText(node, scope = "") {
    if (scope) {
      const vid = parseVlanId(scope);
      if (!vid && scope !== "brief") return "Error: usage display vlan [brief|<1-4094>].";
      const ports = (node.interfaces || []).filter(port => isPhysicalPort(port) && !/^serial/i.test(port.name));
      const ids = new Set(["1", ...(node.vlans || []).map(parseVlanId).filter(Boolean)]);
      const lines = [];
      for (const id of vid ? [vid] : [...ids].sort((a, b) => Number(a) - Number(b))) {
        const tagged = [], untagged = [];
        for (const port of ports) {
          const frame = switchEgressFrame(port, id);
          if (frame) (frame.tagged ? tagged : untagged).push(port.name);
        }
        if (!ids.has(id) && !tagged.length && !untagged.length) return `Error: VLAN ${id} not found.`;
        lines.push(`${id.padEnd(5)} UT: ${untagged.join(" ") || "-"}  TG: ${tagged.join(" ") || "-"}`);
      }
      return ["VID   UT: Untagged  TG: Tagged", ...lines].join("\n");
    }
    const lines = (node.interfaces || []).map((i) => {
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
      return `${i.name.padEnd(14)} VLAN ${String(i.vlan || "1").padEnd(4)} access`;
    });
    return lines.join("\n") || "No VLAN interfaces.";
  }

  function displayMacVlanText(node) {
    const table = readMacVlans(node);
    if (!table.length) return "MAC-VLAN table is empty.";
    return [
      "MAC Address      VLAN   Priority",
      ...table.map((item) => `${item.mac.padEnd(16)} ${String(item.vlan).padEnd(6)} ${item.priority || "0"}`)
    ].join("\n");
  }

  function displayNatText(node, lowerCommand) {
    const match = lowerCommand.match(/^display nat(?: (?:address-group(?: (all|\d+))?|outbound(?: all| interface (.+))?))?$/);
    if (!match || (match[1] && match[1] !== "all" && !isValidNatGroupId(match[1]))) return `Error: ${natCommandHelp()}`;
    const lines = [];
    if (!lowerCommand.startsWith("display nat outbound")) {
      const id = match[1];
      const groups = natAddressGroupConfig(node).filter((line) => !id || id === "all" || line.startsWith(`nat address-group ${id} `));
      if (!groups.length && id && id !== "all") return `Error: NAT address-group ${id} not found.`;
      lines.push(...groups);
    }
    if (!lowerCommand.startsWith("display nat address-group")) {
      const ifaces = match[2] ? [findDisplayInterface(node, match[2])] : (node.interfaces || []);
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

  function displayRipText(snapshot, node, lowerCommand = "") {
    const query = (lowerCommand || "display rip").match(/^display rip(?: (\d+))?( route)?$/);
    if (!query || (query[1] && (Number(query[1]) < 1 || Number(query[1]) > 65535))) return "Error: usage display rip [process-id] [route].";
    const rip = readRipStore(node);
    if (query[1] && Number(query[1]) !== Number(rip.process || (node.protocols?.RIP ? 1 : 0))) return `Error: RIP process ${query[1]} not found.`;
    if (!node.protocols?.RIP && !rip.process) return "RIP is not enabled on this device.";
    const ripRoutes = computeRipRoutesForNode(snapshot, node.id);
    if (query[2]) {
      if (!ripRoutes.length) return "RIP Routing Table: empty";
      return [
        "Destination/Mask    Cost  NextHop          Interface",
        ...ripRoutes.map((r) => `${(`${r.dest}/${r.prefix}`).padEnd(19)} ${String(r.cost).padEnd(5)} ${r.nextHop.padEnd(16)} ${r.outIface}`)
      ].join("\n");
    }
    return [
      `RIP process : ${rip.process || "1"}`,
      `  RIP version : ${rip.version || "1 (default, accepts v1/v2)"}`,
      `  Auto-summary : ${rip.undoSummary ? "Disabled" : rip.summaryAlways ? "Enabled (always)" : "Enabled"}`,
      `  Networks : ${rip.networks.length ? rip.networks.join(", ") : "none"}`,
      `  Silent interfaces : ${rip.silentInterfaces.length ? rip.silentInterfaces.join(", ") : "none"}`,
      `  Learned RIP routes : ${ripRoutes.length}`
    ].join("\n");
  }

  function displayRoutingTableText(snapshot, node, protocol = "") {
    const lines = [];
    if (!protocol || protocol === "direct") lines.push(...inferRoutes(node, snapshot));
    if (!protocol || protocol === "ospf") lines.push(...ospfRouteLines(snapshot, node));
    if (!protocol || protocol === "static") lines.push(
      ...(node.routes || []).filter(isRouteDisplayable).map((r) => `${networkOf(r.dest, r.mask)} Static Pre ${staticPreference(r)} via ${r.nextHop}`),
    );
    if (!protocol || protocol === "rip") lines.push(
      ...computeRipRoutesForNode(snapshot, node.id).map((r) => `${r.dest}/${r.prefix} RIP Pre 100 Cost ${r.cost} via ${r.nextHop} ${r.outIface}`)
    );
    return lines.join("\n") || "Routing Tables: empty";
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
      const network = isValidIpv4(pool.network) && isValidMask(pool.mask) && pool.mask ? networkOf(pool.network, pool.mask) : (pool.network || "unconfigured");
      lines.push(`Pool ${pool.name} : network ${network} gateway ${pool.gateway || "none"} dns ${pool.dns || "none"}`);
    });
    if (!pools.length) lines.push("No DHCP pool configured.");
    if (node.dhcpLease) lines.push(`DHCP lease : ${node.dhcpLease.ip} from pool ${node.dhcpLease.pool}`);
    else if (isEndpointNode(node)) lines.push("DHCP client : no lease");
    return lines.join("\n");
  }

  function displayThisText(node, session = {}) {
    if (session.mode === "interface" && session.iface) {
      const iface = findInterface(node, session.iface);
      return iface ? interfaceConfigLines(iface, node).join("\n") : `Error: interface ${session.iface} not found.`;
    }
    if (session.mode === "vlan" && session.vlan) {
      const bindings = readMacVlans(node).filter((item) => String(item.vlan) === String(session.vlan));
      return [
        `vlan ${session.vlan}`,
        ...bindings.map((item) => ` mac-vlan mac-address ${item.mac}${item.priority ? ` priority ${item.priority}` : ""}`)
      ].join("\n");
    }
    const ospf = node.ospf || { process: "", routerId: "", areas: [], networks: [] };
    if (session.mode === "ospf") {
      return `ospf ${session.ospf || ospf.process || "1"}${ospf.routerId ? ` router-id ${ospf.routerId}` : ""}`;
    }
    if (session.mode === "ospf-area") {
      const area = session.area ?? "0";
      const areaId = ospfAreaId(area);
      const networks = (ospf.networks || []).filter(item => ospfAreaId(item.area) === areaId);
      return [`area ${area}`, ...networks.map(item => ` network ${item.network} ${item.wildcard}`)].join("\n");
    }
    if (session.mode === "rip") {
      return ripConfig(readRipStore(node)).filter((line) => line !== "#").join("\n") || `rip ${session.rip || "1"}`;
    }
    if (session.mode === "acl") {
      return displayAclText(node, session.acl);
    }
    if (session.mode === "ip-pool") {
      const pool = (node.dhcpPools || []).find((item) => item.name === session.pool) || { name: session.pool || "" };
      return [`ip pool ${pool.name}`, pool.network ? ` network ${pool.network} mask ${pool.mask}` : "", pool.gateway ? ` gateway-list ${pool.gateway}` : "", pool.dns ? ` dns-list ${pool.dns}` : ""].filter(Boolean).join("\n");
    }
    if (session.mode === "aaa") {
      const lines = (node.users || []).flatMap(user => {
        const visible = localUserConfig(user);
        return visible.length ? visible : [` local-user ${user.name}`];
      });
      return ["aaa", ...lines].join("\n");
    }
    if (session.mode === "user-interface") {
      return readUserInterfaces(node, session.userInterface).map(ui =>
        [`user-interface ${ui.name}`, ui.authenticationMode ? ` authentication-mode ${ui.authenticationMode}` : ""].filter(Boolean).join("\n")
      ).join("\n#\n");
    }
    const rip = readRipStore(node);
    return [
      `sysname ${node.name}`,
      node.bpduEnabled ? "bpdu enable" : "",
      ...stpConfigLines(node),
      ...natAddressGroupConfig(node),
      ospf.process ? `ospf ${ospf.process}` : "",
      rip.process ? `rip ${rip.process}` : "",
      node.vlans?.length ? `vlan batch ${formatVlanBatch(node.vlans)}` : ""
    ].filter(Boolean).join("\n") || "No configuration in current view.";
  }

  function vrpDisplayText(snapshot, command, node, session = {}) {
    const lowerCommand = command.toLowerCase();
    const nodes = snapshot?.nodes || [];
    if (lowerCommand === "display topology") {
      return nodes.map((n) => `${n.name.padEnd(8)} ${n.model.padEnd(10)} ${n.running ? "Running" : "Stopped"}`).join("\n") || "Empty topology";
    }
    if (lowerCommand === "display device") {
      return nodes.map((n) => `${n.name} ${n.model} interfaces:${(n.interfaces || []).length}`).join("\n") || "Empty topology";
    }
    if (lowerCommand === "display this") return displayThisText(node, session);
    if (/^display nat\b/.test(lowerCommand)) return displayNatText(node, lowerCommand);
    const interfaces = displayInterfaceQuery(node, lowerCommand);
    if (interfaces !== null) return interfaces;
    if (lowerCommand === "display current-configuration") return buildConfig(node);
    const config = lowerCommand.match(/^display current-configuration (?:int|interface) (.+)$/);
    if (config) {
      const iface = findDisplayInterface(node, config[1]);
      return iface ? interfaceConfigLines(iface, node).join("\n") : `Error: interface ${config[1]} not found.`;
    }
    if (lowerCommand === "display acl" || lowerCommand === "display acl all") return displayAclText(node);
    if (lowerCommand.startsWith("display acl ")) {
      const id = parseAclHeader(command.slice("display ".length));
      return id ? displayAclText(node, id) : "Error: usage display acl [all|[number] <id>].";
    }
    // 未注册的 display 也会到达这里。保留简写，但不能靠任意位置的片段选择另一张表。
    if (lowerCommand === "display traffic-filter applied-record" || lowerCommand === "display traffic-filter") return displayTrafficFilterText(node);
    if (lowerCommand === "display mac-vlan" || lowerCommand === "display mac-vlan mac-address all") return displayMacVlanText(node);
    if (lowerCommand.startsWith("display mac-vlan ")) return "Error: usage display mac-vlan [mac-address all].";
    if (lowerCommand === "display rip" || lowerCommand.startsWith("display rip ")) return displayRipText(snapshot, node, lowerCommand);
    const routes = lowerCommand.match(/^display (?:ip )?routing-table(?: protocol (direct|static|ospf|rip))?$/);
    if (routes) return displayRoutingTableText(snapshot, node, routes[1]);
    const mac = lowerCommand.match(/^display mac-address(?: vlan (\d+))?$/);
    if (mac) {
      const vlan = parseVlanId(mac[1]);
      if (mac[1] && !vlan) return "Error: VLAN ID must be between 1 and 4094.";
      return macTable(snapshot, node, vlan).join("\n") || "MAC address table is empty.";
    }
    if (lowerCommand === "display arp" || lowerCommand === "display arp all") return arpTable(snapshot, node).join("\n") || "ARP table is empty.";
    if (lowerCommand === "display dhcp") return displayDhcpText(node);
    if (lowerCommand === "display vlan" || lowerCommand === "display port vlan") return displayVlanText(node);
    if (lowerCommand.startsWith("display vlan ")) return displayVlanText(node, lowerCommand.slice(13));
    const ospf = lowerCommand.match(/^display ospf(?: ([1-9]\d{0,4}))?(?: (peer(?: brief)?|interface(?: brief)?|routing))?$/);
    if (ospf) {
      if (ospf[1] && (Number(ospf[1]) > 65535 || Number(ospf[1]) !== ospfProcessId(node))) {
        return `Error: OSPF process ${ospf[1]} not found.`;
      }
      return displayOspfText(snapshot, node, ospf[2] ? `display ospf ${ospf[2]}` : "display ospf");
    }
    if (lowerCommand === "display version") return `Huawei Versatile Routing Platform Software\n${node.model} Simulator, eNSP Web Lab Edition\nUptime: ${formatClock(Number(snapshot?.seconds) || 0)}`;
    return "Unrecognized display command.";
  }

  function pcPingLines(packet, dest, target = "") {
    const targetIp = packet.destIp || dest.interfaces.find((iface) => iface.ip)?.ip || dest.name;
    const ttl = packet.replyTtl ?? 128;
    const targetLabel = target && target !== targetIp ? `${target} [${targetIp}]` : targetIp;
    const header = `Pinging ${targetLabel} with 32 bytes of data:`;
    const probes = Array.isArray(packet.probes) ? packet.probes : [];
    if (probes.length) {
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
        header, line, line, line, line, "",
        `Ping statistics for ${targetIp}:`,
        "    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),"
      ];
    }
    const times = [0, 1, 2, 1].map((extra) => packet.delay + extra);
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

  function formatPcPing(packet, dest, target = "") {
    return pcPingLines(packet, dest, target).join("\n");
  }

  function formatVrpPing(packet, dest) {
    const targetIp = packet.destIp || dest.interfaces.find((iface) => iface.ip)?.ip || dest.name;
    const ttl = packet.replyTtl ?? 254;
    const probes = Array.isArray(packet.probes) ? packet.probes.slice(0, 5) : [];
    if (probes.length) {
      const received = probes.filter((probe) => probe.ok).length;
      const times = probes.filter((probe) => probe.ok).map((probe) => probe.time);
      const loss = ((1 - received / probes.length) * 100).toFixed(2);
      return [
        `PING ${targetIp}: 56  data bytes, press CTRL_C to break`,
        ...probes.map((probe, index) => probe.ok
          ? `    Reply from ${targetIp}: bytes=56 Sequence=${index + 1} ttl=${ttl} time=${probe.time} ms`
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
      ...times.map((time, index) => `    Reply from ${targetIp}: bytes=56 Sequence=${index + 1} ttl=${ttl} time=${time} ms`),
      "",
      `--- ${targetIp} ping statistics ---`,
      "    5 packet(s) transmitted",
      "    5 packet(s) received",
      "    0.00% packet loss",
      `    round-trip min/avg/max = ${Math.min(...times)}/${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}/${Math.max(...times)} ms`
    ].join("\n");
  }

  function formatVrpTracert(trace, dest, targetLabel = "") {
    const destIp = trace.destIp || primaryIp(dest) || "0.0.0.0";
    const lines = [
      `traceroute to ${targetLabel || dest?.name || destIp}(${destIp}), max hops: ${TRACERT_MAX_HOPS}, packet length: 40, press CTRL_C to break`
    ];
    (trace.hops || []).forEach((h) => {
      if (h.timeout) {
        lines.push(` ${String(h.hop).padStart(2)}  *  *  *${h.reason ? ` (${h.reason})` : ""}`);
      } else {
        const times = h.probes.map((p) => (p.ok ? `${p.time} ms` : "*")).join("  ");
        lines.push(` ${String(h.hop).padStart(2)} ${h.ip} ${times}`);
      }
    });
    if (trace.result === "Failed" && trace.hops?.length === TRACERT_MAX_HOPS && !trace.hops.at(-1).timeout) {
      lines.push(trace.reason);
    }
    return lines.join("\n");
  }

  function formatPcTracert(trace, dest, targetLabel = "") {
    const destIp = trace.destIp || primaryIp(dest) || "0.0.0.0";
    const header = targetLabel && targetLabel !== destIp
      ? `Tracing route to ${targetLabel} [${destIp}] over a maximum of ${TRACERT_MAX_HOPS} hops:`
      : `Tracing route to ${destIp} over a maximum of ${TRACERT_MAX_HOPS} hops:`;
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

  function makeResult(session, overrides = {}) {
    return {
      ok: true,
      command: "",
      effect: "readonly",
      outputs: [],
      action: null,
      mutated: false,
      runtimeChanged: false,
      stale: false,
      viewChanged: false,
      nextView: snapshotView(session),
      error: null,
      warning: null,
      ...overrides
    };
  }

  // M3.7 显式命令处理器表：与 EnspLab.CLI.Registry.COMMANDS 的 handler 字段一一对应
  const HANDLERS = {
    help({ source, session, command }) {
      const outputs = formatHelpLines(source, session.mode).map((text) => ({ text, level: "info" }));
      return makeResult(session, { ok: true, command, effect: "readonly", outputs });
    },
    clear({ session, command }) {
      return makeResult(session, { ok: true, command, effect: "readonly", action: "clear" });
    },
    save({ session, command }) {
      return makeResult(session, { ok: true, command, effect: "runtime", action: "save" });
    },
    systemView({ session, command }) {
      const changed = session.mode !== "system";
      stepSystemView(session);
      return makeResult(session, {
        ok: true,
        command,
        effect: "session",
        viewChanged: changed,
        nextView: snapshotView(session),
        outputs: [{ text: "Enter system view, return user view with Ctrl+Z.", level: "info" }]
      });
    },
    quit({ session, command }) {
      const previous = session.mode;
      stepQuit(session);
      return makeResult(session, { ok: true, command, effect: "session", viewChanged: previous !== session.mode, nextView: snapshotView(session) });
    },
    returnUser({ session, command }) {
      const changed = session.mode !== "user";
      stepReturn(session);
      return makeResult(session, { ok: true, command, effect: "session", viewChanged: changed, nextView: snapshotView(session) });
    },
    display({ snapshot, node, session, command }) {
      const text = vrpDisplayText(snapshot, command, node, session);
      const unrecognized = text === "Unrecognized display command.";
      const isError = text.startsWith("Error:") || missingAclMessage.test(text);
      return makeResult(session, {
        ok: !unrecognized && !isError,
        command,
        effect: "readonly",
        error: isError ? text : null,
        warning: unrecognized ? text : null,
        outputs: [{ text, level: isError ? "bad" : (unrecognized ? "warn" : "info") }]
      });
    },
    resetAclCounter({ node, session, command }) {
      const target = parseAclCounterTarget(command);
      if (target && (parseAclHeader(`acl ${target}`) !== target || !Object.hasOwn(node.acls || {}, target))) {
        const error = "Error: invalid or missing ACL. Usage: reset acl counter [number].";
        return makeResult(session, { ok: false, command, effect: "readonly", error, outputs: [{ text: error, level: "bad" }] });
      }
      const runtimeChanged = resetAclCounters(node, target);
      return makeResult(session, {
        ok: true,
        command,
        effect: runtimeChanged ? "runtime" : "readonly",
        runtimeChanged,
        outputs: [{ text: "Info: ACL counter reset.", level: "ok" }]
      });
    },
    ping({ context, snapshot, getNode, node, session, command }) {
      const parts = command.trim().split(/\s+/);
      const target = parts[1] || "";
      if (parts.length !== 2 || !target) {
        const error = "Error: usage ping <name|ip>.";
        return makeResult(session, { ok: false, command, effect: "runtime", error, outputs: [{ text: error, level: "bad" }] });
      }
      const targetInfo = findEndpointTargetInfo(snapshot, target, node);
      const dest = targetInfo?.node;
      if (!dest) {
        const error = `Error: ${target} not found.`;
        return makeResult(session, { ok: false, command, effect: "runtime", error, outputs: [{ text: error, level: "bad" }] });
      }
      let packet;
      if (typeof context?.runPing === "function") {
        packet = context.runPing(node.id, dest.id, { destIp: targetInfo.ip });
      } else {
        const evaluation = evaluatePing(snapshot, node.id, dest.id, { destIp: targetInfo.ip });
        applyFlowEffects(snapshot, evaluation.status);
        packet = {
          sourceIp: evaluation.flow.sourceIp || primaryIp(node),
          destIp: evaluation.flow.destIp || primaryIp(dest),
          replyTtl: evaluation.replyTtl,
          path: evaluation.path.map((id) => getNode(id)?.name).join(" -> "),
          result: evaluation.result,
          reason: evaluation.reason,
          delay: evaluation.delay,
          probes: evaluation.probes
        };
      }
      const text = isEndpointNode(node) ? formatPcPing(packet, dest, target) : formatVrpPing(packet, dest);
      return makeResult(session, {
        ok: packet.result === "Success",
        command,
        effect: "runtime",
        runtimeChanged: typeof context?.runPing !== "function",
        outputs: [{ text, level: packet.result === "Success" ? "ok" : "bad" }]
      });
    },
    tracert({ context, snapshot, getNode, node, session, command }) {
      const parts = command.trim().split(/\s+/);
      const target = parts[1] || "";
      if (parts.length !== 2 || !target) {
        const error = "Error: usage tracert <name|ip>.";
        return makeResult(session, { ok: false, command, effect: "runtime", error, outputs: [{ text: error, level: "bad" }] });
      }
      const targetInfo = findEndpointTargetInfo(snapshot, target, node, { allowUnassigned: true });
      const dest = targetInfo?.node;
      if (!targetInfo) {
        const error = `Error: ${target} not found.`;
        return makeResult(session, { ok: false, command, effect: "runtime", error, outputs: [{ text: error, level: "bad" }] });
      }
      let trace;
      if (typeof context?.runTracert === "function") {
        trace = context.runTracert(node.id, dest?.id, { destIp: targetInfo.ip });
      } else {
        const evaluation = evaluateTracert(snapshot, node.id, dest?.id, { destIp: targetInfo.ip });
        applyFlowEffects(snapshot, evaluation.status);
        trace = {
          sourceIp: evaluation.normalizedFlow.sourceIp,
          destIp: evaluation.normalizedFlow.destIp,
          path: evaluation.path.map((id) => getNode(id)?.name).join(" -> "),
          result: evaluation.result,
          reason: evaluation.reason,
          delay: evaluation.delay,
          hops: evaluation.hops
        };
      }
      const text = isEndpointNode(node) ? formatPcTracert(trace, dest, target) : formatVrpTracert(trace, dest, target);
      return makeResult(session, {
        ok: trace.result === "Success",
        command,
        effect: "runtime",
        runtimeChanged: typeof context?.runTracert !== "function",
        outputs: [{ text, level: trace.result === "Success" ? "ok" : "bad" }]
      });
    },
    shared({ node, session, command, lowerCommand }) {
      const result = applySharedCliCommand(node, session, command, lowerCommand);
      if (!result.handled) return { handled: false };
      return result;
    },
    undoConfig({ node, session, command, lowerCommand }) {
      return { handled: Boolean(applyUndoConfigCommand(node, session, command, lowerCommand)) };
    },
    sysname({ node, command }) {
      const parts = command.trim().split(/\s+/);
      const name = parts[1] || "";
      if (parts.length !== 2 || !name) return { handled: true, error: "Error: usage sysname <device-name>." };
      node.name = name;
      return { handled: true };
    },
    shutdown({ node, session }) {
      if (session.mode !== "interface") return { handled: false };
      const iface = findInterface(node, session.iface);
      if (!iface) return { handled: true, error: `Error: interface ${session.iface} not found.` };
      iface.status = "down";
      return { handled: true };
    },
    undoShutdown({ node, session }) {
      if (session.mode !== "interface") return { handled: false };
      const iface = findInterface(node, session.iface);
      if (!iface) return { handled: true, error: `Error: interface ${session.iface} not found.` };
      iface.status = "up";
      return { handled: true };
    },
    arpBroadcastEnable({ node, session }) {
      if (session.mode !== "interface") return { handled: false };
      const iface = findInterface(node, session.iface);
      if (!iface) return { handled: true, error: `Error: interface ${session.iface} not found.` };
      iface.arpBroadcast = true;
      return { handled: true };
    },
    dhcpSelectGlobal({ node, session }) {
      if (session.mode !== "interface") return { handled: false };
      const iface = findInterface(node, session.iface);
      if (!iface) return { handled: true, error: `Error: interface ${session.iface} not found.` };
      iface.dhcpSelect = "global";
      node.dhcpEnabled = true;
      return { handled: true };
    },
    dhcpEnable({ node }) {
      node.dhcpEnabled = true;
      return { handled: true };
    },
    ipPool({ node, session, command }) {
      const poolName = parsePoolName(command);
      if (!poolName) return { handled: true, error: "Error: usage ip pool <pool-name>." };
      session.pool = poolName;
      getDhcpPool(node, session.pool);
      session.mode = "ip-pool";
      return { handled: true };
    },
    poolNetwork({ node, session, command }) {
      if (session.mode !== "ip-pool") return { handled: false };
      if (!setPoolNetwork(getDhcpPool(node, session.pool), command)) {
        return { handled: true, error: "Error: invalid DHCP pool network. Usage: network <ipv4> [mask] <mask|prefix>." };
      }
      return { handled: true };
    },
    poolGateway({ node, session, command }) {
      if (session.mode !== "ip-pool") return { handled: false };
      const field = parsePoolField(command);
      if (!field) {
        return { handled: true, error: "Error: invalid IPv4 address for gateway-list." };
      }
      getDhcpPool(node, session.pool).gateway = field.value;
      return { handled: true };
    },
    poolDns({ node, session, command }) {
      if (session.mode !== "ip-pool") return { handled: false };
      const field = parsePoolField(command);
      if (!field) {
        return { handled: true, error: "Error: invalid IPv4 address for dns-list." };
      }
      getDhcpPool(node, session.pool).dns = field.value;
      return { handled: true };
    },
    aaa({ node, session }) {
      node.aaaEnabled = true;
      session.mode = "aaa";
      return { handled: true };
    },
    localUser({ node, session, command }) {
      if (session.mode !== "aaa") return { handled: false };
      const error = applyLocalUserCommand(node, command);
      return error ? { handled: true, error } : { handled: true };
    },
    userInterface({ node, session, command }) {
      const uiName = parseUserInterface(command);
      if (!uiName) {
        return { handled: true, error: "Error: usage user-interface console 0 | vty <0-20> [end] (start <= end)." };
      }
      session.userInterface = readUserInterfaces(node, uiName).length
        ? findUserInterface(node, uiName)?.name || uiName : getUserInterface(node, uiName).name;
      userInterfaceTables.set(session, node.userInterfaces);
      session.mode = "user-interface";
      return { handled: true };
    },
    authMode({ node, session, command }) {
      if (session.mode !== "user-interface") return { handled: false };
      const mode = parseAuthenticationMode(command);
      if (!mode) {
        return { handled: true, error: "Error: authentication-mode must be aaa, password, or none." };
      }
      setAuthenticationMode(node, session.userInterface, mode);
      return { handled: true };
    },
    bpduEnable({ node }) {
      node.bpduEnabled = true;
      node.protocols.STP = true;
      return { handled: true };
    },
    wlan({ node }) {
      node.protocols.WLAN = true;
      return { handled: true };
    },
    tutorial({ node, session, command, lowerCommand }) {
      return { handled: Boolean(applyTutorialCommand(node, { mode: session.mode, iface: session.iface }, command, lowerCommand)) };
    }
  };

  const IMMEDIATE_HANDLERS = new Set(["help", "clear", "save", "systemView", "quit", "returnUser", "display", "resetAclCounter", "ping", "tracert"]);

  // M3.2 / M3.7 统一无 DOM 命令执行器：基于单一注册表分发，供底部 CLI、弹窗 VRP Console 与无头测试共用
  function executeCommand(context, session, rawCommand) {
    const source = context?.source || "popup";
    const command = expandCliCommand(rawCommand);
    const lowerCommand = command.toLowerCase();
    const getSnapshot = () => (typeof context?.getSnapshot === "function" ? context.getSnapshot() : context?.snapshot || { nodes: [], links: [], running: false, seconds: 0 });
    const snapshot = getSnapshot();
    const getNode = typeof context?.getNode === "function"
      ? context.getNode
      : (id) => (snapshot.nodes || []).find((n) => n.id === id);

    // 1. 过期会话隔离：项目已替换或目标设备已删除时拒绝执行，绝不修改新项目节点
    if (session?.projectId && context?.projectId && session.projectId !== context.projectId) {
      const error = "Error: session expired because the project has changed.";
      return makeResult(session, { ok: false, command, stale: true, error, outputs: [{ text: error, level: "bad" }] });
    }

    let node = null;
    if (session?.nodeId) {
      node = getNode(session.nodeId) || null;
      if (!node && !["help", "?", "clear", "save", "display topology", "display device"].includes(lowerCommand)) {
        const error = "Error: device no longer exists in the current project.";
        return makeResult(session, { ok: false, command, stale: true, error, outputs: [{ text: error, level: "bad" }] });
      }
    } else if (context?.selectedNodeId) {
      node = getNode(context.selectedNodeId) || null;
    } else if (context?.fallbackNode) {
      node = getNode(context.fallbackNode.id) || context.fallbackNode;
    }

    const match = matchCommand(command, session.mode);
    const handlerContext = { context, source, snapshot, getNode, node, session, command, lowerCommand };

    if (match.entry && ["help", "clear", "save"].includes(match.entry.handler)) {
      const argumentError = validateEntryArgs(match.entry, match.rest);
      if (argumentError) return makeResult(session, { ok: false, command, effect: "readonly", error: argumentError, outputs: [{ text: argumentError, level: "bad" }] });
      return HANDLERS[match.entry.handler](handlerContext);
    }

    const globalAllowed = lowerCommand === "display topology" || lowerCommand === "display device";
    if (!node && !globalAllowed) {
      const warning = "请先在拓扑中选择一台设备。";
      return makeResult(session, { ok: false, command, warning, outputs: [{ text: warning, level: "warn" }] });
    }
    const requireRunning = context?.requireRunning !== undefined ? Boolean(context.requireRunning) : source === "bottom";
    if (requireRunning && node && !node.running && !globalAllowed) {
      const warning = `${node.name} 未开机，不能进入 Console。`;
      return makeResult(session, { ok: false, command, warning, outputs: [{ text: warning, level: "warn" }] });
    }

    if (match.entry && IMMEDIATE_HANDLERS.has(match.entry.handler)) {
      const argumentError = validateEntryArgs(match.entry, match.rest);
      if (argumentError) return makeResult(session, { ok: false, command, effect: "readonly", error: argumentError, outputs: [{ text: argumentError, level: "bad" }] });
      return HANDLERS[match.entry.handler](handlerContext);
    }
    if (lowerCommand === "display" || lowerCommand.startsWith("display ")) {
      return HANDLERS.display(handlerContext);
    }

    if (session.mode === "user") {
      const error = "Error: Please enter system-view first.";
      return makeResult(session, { ok: false, command, error, outputs: [{ text: error, level: "bad" }] });
    }

    const beforeView = JSON.stringify(snapshotView(session));
    if (!hasConfigTarget(node, session)) {
      const error = `Error: ${session.mode} target no longer exists. Re-enter the configuration view.`;
      stepSystemView(session);
      // 已明确指定其他目标的系统命令不需要旧对象；仍以进入本次分派时的合法视图为准。
      if (match.illegalView || !match.entry?.id.startsWith("system.")) {
        return makeResult(session, { ok: false, command, error, stale: true, viewChanged: true, outputs: [{ text: error, level: "bad" }] });
      }
    }

    // 配置类命令（system / interface / vlan / ospf / rip / acl / ip-pool / aaa / user-interface）
    // 生成配置会归一化旧存档中缺失的 ACL/RIP 等字段；失败命令的基线和错误提示不能改写真实设备。
    const beforeNodeState = JSON.stringify(createNodeEditSnapshot(node));
    const beforeConfig = node.rawConfig && buildStructuredConfig(cloneData(node));
    const outputs = [];
    let warning = null;
    let outcome = { handled: false };

    if (match.entry && !match.illegalView && typeof HANDLERS[match.entry.handler] === "function") {
      const argumentError = validateEntryArgs(match.entry, match.rest);
      if (argumentError) {
        outcome = { handled: true, error: argumentError };
      } else {
        outcome = HANDLERS[match.entry.handler](handlerContext);
      }
    } else if (match.entry && match.illegalView) {
      const sharedResult = applySharedCliCommand(cloneData(node), { ...session }, command, lowerCommand);
      const error = sharedResult.handled && sharedResult.error
        ? sharedResult.error
        : `Error: command '${match.entry.command}' is not allowed in ${session.mode} view.`;
      return makeResult(session, { ok: false, command, effect: "readonly", error, outputs: [{ text: error, level: "bad" }] });
    } else {
      outcome = applySharedCliCommand(node, session, command, lowerCommand);
      if (!outcome.handled && applyUndoConfigCommand(node, session, command, lowerCommand)) outcome = { handled: true };
      if (!outcome.handled && applyTutorialCommand(node, { mode: session.mode, iface: session.iface }, command, lowerCommand)) outcome = { handled: true };
    }

    if (!outcome.handled) {
      const choices = getCommandsForView(session.mode).filter(entry => entry.command.startsWith(lowerCommand + " "));
      const error = choices.length
        ? "Error: incomplete command. Usage: " + choices.map(entry => entry.syntax).join(" | ")
        : "Error: incomplete or unknown command.";
      return makeResult(session, { ok: false, command, effect: "readonly", error, outputs: [{ text: error, level: "bad" }] });
    }
    if (outcome.error) {
      return makeResult(session, {
        ok: false,
        command,
        effect: "readonly",
        viewChanged: JSON.stringify(snapshotView(session)) !== beforeView,
        nextView: snapshotView(session),
        error: outcome.error,
        outputs: [{ text: outcome.error, level: "bad" }]
      });
    }
    if (outcome.warning) {
      warning = outcome.warning;
      outputs.push({ text: outcome.warning, level: "warn" });
    }

    // 直接从一个子视图进入另一个时也要释放原目标，保留区域视图所属的进程。
    clearSubViews(session, session.mode);
    syncEditedConfig(node, beforeConfig);
    const actuallyMutated = JSON.stringify(createNodeEditSnapshot(node)) !== beforeNodeState;
    outputs.push({ text: "Info: command executed successfully.", level: "ok" });
    return makeResult(session, {
      ok: true,
      command,
      mutated: actuallyMutated,
      effect: actuallyMutated ? "project" : "session",
      viewChanged: JSON.stringify(snapshotView(session)) !== beforeView,
      nextView: snapshotView(session),
      warning,
      outputs
    });
  }

  // 只在外部直接调用旧 HANDLERS 时翻译字段；执行器内部传递规范上下文。
  const publicHandlers = Object.fromEntries(Object.entries(HANDLERS).map(([name, handle]) => [name,
    (input) => {
      const args = { command: input.cmd, snapshot: input.snap, lowerCommand: input.lower, ...input };
      // 早期调用方只传展开后的 lower，或另传未展开的 cmd。优先沿用原分派语义，
      // 在两者一致时从原命令保留 ACL 等具名参数的大小写。
      if (name === "display" || name === "resetAclCounter") {
        const expanded = expandCliCommand(args.command);
        args.command = args.lowerCommand && expanded.toLowerCase() !== args.lowerCommand.toLowerCase()
          ? args.lowerCommand : expanded;
      }
      return handle(args);
    }
  ]));

  ns.CLI = Object.assign(ns.CLI || {}, {
    COMMAND_REGISTRY,
    HANDLERS: publicHandlers,
    getCommandsForView,
    formatHelpLines,
    matchCommand,
    createSession,
    resetSession,
    snapshotView,
    stepSystemView,
    stepReturn,
    stepQuit,
    vrpPrompt,
    classifyVrpConsoleLine,
    expandInterfaceAlias,
    expandCliCommand,
    inferRoutes,
    displayInterfaceQuery,
    displayInterfaceText,
    displayVlanText,
    displayMacVlanText,
    displayNatText,
    displayRipText,
    displayRoutingTableText,
    displayDhcpText,
    displayThisText,
    vrpDisplayText,
    pcPingLines,
    formatPcPing,
    formatVrpPing,
    formatVrpTracert,
    formatPcTracert,
    executeCommand,
    execute: executeCommand
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
