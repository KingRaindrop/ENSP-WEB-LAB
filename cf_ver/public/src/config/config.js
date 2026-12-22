(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Graph || !ns.Engine?.L2 || !ns.Engine?.Policy || !ns.Engine?.Routing || !ns.Services) {
    throw new Error("EnspLab.Config 依赖 Utils、Graph、Engine(L2/Policy/Routing) 与 Services。");
  }

  const {
    isValidIpv4,
    isValidMask,
    isValidUnicastIpv4,
    isValidInterfaceAddress,
    ipToNumber,
    networkAddressOf,
    classfulInfo,
    normalizeMac,
    formatVrpMac,
    normalizeInterfaceName,
    isPhysicalPort,
    defaultRipState,
    ensureRipStore,
    ensureMacVlans,
    ensureInterfaceFields,
    isEndpointNode,
    isRoutingNode
  } = ns.Utils;
  const { findInterface, ensureInterface } = ns.Graph;
  const {
    readMacVlans,
    parseVlanId,
    parseVlanList,
    formatVlanList,
    formatVlanBatch,
    mergeUniqueVlans,
    removeVlans,
    listAllowsVlan,
    trunkVlanList,
    setTrunkVlanList,
    interfacePvid
  } = ns.Engine.L2;
  const {
    MAX_ACL_RULE_ID,
    parseAclRule,
    formatAclRule,
    sameAclRule,
    readAclStore,
    ensureAclStore,
    getAcl
  } = ns.Engine.Policy;
  const {
    readRipStore,
    staticPreference,
    routeMaskKey,
    parseStaticRouteCommand,
    isRouteDisplayable,
    staticRouteConfigLine,
    ospfAreaId
  } = ns.Engine.Routing;
  const { ensureServerServices, readServerServices, parseDnsRecords, isValidServicePort } = ns.Services;

  function expandInterfaceAlias(name) {
    return String(name || "")
      .replace(/^g(?=\d)/i, "GE")
      .replace(/^ge(?=\d)/i, "GE")
      .replace(/^gi(?=\d)/i, "GigabitEthernet")
      .replace(/^gig(?=\d)/i, "GigabitEthernet")
      .replace(/^e(?=\d)/i, "Ethernet")
      .replace(/^eth(?=\d)/i, "Ethernet");
  }

  function isInterfaceArgument(node, name) {
    // 接口类型和编号间可以分词，但不能把尾参拼到端口号或子接口号上。
    return !/\s/.test(name) || /^[a-z-]+\s+\d\S*$/i.test(name) ||
      node?.interfaces?.some(iface => iface.name.toLowerCase() === name.toLowerCase());
  }

  // 只有配置视图可以按需创建逻辑口；物理口须已由设备、连线或导入工程提供。
  function cliInterface(node, name) {
    if (!isInterfaceArgument(node, name)) return null;
    const existing = findInterface(node, name);
    if (existing) return existing;
    if (isEndpointNode(node) || ["hub", "cloud"].includes(node.type)) return null;
    const logical = name.match(/^(Vlanif|LoopBack|Eth-Trunk|NULL)\s*(0|[1-9]\d{0,3})$/i);
    if (logical) {
      const [prefix, min, max] = {
        vlanif: ["Vlanif", 1, 4094], loopback: ["LoopBack", 0, 1023],
        "eth-trunk": ["Eth-Trunk", 0, 1023], null: ["NULL", 0, 0]
      }[logical[1].toLowerCase()];
      const id = Number(logical[2]);
      return id >= min && id <= max ? ensureInterface(node, `${prefix}${id}`) : null;
    }
    const sub = name.match(/^([^.]+)\.([1-9]\d{0,3})$/);
    if (!sub || Number(sub[2]) > 4096) return null;
    const parent = findInterface(node, sub[1]);
    if (!parent || (!isPhysicalPort(parent) && !/^eth-trunk/i.test(parent.name))) return null;
    return ensureInterface(node, `${parent.name}.${sub[2]}`);
  }

  function parsePoolName(command) {
    return command.trim().match(/^ip\s+pool\s+(\S+)$/i)?.[1] || "";
  }

  function getDhcpPool(node, name) {
    node.dhcpPools = node.dhcpPools || [];
    let pool = node.dhcpPools.find((item) => item.name === name);
    if (!pool) {
      pool = { name, network: "", mask: "", gateway: "", dns: "" };
      node.dhcpPools.push(pool);
    }
    return pool;
  }

  function sameConfiguredMask(current, incoming) {
    // 缺省掩码不是已配置的 /24；只比较两份显式、合法的掩码。
    if (!current || !incoming) return false;
    const prefix = routeMaskKey(current);
    return prefix !== "" && prefix === routeMaskKey(incoming);
  }

  // 导入和原文回填只认终端支持的完整字段，扩展语法原样留在设备配置中。
  function parsePoolField(line) {
    const [keyword, value, third, fourth, ...rest] = line.trim().split(/\s+/);
    const key = keyword.toLowerCase();
    if (key === "network") {
      const mask = /^mask$/i.test(third) ? fourth : (fourth ? "" : third);
      return !rest.length && isValidIpv4(value) && mask && isValidMask(mask) ? { key, value, mask } : null;
    }
    if (key !== "gateway-list" && key !== "dns-list") return null;
    return !third && isValidUnicastIpv4(value) ? { key, value } : null;
  }

  function setPoolNetwork(pool, line) {
    const field = parsePoolField(line);
    if (field?.key !== "network") return false;
    if (pool.network !== field.value || !sameConfiguredMask(pool.mask, field.mask)) {
      pool.network = field.value;
      pool.mask = field.mask;
    }
    return true;
  }

  function getLocalUser(node, name) {
    node.users = node.users || [];
    let user = node.users.find((item) => item.name === name);
    if (!user) {
      user = { name, passwordType: "", password: "", serviceType: "", privilege: "" };
      node.users.push(user);
    }
    return user;
  }

  function getUserInterface(node, name) {
    node.userInterfaces = node.userInterfaces || [];
    // 旧 v2 可能为同一范围保留多个拼写。按配置输出顺序更新最后一项，避免重读时被旧值覆盖。
    let ui = findUserInterface(node, name);
    if (!ui) {
      ui = { name, authenticationMode: "" };
      node.userInterfaces.push(ui);
    }
    return ui;
  }

  // 只规范比较键，保留已有 v2 记录、会话提示符和段头的原始拼写。
  function userInterfaceKey(name) {
    return name.trim().toLowerCase().replace(/\s+/g, " ")
      .replace(/ 0+(?=\d)/g, " ").replace(/^vty (\d+) \1$/, "vty $1");
  }

  function findUserInterface(node, name) {
    const key = userInterfaceKey(name || "");
    return node.userInterfaces?.findLast((item) => userInterfaceKey(item.name) === key);
  }

  function vtyBounds(name) {
    const match = userInterfaceKey(name).match(/^vty (\d+)(?: (\d+))?$/);
    if (!match) return null;
    const lo = Number(match[1]), hi = Number(match[2] ?? match[1]);
    return lo <= hi && hi <= 20 ? [lo, hi] : null;
  }

  function vtyName(lo, hi) {
    return lo === hi ? `vty ${lo}` : `vty ${lo} ${hi}`;
  }

  // 范围是一次配置的目标。逐线读取最后一条有效认证设置，再合并相邻同值区间。
  function readUserInterfaces(node, name) {
    const exact = findUserInterface(node, name);
    const range = vtyBounds(name || "");
    if (!range) return exact ? [exact] : [];
    const [lo, hi] = range, lines = [];
    for (const ui of node.userInterfaces || []) {
      const bounds = vtyBounds(ui.name);
      if (!bounds) continue;
      for (let i = Math.max(bounds[0], lo); i <= Math.min(bounds[1], hi); i++) {
        lines[i] = ui.authenticationMode || lines[i] || "";
      }
    }
    const groups = [];
    for (let i = lo; i <= hi; i++) {
      if (lines[i] === undefined) return [];
      const start = i;
      while (i < hi && lines[i + 1] === lines[start]) i++;
      groups.push({ name: vtyName(start, i), authenticationMode: lines[start] });
    }
    if (groups.length === 1) groups[0].name = exact?.name || name;
    return groups;
  }

  function setAuthenticationMode(node, name, mode) {
    const current = readUserInterfaces(node, name);
    if (current.length && current.every(ui => ui.authenticationMode?.toLowerCase() === mode)) return;
    const range = vtyBounds(name);
    if (range) {
      // 只在实际改动时拆开相交的范围。相同范围的旧 v2 别名仍只更新最后一条。
      const [lo, hi] = range;
      for (let i = node.userInterfaces.length - 1; i >= 0; i--) {
        const ui = node.userInterfaces[i], bounds = vtyBounds(ui.name);
        if (!bounds || bounds[1] < lo || bounds[0] > hi || (bounds[0] === lo && bounds[1] === hi)) continue;
        const keep = [];
        if (bounds[0] < lo) keep.push({ ...ui, name: vtyName(bounds[0], lo - 1) });
        if (bounds[1] > hi) keep.push({ ...ui, name: vtyName(hi + 1, bounds[1]) });
        node.userInterfaces.splice(i, 1, ...keep);
      }
    }
    getUserInterface(node, name).authenticationMode = mode;
  }

  // 两个终端和文本导入都先校验整行，再创建用户接口或写入认证模式。
  function parseUserInterface(command) {
    const name = command.trim().replace(/\s+/g, " ").match(/^user-interface (.+)$/i)?.[1];
    if (!name) return null;
    if (/^(?:console|aux) 0+$/i.test(name)) return name;
    return vtyBounds(name) ? name : null;
  }

  function parseAuthenticationMode(command) {
    return command.trim().toLowerCase().match(/^authentication-mode\s+(aaa|password|none)$/)?.[1] || null;
  }

  function parseOspfBinding(lowerCommand) {
    const match = lowerCommand.match(/^ospf enable ([1-9]\d{0,4}) area (\S+)$/);
    if (!match || Number(match[1]) > 65535 || ospfAreaId(match[2]) === null) return null;
    return { process: match[1], area: match[2] };
  }

  function parseOspfCost(lowerCommand) {
    const cost = Number(lowerCommand.match(/^ospf cost (\d+)$/)?.[1]);
    return cost >= 1 && cost <= 65535 ? cost : null;
  }

  function setOspfCost(iface, lowerCommand) {
    const cost = parseOspfCost(lowerCommand);
    if (!iface || cost === null) return false;
    iface.ospfCost = cost;
    return true;
  }

  function natCommandHelp() {
    return "nat address-group <0-255> <start-ip> <end-ip> | undo nat address-group <id> | interface: [undo] nat outbound <2000-3999> [address-group <id>] | display nat [address-group [id] | outbound [interface <name>]]";
  }

  function isValidNatGroupId(id) {
    return typeof id === "string" && /^(0|[1-9]\d{0,2})$/.test(id) && Number(id) <= 255;
  }

  function isValidNatIp(ip) {
    if (typeof ip !== "string" || !isValidIpv4(ip) || /(?:^|\.)0\d/.test(ip)) return false;
    const first = Number(ip.split(".")[0]);
    return first > 0 && first < 224 && first !== 127;
  }

  function isValidNatGroup(group) {
    if (!isValidNatGroupId(group?.id) || !isValidNatIp(group.start) || !isValidNatIp(group.end)) return false;
    const start = ipToNumber(group.start), end = ipToNumber(group.end);
    return start <= end && !(start < 0x7f000000 && end >= 0x80000000);
  }

  // v2 的编号也可能是数字。比较时统一表示，保留原字段类型，并区分地址池 0 和 Easy IP。
  function natIdentifier(value) {
    return String(value ?? "");
  }

  function natGroupOverlaps(group, groups) {
    return groups.some((item) => natIdentifier(item.id) !== natIdentifier(group.id)
      && ipToNumber(item.start) <= ipToNumber(group.end) && ipToNumber(group.start) <= ipToNumber(item.end));
  }

  function isValidNatAcl(acl) {
    return typeof acl === "string" && /^[23]\d{3}$/.test(acl);
  }

  function refreshNatFlag(node) {
    node.protocols.NAT = Boolean(node.natAddressGroups?.length || node.interfaces.some((iface) => iface.natOutbound?.length));
  }

  function natInactiveReason(node, iface, binding) {
    if (!readAclStore(node)[binding.acl]?.rules?.length) return `ACL ${binding.acl} is missing or empty`;
    const group = natIdentifier(binding.group);
    if (group && !node.natAddressGroups?.some((item) => natIdentifier(item.id) === group)) return `address-group ${group} not found`;
    if (!group && !isValidNatIp(iface.ip)) return "Easy IP requires an interface IPv4 address";
    if (iface.status === "down") return "interface is down";
    return "";
  }

  function natAddressGroupConfig(node) {
    return (node.natAddressGroups || []).map(({ id, start, end }) => `nat address-group ${id} ${start} ${end}`);
  }

  function natOutboundConfig(iface) {
    return (iface.natOutbound || []).map(({ acl, group }) => ` nat outbound ${acl}${natIdentifier(group) ? ` address-group ${group}` : ""}`);
  }

  function interfaceVlanConfigLines(p, node = null) {
    const linkType = String(p.linkType || "access").toLowerCase();
    const isSwitch = !node || ["switch", "l3switch"].includes(node.type);
    const isPhysicalEth = isPhysicalPort(p) && !/^serial/i.test(String(p.name || ""));
    const hasExplicitVlanConfig = linkType !== "access"
      || (p.vlan && String(p.vlan) !== "1")
      || Boolean(p.trunkAllow?.length || p.hybridTagged?.length || p.hybridUntagged?.length || p.macVlanEnabled);
    // 路由器/防火墙三层口、串口与逻辑子接口默认不输出交换机二层 port link-type access / port default vlan 1，提升真实 VRP 洁净度
    if ((!isSwitch || !isPhysicalEth) && !hasExplicitVlanConfig) return [];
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
    if (changing) {
      delete iface.trunkAllowEmpty;
      // 离开 Access 后旧缺省 VLAN 不再属于该口。旧 v2 的中继口也可能留有隐藏值。
      if (String(iface.vlan || "1") !== "1") iface.vlan = "";
    }
    iface.linkType = type;
    if (type === "access") {
      iface.pvid = "";
      if (iface.trunkAllow.length) iface.trunkAllow = [];
      if (iface.hybridUntagged.length) iface.hybridUntagged = [];
      if (iface.hybridTagged.length) iface.hybridTagged = [];
      // 允许先配置 mac-vlan enable 再转为 Hybrid，重发当前类型不能撤销这一步。
      if (changing) iface.macVlanEnabled = false;
    } else if (type === "trunk") {
      // 同类型的旧接口可能隐含 PVID 和 Trunk 默认成员。重发不显式补写。
      if (changing && !iface.pvid) iface.pvid = "1";
      if (changing && !iface.trunkAllow.length && !iface.trunkAllowEmpty) iface.trunkAllow = ["1"];
      if (iface.hybridUntagged.length) iface.hybridUntagged = [];
      if (iface.hybridTagged.length) iface.hybridTagged = [];
      if (changing) iface.macVlanEnabled = false;
      node.protocols.VLAN = true;
    } else if (type === "hybrid") {
      if (changing && !iface.pvid) iface.pvid = "1";
      if (changing && !iface.hybridUntagged.length && !iface.hybridTagged.length) iface.hybridUntagged = ["1"];
      if (iface.trunkAllow.length) iface.trunkAllow = [];
      node.protocols.VLAN = true;
    }
    return { handled: true };
  }

  // 成员表来自 v2 时可能未排序或未压缩。用同一套区间运算比较，等价时保留原数组和拼写。
  function updatedMembership(current = [], vlans, undo) {
    const next = undo ? removeVlans(current, vlans) : mergeUniqueVlans(current, vlans);
    if (current === next) return current;
    const previous = mergeUniqueVlans(current);
    return previous.length === next.length && previous.every((value, i) => value === next[i]) ? current : next;
  }

  function removeSwitchVlans(node, view, vlans) {
    const removed = new Set(vlans);
    if (removed.has("1")) return { handled: true, error: "Error: the default VLAN 1 cannot be deleted." };
    for (const port of node.interfaces) {
      const svi = port.ip && normalizeInterfaceName(port.name).match(/^vlanif(\d+)$/)?.[1];
      const used = [interfacePvid(port), port.dot1q, svi].find((id) => id && removed.has(String(id)));
      if (used) return { handled: true, error: `Error: VLAN ${used} is in use on ${port.name}.` };
    }
    const defined = new Set([...(node.vlans || []), ...(node.macVlans || []).map((item) => item.vlan)].map(String));
    const missing = vlans.find((id) => !defined.has(id));
    if (missing) return { handled: true, error: `Error: VLAN ${missing} does not exist.` };
    node.vlans = (node.vlans || []).filter((id) => !removed.has(String(id)));
    node.macVlans = (node.macVlans || []).filter((item) => !removed.has(String(item.vlan)));
    for (const port of node.interfaces) {
      if (removed.has(String(port.vlan))) port.vlan = "1";
      if (port.linkType === "trunk") {
        const current = trunkVlanList(port);
        const next = updatedMembership(current, vlans, true);
        if (next !== current) setTrunkVlanList(port, next);
      }
      if (port.linkType === "hybrid") {
        port.hybridTagged = updatedMembership(port.hybridTagged, vlans, true);
        port.hybridUntagged = updatedMembership(port.hybridUntagged, vlans, true);
      }
    }
    if (view.mode === "vlan" && removed.has(String(view.vlan))) {
      view.mode = "system";
      view.vlan = null;
    }
    return { handled: true };
  }

  function setInterfaceAddress(node, iface, ip, mask) {
    // 手工设址仅接管当前网卡，不能把另一张网卡的动态地址变成静态地址。
    if (node.dhcpLease && findInterface(node, node.dhcpLease.ifaceName) === iface) delete node.dhcpLease;
    else if (iface.ip === ip && sameConfiguredMask(iface.mask, mask)) return;
    Object.assign(iface, { ip, mask });
  }

  function applyInterfaceCliCommand(node, view, command, lowerCommand) {
    if (lowerCommand.startsWith("interface ")) {
      const name = command.slice(10).trim();
      const iface = cliInterface(node, name);
      if (!iface) return { handled: true, error: `Error: interface ${name} not found.` };
      view.iface = iface.name;
      view.mode = "interface";
      return { handled: true };
    }
    if (view.mode === "interface" && lowerCommand.startsWith("ip address ")) {
      const [, , ip, mask, extra] = command.split(/\s+/);
      const iface = findInterface(node, view.iface);
      if (!iface || !mask || extra || !isValidInterfaceAddress(ip, mask)) {
        return { handled: true, error: "Error: invalid IPv4 interface address or subnet mask." };
      }
      setInterfaceAddress(node, iface, ip, mask);
      return { handled: true };
    }
    return { handled: false };
  }

  function parsePortMembership(command) {
    const match = command.match(/^(undo )?port (trunk allow-pass|hybrid(?: (untagged|tagged))?) vlan(?: (.+))?$/);
    if (!match) return null;
    const [, undo, field, kind, text] = match;
    const type = field === "trunk allow-pass" ? "trunk" : "hybrid";
    const vlans = parseVlanList(text, true);
    return { undo, type, kind, vlans, valid: vlans.length > 0 && Boolean(undo || type === "trunk" || kind) };
  }

  // MAC-VLAN 的 VRP 三段格式按组左补零。保留旧工程的完整地址拼法，
  // 先检查分隔符和单播语义，再共享比较键，避免误撤销格式相近的实际绑定。
  function parseMacVlanKey(value) {
    if (!value) return "";
    const groups = /^([a-f\d]{1,4})-([a-f\d]{1,4})-([a-f\d]{1,4})$/i.exec(value);
    if (groups) value = groups.slice(1).map(group => group.padStart(4, "0")).join("");
    else if (!/^(?:[a-f\d]{12}|[a-f\d]{4}([.:])[a-f\d]{4}\1[a-f\d]{4}|[a-f\d]{2}([.:-])(?:[a-f\d]{2}\2){4}[a-f\d]{2})$/i.test(value)) return "";
    const key = normalizeMac(value);
    return key && key !== "000000000000" && !(parseInt(key.slice(0, 2), 16) & 1) ? key : "";
  }

  function applySwitchVlanCliCommand(node, view, command, lowerCommand) {
    lowerCommand = lowerCommand.replace(/\s+/g, " ");
    const invalid = { handled: true, error: "Error: invalid VLAN value or list. VLAN ID must be between 1 and 4094." };
    const declaration = lowerCommand.match(/^(undo )?vlan( batch)?(?: (.+))?$/);
    if (declaration) {
      const [, undo, batch, text] = declaration;
      const vlans = batch ? parseVlanList(text) : [parseVlanId(text)];
      if (!vlans[0] || vlans[0] === "*") return invalid;
      if (undo) return removeSwitchVlans(node, view, vlans);
      node.protocols.VLAN = true;
      node.vlans = node.vlans || [];
      if (batch) {
        const defined = new Set(node.vlans.map(String));
        const added = vlans.filter(id => !defined.has(id));
        if (added.length) node.vlans.push(...added);
      } else {
        if (!node.vlans.some(id => String(id) === vlans[0])) node.vlans.push(vlans[0]);
        view.mode = "vlan";
        view.vlan = vlans[0];
      }
      return { handled: true };
    }
    const iface = view.mode === "interface" && view.iface ? findInterface(node, view.iface) : null;
    if (iface && lowerCommand.startsWith("port link-type ")) {
      return setInterfaceLinkType(node, iface, lowerCommand.slice("port link-type ".length));
    }
    const single = iface && lowerCommand.match(/^(undo )?(port default vlan|port (trunk|hybrid) pvid vlan|dot1q termination vid)(?: (.+))?$/);
    if (single) {
      const [, undo, field, type, text] = single;
      const vid = parseVlanId(text);
      if (undo ? text : !vid) return invalid;
      if (type) {
        if (undo && iface.linkType !== type) return { handled: true, error: `Error: port is not ${type}.` };
        if (!view.importing && iface.linkType === type && !iface.pvid && vid === "1") return { handled: true };
        if (undo && interfacePvid(iface) === "1") return { handled: true };
        if (iface.linkType !== type) setInterfaceLinkType(node, iface, type);
        // 旧 v2 可能用数值保存 VLAN。等值重发不改变字段类型和编辑快照。
        if (undo || String(iface.pvid) !== vid) iface.pvid = undo ? "1" : vid;
        if (!undo) node.protocols.VLAN = true;
      } else if (field === "port default vlan") {
        if (iface.linkType && iface.linkType !== "access") return { handled: true, error: "Error: port default vlan requires an access port." };
        // 默认 VLAN 已是 1。终端重发或撤销不补写，导入时仍接纳显式声明。
        if ((undo || (!view.importing && vid === "1")) && interfacePvid(iface) === "1") return { handled: true };
        if (undo || String(iface.vlan) !== vid) iface.vlan = undo ? "1" : vid;
        if (!undo && vid !== "1") node.protocols.VLAN = true;
      } else if (undo || String(iface.dot1q) !== vid) iface.dot1q = undo ? "" : vid;
      return { handled: true };
    }
    const membership = iface && parsePortMembership(lowerCommand);
    if (membership) {
      const { undo, type, kind, vlans } = membership;
      if (!membership.valid) return invalid;
      if (undo && iface.linkType !== type) return { handled: true, error: `Error: port is not ${type}.` };
      if (iface.linkType !== type) setInterfaceLinkType(node, iface, type);
      if (type === "trunk") {
        const current = trunkVlanList(iface);
        const next = updatedMembership(current, vlans, undo);
        if (next !== current) setTrunkVlanList(iface, next);
      } else if (undo) {
        if (!kind || kind === "untagged") iface.hybridUntagged = updatedMembership(iface.hybridUntagged, vlans, true);
        if (!kind || kind === "tagged") iface.hybridTagged = updatedMembership(iface.hybridTagged, vlans, true);
      } else {
        iface.hybridTagged = updatedMembership(iface.hybridTagged, vlans, kind !== "tagged");
        iface.hybridUntagged = updatedMembership(iface.hybridUntagged, vlans, kind !== "untagged");
      }
      if (!undo) node.protocols.VLAN = true;
      return { handled: true };
    }
    if (iface && lowerCommand === "mac-vlan enable") {
      iface.macVlanEnabled = true;
      node.protocols.VLAN = true;
      return { handled: true };
    }
    if (iface && lowerCommand === "undo mac-vlan enable") {
      iface.macVlanEnabled = false;
      return { handled: true };
    }
    if (view.mode === "vlan" && view.vlan && /^mac-vlan\s+mac-address\s+/.test(lowerCommand)) {
      const match = command.match(/^mac-vlan\s+mac-address\s+(\S+)(?:\s+priority\s+(\d+))?$/i);
      const key = parseMacVlanKey(match?.[1]);
      if (!key) return { handled: true, error: "Error: invalid MAC address (use a nonzero unicast MAC, e.g. 5489-9801-0001)." };
      const mac = formatVrpMac(key);
      const priority = match[2] || "";
      if (priority && (Number(priority) < 0 || Number(priority) > 7)) {
        return { handled: true, error: "Error: MAC-VLAN priority must be between 0 and 7." };
      }
      const existing = node.macVlans?.find(item => normalizeMac(item.mac) === key);
      if (existing && String(existing.vlan) === String(view.vlan) && node.protocols.VLAN
        && configuredDecimal(existing.priority ?? "", priority) === (existing.priority ?? "")) {
        return { handled: true };
      }
      const table = ensureMacVlans(node);
      node.macVlans = table.filter((item) => normalizeMac(item.mac) !== key);
      node.macVlans.push({ mac, vlan: String(view.vlan), priority });
      node.protocols.VLAN = true;
      return { handled: true };
    }
    if (view.mode === "vlan" && view.vlan && /^undo\s+mac-vlan\s+mac-address\s+/.test(lowerCommand)) {
      const arg = command.replace(/^undo\s+mac-vlan\s+mac-address\s+/i, "").trim();
      const all = arg.toLowerCase() === "all";
      const key = parseMacVlanKey(arg);
      if (!all && !key) return { handled: true, error: "Error: invalid MAC address." };
      const matches = item => String(item.vlan) === String(view.vlan) && (all || normalizeMac(item.mac) === key);
      if (node.macVlans?.some(matches)) node.macVlans = node.macVlans.filter(item => !matches(item));
      return { handled: true };
    }
    return { handled: false };
  }

  function isRipHeading(command) {
    const match = command.match(/^rip(?:\s+(\d+))?$/);
    return Boolean(match && (!match[1] || (Number(match[1]) >= 1 && Number(match[1]) <= 65535)));
  }

  // 静默口允许接口类型和编号分写，和 interface 使用同一个分词边界，查找时不创建端口。
  function ripSilentTarget(node, command) {
    const target = command.trim().match(/^(?:undo\s+)?silent-interface\s+(.+)$/i)?.[1];
    if (!target || !isInterfaceArgument(node, target)) return null;
    if (target.toLowerCase() === "all") return "all";
    return node ? findInterface(node, expandInterfaceAlias(target))?.name : target;
  }

  function applyRipCliCommand(node, view, command, lowerCommand) {
    if (/^undo\s+rip(?:\s+\d+)?$/.test(lowerCommand)) {
      const requested = lowerCommand.split(/\s+/)[2];
      if (requested && (Number(requested) < 1 || Number(requested) > 65535 || Number(requested) !== Number(node.rip?.process))) {
        return { handled: true, error: `Error: RIP process ${requested} does not exist.` };
      }
      if (!node.rip?.process && !node.protocols.RIP) return { handled: true };
      node.rip = defaultRipState();
      node.protocols.RIP = false;
      if (view.mode === "rip") {
        view.mode = "system";
        view.rip = null;
      }
      return { handled: true };
    }
    if (view.mode !== "interface" && /^rip(?:\s+\d+)?$/.test(lowerCommand)) {
      const parts = command.split(/\s+/);
      const process = parts[1] || node.rip?.process || "1";
      if (!isRipHeading(lowerCommand)) {
        return { handled: true, error: "Error: RIP process ID must be between 1 and 65535." };
      }
      // 进入和撤销都按数字识别进程。重新进入同一视图时沿用原文及两份运行列表。
      if (Number(node.rip?.process) !== Number(process)) ensureRipStore(node).process = process;
      node.protocols.RIP = true;
      view.mode = "rip";
      view.rip = String(node.rip.process);
      return { handled: true };
    }
    if (view.mode !== "rip") return { handled: false };
    // 进程创建或加载 v2 时已归一化。再进子命令不能替换宣告及静默接口列表。
    const rip = Array.isArray(node.rip?.networks) && Array.isArray(node.rip.silentInterfaces) ? node.rip : ensureRipStore(node);
    if (/^version\s+\S+$/.test(lowerCommand)) {
      const ver = command.split(/\s+/)[1];
      if (ver !== "1" && ver !== "2") return { handled: true, error: "Error: RIP version must be 1 or 2." };
      if (String(rip.version) !== ver) rip.version = ver;
      node.protocols.RIP = true;
      return { handled: true };
    }
    if (lowerCommand === "undo version") {
      rip.version = "";
      return { handled: true };
    }
    if (lowerCommand === "undo summary") {
      rip.undoSummary = true;
      delete rip.summaryAlways;
      return { handled: true };
    }
    if (lowerCommand === "summary" || lowerCommand === "summary always") {
      rip.undoSummary = false;
      if (lowerCommand === "summary always") rip.summaryAlways = true;
      else delete rip.summaryAlways;
      return { handled: true };
    }
    if (/^network\s+/.test(lowerCommand)) {
      const parts = command.split(/\s+/);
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
    if (/^undo\s+network\s+/.test(lowerCommand)) {
      const parts = command.trim().split(/\s+/);
      const target = parts[2] || "";
      if (parts.length !== 3 || classfulInfo(target)?.major !== target) {
        return { handled: true, error: "Error: usage undo network <major-network-address>." };
      }
      if (rip.networks.includes(target)) rip.networks = rip.networks.filter((net) => net !== target);
      return { handled: true };
    }
    if (/^(?:undo\s+)?silent-interface\s+/.test(lowerCommand)) {
      const name = ripSilentTarget(node, command);
      if (!name) {
        const target = command.trim().replace(/^(?:undo\s+)?silent-interface\s+/i, "");
        return { handled: true, error: `Error: interface ${target} not found.` };
      }
      const norm = normalizeInterfaceName(name);
      const matches = (item) => normalizeInterfaceName(item) === norm;
      if (!lowerCommand.startsWith("undo")) {
        if (!rip.silentInterfaces.some(matches)) rip.silentInterfaces.push(name);
      } else if (name === "all") rip.silentInterfaces.length = 0;
      else {
        const remaining = rip.silentInterfaces.filter((item) => !matches(item));
        if (remaining.length !== rip.silentInterfaces.length) rip.silentInterfaces = remaining;
      }
      return { handled: true };
    }
    return { handled: false };
  }

  function applyNatCliCommand(node, view, command, lowerCommand) {
    if (!/^(?:undo )?nat(?: |$)/.test(lowerCommand)) return { handled: false };
    const fail = (message) => ({ handled: true, error: `Error: ${message}` });
    if (!isRoutingNode(node)) return fail("NAT requires a routing device.");
    const undo = lowerCommand.startsWith("undo ");
    const [kind, id, ...args] = lowerCommand.split(" ").slice(undo ? 2 : 1);
    const groups = node.natAddressGroups || [];
    let warning = "";
    if (kind === "address-group") {
      if (view.mode !== "system") return fail("Use nat address-group in system view.");
      if (!isValidNatGroupId(id)) return fail("NAT address-group ID must be 0-255.");
      const index = groups.findIndex((item) => natIdentifier(item.id) === id);
      if (undo) {
        if (args.length) return fail("Usage: undo nat address-group <id>.");
        if (index < 0) return fail(`NAT address-group ${id} not found.`);
        if (node.interfaces.some((iface) => iface.natOutbound?.some((rule) => natIdentifier(rule.group) === id))) {
          return fail(`NAT address-group ${id} is in use. Undo its nat outbound bindings first.`);
        }
        groups.splice(index, 1);
      } else {
        const group = { id, start: args[0], end: args[1] };
        if (args.length !== 2 || !isValidNatGroup(group)) return fail("Expected a unicast IPv4 range: nat address-group <id> <start-ip> <end-ip> (start <= end).");
        if (natGroupOverlaps(group, groups)) return fail("NAT address-group overlaps another pool.");
        if (index < 0) groups.push(group);
        else if (groups[index].start !== group.start || groups[index].end !== group.end) groups[index] = group;
      }
      node.natAddressGroups = groups;
    } else if (kind === "outbound") {
      const iface = view.mode === "interface" && findInterface(node, view.iface);
      if (!iface) return fail("Use nat outbound in interface view.");
      if (!isValidNatAcl(id)) return fail("NAT outbound requires an ACL number from 2000 to 3999.");
      if (args.length && (args.length !== 2 || args[0] !== "address-group" || !isValidNatGroupId(args[1]))) {
        return fail("Usage: [undo] nat outbound <acl> [address-group <0-255>].");
      }
      const group = args[1] || "";
      const bindings = iface.natOutbound || [];
      const index = bindings.findIndex((item) => natIdentifier(item.acl) === id);
      if (undo) {
        if (index < 0 || (group && natIdentifier(bindings[index].group) !== group)) return fail("No matching NAT outbound binding.");
        bindings.splice(index, 1);
      } else {
        if (group && !view.importing && !groups.some((item) => natIdentifier(item.id) === group)) return fail(`NAT address-group ${group} not found.`);
        const binding = { acl: id, group };
        if (index < 0) bindings.push(binding);
        else if (natIdentifier(bindings[index].group) !== group) bindings[index] = binding;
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

  function parseAclHeader(command) {
    const id = command.trim().match(/^acl(?:\s+number)?\s+([A-Za-z0-9_-]+)$/i)?.[1];
    return id && id.toLowerCase() !== "number" ? id : null;
  }

  function applyAclCliCommand(node, view, command, lowerCommand) {
    if (lowerCommand.startsWith("undo acl ")) {
      const id = parseAclHeader(command.replace(/^undo\s+/i, ""));
      if (!id) return { handled: true, error: "Error: usage undo acl [number] <id>." };
      const bound = node.interfaces?.some(port => String(port.trafficFilters?.inbound ?? "") === id
        || String(port.trafficFilters?.outbound ?? "") === id);
      if (!bound && !Object.hasOwn(node.acls || {}, id) && !(id === "3000" && node.aclRules?.length)) return { handled: true };
      delete ensureAclStore(node)[id];
      for (const iface of node.interfaces || []) {
        for (const direction of ["inbound", "outbound"]) {
          if (String(iface.trafficFilters?.[direction] ?? "") === id) delete iface.trafficFilters[direction];
        }
      }
      if (view.mode === "acl" && String(view.acl ?? "") === id) {
        view.mode = "system";
        view.acl = null;
      }
      node.protocols.ACL = Boolean(Object.keys(node.acls).length);
      return { handled: true };
    }
    if (/^acl(\s+number)?\s+/.test(lowerCommand)) {
      const id = parseAclHeader(command);
      if (!id) return { handled: true, error: "Error: usage acl [number] <id>." };
      getAcl(node, id);
      node.protocols.ACL = true;
      view.mode = "acl";
      view.acl = id;
      return { handled: true };
    }
    if (view.mode === "acl" && lowerCommand.startsWith("rule ")) {
      const id = view.acl || "3000";
      const rules = node.acls?.[id]?.rules || [];
      const implicit = !/^rule\s+\d+(?:\s|$)/.test(lowerCommand);
      const next = rules.reduce((max, item) => Math.max(max, item.seq), 0) + 5;
      const rule = parseAclRule(command, Math.min(next, MAX_ACL_RULE_ID));
      if (!rule) return { handled: true, error: "Error: invalid ACL rule." };
      // 未指定编号时先检查等价重发。导入保留每一行原有的隐式序号，避免改变后续 undo rule 的目标。
      if (implicit && !view.importing && rules.some(item => sameAclRule(item, { ...rule, seq: item.seq }))) return { handled: true };
      if (implicit && next > MAX_ACL_RULE_ID) return { handled: true, error: "Error: ACL rule ID exceeds the maximum." };
      const existing = rules.find(item => item.seq === rule.seq);
      if (existing && sameAclRule(existing, rule)) return { handled: true };
      const acl = getAcl(node, id);
      acl.rules = acl.rules.filter((item) => item.seq !== rule.seq);
      acl.rules.push(rule);
      acl.rules.sort((a, b) => a.seq - b.seq);
      node.protocols.ACL = true;
      return { handled: true };
    }
    if (view.mode === "acl" && lowerCommand.startsWith("undo rule")) {
      const match = lowerCommand.trim().match(/^undo\s+rule\s+(\d+)$/);
      if (!match || Number(match[1]) > MAX_ACL_RULE_ID) return { handled: true, error: "Error: usage undo rule <seq>." };
      const seq = Number(match[1]);
      const acl = getAcl(node, view.acl || "3000");
      if (!acl.rules.some(rule => rule.seq === seq)) return { handled: true };
      acl.rules = acl.rules.filter((rule) => rule.seq !== seq);
      return { handled: true };
    }
    if (view.mode === "interface" && lowerCommand.startsWith("traffic-filter ")) {
      const match = command.trim().match(/^traffic-filter\s+(inbound|outbound)\s+acl\s+([A-Za-z0-9_-]+)$/i);
      if (!match || !parseAclHeader(`acl ${match[2]}`)) return { handled: true, error: "Error: usage traffic-filter inbound|outbound acl <number>." };
      const iface = findInterface(node, view.iface);
      if (!iface) return { handled: true, error: `Error: interface ${view.iface} not found.` };
      iface.trafficFilters = iface.trafficFilters || {};
      // 旧 v2 允许数字编号，访问表的键仍按原字符串区分命名 ACL 和前导零。
      const direction = match[1].toLowerCase();
      if (String(iface.trafficFilters[direction] ?? "") !== match[2]) iface.trafficFilters[direction] = match[2];
      getAcl(node, match[2]);
      node.protocols.ACL = true;
      return { handled: true };
    }
    if (view.mode === "interface" && lowerCommand.startsWith("undo traffic-filter ")) {
      const direction = lowerCommand.trim().match(/^undo\s+traffic-filter\s+(inbound|outbound)$/)?.[1];
      if (!direction) return { handled: true, error: "Error: usage undo traffic-filter inbound|outbound." };
      const iface = findInterface(node, view.iface);
      if (iface?.trafficFilters) delete iface.trafficFilters[direction];
      return { handled: true };
    }
    return { handled: false };
  }

  function configuredDecimal(current, incoming) {
    // 空字符串代表未配置，不能与合法的 0 混为一谈。
    return /^\d+$/.test(current) && /^\d+$/.test(incoming)
      && Number.isSafeInteger(Number(incoming)) && Number(current) === Number(incoming) ? current : incoming;
  }

  function parseLocalUserCommand(command) {
    const parts = command.trim().split(/\s+/);
    const field = parts[2]?.toLowerCase();
    if (!parts[1] || !["password", "service-type", "privilege"].includes(field)) {
      return { error: "Error: usage local-user <name> password|service-type|privilege <value>." };
    }
    if (field === "privilege") {
      const level = parts[4];
      if (parts.length !== 5 || parts[3]?.toLowerCase() !== "level" || !/^\d+$/.test(level || "") || Number(level) < 0 || Number(level) > 15) {
        return { error: "Error: privilege level must be an integer between 0 and 15." };
      }
    } else if (field === "password") {
      if (parts.length < 5 || !["cipher", "simple", "irreversible-cipher"].includes(parts[3]?.toLowerCase())) {
        return { error: "Error: usage local-user <name> password cipher|simple <password>." };
      }
    } else if (field === "service-type") {
      const allowedServices = new Set(["telnet", "ssh", "http", "https", "ftp", "terminal", "ppp", "web", "all"]);
      const services = parts.slice(3).map((s) => s.toLowerCase());
      if (!services.length || !services.every((s) => allowedServices.has(s))) {
        return { error: "Error: unsupported service-type. Allowed: telnet, ssh, http, https, ftp, terminal, ppp, web, all." };
      }
    }
    return { parts, field };
  }

  function applyLocalUserCommand(node, command) {
    const { parts, field, error } = parseLocalUserCommand(command);
    if (error) return error;
    const user = getLocalUser(node, parts[1]);
    if (field === "password") {
      const kind = parts[3] || "cipher";
      if (String(user.passwordType).toLowerCase() !== kind.toLowerCase()) user.passwordType = kind;
      user.password = parts.slice(4).join(" ");
    }
    if (field === "service-type") {
      const services = parts.slice(3).join(" ");
      const serviceSet = value => [...new Set(String(value).trim().toLowerCase().split(/\s+/))].sort().join(" ");
      if (serviceSet(user.serviceType) !== serviceSet(services)) user.serviceType = services;
    }
    if (field === "privilege" && parts[3]?.toLowerCase() === "level") {
      user.privilege = configuredDecimal(user.privilege, parts[4] || "");
    }
  }

  function parseVrrpCommand(lowerCommand) {
    const match = lowerCommand.match(/^vrrp vrid (\d+)(?: virtual-ip (\S+))?(?: priority (\d+))?$/);
    if (!match || (!match[2] && !match[3]) || (match[2] && !isValidUnicastIpv4(match[2]))) return null;
    const vridNum = Number(match[1]);
    if (!(vridNum >= 1 && vridNum <= 255)) return null;
    if (match[3] !== undefined) {
      const pri = Number(match[3]);
      if (!(pri >= 1 && pri <= 254)) return null;
    }
    return { vrid: match[1], virtualIp: match[2], priority: match[3] };
  }

  function parseEthTrunk(command) {
    const id = command.match(/^eth-trunk (\d+)$/)?.[1];
    return Number(id) <= 1023 ? id : null;
  }

  function parsePppField(command) {
    // 只折叠关键字。用户、口令和域名保留大小写。其他厂商扩展仍按原行保留。
    const text = String(command).trim().replace(/\s+/g, " ");
    const auth = text.match(/^ppp authentication-mode (chap pap|pap chap|chap|pap|auto|mschap|mschapv2)(?: domain (\S+))?$/i);
    if (auth) return { field: "authentication-mode", value: auth[1].toLowerCase() + (auth[2] ? " domain " + auth[2] : "") };
    const user = text.match(/^ppp chap user (\S+)$/i);
    if (user) return { field: "chap user", value: user[1] };
    const password = text.match(/^ppp (chap|pap local-user \S+) password (?:(cipher|simple) )?(.+)$/i);
    if (password && !/^(cipher|simple)$/i.test(password[3])) {
      const papUser = password[1].split(" ")[2];
      return { field: papUser ? "pap local-user" : "chap password",
        value: [papUser, password[2]?.toLowerCase(), password[3]].join(" ") };
    }
    if (/^ppp (?:authentication-mode|chap user|chap password|pap local-user)(?: |$)|^ppp (?:pap|chap)$/i.test(text)) return null;
    return { field: "", value: String(command).trim().replace(/^ppp\s+/i, "ppp ") };
  }

  function parsePortSecurity(command) {
    const text = String(command || "").trim().replace(/\s+/g, " ");
    const option = text.match(/^port-(?:security|sercurity) (.+)$/i)?.[1];
    if (!option) return null;
    if (/^(?:enable|mac-address sticky)$/i.test(option)) return { field: option.toLowerCase(), value: true };
    const pair = option.match(/^(profile|protect-action|max-mac-num) (\S+)$/i);
    if (!pair) return null;
    const field = pair[1].toLowerCase(), value = pair[2];
    if (field === "profile") return { field, value };
    if (field === "protect-action") {
      return /^(?:restrict|protect|shutdown)$/i.test(value) ? { field, value: value.toLowerCase() } : null;
    }
    return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 1024
      ? { field, value: Number(value) } : null;
  }

  // v2 单行字段仍指向最后一次修改。只有并存配置才需要保存其余行。
  function portSecurityLines(iface) {
    const options = Array.isArray(iface.portSecurityOptions) ? iface.portSecurityOptions : [];
    return iface.portSecurity ? [...options, iface.portSecurity] : options;
  }

  function trunkPortKey(member) {
    const normalized = String(member).trim().toLowerCase().replace(/\s+/g, " ");
    return /^[a-z]+\s*\d+\/\d+\/\d+$/.test(normalized) ? normalizeInterfaceName(normalized) : normalized;
  }

  function applyTutorialCommand(node, context, command, lowerCommand) {
    const iface = context.iface ? findInterface(node, context.iface) : null;
    if (context.mode === "interface" && iface && lowerCommand.startsWith("description ")) {
      iface.desc = command.slice(12).trim();
      return true;
    }
    if (context.mode === "interface" && iface && (lowerCommand === "stp edged-port enable" || lowerCommand === "stp edged enable")) {
      iface.stpEdged = true;
      node.stp = node.stp || { enabled: false, mode: "", priority: "", root: "" };
      node.stp.enabled = true;
      node.protocols.STP = true;
      return true;
    }
    if (context.mode === "interface" && iface && lowerCommand.startsWith("vrrp vrid ")) {
      const vrrp = parseVrrpCommand(lowerCommand);
      if (!vrrp) return false;
      const { vrid, virtualIp, priority } = vrrp;
      if (Number(iface.vrrp?.vrid) !== Number(vrid)) iface.vrrp = { vrid };
      if (virtualIp) iface.vrrp.virtualIp = virtualIp;
      if (priority) iface.vrrp.priority = configuredDecimal(iface.vrrp.priority, priority);
      return true;
    }
    if (context.mode === "interface" && iface && lowerCommand.startsWith("eth-trunk ")) {
      const trunkId = parseEthTrunk(lowerCommand);
      if (!trunkId) return false;
      iface.ethTrunk = configuredDecimal(iface.ethTrunk, trunkId);
      return true;
    }
    if (context.mode === "interface" && iface && lowerCommand === "link-protocol ppp") {
      iface.linkProtocol = "ppp";
      return true;
    }
    if (context.mode === "interface" && iface && lowerCommand.startsWith("ppp ")) {
      const parsed = parsePppField(command);
      if (!parsed) return false;
      iface.ppp = iface.ppp || [];
      // 老 v2 可能保留同一字段的多条历史值，以最后一条为准。等值重放不重建数组。
      const sameField = item => {
        const other = parsePppField(item);
        return other?.field === parsed.field && (parsed.field || other.value === parsed.value);
      };
      const index = iface.ppp.findLastIndex(sameField);
      if (index < 0) iface.ppp.push(command);
      else if (parsePppField(iface.ppp[index]).value !== parsed.value) {
        iface.ppp[index] = command;
        for (let i = index - 1; i >= 0; i--) if (sameField(iface.ppp[i])) iface.ppp.splice(i, 1);
      }
      return true;
    }
    if (context.mode === "interface" && iface && /^port-(?:security|sercurity)\s+\S/.test(lowerCommand)) {
      const parsed = parsePortSecurity(command);
      if (!parsed) return false;
      const lines = portSecurityLines(iface);
      const sameField = line => parsePortSecurity(line)?.field === parsed.field;
      const previous = lines.findLast(sameField);
      if (previous && parsePortSecurity(previous).value === parsed.value) return true;
      const others = lines.filter(line => !sameField(line));
      if (others.length) iface.portSecurityOptions = others;
      else delete iface.portSecurityOptions;
      iface.portSecurity = command;
      return true;
    }
    const stp = lowerCommand.match(/^stp (mode|priority|root) (\S+)$/);
    if (stp || lowerCommand === "stp enable") {
      if (stp) {
        const [, kind, val] = stp;
        if (kind === "mode" && !["stp", "rstp", "mstp"].includes(val)) return false;
        if (kind === "root" && !["primary", "secondary"].includes(val)) return false;
        if (kind === "priority") {
          if (!/^\d+$/.test(val)) return false;
          const num = Number(val);
          if (num < 0 || num > 61440 || num % 4096 !== 0) return false;
        }
      }
      node.stp = node.stp || { enabled: false, mode: "", priority: "", root: "" };
      node.stp.enabled = true;
      if (stp) node.stp[stp[1]] = stp[1] === "priority" ? configuredDecimal(node.stp.priority, stp[2]) : stp[2];
      node.protocols.STP = true;
      return true;
    }
    if (lowerCommand.startsWith("trunkport ")) {
      node.trunkPorts = node.trunkPorts || [];
      const member = command.replace(/^trunkport\s+/i, "");
      const key = trunkPortKey(member);
      if (!node.trunkPorts.some(item => trunkPortKey(item) === key)) node.trunkPorts.push(member);
      return true;
    }
    if (lowerCommand.startsWith("mode ")) {
      node.modeCommand = command;
      return true;
    }
    return false;
  }

  function applyUndoConfigCommand(node, context, command, lowerCommand) {
    const iface = context.iface ? findInterface(node, context.iface) : null;
    if (context.mode !== "interface" || !iface) return false;
    if (lowerCommand === "undo ip address") {
      setInterfaceAddress(node, iface, "", "");
      return true;
    }
    if (lowerCommand === "undo port link-type") {
      setInterfaceLinkType(node, iface, "access");
      return true;
    }
    if (lowerCommand === "undo arp broadcast enable") {
      iface.arpBroadcast = false;
      return true;
    }
    if (lowerCommand === "undo ospf enable") {
      if (!iface.ospf) return true;
      iface.ospf = null;
      // 仅接口启用的最后一处绑定已撤销，不能退化成面板的全接口自动模式。
      const ospf = node.ospf;
      if (!ospf?.process && !ospf?.networks?.length && !ospf?.areas?.length && !node.interfaces.some(item => item.ospf)) {
        node.protocols.OSPF = false;
      }
      return true;
    }
    if (lowerCommand === "undo ospf cost") {
      delete iface.ospfCost;
      return true;
    }
    if (lowerCommand === "undo dhcp select global") {
      iface.dhcpSelect = "";
      return true;
    }
    return false;
  }

  function sameStaticPrefix(item, route) {
    // 旧 v2 的目的地址可带主机位。与转发和配置解析一样按网络号比较，不回写活动记录。
    return isRouteDisplayable(item) && routeMaskKey(item.mask) === routeMaskKey(route.mask)
      && networkAddressOf(item.dest, item.mask) === networkAddressOf(route.dest, route.mask);
  }

  function addStaticRoute(node, route) {
    node.routes = node.routes || [];
    let index = node.routes.findIndex((item) => item.nextHop === route.nextHop && sameStaticPrefix(item, route));
    // 模板和旧存档可以省略默认优先级或 Static 标记。等价重发不能顺带补写这些字段。
    if (index >= 0 && staticPreference(node.routes[index]) === staticPreference(route)) return;
    // 曾以 /24 展示的无掩码条目不能转发。同目的、同下一跳显式补齐 /24 时修复该条。
    if (index < 0 && routeMaskKey(route.mask) === "24") {
      index = node.routes.findIndex(item => (item.mask == null || item.mask === "")
        && item.dest === route.dest && item.nextHop === route.nextHop);
    }
    if (index < 0) node.routes.push(route);
    else node.routes[index] = route;
    node.protocols.Static = Boolean(node.routes.length);
  }

  function applyStaticRouteCliCommand(node, view, command, lowerCommand) {
    if (!/^(?:undo )?ip route-static(?: |$)/.test(lowerCommand)) return { handled: false };
    const undo = lowerCommand.startsWith("undo ");
    const parsed = parseStaticRouteCommand(command, undo);
    if (!parsed) return { handled: true, error: "Error: incomplete or invalid static route." };
    if (undo) {
      const { route } = parsed;
      const routes = (node.routes || []).filter((item) =>
        !(sameStaticPrefix(item, route) &&
          (!route.nextHop || item.nextHop === route.nextHop) &&
          (!parsed.hasPreference || staticPreference(item) === route.preference)));
      if (routes.length === (node.routes || []).length) return { handled: true };
      node.routes = routes;
      node.protocols.Static = Boolean(node.routes.length);
    } else {
      addStaticRoute(node, parsed.route);
    }
    return { handled: true };
  }

  function parseOspfNetwork(command) {
    const match = command.match(/^network (\S+) (\S+)$/);
    if (!match || !isValidIpv4(match[1]) || !(match[2] === "0" || isValidIpv4(match[2]))) return null;
    return { network: match[1], wildcard: match[2] };
  }

  function applyOspfCliCommand(node, view, command, lowerCommand) {
    lowerCommand = lowerCommand.replace(/\s+/g, " ");
    if (view.mode === "interface") {
      if (!/^(?:undo )?ospf(?: |$)/.test(lowerCommand)) return { handled: false };
      const iface = findInterface(node, view.iface);
      if (!iface) return { handled: true, error: `Error: interface ${view.iface} not found.` };
      if (applyUndoConfigCommand(node, view, command, lowerCommand)) return { handled: true };
      if (lowerCommand.startsWith("ospf cost ") || lowerCommand === "ospf cost") {
        if (!setOspfCost(iface, lowerCommand)) return { handled: true, error: "Error: OSPF cost must be between 1 and 65535." };
        return { handled: true };
      }
      if (lowerCommand.startsWith("ospf enable ")) {
        const binding = parseOspfBinding(lowerCommand);
        if (!binding) {
          return { handled: true, error: "Error: usage ospf enable <process-id> area <area-id>." };
        }
        const { process, area } = binding;
        // 与转发侧共用区域 ID，重入时保留原拼写和对象；显式启用仍需恢复协议开关。
        if (String(iface.ospf?.process) !== process || ospfAreaId(iface.ospf.area) !== ospfAreaId(area)) {
          iface.ospf = { process, area };
        }
        node.protocols.OSPF = true;
        return { handled: true };
      }
      return { handled: true, error: "Error: invalid OSPF interface command." };
    }
    if (/^ospf(?: |$)/.test(lowerCommand)) {
      const match = lowerCommand.match(/^ospf(?: (\d+))?(?: router-id (\S+))?$/);
      if (!match) return { handled: true, error: "Error: usage ospf [process-id] [router-id <ip>]." };
      const process = match[1] || node.ospf?.process || "1";
      if (!/^[1-9]\d{0,4}$/.test(process) || Number(process) > 65535) {
        return { handled: true, error: "Error: OSPF process ID must be between 1 and 65535." };
      }
      if (match[2] && (!isValidIpv4(match[2]) || ipToNumber(match[2]) === 0)) {
        return { handled: true, error: "Error: invalid OSPF router-id." };
      }
      node.protocols.OSPF = true;
      node.ospf ||= { process: "", routerId: "", areas: [], networks: [] };
      if (String(node.ospf.process) !== String(process)) node.ospf.process = process;
      if (match[2]) node.ospf.routerId = match[2];
      view.mode = "ospf";
      view.ospf = node.ospf.process;
      view.area = null;
      return { handled: true };
    }
    if (["ospf", "ospf-area"].includes(view.mode) && /^area(?: |$)/.test(lowerCommand)) {
      const parts = lowerCommand.split(" ");
      if (parts.length !== 2 || ospfAreaId(parts[1]) === null) {
        return { handled: true, error: "Error: invalid OSPF area ID." };
      }
      if (!node.ospf) return { handled: true, error: "Error: enter an OSPF process first." };
      const areaId = ospfAreaId(parts[1]);
      const existing = node.ospf.areas.find(area => ospfAreaId(area) === areaId);
      if (existing === undefined) node.ospf.areas.push(parts[1]);
      view.mode = "ospf-area";
      view.area = existing ?? parts[1];
      return { handled: true };
    }
    if (["ospf", "ospf-area"].includes(view.mode) && /^network(?: |$)/.test(lowerCommand)) {
      const announcement = parseOspfNetwork(lowerCommand);
      if (!announcement) {
        return { handled: true, error: "Error: usage network <ip> <wildcard-mask>." };
      }
      const { network, wildcard } = announcement;
      if (!node.ospf) return { handled: true, error: "Error: enter an OSPF process first." };
      // 尚未指定 area 时，文本解析使用空串，终端会话使用 null；二者都属于默认区域 0。
      const requested = view.area || "0";
      const areaId = ospfAreaId(requested);
      const area = node.ospf.areas.find(item => ospfAreaId(item) === areaId) ?? requested;
      const wildcardKey = value => value === "0" ? "0.0.0.0" : value;
      node.protocols.OSPF = true;
      if (!node.ospf.networks.some((n) => ospfAreaId(n.area) === areaId && n.network === network && wildcardKey(n.wildcard) === wildcardKey(wildcard))) {
        node.ospf.networks.push({ network, wildcard, area });
      }
      return { handled: true };
    }
    return { handled: false };
  }

  function applySharedCliCommand(node, view, command, lowerCommand) {
    const handlers = [
      applyInterfaceCliCommand,
      applyOspfCliCommand,
      applyNatCliCommand,
      applyStaticRouteCliCommand,
      applyAclCliCommand,
      applySwitchVlanCliCommand,
      applyRipCliCommand
    ];
    for (let i = 0; i < handlers.length; i += 1) {
      const result = handlers[i](node, view, command, lowerCommand);
      if (result.handled) return result;
    }
    return { handled: false };
  }

  function normalizeConfigLine(line) {
    let text = String(line || "").trim();
    if (!text) return "";
    text = text.replace(/^<[^>]+>\s*/, "").replace(/^\[[^\]]+\]\s*/, "").trim();
    if (!text || /^[-=]{3,}$/.test(text)) return "";
    if (/^(\/\/|!)/.test(text)) return "";
    return text;
  }

  function applyServerConfigLine(node, line) {
    if (node.type !== "server") return false;
    const services = ensureServerServices(node);
    const lowerCommand = line.toLowerCase();
    const enable = lowerCommand.match(/^(http|ftp)\s+server\s+enable(?:\s|$)/);
    if (enable) {
      const service = services[enable[1]];
      const port = line.split(/\s+root\s+/i)[0].match(/\s+port\b(?:\s+(\S+))?/i);
      if (port && !isValidServicePort(port[1])) return true;
      service.enabled = true;
      if (port) service.port = Number(port[1]);
      service.root = line.match(/\broot\s+(.+)$/i)?.[1]?.trim() || service.root;
      node.protocols[enable[1].toUpperCase()] = true;
      return true;
    }
    if (lowerCommand === "undo http server enable") {
      services.http.enabled = false;
      node.protocols.HTTP = false;
      return true;
    }
    if (lowerCommand === "undo ftp server enable") {
      services.ftp.enabled = false;
      node.protocols.FTP = false;
      return true;
    }
    if (lowerCommand.startsWith("ftp local-user ")) {
      const parts = line.split(/\s+/);
      services.ftp.user = parts[2] || services.ftp.user;
      const passwordIndex = parts.findIndex((part) => part.toLowerCase() === "password");
      if (passwordIndex >= 0) services.ftp.password = parts.slice(passwordIndex + 1).join(" ") || services.ftp.password;
      return true;
    }
    if (lowerCommand === "dns server enable") {
      services.dns.enabled = true;
      node.protocols.DNS = true;
      return true;
    }
    if (lowerCommand === "undo dns server enable") {
      services.dns.enabled = false;
      node.protocols.DNS = false;
      return true;
    }
    if (lowerCommand.startsWith("dns static ")) {
      const records = parseDnsRecords(line.replace(/^dns\s+static\s+/i, ""));
      if (Object.keys(records).length) {
        Object.assign(services.dns.records, records);
        services.dns.enabled = true;
        node.protocols.DNS = true;
      }
      return true;
    }
    return false;
  }

  function interfaceConfigLines(p, node = null) {
    return [
      `interface ${p.name}`,
      p.desc ? ` description ${p.desc}` : "",
      p.ip ? ` ip address ${p.ip} ${p.mask === 0 ? "0" : p.mask || "24"}` : "",
      ...interfaceVlanConfigLines(p, node),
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
      p.ethTrunk || p.ethTrunk === 0 ? ` eth-trunk ${p.ethTrunk}` : "",
      p.linkProtocol ? ` link-protocol ${p.linkProtocol}` : "",
      ...(p.ppp || []).map((line) => ` ${line}`),
      ...portSecurityLines(p).map(line => ` ${line}`),
      p.status === "down" ? " shutdown" : " undo shutdown"
    ].filter(Boolean);
  }

  function stpConfigLines(node) {
    const stp = node.stp || {};
    return [
      stp.enabled || node.protocols?.STP || node.protocols?.MSTP ? "stp enable" : "",
      stp.mode ? `stp mode ${stp.mode}` : "",
      stp.priority || stp.priority === 0 ? `stp priority ${stp.priority}` : "",
      stp.root ? `stp root ${stp.root}` : ""
    ].filter(Boolean);
  }

  function ospfConfig(ospf) {
    const o = ospf || { process: "", routerId: "", areas: [], networks: [] };
    const pending = new Set([...(o.areas || []), ...(o.networks || []).map((n) => n.area || "0")]);
    if (!o.process && !o.routerId && !pending.size) return [];
    const lines = [`ospf ${o.process || "1"}${o.routerId ? ` router-id ${o.routerId}` : ""}`];
    // 选路按首条匹配的 network 归区，不可按区域重排。首次进区时一并保留排在它前面的空段。
    let current;
    for (const rule of o.networks || []) {
      const area = rule.area || "0";
      if (area !== current) {
        if (pending.has(area)) {
          for (const id of pending) {
            lines.push(` area ${id}`);
            pending.delete(id);
            if (id === area) break;
          }
        } else lines.push(` area ${area}`);
        current = area;
      }
      lines.push(`  network ${rule.network} ${rule.wildcard}`);
    }
    for (const area of pending) lines.push(` area ${area}`);
    return [...lines, "#"];
  }

  function vlanConfig(node) {
    const macBindings = readMacVlans(node);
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
    else if (rip.summaryAlways) lines.push(" summary always");
    rip.networks.forEach((net) => lines.push(` network ${net}`));
    rip.silentInterfaces.forEach((iface) => lines.push(` silent-interface ${iface}`));
    lines.push("#");
    return lines;
  }

  function aclConfig(node) {
    const acls = readAclStore(node);
    return Object.keys(acls).sort().flatMap((id) => [
      `acl number ${id}`,
      ...acls[id].rules.sort((a, b) => a.seq - b.seq).map((rule) => ` ${formatAclRule(rule)}`),
      "#"
    ]);
  }

  function serverServiceConfig(node) {
    if (node.type !== "server") return [];
    // 生成原文是读操作。补默认值只能作用于临时对象，不能让正在编辑的目录引用失效。
    const services = readServerServices(node);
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

  function protocolConfig(protocol, node) {
    const p = protocol.toUpperCase();
    if (["OSPF", "VLAN", "RIP", "NAT", "STP", "MSTP"].includes(p)) return [];
    if (p === "WLAN") return ["wlan", ` ssid-profile name ${node.name}_ssid`, "  ssid ENSP-Web", "#"];
    return [`# ${protocol} enabled`, "#"];
  }

  function localUserConfig(user, includePassword = false) {
    const prefix = ` local-user ${user.name}`;
    return [
      includePassword ? prefix + (user.password ? ` password ${user.passwordType || "cipher"} ${user.password}` : "") : "",
      user.serviceType ? `${prefix} service-type ${user.serviceType}` : "",
      user.privilege || user.privilege === 0 ? `${prefix} privilege level ${user.privilege}` : ""
    ].filter(Boolean);
  }

  function buildStructuredConfig(node) {
    const natGroups = natAddressGroupConfig(node);
    const lines = [
      "#",
      `sysname ${node.name}`,
      "#",
      ...(natGroups.length ? [...natGroups, "#"] : []),
      ...(node.interfaces || []).flatMap((p) => [...interfaceConfigLines(p, node), "#"]),
      ...vlanConfig(node),
      ...ospfConfig(node.ospf),
      ...ripConfig(readRipStore(node)),
      ...aclConfig(node),
      ...stpConfigLines(node),
      node.modeCommand || "",
      ...(node.trunkPorts || []).map((item) => `trunkport ${item}`),
      node.dhcpEnabled ? "dhcp enable" : "",
      ...(node.dhcpPools || []).map((pool) => [
        `ip pool ${pool.name}`,
        pool.network ? ` network ${pool.network} mask ${pool.mask}` : "",
        pool.gateway ? ` gateway-list ${pool.gateway}` : "",
        pool.dns ? ` dns-list ${pool.dns}` : "",
        "#"
      ].filter(Boolean).join("\n")),
      node.aaaEnabled ? "aaa" : "",
      ...(node.users || []).flatMap((user) => localUserConfig(user, true)),
      ...(node.userInterfaces || []).map((ui) => [
        `user-interface ${ui.name}`,
        ui.authenticationMode ? ` authentication-mode ${ui.authenticationMode}` : "",
        "#"
      ].filter(Boolean).join("\n")),
      node.bpduEnabled ? "bpdu enable" : "",
      node.bpduEnabled ? "#" : "",
      ...serverServiceConfig(node),
      ...Object.entries(node.protocols || {}).filter(([, enabled]) => enabled).flatMap(([p]) => protocolConfig(p, node)),
      ...(node.routes || []).filter(isRouteDisplayable).map(staticRouteConfigLine),
      "#",
      "return"
    ];
    return lines.filter(Boolean).join("\n");
  }

  // 设备面板的开关与进程配置是两份状态。暂停时把相关命令逐行注释，旧读取器也不会意外启用进程。
  const OSPF_PAUSED = "! ensp-web-lab:ospf-paused ";
  const OSPF_AUTO = "! ensp-web-lab:ospf-auto";

  function buildConfig(node) {
    const text = node.rawConfig || buildStructuredConfig(node);
    if (!isRoutingNode(node)) return text;
    const configured = node.ospf?.process || node.ospf?.networks?.length || node.interfaces?.some(iface => iface.ospf);
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    if (!configured) return node.protocols?.OSPF ? OSPF_AUTO + newline + text : text;
    if (node.protocols?.OSPF !== false) return text;
    const indexed = indexConfigFields(text, node);
    for (const [key, field] of indexed.fields) {
      if (key !== "ospf\t@" && key !== "ospf\tareas" && !key.endsWith("\t@ospf enable")) continue;
      for (const index of field.indices) indexed.lines[index] = OSPF_PAUSED + indexed.lines[index];
    }
    return indexed.lines.join(newline);
  }

  function buildTopologyConfig(nodes) {
    return (nodes || []).map((node) => `### ${node.name} (${node.model}) ###\n${buildConfig(node)}`).join("\n\n");
  }

  function indexConfigFields(text, node) {
    const lines = text.split(/\r?\n/);
    const fields = new Map(), headings = new Map();
    const natCommands = [];
    const sectionEnds = [];
    const lastVrrp = new Map();
    const vlanWithdrawals = new Map();
    const portMemberships = new Map();
    const aclWithdrawals = new Map();
    const macBindings = new Map(), macWithdrawals = new Map();
    const inactiveRipWithdrawals = [];
    let section = "";
    let ripProcess = "";
    let invalidOspfArea = false;
    lines.forEach((raw, index) => {
      const line = normalizeConfigLine(raw).replace(/\s+/g, " ");
      if (!line) return;
      if (/^(?:#|quit$|return$)/i.test(line)) {
        section = "";
        return;
      }
      const command = line.toLowerCase();
      if (/^(?:interface|acl|user-interface)$/.test(command) ||
          (/^ip pool(?: |$)/.test(command) && !parsePoolName(line)) ||
          (command.startsWith("interface ") && !isInterfaceArgument(node, line.slice(10))) ||
          (!section.startsWith("interface ") && /^rip(?: |$)/.test(command) && !isRipHeading(command))) {
        section = "";
        return;
      }
      let key = command;
      if (/^(interface |ip pool |user-interface |acl |aaa$|ospf(?: \d+)?(?: router-id \S+)?$|rip(?: \d+)?$|vlan \d+$)/.test(command)) {
        if (command.startsWith("interface ")) section = `interface ${normalizeInterfaceName(line.slice(10))}`;
        else if (command.startsWith("acl ")) section = `acl ${parseAclHeader(line) || ""}`;
        else if (command.startsWith("user-interface ")) section = `user-interface ${userInterfaceKey(command.slice(15))}`;
        else if (command.startsWith("ospf")) {
          section = "ospf";
          invalidOspfArea = false;
        }
        else if (command.startsWith("rip")) {
          section = "rip";
          ripProcess = command.split(" ")[1] || ripProcess || "1";
        }
        else if (command.startsWith("vlan ")) section = `vlan ${parseVlanId(command.slice(5)) || command.slice(5)}`;
        else section = command.startsWith("ip pool ") ? `ip pool ${parsePoolName(line)}` : command;
        headings.set(section, index);
        key = "@";
      } else if (command.startsWith("undo acl ")) {
        const id = parseAclHeader(line.replace(/^undo\s+/i, ""));
        if (id) {
          // 已删除的 ACL 是一段历史记录，重新创建必须追加到其撤销之后。
          aclWithdrawals.set(id, index);
          headings.delete(`acl ${id}`);
          fields.delete(`acl ${id}\t@`);
          fields.delete(`acl ${id}\trules`);
          section = "";
        }
        return;
      } else if (/^undo rip(?: \d+)?$/.test(command)) {
        const requested = command.split(" ")[2];
        if (requested && Number(requested) !== Number(ripProcess)) {
          if (ripProcess) inactiveRipWithdrawals.push({ index, process: Number(requested) });
          return;
        }
        // 已撤销的进程只作为历史原文保留；新增配置必须落在最后一次撤销之后。
        ripProcess = "";
        section = "";
        headings.delete("rip");
        for (const field of ["@", "version", "summary", "networks", "silent-interfaces"]) fields.delete(`rip\t${field}`);
        return;
      } else if (/^undo vlan /.test(command)) {
        const match = command.match(/^undo vlan (batch )?(.+)$/);
        const ids = match[1] ? parseVlanList(match[2]) : [parseVlanId(match[2])];
        if (ids[0] && !ids.includes("*") && !ids.includes("1")) vlanWithdrawals.set(index, ids);
      } else if (/^(?:undo )?nat(?: |$)/.test(command)) {
        const addressGroup = isNatGroupCommand(command);
        const endsSection = addressGroup && Boolean(section);
        if (endsSection) sectionEnds.push(index);
        if (addressGroup) {
          section = "";
          // 地址区间跨池互斥，逐个 ID 原位替换可能先占用尚未释放的区间。
          // 仅将模型支持的完整命令列为同一有序字段，保留厂商扩展和无效原文。
          const declaration = command.match(/^nat address-group (\d+) (\S+) (\S+)$/);
          const withdrawal = command.match(/^undo nat address-group (\d+)$/);
          if ((declaration && isValidNatGroup({ id: declaration[1], start: declaration[2], end: declaration[3] }))
            || (withdrawal && isValidNatGroupId(withdrawal[1]))) key = "nat address-groups";
        } else {
          const binding = command.match(/^(?:undo )?(nat outbound [23]\d{3})(?: address-group (\d+))?$/);
          if (binding && (!binding[2] || isValidNatGroupId(binding[2]))) key = binding[1];
        }
        natCommands.push({ section, index, command, endsSection });
      } else if (/^(?:undo )?ip route-static /.test(command)) {
        // 无下一跳的 undo 可清空整个前缀，正反命令及所有备路需要按同一前缀回写。
        if (section) sectionEnds.push(index);
        section = "";
        const parsed = parseStaticRouteCommand(line, command.startsWith("undo "));
        if (parsed) key = `route ${parsed.route.dest}/${routeMaskKey(parsed.route.mask)}`;
      } else if (/^(sysname |vlan batch |dhcp enable$|bpdu enable$)/.test(command)) {
        section = "";
        if (command.startsWith("sysname ")) key = "sysname";
        if (command.startsWith("vlan ")) key = "vlan";
      } else if (node?.type === "server" && /^(?:(?:undo )?(?:http|ftp|dns) server enable$|(?:http|ftp) server enable (?:port \d+ ?)?(?:root .+)?$|ftp local-user \S+ password .+|dns static \S+ \S+$)/.test(command)) {
        // 服务面板按服务整体提交，端口、开关和记录必须在同一组内回写。
        section = "";
        key = `server ${command.replace(/^undo /, "").split(" ")[0]}`;
      } else if (section.startsWith("interface ")) {
        key = command.match(/^(?:description|link-protocol)\b/)?.[0] || command;
        const security = parsePortSecurity(line);
        if (security) key = "@port-security " + security.field;
        if (command.startsWith("ppp ")) {
          const parsed = parsePppField(line);
          if (parsed?.field) key = "@ppp " + parsed.field;
        }
        // 只给已建模的有效命令及其撤销分配内部键，残缺行和扩展行不参与字段替换。
        const address = command.match(/^ip address (\S+) (\S+)$/);
        if (command === "undo ip address" || (address && isValidInterfaceAddress(address[1], address[2]))) key = "@ip address";
        if (command === "undo ospf enable" || parseOspfBinding(command)) key = "@ospf enable";
        if (command === "undo ospf cost" || parseOspfCost(command) !== null) key = "@ospf cost";
        if (/^(?:undo )?dhcp select global$/.test(command)) key = "@dhcp select global";
        if (command === "undo arp broadcast enable") key = "arp broadcast enable";
        if (command === "undo dot1q termination vid" || parseVlanId(command.match(/^dot1q termination vid (\d+)$/)?.[1])) key = "@dot1q termination vid";
        if (parseEthTrunk(command)) key = "@eth-trunk";
        const filter = command.match(/^(traffic-filter (?:inbound|outbound)) acl ([a-z0-9_-]+)$/)
          || command.match(/^undo (traffic-filter (?:inbound|outbound))$/);
        if (filter && (!filter[2] || parseAclHeader(`acl ${filter[2]}`))) key = filter[1];
        // 只有语法已识别的字段才能随编辑替换；不要按前缀吞掉厂商扩展和未生效的原文。
        const membership = parsePortMembership(command);
        const portId = command.match(/^port (?:default|(?:trunk|hybrid) pvid) vlan (\d+)$/)?.[1];
        if (membership?.valid || parseVlanId(portId) || /^(?:port link-type (?:access|trunk|hybrid)|undo port (?:link-type|default vlan|(?:trunk|hybrid) pvid vlan)|(?:undo )?mac-vlan enable)$/.test(command)) {
          key = "port vlan";
          if (membership?.valid && !membership.undo) portMemberships.set(index, membership.vlans);
        }
        if (/^(?:undo )?shutdown$/.test(command)) key = "shutdown";
        const vrrp = parseVrrpCommand(command);
        if (vrrp) {
          key = `@vrrp vrid ${Number(vrrp.vrid)}`;
          lastVrrp.set(section, index);
        }
      } else if (section.startsWith("acl ") && /^(?:undo )?rule /.test(command)) {
        // 未编号规则的顺序依赖前面的规则。变更时按一个有序字段回写显式编号。
        const withdrawal = command.match(/^undo rule (\d+)$/);
        if ((withdrawal && Number(withdrawal[1]) <= MAX_ACL_RULE_ID) || parseAclRule(line)) key = "rules";
      } else if (section === "ospf") {
        if (/^area(?: |$)/.test(command)) {
          invalidOspfArea = ospfAreaId(command.slice(5)) === null;
          if (!invalidOspfArea) key = "areas";
        } else if (!invalidOspfArea && parseOspfNetwork(command)) key = "areas";
      } else if (section === "rip") {
        const network = command.match(/^(?:undo )?network (\S+)$/)?.[1];
        if (/^(?:version [12]|undo version)$/.test(command)) key = "version";
        else if (/^(?:undo summary|summary(?: always)?)$/.test(command)) key = "summary";
        else if (network && classfulInfo(network)?.major === network) key = "networks";
        else if (ripSilentTarget(node, line)) key = "silent-interfaces";
      } else if (section.startsWith("vlan ") && /^(?:undo )?mac-vlan mac-address /.test(command)) {
        const binding = command.match(/^mac-vlan mac-address (\S+)(?: priority 0*[0-7])?$/);
        const undo = command.match(/^undo mac-vlan mac-address (\S+)$/)?.[1];
        const mac = parseMacVlanKey(binding?.[1] || undo);
        if (binding && mac) {
          key = `mac-vlan ${mac}`;
          if (!macBindings.has(mac)) macBindings.set(mac, []);
          macBindings.get(mac).push(index);
        } else if (undo && (mac || undo === "all")) {
          macWithdrawals.set(`${section}\t${mac || "all"}`, index);
        }
      } else if (section.startsWith("ip pool ")) {
        const field = parsePoolField(line);
        if (field) key = "@" + field.key;
      } else if (section.startsWith("user-interface ") && parseAuthenticationMode(command)) key = "@authentication-mode";
      else if (section === "aaa" && command.startsWith("local-user ")) {
        const { parts, field } = parseLocalUserCommand(line);
        if (parts) key = "@local-user " + parts[1] + " " + field;
      }
      const id = `${section}\t${key}`;
      if (!fields.has(id)) fields.set(id, { section, indices: [], values: [] });
      const field = fields.get(id);
      field.indices.push(index);
      field.values.push(raw);
    });
    return { lines, fields, headings, natCommands, sectionEnds, lastVrrp, vlanWithdrawals, portMemberships, aclWithdrawals, macBindings, macWithdrawals, inactiveRipWithdrawals };
  }

  // 仅移除包围已整段删除命令的空分隔符。替换、注释、未知原文和无关的连续 # 均不整理。
  function removeEmptySections(lines, removed, insertions) {
    for (let i = 1; i < lines.length; i++) {
      if (!removed.has(i) || insertions.has(i) || lines[i - 1].trim() !== "#") continue;
      const previous = i - 1;
      while (removed.has(i) && !insertions.has(i)) i++;
      if (lines[i]?.trim() !== "#" || insertions.has(i)) continue;
      removed.add(previous);
      if (i + 1 === lines.length || /^return$/i.test(lines[i + 1].trim())) removed.add(i);
    }
  }

  function syncEditedConfig(node, before) {
    if (!before || typeof node.rawConfig !== "string") return;
    const after = buildStructuredConfig(node);
    if (before === after) return;
    const old = indexConfigFields(before, node), next = indexConfigFields(after, node), raw = indexConfigFields(node.rawConfig, node);
    const removed = new Set(), insertions = new Map(), additions = new Map();
    function append(map, key, values) {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(...values);
    }
    // 结构化配置按单个 VLAN 建段，导入原文还可能通过多条 batch 声明同一个 VLAN。
    const deletedVlans = new Set([...old.headings.keys()]
      .filter(heading => heading.startsWith("vlan ") && !next.headings.has(heading))
      .map(heading => heading.slice(5)));
    const keys = new Set([...old.fields.keys(), ...next.fields.keys()]);
    const changed = id => old.fields.get(id)?.values.join("\n") !== next.fields.get(id)?.values.join("\n");
    if (changed("rip\t@") && node.rip?.process) {
      // 原位换号会改变后续撤销的作用对象。只消解当前进程段后、原本无效而现在会命中的撤销。
      const first = raw.fields.get("rip\t@")?.indices[0];
      for (const withdrawal of raw.inactiveRipWithdrawals) {
        if (withdrawal.index > first && withdrawal.process === Number(node.rip.process)) removed.add(withdrawal.index);
      }
    }
    const reconcile = new Set();
    // 导入的 dhcp select global 会同时启用设备。删除最后一个接口选择时保留独立的全局开关。
    if (node.dhcpEnabled && !raw.fields.has("\tdhcp enable") &&
        !node.interfaces.some(iface => iface.dhcpSelect === "global") &&
        [...old.fields.keys()].some(id => id.endsWith("\t@dhcp select global") && changed(id))) {
      reconcile.add("\tdhcp enable");
    }
    // 绑定会阻止当时的地址池撤销。解绑或改绑后不应让该撤销在重读时首次生效。
    if (raw.natCommands.some(item => item.command.startsWith("undo nat address-group "))
        && [...keys].some(id => id.includes("\tnat outbound ") && changed(id))) {
      keys.add("\tnat address-groups");
      reconcile.add("\tnat address-groups");
    }
    // undo vlan 同时修改成员口和 MAC 绑定，不能只覆盖某个局部字段。首次有关编辑时按最终状态消解旧撤销。
    if (raw.vlanWithdrawals.size && [...keys].some(id => (id.startsWith("vlan ") || id.endsWith("\tport vlan")) && changed(id))) {
      const affected = new Map();
      for (const [index, ids] of raw.vlanWithdrawals) {
        removed.add(index);
        for (const id of ids) {
          affected.set(id, index);
          if (!old.headings.has(`vlan ${id}`)) deletedVlans.add(id);
        }
      }
      for (const [id, field] of raw.fields) {
        // 只有撤销前已显式放行相应 VLAN 的接口才会因移除旧 undo 而复活成员。
        const member = id.endsWith("\tport vlan") && next.headings.has(field.section) && field.indices.some(index => {
          const members = raw.portMemberships.get(index);
          if (members) for (const [vlan, lastUndo] of affected) {
            if (index < lastUndo && listAllowsVlan(members, vlan)) return true;
          }
          return false;
        });
        const binding = field.section.startsWith("vlan ") && affected.has(field.section.slice(5)) && (id.endsWith("\t@") || id.includes("\tmac-vlan "));
        if (member || binding) {
          keys.add(id);
          reconcile.add(id);
        }
      }
    }
    if (deletedVlans.size) {
      for (const index of raw.fields.get("\tvlan")?.indices || []) {
        const list = parseVlanList(normalizeConfigLine(raw.lines[index]).replace(/^vlan\s+batch\s+/i, ""));
        const kept = list.filter(id => !deletedVlans.has(id));
        if (kept.length === list.length) continue;
        removed.add(index);
        if (kept.length) append(insertions, index, [`vlan batch ${formatVlanBatch(kept)}`]);
      }
    }
    for (const id of keys) {
      if (!reconcile.has(id) && !changed(id)) continue;
      const field = next.fields.get(id);
      const original = raw.fields.get(id);
      // 拆分 VTY 时只移除认证字段，原范围内未建模的命令仍需原段头。
      if (!field && id.startsWith("user-interface vty ") && id.endsWith("\t@")) continue;
      original?.indices.forEach((i) => removed.add(i));
      const mac = id.match(/^vlan \d+\tmac-vlan ([a-f0-9]{12})$/)?.[1];
      // 运行表按 MAC 全局唯一。撤销或移动时，也要消解被新绑定覆盖的跨 VLAN 历史行。
      if (mac && changed(id)) raw.macBindings.get(mac)?.forEach(index => removed.add(index));
      if (!field) continue;
      const { section, values } = field;
      // 运行表每接口只存一个当前组。保留其他组原文，写回到末条有效命令处，避免旧组抢回当前状态。
      if (id.includes("\t@vrrp vrid ") && raw.lastVrrp.has(section)) {
        append(insertions, raw.lastVrrp.get(section), values);
        continue;
      }
      if ((id === "ospf\t@" || id === "rip\t@") && original?.indices.length > 1) {
        // 同一进程可以多次进入。只替换第一处段头会让后面的 network、area 等行失去所属视图。
        for (const index of original.indices) append(insertions, index, values);
        continue;
      }
      if (mac && raw.headings.has(section)) {
        const anchor = Math.max(raw.headings.get(section), raw.macWithdrawals.get(`${section}\tall`) ?? -1,
          raw.macWithdrawals.get(`${section}\t${mac}`) ?? -1);
        append(insertions, anchor + 1, values);
        continue;
      }
      const binding = values[0].trim().match(/^traffic-filter (?:inbound|outbound) acl (\S+)$/i);
      const lastUndo = binding && raw.aclWithdrawals.get(binding[1]);
      if (lastUndo != null) {
        // 删除整表也解绑其全部接口，不能把重新绑定的命令插到旧撤销之前。
        const lastField = original?.indices.at(-1);
        const heading = raw.headings.get(section);
        if (lastField > lastUndo) append(insertions, lastField, values);
        else if (heading > lastUndo) append(insertions, heading + 1, values);
        else append(additions, section, values);
      } else if (original) append(insertions, original.indices[0], values);
      else if (id.includes("\tnat outbound ") && raw.headings.has(section)) {
        const last = raw.natCommands.findLast((item) => item.section === section);
        append(insertions, (last?.index ?? raw.headings.get(section)) + 1, values);
      } else if (raw.headings.has(section)) append(insertions, raw.headings.get(section) + 1, values);
      else append(additions, section, values);
    }
    // 无 # 的全局地址池和静态路由还承担结束上一视图的作用，删除后不能让下文串入原接口。
    for (const index of raw.sectionEnds) {
      if (!removed.has(index) || insertions.has(index)) continue;
      let nextLine = index + 1;
      while (nextLine < raw.lines.length && !normalizeConfigLine(raw.lines[nextLine])) nextLine++;
      if (nextLine < raw.lines.length && !/^(?:#|quit$|return$)/i.test(normalizeConfigLine(raw.lines[nextLine]))) {
        append(insertions, index, ["#"]);
      }
    }
    const extra = [];
    for (const [section, values] of additions) {
      const heading = next.lines[next.headings.get(section)];
      extra.push("#");
      if (heading && values[0] !== heading) extra.push(heading);
      extra.push(...values);
    }
    const end = raw.lines.findIndex((line) => /^return$/i.test(line.trim()));
    if (extra.length) append(insertions, end < 0 ? raw.lines.length : end, [...extra, "#"]);
    removeEmptySections(raw.lines, removed, insertions);
    const lines = [];
    raw.lines.forEach((line, i) => {
      if (insertions.has(i)) lines.push(...insertions.get(i));
      if (!removed.has(i)) lines.push(line);
    });
    lines.push(...(insertions.get(raw.lines.length) || []));
    node.rawConfig = lines.join(node.rawConfig.includes("\r\n") ? "\r\n" : "\n");
  }

  function isNatGroupCommand(command) {
    return /^(?:undo )?nat address-group\b/.test(command);
  }

  function parseConfig(node, text) {
    let paused = false;
    const original = String(text || "");
    const auto = original.startsWith(OSPF_AUTO + "\n") || original.startsWith(OSPF_AUTO + "\r\n");
    let input = auto ? original.slice(original.indexOf("\n") + 1) : original;
    if (input.includes(OSPF_PAUSED)) {
      input = input.replace(/^! ensp-web-lab:ospf-paused (.*)$/gm, (quoted, line) => {
        if (!/^(?:ospf|area|network)(?:\s|$)/i.test(normalizeConfigLine(line))) return quoted;
        paused = true;
        return line;
      });
    }
    if ((auto || paused) && node.rawConfig === original) node.rawConfig = input;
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
    node.protocols = node.protocols || {};
    ["OSPF", "RIP", "ISIS", "BGP", "VLAN", "STP", "NAT", "WLAN", "ACL", "Static"].forEach((p) => { node.protocols[p] = false; });
    let explicitDns;
    if (node.type === "server") {
      // 完整文本表示替换，不是向上次解析得到的 DNS 表追加。逐条命令接口仍保持原有的增量语义。
      const services = ensureServerServices(node);
      services.dns.records = {};
      services.dns.enabled = false;
      node.protocols.DNS = false;
    }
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
      delete p.portSecurityOptions;
    });
    function resetSection() {
      current = null;
      currentAcl = null;
      currentUi = null;
      currentVlan = "";
      ospfMode = false;
      ospfArea = "";
      ripMode = false;
      poolMode = false;
    }
    input.split(/\r?\n/).map(normalizeConfigLine).forEach((line) => {
      if (!line) return;
      const lowerCommand = line.toLowerCase().replace(/\s+/g, " ");
      if (line.startsWith("#") || lowerCommand === "quit" || lowerCommand === "return") return resetSection();
      if (lowerCommand.startsWith("undo acl ")) {
        const result = applyAclCliCommand(node, { mode: "system" }, line, lowerCommand);
        if (!result.error) resetSection();
        return;
      }
      // 无效段头也必须结束上一段，避免其子命令误写前一个接口、ACL 或 VTY。
      if (/^(?:interface|acl|user-interface|ip pool)(?: |$)/.test(lowerCommand)) {
        resetSection();
        if (lowerCommand.startsWith("ip pool ")) {
          poolName = parsePoolName(line);
          if (poolName) {
            getDhcpPool(node, poolName);
            poolMode = true;
          }
        }
        if (lowerCommand.startsWith("interface ")) current = cliInterface(node, line.slice(10).trim());
        if (lowerCommand.startsWith("acl ")) {
          const id = parseAclHeader(line);
          if (id) currentAcl = getAcl(node, id);
        }
        if (lowerCommand.startsWith("user-interface ")) {
          const name = parseUserInterface(line);
          if (name) currentUi = getUserInterface(node, name);
        }
        return;
      }
      if (!current && /^rip(?: |$)/.test(lowerCommand) && !isRipHeading(lowerCommand)) return resetSection();
      if (isNatGroupCommand(lowerCommand) || /^(?:undo )?ip route-static /.test(lowerCommand) || lowerCommand === "aaa") resetSection();
      const view = {
        mode: current ? "interface" : (currentVlan ? "vlan" : (ripMode ? "rip" : (ospfMode ? "ospf" : (poolMode ? "ip-pool" : "system")))),
        iface: current?.name || "",
        vlan: currentVlan,
        rip: node.rip.process,
        importing: true
      };
      if (applyNatCliCommand(node, view, line, lowerCommand).handled) return;
      if (applyStaticRouteCliCommand(node, view, line, lowerCommand).handled) return;
      const vlanResult = applySwitchVlanCliCommand(node, view, line, lowerCommand);
      if (vlanResult.handled) {
        if (/^vlan\s+/.test(lowerCommand)) {
          resetSection();
          currentVlan = vlanResult.error || /^vlan\s+batch\b/.test(lowerCommand) ? "" : view.vlan;
        } else if (currentVlan && view.mode !== "vlan") currentVlan = "";
        return;
      }
      if (applyRipCliCommand(node, view, line, lowerCommand).handled) {
        if (view.mode === "rip") {
          resetSection();
          ripMode = true;
        } else if (/^undo\s+rip\b/i.test(lowerCommand)) {
          ripMode = false;
        }
        return;
      }
      if (applyUndoConfigCommand(node, { mode: current ? "interface" : (ospfMode ? "ospf" : (poolMode ? "ip-pool" : "")), iface: current?.name || "" }, line, lowerCommand)) return;
      if (applyTutorialCommand(node, view, line, lowerCommand)) return;
      if (lowerCommand.startsWith("sysname ")) node.name = line.slice(8).trim();
      if (current && applyInterfaceCliCommand(node, view, line, lowerCommand).handled) return;
      if (current && lowerCommand === "arp broadcast enable") current.arpBroadcast = true;
      if (current && lowerCommand === "dhcp select global") {
        current.dhcpSelect = "global";
        node.dhcpEnabled = true;
      }
      if (current && /^(?:undo )?traffic-filter /.test(lowerCommand)) return applyAclCliCommand(node, view, line, lowerCommand);
      if (currentAcl && /^(?:undo )?rule /.test(lowerCommand)) {
        return applyAclCliCommand(node, { mode: "acl", acl: currentAcl.id, importing: true }, line, lowerCommand);
      }
      if (current && lowerCommand === "shutdown") current.status = "down";
      if (current && lowerCommand === "undo shutdown") current.status = "up";
      if (/^ospf(?: |$)/.test(lowerCommand)) {
        const result = applyOspfCliCommand(node, view, line, lowerCommand);
        if (!current) {
          resetSection();
          ospfMode = !result.error;
        }
        return;
      }
      if (ospfMode && /^(?:area|network)(?: |$)/.test(lowerCommand)) {
        if (ospfArea === null && lowerCommand.startsWith("network ")) return;
        view.area = ospfArea;
        const result = applyOspfCliCommand(node, view, line, lowerCommand);
        if (lowerCommand === "area" || lowerCommand.startsWith("area ")) ospfArea = result.error ? null : view.area;
        return;
      }
      if (lowerCommand === "bpdu enable") {
        node.bpduEnabled = true;
        node.protocols.STP = true;
      }
      if (/^wlan(?:\s|$)/.test(lowerCommand)) node.protocols.WLAN = true;
      if (lowerCommand === "dhcp enable") node.dhcpEnabled = true;
      if (poolMode && lowerCommand.startsWith("network ")) setPoolNetwork(getDhcpPool(node, poolName), line);
      if (poolMode && /^(?:gateway|dns)-list /.test(lowerCommand)) {
        const field = parsePoolField(line);
        if (field) getDhcpPool(node, poolName)[field.key === "dns-list" ? "dns" : "gateway"] = field.value;
      }
      if (lowerCommand === "aaa") node.aaaEnabled = true;
      if (lowerCommand.startsWith("local-user ") && !applyLocalUserCommand(node, line)) node.aaaEnabled = true;
      if (node.type === "server" && /^(?:undo )?dns server enable$/.test(lowerCommand)) explicitDns = !lowerCommand.startsWith("undo ");
      if (applyServerConfigLine(node, line)) return;
      if (currentUi && lowerCommand.startsWith("authentication-mode ")) {
        const mode = parseAuthenticationMode(line);
        if (mode) currentUi.authenticationMode = mode;
      }
    });
    if (explicitDns !== undefined) node.services.dns.enabled = node.protocols.DNS = explicitDns;
    if (paused || auto) node.protocols.OSPF = auto && !paused;
  }

  ns.Config = {
    expandInterfaceAlias,
    isInterfaceArgument,
    localUserConfig,
    cliInterface,
    getDhcpPool,
    parsePoolName,
    setPoolNetwork,
    parsePoolField,
    findUserInterface,
    readUserInterfaces,
    setAuthenticationMode,
    getLocalUser,
    getUserInterface,
    parseUserInterface,
    parseAclHeader,
    parseAuthenticationMode,
    setOspfCost,
    natCommandHelp,
    isValidNatGroupId,
    isValidNatIp,
    isValidNatGroup,
    natGroupOverlaps,
    isValidNatAcl,
    refreshNatFlag,
    natInactiveReason,
    natAddressGroupConfig,
    natOutboundConfig,
    interfaceVlanConfigLines,
    setInterfaceLinkType,
    removeSwitchVlans,
    setInterfaceAddress,
    applyInterfaceCliCommand,
    applySwitchVlanCliCommand,
    applyRipCliCommand,
    applyNatCliCommand,
    applyAclCliCommand,
    applyLocalUserCommand,
    parseVrrpCommand,
    applyTutorialCommand,
    applyUndoConfigCommand,
    addStaticRoute,
    applyStaticRouteCliCommand,
    applyOspfCliCommand,
    applySharedCliCommand,
    normalizeConfigLine,
    applyServerConfigLine,
    interfaceConfigLines,
    stpConfigLines,
    ospfConfig,
    vlanConfig,
    ripConfig,
    aclConfig,
    serverServiceConfig,
    protocolConfig,
    buildStructuredConfig,
    buildConfig,
    buildTopologyConfig,
    indexConfigFields,
    syncEditedConfig,
    parseConfig,
    // 兼容旧版校验接口。
    validNatGroupId: isValidNatGroupId,
    validNatIp: isValidNatIp,
    validNatGroup: isValidNatGroup,
    validNatAcl: isValidNatAcl
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
