(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Engine?.L2) throw new Error("EnspLab.Engine.Routing 依赖 Utils 与 Engine.L2。");
  const {
    isValidIpv4, isValidMask, isValidUnicastIpv4, ipToNumber, maskToPrefix, maskToDotted,
    ipInNetwork, sameSubnet, networkAddressOf, classfulInfo, ipMatchesWildcard,
    normalizeInterfaceName, isActiveIpInterface, primaryIp, ensureRipStore, isEndpointNode, isRoutingNode
  } = ns.Utils;
  const { findInterface } = ns.Graph;
  const { createContext, discoverL2Reachable, evaluateL2Segment, switchEgressFrame, portAcceptsSampleFrame } = ns.Engine.L2;

  function staticPreference(route) {
    const value = Number(route?.preference);
    return Number.isInteger(value) && value >= 1 && value <= 255 ? value : 60;
  }

  function routeMaskKey(mask) {
    // 静态前缀必须显式给出，不能沿用网卡空掩码的教学默认值。
    return mask != null && mask !== "" && isValidMask(mask) ? String(maskToPrefix(mask)) : "";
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
    if (!isValidIpv4(dest) || !isValidMask(mask) || routeMaskKey(mask) === "") return null;
    let nextHop = "";
    let index = start + 2;
    if (tokens[index] && tokens[index].toLowerCase() !== "preference") {
      nextHop = tokens[index++];
      if (!isValidUnicastIpv4(nextHop) || ipToNumber(nextHop) === 0) return null;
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

  function isRouteDisplayable(route) {
    return isValidIpv4(route?.dest) && routeMaskKey(route.mask) !== "" && isValidUnicastIpv4(route.nextHop);
  }

  function staticRouteConfigLine(route) {
    const pref = staticPreference(route);
    return `ip route-static ${networkAddressOf(route.dest, route.mask)} ${route.mask} ${route.nextHop}${pref === 60 ? "" : ` preference ${pref}`}`;
  }

  function routeMatchesIp(route, ip) {
    if (!route?.dest || (!route.mask && route.mask !== 0)) return false;
    return ipInNetwork(ip, route.dest, route.mask);
  }

  function readRipStore(node) {
    // 兼容未迁移的旧输入，规范化仅作用于副本，不能替换活动的宣告和静默接口数组。
    return ensureRipStore({ rip: { ...node.rip } });
  }

  function ripInterfaceSilent(node, iface) {
    const silent = readRipStore(node).silentInterfaces;
    if (!silent.length) return false;
    const norm = normalizeInterfaceName(iface.name);
    return silent.some((item) => {
      const target = normalizeInterfaceName(item);
      return target === "all" || target === norm;
    });
  }

  function interfaceLinkOperational(snapshot, node, iface) {
    const context = createContext(snapshot);
    if (!isActiveIpInterface(iface)) return false;
    if (/^(loopback|null)/i.test(iface.name)) return true;
    const vlan = normalizeInterfaceName(iface.name).match(/^vlanif(\d+)$/)?.[1];
    const physical = normalizeInterfaceName(iface.name.split(".")[0]);
    let connected = false;
    for (const link of context.linksOf(node.id)) {
      const local = link.a === node.id;
      const portName = local ? link.aPort : link.bPort;
      if (!vlan && normalizeInterfaceName(portName) !== physical) continue;
      const port = findInterface(node, portName);
      const frame = vlan ? switchEgressFrame(port, vlan)
        : iface.dot1q ? { tagged: true, vlan: String(iface.dot1q) } : null;
      const peer = context.getNode(local ? link.b : link.a);
      const peerPort = peer && findInterface(peer, local ? link.bPort : link.aPort);
      if (vlan && !frame) {
        // 对端交换机仍承载这个 VLAN 时，本端过滤不是“未接线”的教学网段。
        if (peerPort && ["switch", "l3switch"].includes(peer.type) && switchEgressFrame(peerPort, vlan)) connected = true;
        continue;
      }
      connected = true;
      if (!context.linkUsableForTraffic(link)) continue;
      // 共用物理链路的其他 VLAN 能通，不代表本接口发出的帧也能到达对端。
      if (!frame) return true;
      if (portAcceptsSampleFrame(peer, peerPort, frame, node, port)) return true;
    }
    // 仍允许无接线的教学网段参与宣告。
    return !connected;
  }

  function ripInterfaceDeclared(snapshot, node, iface) {
    if (!interfaceLinkOperational(snapshot, node, iface)) return false;
    const rip = readRipStore(node);
    if (!rip.networks.length) return false;
    return rip.networks.some((net) => {
      const info = classfulInfo(net);
      return info && ipInNetwork(iface.ip, info.major, info.mask);
    });
  }

  function ripCanReceiveFrom(sender, receiver) {
    const sv = readRipStore(sender).version;
    const rv = readRipStore(receiver).version;
    const sendVers = sv === "2" ? [2] : [1];
    const recvVers = rv === "2" ? [2] : (rv === "1" ? [1] : [1, 2]);
    return sendVers.some((v) => recvVers.includes(v));
  }

  // 这里只计算协议收敛后的状态。完全丢包时更新无法到达，直连和静态转发仍需保留实际的丢包诊断。
  function canDeliverRoutingUpdate(link) {
    return (Number(link.loss) || 0) < 100;
  }

  function computeRipRoutingTables(snapshot) {
    const context = createContext(snapshot);
    const tables = new Map();
    const ripNodes = context.nodes.filter((n) => n.running && isRoutingNode(n) && n.protocols?.RIP && readRipStore(n).networks.length);
    if (!ripNodes.length) return tables;

    const localNets = new Map();
    ripNodes.forEach((node) => {
      const routeMap = new Map();
      const owned = new Set();
      node.interfaces.forEach((iface) => {
        if (!interfaceLinkOperational(context, node, iface)) return;
        const prefix = maskToPrefix(iface.mask || "24");
        const dest = networkAddressOf(iface.ip, iface.mask || "24");
        const mask = maskToDotted(prefix);
        const key = `${dest}/${prefix}`;
        owned.add(key);
        if (ripInterfaceDeclared(context, node, iface)) {
          routeMap.set(key, [{ dest, mask, prefix, cost: 0, nextHop: "", outIface: iface.name, learnedFrom: node.id, direct: true }]);
        }
      });
      localNets.set(node.id, owned);
      tables.set(node.id, routeMap);
    });

    const adjacencies = [];
    const ripIdSet = new Set(ripNodes.map((n) => n.id));
    // 从通告的发送端枚举，Hybrid VLAN 的单向可达性不能反推。静默口仍接收更新。
    ripNodes.forEach((sender) => {
      const declaredIfaces = sender.interfaces.filter((iface) => ripInterfaceDeclared(context, sender, iface) && !ripInterfaceSilent(sender, iface));
      if (!declaredIfaces.length) return;
      const peers = discoverL2Reachable(context, sender, declaredIfaces, (peer) => peer.id !== sender.id && ripIdSet.has(peer.id), canDeliverRoutingUpdate);
      peers.forEach(({ targetNode: receiver, txIface, rxIface }) => {
        if (!ripInterfaceDeclared(context, receiver, rxIface) || !ripCanReceiveFrom(sender, receiver)) return;
        adjacencies.push({ receiver, sender, outIface: rxIface, nextHop: txIface.ip, linkIface: txIface });
      });
    });

    for (let round = 0; round < 16; round += 1) {
      let changed = false;
      adjacencies.forEach(({ receiver, sender, outIface, nextHop, linkIface }) => {
        const senderTable = tables.get(sender.id);
        const recvTable = tables.get(receiver.id);
        const recvOwned = localNets.get(receiver.id);
        const rip = readRipStore(sender);
        const v1 = rip.version !== "2";
        const linkMajor = classfulInfo(linkIface.ip)?.major || "";
        senderTable.forEach((entries) => {
          entries.forEach((entry) => {
            // 广播网的水平分割面向整个入接口。其他邻居也不能收到经同一接口学来的路由。
            if (entry.learnedFrom === receiver.id || (!entry.direct && entry.outIface === linkIface.name)) return;
            const newCost = entry.cost + 1;
            if (newCost > 15) return;
            let dest = entry.dest;
            let mask = entry.mask;
            let prefix = entry.prefix;
            // 默认水平分割下 RIP-2 保留掩码，summary always 只汇总跨主类的更具体前缀。
            if (v1 || (rip.summaryAlways && !rip.undoSummary)) {
              const info = classfulInfo(dest);
              if (info && info.major !== linkMajor && (v1 || prefix > info.prefix)) {
                dest = info.major;
                mask = info.mask;
                prefix = info.prefix;
              } else if (v1 && prefix !== 32 && (prefix !== maskToPrefix(linkIface.mask) || prefix !== maskToPrefix(outIface.mask))) {
                // RIP-1 更新不携带掩码。同主类内不能在不同长度的子网上直接传递 VLSM 前缀。
                return;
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

  function computeRipRoutesForNode(snapshot, nodeId, ripTables = null) {
    const table = (ripTables || computeRipRoutingTables(snapshot)).get(nodeId);
    if (!table) return [];
    const routes = [];
    table.forEach((entries) => {
      entries.forEach((entry) => {
        if (!entry.direct) routes.push(entry);
      });
    });
    return routes.sort((a, b) => a.dest.localeCompare(b.dest) || a.prefix - b.prefix);
  }

  function ospfAreaId(area) {
    const text = String(area ?? "0");
    if (isValidIpv4(text)) return ipToNumber(text);
    return /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : null;
  }

  function ospfAreaFor(node, iface) {
    const ospf = node.ospf;
    if (iface.ospf) return ospfAreaId(iface.ospf.area);
    const match = ospf.networks.find((rule) => {
      if (!isValidIpv4(rule.network) || !(rule.wildcard === "0" || isValidIpv4(rule.wildcard))) return false;
      if (!ipMatchesWildcard(iface.ip, rule.network, rule.wildcard)) return false;
      // 全零按单地址激活。普通连续反掩码须覆盖整个接口子网，非连续通配保留逐位匹配。
      const wildcard = ipToNumber(rule.wildcard);
      return !wildcard || (wildcard & (wildcard + 1)) !== 0 || maskToPrefix(iface.mask) >= Math.clz32(wildcard);
    });
    if (match) return ospfAreaId(match.area);
    if (!ospf.process && !ospf.networks.length && !ospf.areas.length && !node.interfaces.some((p) => p.ospf)) return 0;
    return null;
  }

  function ospfLoopback(iface) {
    return /^loopback\d+$/.test(normalizeInterfaceName(iface.name));
  }

  function ospfInterfaceCost(iface) {
    const cost = Number(iface.ospfCost);
    if (cost > 0) return cost;
    return ospfLoopback(iface) ? 0 : 1;
  }

  function ospfRouterId(node) {
    if (node.ospf?.routerId) return node.ospf.routerId;
    // 教学模型从当前配置取值，不把推导出的 ID 写回工程。链路故障不会改变已配置的 IP。
    let loopback = "", physical = "";
    for (const iface of node.interfaces || []) {
      if (!isValidUnicastIpv4(iface.ip)) continue;
      if (ospfLoopback(iface)) {
        if (!loopback || ipToNumber(iface.ip) > ipToNumber(loopback)) loopback = iface.ip;
      } else if (!physical || ipToNumber(iface.ip) > ipToNumber(physical)) physical = iface.ip;
    }
    return loopback || physical || "0.0.0.0";
  }

  const ospfSnapshots = new WeakMap();
  function ospfTopology(snapshot, cacheKey = null) {
    const context = createContext(snapshot);
    if (cacheKey && ospfSnapshots.has(cacheKey)) return ospfSnapshots.get(cacheKey);
    const graph = new Map();
    for (const node of context.nodes) {
      if (!node.running || !isRoutingNode(node) || !node.protocols.OSPF) continue;
      const areas = new Map();
      for (const iface of node.interfaces.filter((item) => interfaceLinkOperational(context, node, item))) {
        const area = ospfAreaFor(node, iface);
        if (area !== null) areas.set(iface, area);
      }
      if (areas.size) graph.set(node.id, { node, areas, routerId: ospfRouterId(node), backbone: [...areas.values()].includes(0), edges: [], routes: null });
    }
    for (const { node, areas, edges, routerId } of graph.values()) {
      const peers = discoverL2Reachable(context, node, [...areas.keys()], (n) => graph.has(n.id), canDeliverRoutingUpdate);
      for (const { targetNode, txIface, rxIface } of peers) {
        const target = graph.get(targetNode.id);
        const area = areas.get(txIface);
        if (area !== target.areas.get(rxIface) || maskToPrefix(txIface.mask) !== maskToPrefix(rxIface.mask)) continue;
        if (routerId === target.routerId) continue;
        edges.push({ target, area, txIface, rxIface });
      }
    }
    for (const vertex of graph.values()) {
      vertex.edges = vertex.edges.filter((edge) => edge.target.edges.some((r) => r.target === vertex && r.txIface === edge.rxIface && r.rxIface === edge.txIface));
    }
    if (cacheKey) ospfSnapshots.set(cacheKey, graph);
    return graph;
  }

  function ospfRoutes(snapshot, node, cacheKey = null) {
    const context = createContext(snapshot);
    if (!node.protocols.OSPF || !node.running) return [];
    const root = ospfTopology(context, cacheKey).get(node.id);
    return root ? computeOspfRoutes(context, root) : [];
  }

  function computeOspfRoutes(context, root) {
    if (root.routes) return root.routes;
    const { node } = root;
    const routes = new Map();
    const prefixKey = (iface) => `${networkAddressOf(iface.ip, iface.mask)}/${maskToPrefix(iface.mask)}`;
    const local = new Set(node.interfaces.filter((iface) => interfaceLinkOperational(context, node, iface)).map(prefixKey));
    function consider(entry, internal) {
      const key = `${entry.dest}/${entry.prefix}`;
      if (local.has(key)) return;
      const best = routes.get(key);
      if (best?.internal && !internal) return;
      if (!best || internal !== best.internal || entry.cost < best.entries[0].cost) {
        routes.set(key, { internal, entries: [entry] });
      } else if (entry.cost === best.entries[0].cost && !best.entries.some((r) => r.nextHop === entry.nextHop)) {
        best.entries.push(entry);
      }
    }

    const queue = root.edges.map((edge) => ({ edge, first: edge, distance: ospfInterfaceCost(edge.txIface), intraArea: true }));
    const visited = new Set();
    while (queue.length) {
      queue.sort((a, b) => b.distance - a.distance);
      const { edge, first, distance, intraArea } = queue.pop();
      const vertex = edge.target;
      const nextHop = first.rxIface.ip;
      const id = `${vertex.node.id}|${edge.area}|${nextHop}|${intraArea}`;
      if (visited.has(id)) continue;
      visited.add(id);
      const outIface = first.txIface.name;
      const border = !root.backbone && vertex.backbone;
      for (const [iface, area] of vertex.areas) {
        if (area !== edge.area && edge.area !== 0 && !border) continue;
        const loopback = ospfLoopback(iface);
        consider({
          dest: loopback ? iface.ip : networkAddressOf(iface.ip, iface.mask),
          mask: loopback ? "32" : iface.mask,
          prefix: loopback ? 32 : maskToPrefix(iface.mask),
          cost: distance + ospfInterfaceCost(iface),
          nextHop,
          outIface
        }, intraArea && area === edge.area);
      }
      // 普通区域只能收到 ABR 已选中的路由，不能穿透它自行比较被淘汰的备选。
      // 只从普通节点调用骨干节点，后者不会再递归。向来源区域不回告。
      if (border) {
        for (const summary of computeOspfRoutes(context, vertex)) {
          if (vertex.areas.get(findInterface(vertex.node, summary.outIface)) === edge.area) continue;
          consider({ ...summary, cost: distance + summary.cost, nextHop, outIface }, false);
        }
      }
      for (const next of vertex.edges) {
        // 骨干可进入目的区域，普通区域不能再接回另一段骨干。
        if (next.target !== root && (edge.area === next.area || edge.area === 0)) {
          queue.push({ edge: next, first, distance: distance + ospfInterfaceCost(next.txIface),
            intraArea: intraArea && next.area === edge.area });
        }
      }
    }
    root.routes = [...routes.values()].flatMap((route) => route.entries);
    return root.routes;
  }

  function ospfRouteLines(snapshot, node) {
    return ospfRoutes(snapshot, node).map((r) => `${r.dest}/${r.prefix} OSPF Pre 10 Cost ${r.cost} via ${r.nextHop} ${r.outIface}`);
  }

  // 设备单进程模型允许仅从接口启用。全局段存在时以该段为准。
  function ospfProcessId(node) {
    return Number(node.ospf?.process || node.interfaces?.find(iface => iface.ospf?.process)?.ospf.process || 1);
  }

  function displayOspfText(snapshot, node, command) {
    if (command === "display ospf routing") return ospfRouteLines(snapshot, node).join("\n") || "No OSPF route found.";
    const vertex = ospfTopology(snapshot).get(node.id);
    const peers = vertex?.edges || [];
    const header = `OSPF Process ${ospfProcessId(node)} with Router ID ${ospfRouterId(node)}`;
    if (command === "display ospf interface" || command === "display ospf interface brief") {
      const rows = Array.from(vertex?.areas || [], ([iface, area]) =>
        `${iface.name}  ${iface.ip}  Area ${area}  Cost ${ospfInterfaceCost(iface)}  Peers ${peers.filter(edge => edge.txIface === iface).length}`);
      return [header, ...(rows.length ? rows : ["No OSPF interface found."])].join("\n");
    }
    if (command === "display ospf peer brief") {
      const rows = peers.map(edge => `${edge.area}  ${edge.txIface.name}  ${edge.target.routerId}  Full  ${edge.rxIface.ip}`);
      return [header, "Area  Interface  Neighbor ID  State  Address", ...rows, `Total peers: ${peers.length}`].join("\n");
    }
    return [header, ...(peers.length ? peers.map((edge) =>
      `${edge.target.node.name} Full ${edge.rxIface.ip} ${edge.txIface.name} Area ${edge.area}`) : ["No peer found."])].join("\n");
  }

  const nextHopReachabilitySnapshots = new WeakMap();
  function reachableRoutingNextHops(snapshot, node, cacheKey) {
    const context = createContext(snapshot);
    let cache = cacheKey ? nextHopReachabilitySnapshots.get(cacheKey) : null;
    if (cache?.has(node.id)) return cache.get(node.id);
    const set = new Set(
      discoverL2Reachable(context, node, null, (cand) => cand.id !== node.id && isRoutingNode(cand))
        .map((item) => item.rxIface.ip)
    );
    if (cacheKey) {
      if (!cache) { cache = new Map(); nextHopReachabilitySnapshots.set(cacheKey, cache); }
      cache.set(node.id, set);
    }
    return set;
  }

  function staticRouteNextHopUsable(snapshot, node, route, cacheKey = null, options = {}) {
    if (!node?.running || !isRouteDisplayable(route)) return false;
    const ripTables = typeof cacheKey?.get === "function" ? cacheKey : null;
    return resolveRouteNextHops(createContext(snapshot), node, route.dest, ripTables, options, route).size > 0;
  }

  function bestRouteNextHops(snapshot, node, destIp, ripTables = null, options = {}) {
    return resolveRouteNextHops(createContext(snapshot), node, destIp, ripTables, options);
  }

  // 对非直连静态网关再查本机路由表。只传递实际相邻地址，外层目的仍用原路由的前缀和优先级。
  function resolveRouteNextHops(context, node, destIp, ripTables, options, onlyRoute = null) {
    const routes = node.routes || [];
    const stack = [{ ip: destIp, routes: onlyRoute ? [onlyRoute] : routes, index: 0, candidates: [] }];
    const pending = new Set([destIp]), resolved = new Map();
    let rip, ospf, adjacent;
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const recursive = stack.length > 1;
      if (frame.index < frame.routes.length) {
        const route = frame.routes[frame.index++];
        if (!node.running || !routeMatchesIp(route, frame.ip) || !isRouteDisplayable(route)) continue;
        const prefix = maskToPrefix(route.mask), gateway = route.nextHop;
        // 本机地址、循环依赖和用缺省路由迭代网关都不能形成有效的下一级邻接。
        if ((recursive && !prefix) || node.interfaces.some(iface => iface.ip === gateway)) continue;
        if (!resolved.has(gateway)) {
          const connected = node.interfaces.some(iface => sameSubnet(iface.ip, iface.mask, gateway)
            && interfaceLinkOperational(context, node, iface));
          if (connected) {
            const isolated = !options.forwarding && !context.linksAt(node.id).length;
            adjacent ||= reachableRoutingNextHops(context, node, ripTables);
            resolved.set(gateway, isolated || adjacent.has(gateway) ? [gateway] : []);
          } else {
            if (pending.has(gateway)) continue;
            pending.add(gateway);
            frame.index--;
            stack.push({ ip: gateway, routes, index: 0, candidates: [] });
            continue;
          }
        }
        for (const nextHop of resolved.get(gateway)) {
          frame.candidates.push({ prefix, pref: staticPreference(route), cost: 0, nextHop });
        }
        continue;
      }
      if (recursive || !onlyRoute) {
        rip ||= computeRipRoutesForNode(context, node.id, ripTables);
        ospf ||= ospfRoutes(context, node, ripTables);
        for (const [entries, pref] of [[rip, 100], [ospf, 10]]) {
          for (const route of entries) {
            if ((recursive && !route.prefix) || !ipInNetwork(frame.ip, route.dest, route.mask)) continue;
            if (recursive) {
              adjacent ||= reachableRoutingNextHops(context, node, ripTables);
              if (!adjacent.has(route.nextHop)) continue;
            }
            frame.candidates.push({ prefix: route.prefix, pref, cost: route.cost, nextHop: route.nextHop });
          }
        }
      }
      const hops = selectRouteNextHops(context, node, frame.ip, frame.candidates, options.forwarding && !recursive && !onlyRoute);
      if (!recursive) return hops;
      resolved.set(frame.ip, hops);
      pending.delete(frame.ip);
      stack.pop();
    }
  }

  function selectRouteNextHops(context, node, destIp, candidates, forwarding) {
    if (!candidates.length) return new Set();
    candidates.sort((a, b) => (b.prefix - a.prefix) || (a.pref - b.pref) || (a.cost - b.cost));
    const top = candidates[0];
    // 直连与经下一跳的路径也要比较前缀。只认实际可达的直连对端，闲置或断开的同网段口不压住备路。
    if (forwarding && node.interfaces.some(iface => isActiveIpInterface(iface)
        && maskToPrefix(iface.mask || "24") >= top.prefix && sameSubnet(iface.ip, iface.mask, destIp))) {
      const peers = discoverL2Reachable(context, node, null, peer => peer.interfaces.some(iface => iface.ip === destIp));
      if (peers.some(peer => peer.rxIface.ip === destIp && maskToPrefix(peer.txIface.mask || "24") >= top.prefix)) {
        return new Set([destIp]);
      }
    }
    return new Set(
      candidates
        .filter((c) => c.prefix === top.prefix && c.pref === top.pref && c.cost === top.cost)
        .map((c) => c.nextHop)
    );
  }

  function dynamicRouteAlongPath(node, destIp, pathNodes = [], index = 0) {
    const routed = pathNodes.slice(index).filter((item) => isRoutingNode(item) && item.interfaces.some(isActiveIpInterface));
    if (!routed.length) return false;
    return ["ISIS", "BGP"].some((protocol) =>
      node.protocols?.[protocol]
      && routed.every((item) => item.protocols?.[protocol])
      && routed.some((item) => item.interfaces.some((iface) => isActiveIpInterface(iface) && sameSubnet(iface.ip, iface.mask, destIp)))
    );
  }

  function nodeCanRouteTo(snapshot, node, destIp, peers, pathNodes, index, ripTables = null) {
    const best = bestRouteNextHops(snapshot, node, destIp, ripTables, { forwarding: true });
    if (best.size) return peers.some((peer) => best.has(peer.ip));
    if (peers.some((iface) => iface.ip === destIp)) return true;
    if (dynamicRouteAlongPath(node, destIp, pathNodes, index)) return true;
    return false;
  }

  function pathCanVisit(snapshot, path, nextId, node) {
    const context = createContext(snapshot);
    const previous = path.lastIndexOf(nextId);
    if (previous < 0) return true;
    return ["switch", "hub"].includes(node.type) && path.indexOf(nextId) === previous
      && path.slice(previous + 1).some((id) => isRoutingNode(context.getNode(id)));
  }

  function findPathByLinkPredicate(snapshot, sourceId, destId, predicate, accept = null) {
    const context = createContext(snapshot);
    if (!sourceId || !destId) return [];
    const queue = [[sourceId]];
    const seen = new Set([sourceId]);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const path = queue[cursor];
      const last = path[path.length - 1];
      if (last === destId) {
        if (!accept || accept(path)) return path;
        continue;
      }
      if (path.length > 1 && isEndpointNode(context.getNode(last))) continue;
      const links = context.linksOf(last, predicate);
      for (const link of links) {
        const next = link.a === last ? link.b : link.a;
        const nextNode = context.getNode(next);
        if (!nextNode?.running || (accept ? !pathCanVisit(context, path, next, nextNode) : seen.has(next))) continue;
        seen.add(next);
        queue.push(path.concat(next));
      }
    }
    return [];
  }

  function findTrafficPath(snapshot, sourceId, destId) {
    const context = createContext(snapshot);
    return findPathByLinkPredicate(context, sourceId, destId, context.linkUsableForTraffic);
  }

  function findPhysicalPath(snapshot, sourceId, destId) {
    const context = createContext(snapshot);
    return findPathByLinkPredicate(context, sourceId, destId, (link) => context.linkEffectiveStatus(link) === "up");
  }

  function requiresDirectPath(context, source, src, dst, ripTables) {
    if (!sameSubnet(src.ip, src.mask, dst.ip) || !sameSubnet(dst.ip, dst.mask, src.ip)) return false;
    if (!isRoutingNode(source)) return true;
    const best = bestRouteNextHops(context, source, dst.ip, ripTables, { forwarding: true });
    return !best.size || best.has(dst.ip);
  }

  function analyzePathSegments(snapshot, path, options = {}) {
    const context = createContext(snapshot);
    if (path.length < 2) return { reason: "没有可达链路路径", segments: [] };
    const nodes = path.map(context.getNode);
    const source = nodes[0];
    const dest = nodes[nodes.length - 1];
    const sourceIp = options.sourceIp || primaryIp(source);
    const destIp = options.destIp || primaryIp(dest);
    const src = source?.interfaces.find((iface) => iface.ip === sourceIp);
    const dst = dest?.interfaces.find((iface) => iface.ip === destIp);
    if (!isActiveIpInterface(src)) return { reason: `${source?.name || "?"} 没有可用的源 IP 地址`, segments: [] };
    if (!isActiveIpInterface(dst)) return { reason: `${dest?.name || "?"} 没有可用的目的 IP 地址`, segments: [] };
    if (sourceIp === destIp) return { reason: "源和目的 IP 地址重复", segments: [] };

    const ripTables = options.ripTables || computeRipRoutingTables(context);
    const direct = requiresDirectPath(context, source, src, dst, ripTables);
    const segments = [];
    let start = 0;
    let skippedL3Reason = "";
    for (let i = 1; i < nodes.length; i += 1) {
      const link = context.linkBetween(path[i - 1], path[i]);
      if (!link) return { reason: "链路不存在", segments };
      const left = nodes[start];
      const right = nodes[i];
      if (i < nodes.length - 1) {
        if (!isRoutingNode(right)) continue;
        if (right.type === "l3switch" && (direct || !right.interfaces.some(isActiveIpInterface))) continue;
        if (direct) return { reason: "同网段终端不在同一二层网络", segments };
      }

      const allowedLocal = !isRoutingNode(left) ? [src] : null;
      const allowedRemote = !isRoutingNode(right) ? [dst] : null;
      const { pairs, l2Delivered } = evaluateL2Segment(context, nodes, start, i, allowedLocal, allowedRemote);
      if (right.type === "l3switch" && i < nodes.length - 1) {
        const nextHops = isRoutingNode(left) ? bestRouteNextHops(context, left, destIp, ripTables, { forwarding: true }) : new Set([left.gateway]);
        if (!pairs.some((pair) => nextHops.has(pair.remote.ip))
          && !(isRoutingNode(left) && !nextHops.size && pairs.length && dynamicRouteAlongPath(left, destIp, nodes, start))) {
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
      // 默认网关只约束终端发出的跨网段报文。回程从对端独立选路，允许两个方向使用不同网关。
      if (!isRoutingNode(left) && !sameSubnet(sourceIp, src.mask, destIp)) {
        filtered = filtered.filter((pair) => isRoutingNode(right) && pair.remote.ip === left.gateway);
        if (!filtered.length) return { reason: `${left.name} 缺少可用默认网关`, segments };
      }
      if (!filtered.length) return { reason: `${left.name} 与 ${right.name} 没有同 VLAN、同网段的可用接口`, segments };
      const canRoute = (pair) => !isRoutingNode(left)
        || nodeCanRouteTo(context, left, destIp, [pair.remote], nodes, start, ripTables);
      const selected = filtered.find(pair => pair.remote.ip === destIp && canRoute(pair))
        || filtered.find(pair => pair.remote.ip !== destIp && canRoute(pair));
      if (!selected) {
        return { reason: `${left.name} 缺少到 ${destIp} 的可用直连、动态或静态路由`, segments };
      }
      segments.push({ start, end: i, txIface: selected.local, rxIface: selected.remote, ingress: selected.ingress });
      start = i;
      skippedL3Reason = "";
    }
    return { reason: "", segments };
  }

  function routeFailureReason(snapshot, path, options = {}) {
    return analyzePathSegments(snapshot, path, options).reason;
  }

  function findPath(snapshot, sourceId, destId, options = {}, trace = null) {
    const context = createContext(snapshot);
    if (!sourceId || !destId || sourceId === destId) return [];
    const source = context.getNode(sourceId);
    const dest = context.getNode(destId);
    if (!source?.running || !dest?.running) return [];
    const sourceIp = options.sourceIp || primaryIp(source);
    const destIp = options.destIp || primaryIp(dest);
    const src = source.interfaces.find((iface) => iface.ip === sourceIp);
    const dst = dest.interfaces.find((iface) => iface.ip === destIp);
    if (!isActiveIpInterface(src) || !isActiveIpInterface(dst) || sourceIp === destIp) return [];

    const ripTables = options.ripTables || computeRipRoutingTables(context);
    const direct = requiresDirectPath(context, source, src, dst, ripTables);
    // 对固定目的地址，常规三层转发的后继只取决于当前节点。按首次入队去重，而非为每条等价前缀展开整棵子树。
    const queuedRouters = new Set([sourceId]);
    const queue = [{ nodeId: sourceId, path: [sourceId], visitedL3: new Set([sourceId]), pathDependent: false }];
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      const left = context.getNode(current.nodeId);
      let best;
      const allowedLocal = !isRoutingNode(left) ? [src] : null;
      const reachable = discoverL2Reachable(
        context,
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
          } else if (!isRoutingNode(right) || cand.rxIface.ip !== left.gateway) {
            continue;
          }
        }
        if (right.id === destId) {
          if (!isRoutingNode(right) && cand.rxIface !== dst) continue;
          const fullPath = current.path.concat(cand.pathFragment.slice(1));
          const analyzed = analyzePathSegments(context, fullPath, { ...options, ripTables });
          if (!analyzed.reason) {
            if (trace) Object.assign(trace, analyzed);
            return fullPath;
          }
          continue;
        }
        if (direct) continue;
        let pathDependent = current.pathDependent;
        if (isRoutingNode(left)) {
          best ??= bestRouteNextHops(context, left, destIp, ripTables, { forwarding: true });
          const hasExact = best.has(cand.rxIface.ip);
          const hasDynamic = !best.size && ["ISIS", "BGP"].some((proto) => left.protocols?.[proto] && right.protocols?.[proto]);
          if (!hasExact && !hasDynamic) continue;
          if (hasDynamic) pathDependent = true;
        }
        // 与 analyzePathSegments 一致：中继只有可能充当本段实际下一跳时才值得保留不同前缀。
        // 无三层地址、仅异网管理地址的交换机不会改变分段，否则等价路径会在后续各层成倍展开。
        if (!pathDependent && cand.pathFragment.length > 2) {
          pathDependent = cand.pathFragment.slice(1, -1).some(id => {
            const relay = context.getNode(id);
            return relay?.type === "l3switch" && relay.interfaces.some(iface => isActiveIpInterface(iface)
              && (best ? best.has(iface.ip) : iface.ip === left.gateway));
          });
        }
        if (!pathDependent) {
          if (queuedRouters.has(right.id)) continue;
          queuedRouters.add(right.id);
        }
        const nextVisited = new Set(current.visitedL3);
        nextVisited.add(right.id);
        queue.push({
          nodeId: right.id,
          path: current.path.concat(cand.pathFragment.slice(1)),
          pathDependent,
          visitedL3: nextVisited
        });
      }
    }
    return [];
  }

  function endpointSourceIp(context, source, destIp) {
    const active = source.interfaces.filter(isActiveIpInterface);
    if (active.length < 2) return active[0]?.ip;
    const connected = new Set(context.linksOf(source.id, context.linkUsableForTraffic)
      .map(link => normalizeInterfaceName(link.a === source.id ? link.aPort : link.bPort)));
    const candidates = active.filter(iface => connected.has(normalizeInterfaceName(iface.name)))
      .sort((a, b) => maskToPrefix(b.mask) - maskToPrefix(a.mask));
    // 直连优先，再找默认网关所在网卡。选源不替代实际的链路、路由和回程检查。
    const match = ip => candidates.find(iface => sameSubnet(iface.ip, iface.mask, ip));
    return (match(destIp) || match(source.gateway))?.ip;
  }

  function normalizeFlowIps(snapshot, source, dest, flow = {}, forward = {}) {
    const context = createContext(snapshot);
    const destIp = flow.destIp || primaryIp(dest);
    let sourceIp = flow.sourceIp;
    if (!sourceIp && source?.running && destIp && isEndpointNode(source)) {
      sourceIp = endpointSourceIp(context, source, destIp);
    } else if (!sourceIp && source?.running && isValidIpv4(destIp) && isRoutingNode(source)) {
      // 末端停机或远端地址尚未分配，上游 TTL 探测仍从本地路由实际选定的出接口发出。
      const peers = discoverL2Reachable(context, source, null, (n) => n === dest || isRoutingNode(n));
      const direct = peers.find((p) => p.targetNode === dest && p.rxIface.ip === destIp);
      const best = bestRouteNextHops(context, source, destIp, flow.ripTables, { forwarding: true });
      sourceIp = (best.size ? peers.find((p) => best.has(p.rxIface.ip)) : direct)?.txIface.ip;
      // 首个等价邻居未必能走到终点，直连地址也可能有更具体的路由。复用一次去程搜索，
      // 只按实际出接口修正自动源，不能因 ACL、丢包或回程失败而重选。
      if (dest?.running) {
        forward.path = findPath(context, source.id, dest.id, { ...flow, sourceIp, destIp }, forward);
        if (forward.path.length) sourceIp = forward.segments[0].txIface.ip;
      }
    }
    return { ...flow, sourceIp: sourceIp || primaryIp(source), destIp };
  }

  // 按 networkRev 门控的可选路由表缓存（设备坐标拖动不触发失效）
  function createRoutingCache() {
    let cachedRevision = -1;
    let cachedSignature = "";
    let cachedRipTables = null;
    function signature(context) {
      let s = `${context.nodes.length}|${context.links.length}|${context.running ? 1 : 0}:`;
      for (let i = 0; i < context.links.length; i += 1) {
        const l = context.links[i];
        s += `${l.a}-${l.b}:${l.status}:${canDeliverRoutingUpdate(l)};`;
      }
      return s;
    }
    function getRipTables(snapshot) {
      const context = createContext(snapshot);
      const signatureKey = signature(context);
      if (cachedRipTables && cachedRevision === context.networkRev && cachedSignature === signatureKey) return cachedRipTables;
      cachedRipTables = computeRipRoutingTables(context);
      cachedRevision = context.networkRev;
      cachedSignature = signatureKey;
      return cachedRipTables;
    }
    function invalidate() {
      cachedRevision = -1;
      cachedSignature = "";
      cachedRipTables = null;
    }
    return { getRipTables, invalidate, getCachedRev: () => cachedRevision };
  }

  ns.Engine = ns.Engine || {};
  ns.Engine.Routing = {
    staticPreference,
    routeMaskKey,
    parseStaticRouteCommand,
    isRouteDisplayable,
    staticRouteConfigLine,
    routeMatchesIp,
    readRipStore,
    ripInterfaceSilent,
    interfaceLinkOperational,
    ripInterfaceDeclared,
    ripCanReceiveFrom,
    computeRipRoutingTables,
    computeRipRoutesForNode,
    ospfAreaId,
    ospfAreaFor,
    ospfTopology,
    ospfRoutes,
    ospfRouteLines,
    ospfProcessId,
    displayOspfText,
    reachableRoutingNextHops,
    staticRouteNextHopUsable,
    bestRouteNextHops,
    dynamicRouteAlongPath,
    nodeCanRouteTo,
    pathCanVisit,
    findPathByLinkPredicate,
    findTrafficPath,
    findPhysicalPath,
    analyzePathSegments,
    routeFailureReason,
    findPath,
    normalizeFlowIps,
    createRoutingCache,
    routeDisplayable: isRouteDisplayable
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
