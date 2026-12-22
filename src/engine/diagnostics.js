(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Engine?.L2 || !ns.Engine?.Policy || !ns.Engine?.Routing) {
    throw new Error("EnspLab.Engine.Diagnostics 依赖 Utils、Engine.L2、Engine.Policy 与 Engine.Routing。");
  }
  const { clamp, isValidIpv4, isActiveIpInterface, sameSubnet, isEndpointNode, isRoutingNode } = ns.Utils;
  const { createContext, discoverL2Reachable, learnDeliveredFrames } = ns.Engine.L2;
  const { evaluateAclOnPath, applyAclHits, formatAclBlockReason } = ns.Engine.Policy;
  const {
    computeRipRoutingTables, bestRouteNextHops, findPath, findTrafficPath, findPhysicalPath,
    analyzePathSegments, routeFailureReason, normalizeFlowIps
  } = ns.Engine.Routing;
  const TRACERT_MAX_HOPS = 30;
  const TRACERT_LIMIT_REASON = `已达到追踪上限 ${TRACERT_MAX_HOPS} 跳`;

  function pathLossPercent(snapshot, path = []) {
    const context = createContext(snapshot);
    let passRate = 1;
    path.forEach((nodeId, index) => {
      const next = path[index + 1];
      if (!next) return;
      const link = context.linkBetween(nodeId, next, context.linkUsableForTraffic);
      const loss = clamp(Number(link?.loss) || 0, 0, 100) / 100;
      passRate *= (1 - loss);
    });
    return passRate > 0 ? Math.min(99, Math.round((1 - passRate) * 100)) : 100;
  }

  function totalLossReason(snapshot, path, returnPath) {
    if (pathLossPercent(snapshot, path) === 100) return "链路丢包 100%";
    if (pathLossPercent(snapshot, returnPath) === 100) return "返回路径：链路丢包 100%";
    return "";
  }

  function pathLatencyBetween(snapshot, path, fromIndex, toIndex) {
    const context = createContext(snapshot);
    let delay = 0;
    for (let index = fromIndex; index < toIndex; index += 1) {
      const link = context.linkBetween(path[index], path[index + 1]);
      delay += ns.Utils.finiteNumber(link?.latency, 1);
    }
    return Math.max(1, delay);
  }

  function buildIcmpProbes(snapshot, path, returnPath, baseDelay, count, delayCycle) {
    const loss = Math.max(pathLossPercent(snapshot, path), pathLossPercent(snapshot, returnPath));
    const replies = loss === 100 ? 0 : Math.max(1, Math.round(count * (100 - loss) / 100));
    const repliesThrough = (n) => Math.round(n * replies / count);
    return Array.from({ length: count }, (_, index) => ({
      ok: repliesThrough(index + 1) > repliesThrough(index),
      time: Math.max(1, Math.round(baseDelay + index % delayCycle))
    }));
  }

  function buildPingProbes(snapshot, path, baseDelay = 1, count = 5, returnPath) {
    return buildIcmpProbes(snapshot, path, returnPath, baseDelay, count, 3);
  }

  function buildTracertProbes(snapshot, pathPrefix, baseDelay, returnPath) {
    return buildIcmpProbes(snapshot, pathPrefix, returnPath, baseDelay, 3, 2);
  }

  function pingFailureReason(running, source, dest, path, returnRouteOk = true) {
    if (!running) return "仿真未运行";
    if (!source?.running) return "源设备未启动";
    if (!dest?.running) return "目的设备未启动";
    if (!path.length) return "没有可达链路或路由";
    if (!returnRouteOk) return "返回路径缺少网关或静态路由";
    return "未知网络错误";
  }

  // M2.2 统一只读业务流评估入口：绝不在查询中直接修改 ACL 计数或学习表，改为返回显式 effects
  function evaluateFlow(snapshot, sourceId, destId, flow = {}, tracing = false) {
    const context = createContext(snapshot);
    const source = context.getNode(sourceId);
    const dest = context.getNode(destId);
    const forward = {};
    const normalizedFlow = normalizeFlowIps(context, source, dest, flow, forward);
    const base = {
      ok: false,
      reachable: false,
      path: [],
      forwardPath: [],
      returnPath: [],
      segments: [],
      returnSegments: [],
      reason: "",
      failure: null,
      latency: 0,
      loss: 100,
      normalizedFlow,
      aclHits: [],
      learnedFrames: []
    };
    if (!context.running) return { ...base, reason: "仿真未运行", failure: { stage: "SIMULATION", code: "SIM_STOPPED", nodeId: null, iface: null, message: "仿真未运行" } };
    if (!source?.running) return { ...base, reason: "源设备未启动", failure: { stage: "POWER", code: "SOURCE_DOWN", nodeId: sourceId, iface: null, message: "源设备未启动" } };
    if (!dest) {
      const message = `拓扑中未找到目标 ${normalizedFlow.destIp || destId || "地址"}`;
      return { ...base, reason: message, failure: { stage: "ADDRESS", code: "DEST_UNKNOWN", nodeId: null, iface: null, message } };
    }
    if (!dest.running) return { ...base, reason: "目的设备未启动", failure: { stage: "POWER", code: "DEST_DOWN", nodeId: destId, iface: null, message: "目的设备未启动" } };
    if (!normalizedFlow.sourceIp || !normalizedFlow.destIp) {
      const missing = !normalizedFlow.sourceIp ? source : dest;
      const message = `${missing.name} 未配置 IP 地址`;
      return { ...base, reason: message, failure: { stage: "ADDRESS", code: "NO_IP", nodeId: missing.id, iface: null, message } };
    }

    // 本机地址检查不经过线缆，不能绕到网关或命中链路上的过滤规则。
    if (source === dest && flow.protocol === "icmp") {
      const active = ip => source.interfaces.some(iface => iface.ip === ip && isActiveIpInterface(iface));
      const path = [source.id];
      if (!active(normalizedFlow.destIp) || (flow.sourceIp && !active(flow.sourceIp))) {
        const message = "本机接口地址不可用";
        return { ...base, path, forwardPath: path, reason: message,
          failure: { stage: "ADDRESS", code: "NO_IP", nodeId: sourceId, iface: null, message } };
      }
      if (!flow.sourceIp) normalizedFlow.sourceIp = normalizedFlow.destIp;
      return { ...base, ok: true, reachable: true, path, forwardPath: path, returnPath: path, loss: 0, latency: 1 };
    }

    const routedPath = forward.path ?? findPath(context, sourceId, destId, normalizedFlow, forward);
    // 追踪按三层段数限跳，在 ACL、学习和回程计算前截断。最后一台路由器仍能返回 TTL 超时。
    const limited = tracing && forward.segments?.length > TRACERT_MAX_HOPS;
    if (limited) forward.segments = forward.segments.slice(0, TRACERT_MAX_HOPS);
    const trafficPath = limited ? routedPath.slice(0, forward.segments.at(-1).end + 1)
      : routedPath.length ? routedPath : findTrafficPath(context, sourceId, destId);
    if (!trafficPath.length) {
      const physicalPath = findPhysicalPath(context, sourceId, destId);
      const blocked = context.firstTrafficBlock(physicalPath);
      const message = blocked?.reason || "没有可承载业务流量的链路路径";
      return { ...base, path: physicalPath, forwardPath: physicalPath, reason: message, failure: { stage: "L1_L2", code: "NO_TRAFFIC_PATH", nodeId: null, iface: null, message } };
    }
    if (!routedPath.length) {
      const message = routeFailureReason(context, trafficPath, normalizedFlow) || "没有可用的转发路径";
      return { ...base, path: trafficPath, forwardPath: trafficPath, reason: message, failure: { stage: "ROUTING", code: "NO_ROUTE", nodeId: null, iface: null, message } };
    }

    const forwardAcl = evaluateAclOnPath(context, source, dest, trafficPath, normalizedFlow, { segments: forward.segments });
    if (forwardAcl.lost) {
      const message = "链路丢包 100%";
      return { ...base, path: trafficPath, forwardPath: trafficPath, segments: forward.segments || [],
        reason: message, aclHits: forwardAcl.hits,
        failure: { stage: "LOSS_FORWARD", code: "TOTAL_LOSS", nodeId: null, iface: null, message } };
    }
    if (forwardAcl.block) {
      const message = formatAclBlockReason(forwardAcl.block);
      return {
        ...base,
        path: trafficPath,
        forwardPath: trafficPath,
        segments: forward.segments || [],
        reason: message,
        aclHits: forwardAcl.hits,
        reachedIndex: forwardAcl.reachedIndex,
        failure: { stage: "ACL_FORWARD", code: "ACL_DENY", nodeId: forwardAcl.block.node?.id || null, iface: forwardAcl.block.iface?.name || null, message }
      };
    }

    if (limited) {
      return { ...base, path: trafficPath, forwardPath: trafficPath, segments: forward.segments,
        reason: TRACERT_LIMIT_REASON, aclHits: forwardAcl.hits,
        failure: { stage: "ROUTING", code: "HOP_LIMIT", nodeId: trafficPath.at(-1), iface: null, message: TRACERT_LIMIT_REASON } };
    }
    const returnPath = [...trafficPath].reverse();
    const returnFlow = {
      ...normalizedFlow,
      sourceIp: normalizedFlow.destIp,
      destIp: normalizedFlow.sourceIp,
      sourcePort: normalizedFlow.destinationPort === 0 ? 0 : normalizedFlow.destinationPort || normalizedFlow.sourcePort,
      destinationPort: normalizedFlow.sourcePort ?? "",
      icmpType: normalizedFlow.protocol === "icmp" ? "echo-reply" : normalizedFlow.icmpType
    };
    let activeReturnPath = returnPath;
    const reverse = analyzePathSegments(context, returnPath, returnFlow);
    const returnRouteReason = reverse.reason;
    if (returnRouteReason) {
      const altReturnPath = findPath(context, destId, sourceId, returnFlow, reverse);
      if (!altReturnPath.length) {
        const message = `返回路径：${returnRouteReason}`;
        return {
          ...base,
          path: trafficPath,
          forwardPath: trafficPath,
          segments: forward.segments || [],
          reason: message,
          aclHits: forwardAcl.hits,
          failure: { stage: "RETURN_ROUTING", code: "NO_RETURN_ROUTE", nodeId: null, iface: null, message }
        };
      }
      activeReturnPath = altReturnPath;
    }

    const returnAcl = evaluateAclOnPath(context, dest, source, activeReturnPath, returnFlow, { segments: reverse.segments });
    const allHits = [...forwardAcl.hits, ...returnAcl.hits];
    if (returnAcl.lost) {
      const message = "返回路径：链路丢包 100%";
      return { ...base, path: trafficPath, forwardPath: trafficPath, returnPath: activeReturnPath,
        segments: forward.segments || [], returnSegments: reverse.segments || [], reason: message, aclHits: allHits,
        failure: { stage: "LOSS_RETURN", code: "TOTAL_LOSS", nodeId: null, iface: null, message } };
    }
    if (returnAcl.block) {
      const message = `返回路径：${formatAclBlockReason(returnAcl.block)}`;
      return {
        ...base,
        path: trafficPath,
        forwardPath: trafficPath,
        returnPath: activeReturnPath,
        segments: forward.segments || [],
        returnSegments: reverse.segments || [],
        reason: message,
        aclHits: allHits,
        failure: { stage: "ACL_RETURN", code: "ACL_DENY", nodeId: returnAcl.block.node?.id || null, iface: returnAcl.block.iface?.name || null, message }
      };
    }

    const fwdLoss = pathLossPercent(context, trafficPath);
    const retLoss = pathLossPercent(context, activeReturnPath);
    const learnedFrames = fwdLoss < 100 && retLoss < 100
      ? [{ path: trafficPath, segments: forward.segments || [] }, { path: activeReturnPath, segments: reverse.segments || [] }]
      : [];
    const latency = pathLatencyBetween(context, trafficPath, 0, trafficPath.length - 1);
    return {
      ok: true,
      reachable: true,
      path: trafficPath,
      forwardPath: trafficPath,
      returnPath: activeReturnPath,
      segments: forward.segments || [],
      returnSegments: reverse.segments || [],
      reason: "",
      failure: null,
      latency,
      loss: Math.max(fwdLoss, retLoss),
      normalizedFlow,
      aclHits: allHits,
      learnedFrames
    };
  }

  function applyFlowEffects(snapshot, evaluation) {
    if (!evaluation) return;
    if (evaluation.aclHits?.length) applyAclHits(evaluation.aclHits);
    if (evaluation.learnedFrames?.length) {
      for (const frame of evaluation.learnedFrames) {
        learnDeliveredFrames(snapshot, frame.path, frame.segments);
      }
    }
  }

  function endpointReachabilityStatus(snapshot, sourceId, destId, flow = {}) {
    const evaluation = evaluateFlow(snapshot, sourceId, destId, flow);
    if (flow.countAcl) applyFlowEffects(snapshot, evaluation);
    return evaluation;
  }

  function serviceDeliveryStatus(snapshot, sourceId, destId, flow = {}) {
    const status = endpointReachabilityStatus(snapshot, sourceId, destId, flow);
    if (!status.ok) return status;
    const reason = totalLossReason(snapshot, status.path, status.returnPath);
    return reason ? { ...status, ok: false, reachable: false, reason } : status;
  }

  // 中间跳的 TTL 超时报文与终点回显是不同的流。即使本跳无应答，更大 TTL 的探测仍可到达后面的设备。
  function intermediateTracertHop(context, source, sourceIp, target, iface, prefix, hop, aclHits) {
    if (pathLossPercent(context, prefix) === 100) {
      return { hop, timeout: true, reason: "链路丢包 100%", probes: buildTracertProbes(context, prefix, 0) };
    }
    const reply = { protocol: "icmp", icmpType: "time-exceeded", sourceIp: iface.ip, destIp: sourceIp };
    const reverse = {};
    const path = findPath(context, target.id, source.id, reply, reverse);
    if (!path.length) {
      const reason = routeFailureReason(context, [...prefix].reverse(), reply) || "无可用返回路径";
      return { hop, timeout: true, reason: `返回路径：${reason}` };
    }
    const acl = evaluateAclOnPath(context, target, source, path, reply, { segments: reverse.segments });
    aclHits.push(...acl.hits);
    if (acl.block) return { hop, timeout: true, reason: `返回路径：${formatAclBlockReason(acl.block)}` };
    if (acl.lost) return { hop, timeout: true, reason: "返回路径：链路丢包 100%", probes: buildTracertProbes(context, prefix, 0, path) };
    const delay = pathLatencyBetween(context, prefix, 0, prefix.length - 1);
    return { hop, nodeId: target.id, name: target.name, ip: iface.ip, probes: buildTracertProbes(context, prefix, delay, path) };
  }

  function collectPartialTracertHops(snapshot, source, dest, normalizedFlow) {
    const context = createContext(snapshot);
    const hops = [];
    const aclHits = [];
    let forwardHits = [];
    let forwardFailure = null;
    const reachedPath = [source.id];
    const segments = [];
    const visitedL3 = new Set([source.id]);
    const targetId = dest?.id || null;
    let current = source;
    let failReason = "";
    const ripTables = computeRipRoutingTables(context);
    for (let step = 0; step < TRACERT_MAX_HOPS; step += 1) {
      const srcIface = current === source && !isRoutingNode(current)
        ? current.interfaces.find((item) => item.ip === normalizedFlow.sourceIp)
        : null;
      // 本地直连失败时没有三层中间跳。先于候选枚举退出，否则可见的网关会被误当作下一跳并虚增 ACL 命中。
      if (srcIface && sameSubnet(normalizedFlow.sourceIp, srcIface.mask, normalizedFlow.destIp)) {
        failReason = "同网段目标无法直达";
        break;
      }
      const allowedLocal = srcIface ? [srcIface] : null;
      const candidates = discoverL2Reachable(context, current, allowedLocal, (node) => node.id !== current.id && ((targetId && node.id === targetId) || isRoutingNode(node)));
      const chosen = candidates.find((candidate) => {
        const target = candidate.targetNode;
        if (visitedL3.has(target.id)) return false;
        if (!isRoutingNode(current)) {
          return isRoutingNode(target) && candidate.rxIface.ip === current.gateway;
        }
        const best = bestRouteNextHops(context, current, normalizedFlow.destIp, ripTables, { forwarding: true });
        if (best.size) return best.has(candidate.rxIface.ip);
        if (targetId && target.id === targetId && candidate.rxIface.ip === normalizedFlow.destIp) return true;
        return isRoutingNode(target) && ["ISIS", "BGP"].some((proto) => current.protocols?.[proto] && target.protocols?.[proto]);
      });
      if (!chosen) {
        failReason = !isRoutingNode(current)
          ? `${current.name} 缺少可用默认网关`
          : `${current.name} 缺少到 ${normalizedFlow.destIp || "目标地址"} 的可用直连、动态或静态路由`;
        break;
      }
      const segPath = chosen.pathFragment;
      const candidatePath = reachedPath.concat(segPath.slice(1));
      segments.push({ start: reachedPath.length - 1, end: candidatePath.length - 1, txIface: chosen.txIface, rxIface: chosen.rxIface });
      const aclEval = evaluateAclOnPath(context, source, chosen.targetNode, candidatePath, normalizedFlow, { segments });
      // 每一步评估的都是从源开始的完整前缀，不可累加前缀，否则第一跳会按后续跳数重复命中。
      forwardHits = aclEval.hits;
      if (aclEval.lost) {
        failReason = "链路丢包 100%";
        forwardFailure = { stage: "LOSS_FORWARD", code: "TOTAL_LOSS", nodeId: null, iface: null, message: failReason };
        break;
      }
      if (aclEval.block) {
        failReason = formatAclBlockReason(aclEval.block);
        forwardFailure = { stage: "ACL_FORWARD", code: "ACL_DENY", nodeId: aclEval.block.node.id,
          iface: aclEval.block.iface?.name || null, message: failReason };
        break;
      }
      // 端到端探测失败时只收集中间跳；终点即使去程可达，也不能假定有回显应答。
      if (chosen.targetNode.id === targetId) break;
      reachedPath.push(...segPath.slice(1));
      visitedL3.add(chosen.targetNode.id);
      hops.push(intermediateTracertHop(context, source, normalizedFlow.sourceIp, chosen.targetNode,
        chosen.rxIface, reachedPath, hops.length + 1, aclHits));
      current = chosen.targetNode;
    }
    return { hops, reachedPath, failReason, aclHits, forwardHits, forwardFailure };
  }

  function evaluatePing(snapshot, sourceId, destId, options = {}) {
    const context = createContext(snapshot);
    const source = context.getNode(sourceId);
    const dest = context.getNode(destId);
    const status = evaluateFlow(context, sourceId, destId, { protocol: "icmp", icmpType: "echo", ...options });
    const flow = status.normalizedFlow;
    const path = status.path || [];
    // 路由完整但探测包全部丢失时，仍需显示已发送的探测次数。
    const up = status.ok || status.failure?.code === "TOTAL_LOSS";
    const delay = up ? path.reduce((sum, nodeId, index) => {
      const next = path[index + 1];
      if (!next) return sum;
      const link = context.linkBetween(nodeId, next, context.linkUsableForTraffic);
      return sum + ns.Utils.finiteNumber(link?.latency, 1);
    }, 1) : 0;
    const probes = up ? buildPingProbes(context, path, delay, isEndpointNode(source) ? 4 : 5, status.returnPath) : [];
    const received = probes.filter((probe) => probe.ok).length;
    const lossPercent = up ? Math.round((1 - received / Math.max(1, probes.length)) * 100) : 100;
    const result = up && received > 0 ? "Success" : "Failed";
    let reason = up ? "" : (status.reason || pingFailureReason(context.running, source, dest, path, false));
    if (up && lossPercent) reason = received ? `部分丢包 ${lossPercent}%` : totalLossReason(context, path, status.returnPath) || "目标未响应";
    return {
      source,
      dest,
      flow,
      status,
      path,
      result,
      reason,
      // 回显初始 TTL 取自应答设备。回程各三层段之间才有路由转发，二层中继不扣减。
      replyTtl: received ? Math.max(1, (isEndpointNode(dest) ? 128 : 255) - Math.max(0, status.returnSegments.length - 1)) : undefined,
      delay: received ? delay : 0,
      probes
    };
  }

  function evaluateTracert(snapshot, sourceId, destId, options = {}) {
    const context = createContext(snapshot);
    const source = context.getNode(sourceId);
    const dest = context.getNode(destId);
    const flow = {
      protocol: "icmp",
      icmpType: "echo",
      ...(dest ? {} : (isValidIpv4(destId) ? { destIp: destId } : {})),
      ...options
    };
    const status = evaluateFlow(context, sourceId, destId, flow, true);
    const { normalizedFlow } = status;
    const hops = [];
    let path = status.path || [];
    let reason = status.reason || "";

    // 已选出的去程即使被策略拒绝或缺少回程，也不能改走另一条等价分支生成 TTL 应答和计数。
    const showDestinationProbes = status.ok || status.failure?.code === "TOTAL_LOSS";
    if (status.ok && source === dest) {
      hops.push({ hop: 1, nodeId: destId, name: dest.name, ip: normalizedFlow.destIp,
        probes: buildTracertProbes(context, path, 1, status.returnPath) });
    } else if (status.segments.length) {
      let lastRouterIndex = 0;
      for (const seg of status.segments) {
        if (seg.end > (status.reachedIndex ?? path.length - 1)) break;
        const targetNode = context.getNode(path[seg.end]);
        const prefixPath = path.slice(0, seg.end + 1);
        if (targetNode.id !== destId) {
          hops.push(intermediateTracertHop(context, source, normalizedFlow.sourceIp, targetNode,
            seg.rxIface, prefixPath, hops.length + 1, status.aclHits));
          lastRouterIndex = seg.end;
          continue;
        }
        if (!showDestinationProbes) break;
        const delay = pathLatencyBetween(context, path, 0, seg.end);
        hops.push({
          hop: hops.length + 1,
          nodeId: targetNode.id,
          name: targetNode.name,
          ip: normalizedFlow.destIp,
          probes: buildTracertProbes(context, prefixPath, delay, status.returnPath)
        });
      }
      if (!showDestinationProbes) path = path.slice(0, lastRouterIndex + 1);
    } else if (source !== dest && context.running && source?.running && isValidIpv4(normalizedFlow.destIp)
        && isActiveIpInterface(source.interfaces.find((i) => i.ip === normalizedFlow.sourceIp))) {
      const partial = collectPartialTracertHops(context, source, dest, normalizedFlow);
      hops.push(...partial.hops);
      status.aclHits.push(...partial.forwardHits, ...partial.aclHits);
      if (partial.forwardFailure) {
        status.failure = partial.forwardFailure;
        reason = status.reason = partial.forwardFailure.message;
      }
      // 第一跳就失败时，仅源设备收到探测。物理拓扑中的候选路径不能拿来高亮。
      path = partial.reachedPath;
      if (hops.length === TRACERT_MAX_HOPS) {
        reason = status.reason = TRACERT_LIMIT_REASON;
        status.failure = { stage: "ROUTING", code: "HOP_LIMIT", nodeId: path.at(-1), iface: null, message: reason };
      }
      if (!reason) reason = partial.failReason || "目标不可达";
    } else {
      if (!reason) reason = pingFailureReason(context.running, source, dest, path, false);
    }
    if (!showDestinationProbes && hops.length < TRACERT_MAX_HOPS) hops.push({ hop: hops.length + 1, timeout: true, reason });

    for (const hop of hops) {
      if (!hop.probes?.some((probe) => probe.ok)) hop.timeout = true;
    }
    const lastHop = hops.at(-1);
    const reached = status.ok && lastHop?.nodeId === destId && !lastHop.timeout;
    if (status.ok && !reached) {
      reason = totalLossReason(context, path, status.returnPath) || "目标未响应";
    }
    if (!reached && lastHop) lastHop.reason = reason;
    const result = reached ? "Success" : "Failed";
    const totalDelay = reached ? pathLatencyBetween(context, path, 0, path.length - 1) : 0;
    return {
      source,
      dest,
      normalizedFlow,
      status,
      path,
      result,
      reason,
      delay: totalDelay,
      hops
    };
  }

  ns.Engine = ns.Engine || {};
  ns.Engine.Diagnostics = {
    TRACERT_MAX_HOPS,
    pathLossPercent,
    totalLossReason,
    pathLatencyBetween,
    buildIcmpProbes,
    buildPingProbes,
    buildTracertProbes,
    pingFailureReason,
    evaluateFlow,
    applyFlowEffects,
    endpointReachabilityStatus,
    serviceDeliveryStatus,
    collectPartialTracertHops,
    evaluatePing,
    evaluateTracert
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
