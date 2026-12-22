(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Graph) throw new Error("EnspLab.Engine.L2 依赖 Utils 与 Graph。");
  const {
    normalizeInterfaceName, normalizeMac, formatVrpMac, nodeMac,
    isActiveIpInterface, sameSubnet, ensureMacVlans,
    isEndpointNode, isRoutingNode, isFrameRelayNode
  } = ns.Utils;
  const { createTopologyIndex, findInterface, linkEffectiveStatus: graphLinkEffectiveStatus, linkCableDiagnostic: graphLinkCableDiagnostic } = ns.Graph;

  function parseVlanId(token) {
    const text = String(token ?? "").trim();
    const value = Number(text);
    return /^\d+$/.test(text) && value >= 1 && value <= 4094 ? String(value) : "";
  }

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
    const value = Number(id);
    return list.some((token) => {
      if (token === "*" || String(token) === id) return true;
      // 与合并、撤销使用同一套成员判定，旧 v2 的单值 010 和区间 010-020 都包含 VLAN 10。
      const range = vlanBounds(token);
      return range && range[0] <= value && value <= range[1];
    });
  }

  function parseVlanList(text, compact = false) {
    const input = String(text ?? "").trim().toLowerCase();
    if (input === "all") return ["*"];
    const parts = input.replace(/\s+(?:to|-)\s+/g, "-").split(/\s+/);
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

  function readMacVlans(node) {
    return ensureMacVlans({ macVlans: node.macVlans });
  }

  function switchIngressVlan(node, iface, frame, srcMac = "", peerNode = null, peerIface = null) {
    const linkType = String(iface?.linkType || "access").toLowerCase();
    if (frame.tagged) {
      const v = String(frame.vlan || "");
      if (!v) return null;
      if (linkType === "hybrid") return hybridAllowsVlan(iface, v) ? v : null;
      if (linkType === "trunk") return trunkAllowsVlan(iface, v) ? v : null;
      if (linkType === "access" && v === interfacePvid(iface)) return parseVlanId(v) || null;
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
        const hit = readMacVlans(node).find((item) => normalizeMac(item.mac) === srcMac);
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
        const sent = vlanBounds(frame.vlan);
        const linkType = String(iface.linkType || "access").toLowerCase();
        const allowed = linkType === "trunk" ? trunkVlanList(iface)
          : linkType === "hybrid" ? [...(iface.hybridTagged || []), ...(iface.hybridUntagged || [])]
          : linkType === "access" ? [interfacePvid(iface)] : [];
        return allowed.some((token) => {
          const received = vlanBounds(token);
          return sent && received && sent[0] <= received[1] && received[0] <= sent[1];
        });
      }
      const mac = isEndpointNode(peerNode) || isRoutingNode(peerNode) ? nodeMac(peerNode) : "";
      if (switchIngressVlan(node, iface, frame, mac, peerNode, peerIface) !== null) return true;
      if (!frame.tagged && String(iface.linkType || "").toLowerCase() === "hybrid" && iface.macVlanEnabled) {
        return readMacVlans(node).some((item) => hybridAllowsVlan(iface, item.vlan));
      }
      return false;
    }
    const parent = `${normalizeInterfaceName(iface.name)}.`;
    const subs = (node.interfaces || []).filter((item) => item.dot1q && item.status !== "down" && normalizeInterfaceName(item.name).startsWith(parent));
    if (subs.length) {
      if (frame.tagged) return subs.some((item) => listAllowsVlan([frame.vlan], item.dot1q));
      return isActiveIpInterface(iface);
    }
    if (iface.dot1q) return frame.tagged && listAllowsVlan([frame.vlan], iface.dot1q);
    if (frame.tagged) return false;
    if (isEndpointNode(node) && String(iface.vlan || "1") !== "1" && peerNode && ["switch", "l3switch"].includes(peerNode.type)
      && String(peerIface?.linkType || "access").toLowerCase() === "access") {
      return String(iface.vlan) === String(peerIface.vlan || "1");
    }
    return true;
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

  function adjacentInterfaces(left, right) {
    return left.ip !== right.ip && sameSubnet(left.ip, left.mask, right.ip) && sameSubnet(right.ip, right.mask, left.ip);
  }

  function txCandidatesFromLink(node, link, allowedIfaces = null) {
    const portName = link.a === node.id ? link.aPort : link.bPort;
    const port = findInterface(node, portName);
    if (!port || port.status === "down") return [];
    const portNorm = normalizeInterfaceName(port.name);
    const pool = allowedIfaces || node.interfaces.filter(isActiveIpInterface);
    const list = [];
    pool.forEach((iface) => {
      if (!isActiveIpInterface(iface)) return;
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
    const port = findInterface(node, portName);
    if (!port || port.status === "down") return [];
    const portNorm = normalizeInterfaceName(port.name);
    const pool = allowedIfaces || node.interfaces.filter(isActiveIpInterface);
    const hits = [];
    if (node.type === "l3switch") {
      if (!frame.tagged) {
        const phys = pool.find((iface) => isActiveIpInterface(iface) && normalizeInterfaceName(iface.name) === portNorm);
        if (phys) hits.push(phys);
      }
      const inVlan = switchIngressVlan(node, port, frame, srcMac, prevNode, prevIface);
      if (inVlan) {
        pool.forEach((iface) => {
          if (!isActiveIpInterface(iface)) return;
          const match = normalizeInterfaceName(iface.name).match(/^vlanif(\d+)$/);
          if (match && match[1] === inVlan) hits.push(iface);
        });
      }
      return hits;
    }
    if (frame.tagged) {
      pool.forEach((iface) => {
        if (!isActiveIpInterface(iface) || String(iface.dot1q || "") !== String(frame.vlan)) return;
        const name = normalizeInterfaceName(iface.name);
        if (name === portNorm || name.startsWith(`${portNorm}.`)) hits.push(iface);
      });
      return hits;
    }
    if (isEndpointNode(node) && String(port.vlan || "1") !== "1" && prevNode && ["switch", "l3switch"].includes(prevNode.type)
      && String(prevIface?.linkType || "access").toLowerCase() === "access" && String(port.vlan) !== String(prevIface.vlan || "1")) {
      return [];
    }
    const phys = pool.find((iface) => isActiveIpInterface(iface) && normalizeInterfaceName(iface.name) === portNorm && !iface.dot1q);
    if (phys) hits.push(phys);
    return hits;
  }

  // 无 DOM 拓扑计算上下文：基于给定快照提供 O(1) 查表、修订门控邻接索引与二层转发原语
  function createContext(snapshot) {
    if (snapshot && snapshot._isComputeContext) return snapshot;
    const nodes = snapshot?.nodes || [];
    const links = snapshot?.links || [];
    const running = Boolean(snapshot?.running);
    const seconds = Number(snapshot?.seconds) || 0;
    const networkRev = Number(snapshot?.networkRev) || 0;
    const learnedTables = snapshot?.learnedTables || new WeakMap();
    const nodeMap = new Map();
    for (let i = 0; i < nodes.length; i += 1) nodeMap.set(nodes[i].id, nodes[i]);
    const topoIndex = snapshot?.topoIndex || createTopologyIndex();

    const getNode = (id) => nodeMap.get(id);
    const linksAt = (nodeId) => topoIndex.getAdjacency(links, networkRev).get(nodeId) || [];
    const linksOf = (nodeId, predicate = null) => {
      const list = linksAt(nodeId);
      return predicate ? list.filter(predicate) : list;
    };
    const linkBetween = (aId, bId, predicate = null) => linksAt(aId).find((link) => {
      if (!((link.a === aId && link.b === bId) || (link.a === bId && link.b === aId))) return false;
      return predicate ? predicate(link) : true;
    }) || null;
    const linkEffectiveStatus = (link) => graphLinkEffectiveStatus(link, getNode);
    const linkVlanCompatible = (link) => {
      const a = getNode(link.a);
      const b = getNode(link.b);
      const aIface = a ? findInterface(a, link.aPort) : null;
      const bIface = b ? findInterface(b, link.bPort) : null;
      if (!aIface || !bIface) return false;
      const ab = sampleFramesFromPort(a, aIface).some((f) => portAcceptsSampleFrame(b, bIface, f, a, aIface));
      const ba = sampleFramesFromPort(b, bIface).some((f) => portAcceptsSampleFrame(a, aIface, f, b, bIface));
      return ab && ba;
    };
    const linkUsableForTraffic = (link) => {
      if (linkEffectiveStatus(link) !== "up") return false;
      const a = getNode(link.a);
      const b = getNode(link.b);
      if (!graphLinkCableDiagnostic(link, a, b).ok) return false;
      return linkVlanCompatible(link);
    };
    const linkDiagnostic = (link) => {
      const a = getNode(link.a);
      const b = getNode(link.b);
      if (!a || !b) return { physical: "down", traffic: "blocked", reason: "端点设备不存在" };
      if (link.status !== "up") return { physical: "down", traffic: "blocked", reason: "链路被手动关闭" };
      if (!a.running || !b.running) return { physical: "down", traffic: "blocked", reason: "链路两端设备需要启动" };
      const aPort = findInterface(a, link.aPort);
      const bPort = findInterface(b, link.bPort);
      if (!aPort || !bPort) return { physical: "down", traffic: "blocked", reason: "链路引用的设备接口不存在" };
      if (aPort?.status === "down") return { physical: "down", traffic: "blocked", reason: `${a.name} ${aPort.name} 已 shutdown` };
      if (bPort?.status === "down") return { physical: "down", traffic: "blocked", reason: `${b.name} ${bPort.name} 已 shutdown` };
      const cableDiagnostic = graphLinkCableDiagnostic(link, a, b);
      if (!cableDiagnostic.ok) return { physical: "up", traffic: "blocked", reason: cableDiagnostic.reason };
      if (!linkVlanCompatible(link)) return { physical: "up", traffic: "blocked", reason: `VLAN 不匹配（${a.name}:${formatAllowedVlans(aPort, a)} / ${b.name}:${formatAllowedVlans(bPort, b)}）` };
      return { physical: "up", traffic: "up", reason: "业务流量可通过" };
    };
    const firstTrafficBlock = (path = []) => {
      for (let index = 0; index < path.length - 1; index += 1) {
        const link = linkBetween(path[index], path[index + 1]);
        if (!link) continue;
        const diagnostic = linkDiagnostic(link);
        if (diagnostic.traffic !== "up") return diagnostic;
      }
      return null;
    };
    const interfaceToward = (node, peerId) => {
      const link = linkBetween(node.id, peerId, linkUsableForTraffic);
      if (!link) return null;
      return findInterface(node, link.a === node.id ? link.aPort : link.bPort);
    };

    return {
      _isComputeContext: true,
      nodes,
      links,
      running,
      seconds,
      networkRev,
      learnedTables,
      getNode,
      linksAt,
      linksOf,
      linkBetween,
      linkEffectiveStatus,
      linkVlanCompatible,
      linkUsableForTraffic,
      linkDiagnostic,
      firstTrafficBlock,
      interfaceToward
    };
  }

  function discoverL2Reachable(snapshot, startNode, allowedLocal, targetPredicate, linkPredicate = null) {
    const context = createContext(snapshot);
    const usable = linkPredicate ? (link) => linkPredicate(link) && context.linkUsableForTraffic(link) : context.linkUsableForTraffic;
    const results = [];
    const seenTargets = new Set();
    const srcMac = nodeMac(startNode);
    const queue = [];
    const visitedL2 = new Set();

    context.linksOf(startNode.id, usable).forEach((link) => {
      const nextId = link.a === startNode.id ? link.b : link.a;
      const nextNode = context.getNode(nextId);
      if (!nextNode?.running) return;
      const prevIface = findInterface(startNode, link.a === startNode.id ? link.aPort : link.bPort);
      txCandidatesFromLink(startNode, link, allowedLocal).forEach(({ txIface, frame }) => {
        queue.push({ txIface, frame, prevNode: startNode, prevIface, link, node: nextNode, path: [startNode.id, nextId] });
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
        context.linksOf(node.id, usable).forEach((outLink) => {
          if (outLink.id === link.id) return;
          const nextId = outLink.a === node.id ? outLink.b : outLink.a;
          const nextNode = context.getNode(nextId);
          if (!nextNode?.running || path.includes(nextId)) return;
          const outPort = findInterface(node, outLink.a === node.id ? outLink.aPort : outLink.bPort);
          queue.push({ txIface, frame, prevNode: node, prevIface: outPort, link: outLink, node: nextNode, path: path.concat(nextId) });
        });
        continue;
      }
      if (["switch", "l3switch"].includes(node.type)) {
        const inPort = findInterface(node, link.a === node.id ? link.aPort : link.bPort);
        const inVlan = switchIngressVlan(node, inPort, frame, srcMac, prevNode, prevIface);
        if (!inVlan) continue;
        const stateKey = `${txIface.name}|${node.id}|${inVlan}`;
        if (visitedL2.has(stateKey)) continue;
        visitedL2.add(stateKey);
        context.linksOf(node.id, usable).forEach((outLink) => {
          if (outLink.id === link.id) return;
          const nextId = outLink.a === node.id ? outLink.b : outLink.a;
          const nextNode = context.getNode(nextId);
          if (!nextNode?.running || path.includes(nextId)) return;
          const outPort = findInterface(node, outLink.a === node.id ? outLink.aPort : outLink.bPort);
          const outFrame = switchEgressFrame(outPort, inVlan);
          if (!outFrame) return;
          queue.push({ txIface, frame: outFrame, prevNode: node, prevIface: outPort, link: outLink, node: nextNode, path: path.concat(nextId) });
        });
      }
    }
    return results;
  }

  // 仅模拟到最后一跳的入站帧。学习表重验到本交换机为止，不能因下游故障清掉上游的有效行。
  function* framesAtLastLink(context, nodes, start, end, allowedLocal) {
    const left = nodes[start];
    const right = nodes[end];
    const firstLink = context.linkBetween(left.id, nodes[start + 1].id);
    if (!firstLink) return;
    const lastLink = context.linkBetween(nodes[end - 1].id, right.id);
    if (!lastLink) return;
    const srcMac = nodeMac(left);
    for (const { txIface, frame: initFrame } of txCandidatesFromLink(left, firstLink, allowedLocal)) {
      let frame = initFrame;
      const ingress = [];
      let prevNode = left;
      let prevIface = findInterface(left, firstLink.a === left.id ? firstLink.aPort : firstLink.bPort);
      let ok = true;
      for (let k = start + 1; k < end; k += 1) {
        const mid = nodes[k];
        const inLink = context.linkBetween(nodes[k - 1].id, mid.id);
        const outLink = context.linkBetween(mid.id, nodes[k + 1].id);
        if (!inLink || !outLink) { ok = false; break; }
        const inPort = findInterface(mid, inLink.a === mid.id ? inLink.aPort : inLink.bPort);
        const outPort = findInterface(mid, outLink.a === mid.id ? outLink.aPort : outLink.bPort);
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
      if (ok) yield { txIface, frame, srcMac, prevNode, prevIface, ingress, lastLink };
    }
  }

  function evaluateL2Segment(snapshot, nodes, start, end, allowedLocal = null, allowedRemote = null) {
    const context = createContext(snapshot);
    const right = nodes[end];
    const pairs = [];
    let l2Delivered = false;
    for (const { txIface, frame, srcMac, prevNode, prevIface, ingress, lastLink } of framesAtLastLink(context, nodes, start, end, allowedLocal)) {
      const hits = rxCandidatesOnLink(right, lastLink, frame, srcMac, prevNode, prevIface, allowedRemote);
      if (hits.length) l2Delivered = true;
      hits.forEach((rxIface) => {
        if (!adjacentInterfaces(txIface, rxIface)) return;
        const vlan = normalizeInterfaceName(rxIface.name).match(/^vlanif(\d+)$/)?.[1];
        const port = vlan && context.interfaceToward(right, nodes[end - 1].id);
        pairs.push({ local: txIface, remote: rxIface, ingress: port ? [...ingress, { node: right, port, vlan }] : ingress });
      });
    }
    return { pairs, l2Delivered };
  }

  function macPortAllowsVlan(node, port, vlan) {
    const type = String(port?.linkType || "access").toLowerCase();
    if (type === "trunk") return trunkAllowsVlan(port, vlan);
    if (type === "hybrid") {
      return hybridAllowsVlan(port, vlan) || (port.macVlanEnabled && readMacVlans(node).some((item) => String(item.vlan) === String(vlan)));
    }
    return String(port?.vlan || "1") === String(vlan);
  }

  function learnDeliveredFrames(snapshot, path, segments) {
    const context = createContext(snapshot);
    const learnedTables = context.learnedTables;
    const learn = (node, type, key, row) => {
      if (!learnedTables.has(node)) learnedTables.set(node, { mac: new Map(), arp: new Map() });
      const table = learnedTables.get(node)[type];
      table.delete(key);
      table.set(key, { ...row, time: context.seconds });
      if (table.size > 512) table.delete(table.keys().next().value);
    };
    for (const { start, end, txIface, rxIface, ingress } of segments) {
      const src = context.getNode(path[start]), peer = context.getNode(path[end]);
      if (!src || !peer) continue;
      for (const { node, port, vlan } of ingress || []) {
        const mac = nodeMac(src);
        if (mac && port) learn(node, "mac", `${vlan}/${mac}`, {
          mac, vlan, port, peer: src, sourcePort: txIface.name, segment: path.slice(start, path.indexOf(node.id, start) + 1)
        });
      }
      if (!/^serial/i.test(txIface.name)) {
        // 只依赖本段二层路径。远处的另一段故障不应清空仍然可达的邻居。
        learn(src, "arp", rxIface.ip, {
          mac: nodeMac(peer), ip: rxIface.ip, port: txIface, peer, peerPort: rxIface,
          localIp: txIface.ip, segment: path.slice(start, end + 1)
        });
      }
    }
  }

  function isLearnedRowCurrent(context, node, type, row) {
    if (!node.running || !row.peer.running || context.seconds - row.time >= 300 || context.seconds < row.time
        || context.getNode(row.peer.id) !== row.peer || nodeMac(row.peer) !== row.mac || row.port.status === "down") return false;
    const nodes = row.segment.map(context.getNode);
    for (let i = 1; i < nodes.length; i++) {
      if (!nodes[i] || !context.linkBetween(nodes[i - 1].id, nodes[i].id, context.linkUsableForTraffic)) return false;
    }
    if (type === "mac") {
      const source = findInterface(row.peer, row.sourcePort);
      if (!source || nodes.length < 2 || context.interfaceToward(node, nodes.at(-2).id) !== row.port) return false;
      for (const { frame, prevNode, prevIface } of framesAtLastLink(context, nodes, 0, nodes.length - 1, [source])) {
        if (switchIngressVlan(node, row.port, frame, row.mac, prevNode, prevIface) === row.vlan) return true;
      }
      return false;
    }
    if (!isActiveIpInterface(row.port) || row.localIp !== row.port.ip || !node.interfaces.includes(row.port)
        || !isActiveIpInterface(row.peerPort) || row.peerPort.ip !== row.ip || !row.peer.interfaces.includes(row.peerPort)) return false;
    return evaluateL2Segment(context, nodes, 0, nodes.length - 1, [row.port], [row.peerPort]).pairs.length > 0;
  }

  // 拓扑/电源变更时主动清理；不能把状态迁移放到第一次 display 命令中。
  function pruneLearnedTables(snapshot) {
    const context = createContext(snapshot);
    for (const node of context.nodes) {
      const tables = context.learnedTables.get(node);
      if (!tables) continue;
      for (const type of ["mac", "arp"]) {
        for (const [key, row] of tables[type]) {
          if (!isLearnedRowCurrent(context, node, type, row)) tables[type].delete(key);
        }
      }
    }
  }

  // 仅供同项目历史恢复使用。按设备和端口重新定位引用，不刷新学习时间，不把缓存放入存档。
  function rebindLearnedTables(snapshot, nextProject) {
    const previous = createContext(snapshot);
    const next = createContext({ nodes: nextProject.nodes, links: nextProject.links, running: previous.running,
      seconds: previous.seconds, learnedTables: previous.learnedTables });
    for (const node of next.nodes) {
      const live = previous.getNode(node.id);
      const tables = previous.learnedTables.get(live);
      if (!tables || !node.running || live.type !== node.type) continue;
      const retained = { mac: new Map(), arp: new Map() };
      for (const type of ["mac", "arp"]) {
        for (const [key, row] of tables[type]) {
          if (!isLearnedRowCurrent(previous, live, type, row)) continue;
          const peer = next.getNode(row.peer.id);
          const port = findInterface(node, row.port.name);
          if (!port || !peer || peer.type !== row.peer.type) continue;
          const rebound = { ...row, port, peer };
          if (type === "arp") rebound.peerPort = findInterface(peer, row.peerPort.name);
          else {
            // 同端口换线后即使仍为 up，也不能把上一个邻居的 MAC 迁到新链路。
            const oldLink = previous.linksOf(live.id).find(link => findInterface(live, link.a === live.id ? link.aPort : link.bPort) === row.port);
            if (!oldLink || !next.linksOf(node.id).some(link => link.a === oldLink.a && link.b === oldLink.b &&
              link.aPort === oldLink.aPort && link.bPort === oldLink.bPort)) continue;
          }
          if (isLearnedRowCurrent(next, node, type, rebound)) retained[type].set(key, rebound);
        }
      }
      if (retained.mac.size || retained.arp.size) previous.learnedTables.set(node, retained);
    }
  }

  function learnedRows(snapshot, node, type) {
    const context = createContext(snapshot);
    const table = context.learnedTables.get(node)?.[type];
    if (!table || !node.running) return [];
    return [...table.values()].filter(row => isLearnedRowCurrent(context, node, type, row));
  }

  function macTable(snapshot, node, vlanId = "") {
    const rows = learnedRows(snapshot, node, "mac");
    return (vlanId ? rows.filter(row => String(row.vlan) === vlanId) : rows).map(({ mac, vlan, port, peer }) =>
      `${formatVrpMac(mac).padEnd(18)} VLAN ${String(vlan).padEnd(4)} ${port.name.padEnd(12)} dynamic ${peer.name}`);
  }

  function arpTable(snapshot, node) {
    return learnedRows(snapshot, node, "arp").map(({ ip, mac, peer }) =>
      `${ip.padEnd(16)} ${formatVrpMac(mac).padEnd(18)} ${peer.name}`);
  }

  ns.Engine = ns.Engine || {};
  ns.Engine.L2 = {
    parseVlanId,
    vlanBounds,
    vlanIntervals,
    packVlanIntervals,
    formatVlanList,
    formatVlanBatch,
    mergeUniqueVlans,
    removeVlans,
    listAllowsVlan,
    parseVlanList,
    trunkVlanList,
    setTrunkVlanList,
    interfacePvid,
    trunkAllowsVlan,
    hybridAllowsVlan,
    switchEgressFrame,
    readMacVlans,
    switchIngressVlan,
    sampleFramesFromPort,
    portAcceptsSampleFrame,
    interfaceAllowedVlans,
    formatAllowedVlans,
    adjacentInterfaces,
    txCandidatesFromLink,
    rxCandidatesOnLink,
    createContext,
    discoverL2Reachable,
    evaluateL2Segment,
    macPortAllowsVlan,
    learnDeliveredFrames,
    pruneLearnedTables,
    rebindLearnedTables,
    learnedRows,
    macTable,
    arpTable
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
