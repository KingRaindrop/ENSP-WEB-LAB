(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Engine?.L2) throw new Error("EnspLab.Engine.Policy 依赖 Utils 与 Engine.L2。");
  const { ipMatchesWildcard, ipToNumber, ipv4FromNumber, primaryIp, isValidIpv4 } = ns.Utils;
  const { createContext } = ns.Engine.L2;
  const MAX_ACL_RULE_ID = 4294967294;

  function normalizeAclPort(port) {
    const text = String(port ?? "").toLowerCase();
    if (/^\d{1,5}$/.test(text)) return String(Number(text));
    const aliases = {
      www: "80", http: "80", https: "443", ftp: "21", "ftp-data": "20", dns: "53", domain: "53",
      telnet: "23", ssh: "22", smtp: "25", pop3: "110", bgp: "179", tftp: "69", snmp: "161", snmptrap: "162",
      ntp: "123", bootps: "67", bootpc: "68", syslog: "514", rip: "520"
    };
    return Object.hasOwn(aliases, text) ? aliases[text] : String(port ?? "");
  }

  function parseAclPort(parts, index, protocol = "") {
    function portAt(position) {
      if (protocol === "udp" && /^bgp$/i.test(parts[position])) return "";
      const value = normalizeAclPort(parts[position]);
      return /^\d{1,5}$/.test(value) && Number(value) <= 65535 ? String(Number(value)) : "";
    }
    const op = parts[index + 1]?.toLowerCase();
    if (op === "eq") return portAt(index + 2);
    if (op === "range") {
      const lo = portAt(index + 2), hi = portAt(index + 3);
      return lo && hi && Number(lo) <= Number(hi) ? { op, lo, hi } : "";
    }
    if (op === "gt" || op === "lt" || op === "neq") {
      const port = portAt(index + 2);
      return port ? { op, port } : "";
    }
    return portAt(index + 1);
  }

  function aclPortAdvance(parts, index) {
    const op = parts[index + 1]?.toLowerCase();
    if (op === "range") return 4;
    if (op === "eq" || op === "gt" || op === "lt" || op === "neq") return 3;
    return 2;
  }

  function parseAclNumber(command) {
    const match = String(command).match(/^acl(?:\s+number)?\s+([A-Za-z0-9_-]+)/i);
    return match?.[1] || "";
  }

  function parseAclRule(command, fallbackSeq = 5) {
    const parts = String(command).trim().split(/\s+/);
    if (parts[0]?.toLowerCase() !== "rule") return null;
    let index = 1;
    let seq = fallbackSeq;
    if (/^\d+$/.test(parts[index])) seq = Number(parts[index++]);
    const action = parts[index++]?.toLowerCase();
    const protocol = /^(?:source|destination|dest|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index] || "")
      ? "ip"
      : (parts[index++]?.toLowerCase() || "ip");
    if (!["permit", "deny"].includes(action)) return null;
    if (!Number.isSafeInteger(seq) || seq < 0 || seq > MAX_ACL_RULE_ID || !["ip", "tcp", "udp", "icmp"].includes(protocol)) return null;
    const rule = { seq, action, protocol, source: "any", sourceWildcard: "", sourcePort: "", destination: "any", destinationWildcard: "", destinationPort: "", icmpType: "", matches: 0, raw: String(command).trim() };
    const seen = new Set();
    while (index < parts.length) {
      const token = parts[index].toLowerCase().replace(/^dest(?=-port$|$)/, "destination");
      if (seen.has(token)) return null;
      seen.add(token);
      if (token === "source") {
        const addr = parts[index + 1];
        if (!addr || (addr.toLowerCase() !== "any" && !isValidIpv4(addr))) return null;
        rule.source = addr.toLowerCase() === "any" ? "any" : addr;
        rule.sourceWildcard = parts[index + 2] && !/^(destination|dest|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index + 2]) ? parts[index + 2] : "";
        if (rule.source === "any" && rule.sourceWildcard) return null;
        if (rule.sourceWildcard && rule.sourceWildcard !== "0" && !isValidIpv4(rule.sourceWildcard)) return null;
        index += rule.sourceWildcard ? 3 : 2;
      } else if (token === "destination") {
        const addr = parts[index + 1];
        if (!addr || (addr.toLowerCase() !== "any" && !isValidIpv4(addr))) return null;
        rule.destination = addr.toLowerCase() === "any" ? "any" : addr;
        rule.destinationWildcard = parts[index + 2] && !/^(source|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/i.test(parts[index + 2]) ? parts[index + 2] : "";
        if (rule.destination === "any" && rule.destinationWildcard) return null;
        if (rule.destinationWildcard && rule.destinationWildcard !== "0" && !isValidIpv4(rule.destinationWildcard)) return null;
        index += rule.destinationWildcard ? 3 : 2;
      } else if (token === "source-port" || token === "destination-port") {
        const port = parseAclPort(parts, index, protocol);
        if (!port || !["tcp", "udp"].includes(protocol)) return null;
        rule[token === "source-port" ? "sourcePort" : "destinationPort"] = port;
        index += aclPortAdvance(parts, index);
      } else if (token === "icmp-type") {
        rule.icmpType = parts[index + 1]?.toLowerCase() || "";
        const type = rule.icmpType;
        if (protocol !== "icmp" || !type) return null;
        if (/^\d+$/.test(type)) {
          if (Number(type) > 255) return null;
        } else if (!/^[a-z][a-z0-9_-]*$/.test(type)
          || /^(source|destination|dest|source-port|destination-port|dest-port|icmp-type|time-range|vpn-instance)$/.test(type)) return null;
        index += 2;
      } else {
        // 不支持的约束保留在导入原文，但不得丢弃条件后按更宽的规则转发。
        return null;
      }
    }
    return rule;
  }

  function formatAclRule(rule, withStats = false) {
    const portText = (p, prefix) => {
      if (!p && p !== 0) return "";
      if (p && typeof p === "object") {
        if (p.op === "range") return `${prefix} range ${p.lo} ${p.hi}`;
        if (["gt", "lt", "neq"].includes(p.op)) return `${prefix} ${p.op} ${p.port}`;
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

  // 只读投影可独立排序。老存档缺少字段时也要按原语义匹配，但只能在实际发包时回写命中。
  const legacyRuleSources = new WeakMap();
  function readAclStore(node) {
    const acls = Object.create(null);
    if (!Array.isArray(node.acls)) {
      for (const [id, acl] of Object.entries(node.acls || {})) {
        if (acl && typeof acl === "object" && !Array.isArray(acl)) acls[id] = { ...acl };
      }
    }
    return normalizeAclStore({ acls, aclRules: node.aclRules }, true);
  }

  function ensureAclStore(node) {
    return normalizeAclStore(node, false);
  }

  function normalizeAclStore(node, readOnly) {
    if (!node.acls || typeof node.acls !== "object" || Array.isArray(node.acls)) node.acls = {};
    if (Object.getPrototypeOf(node.acls) !== null) node.acls = Object.assign(Object.create(null), node.acls);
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
      const rules = acl.rules;
      const normalized = rules.map((source, index) => {
        const fallback = (index + 1) * 5;
        if (typeof source === "string") {
          const parsed = parseAclRule(source, fallback);
          if (readOnly && parsed) legacyRuleSources.set(parsed, { rules, index, source });
          return parsed;
        }
        if (!source || typeof source !== "object") return null;
        const rule = readOnly ? { ...source } : source;
        const needsRaw = rule.raw && ["seq", "action", "protocol", "source", "sourceWildcard", "destination", "destinationWildcard", "sourcePort", "destinationPort", "icmpType"]
          .some((key) => rule[key] == null);
        const parsed = needsRaw ? parseAclRule(rule.raw, fallback) : null;
        // 旧 v2 的部分规则只单独存了动作和序号。无法恢复原文条件时，不能套用 ip any 的默认值。
        if (needsRaw && !parsed && /^\s*rule(?:\s|$)/i.test(rule.raw)) return null;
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
        if (readOnly) {
          if (Object.keys(rule).every(key => rule[key] === source[key])) return source;
          legacyRuleSources.set(rule, { rules, index, source });
        }
        return rule;
      }).filter(Boolean);
      // 重新进入 ACL 或重复绑定接口仍需兼容旧规则，但不能替换已规范的共享数组。
      if (readOnly || normalized.length !== rules.length || normalized.some((rule, index) => rule !== rules[index])) {
        acl.rules = normalized;
      }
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

  function displayAclText(node, aclId = "") {
    const acls = readAclStore(node);
    const ids = aclId ? [aclId] : Object.keys(acls).sort();
    if (!ids.length) return "No ACL configured.";
    return ids.map((id) => {
      const acl = acls[id];
      if (!acl) return `ACL ${id} not found.`;
      const rules = acl.rules.length ? [...acl.rules].sort((a, b) => a.seq - b.seq).map((rule) => ` ${formatAclRule(rule, true)}`) : [" <empty>"];
      return [`${/^2\d{3}$/.test(id) ? "Basic" : "Advanced"} ACL ${id}`, ...rules].join("\n");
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

  function parseAclCounterTarget(command) {
    return command.replace(/^reset\s+acl\s+counter\s*/i, "").replace(/^(?:acl\s+)?number\s+/i, "").trim();
  }

  function resetAclCounters(node, aclId = "") {
    const acls = node.acls || {};
    const ids = aclId ? [aclId] : Object.keys(acls);
    let changed = false;
    for (const id of ids) {
      if (!Object.hasOwn(acls, id)) continue;
      for (const rule of acls[id].rules || []) {
        if (!Number(rule.matches)) continue;
        rule.matches = 0;
        changed = true;
      }
    }
    return changed;
  }

  function retainAclCounters(previous, current) {
    // 编辑快照故意剥离命中数，只能接续当前仍存在且匹配条件完全相同的规则。
    for (const [id, acl] of Object.entries(current.acls || {})) {
      const live = previous.acls?.[id];
      if (!live?.rules) continue;
      const bySequence = new Map(live.rules.map(rule => [rule.seq, rule]));
      for (const rule of acl.rules) {
        const source = bySequence.get(rule.seq);
        if (source && sameAclRule(source, rule)) rule.matches = Number(source.matches) || 0;
      }
    }
  }

  function aclProtocolMatches(rule, flow = {}) {
    const ruleProtocol = String(rule.protocol || "ip").toLowerCase();
    const flowProtocol = String(flow.protocol || "ip").toLowerCase();
    return ruleProtocol === "ip" || ruleProtocol === flowProtocol;
  }

  function aclPortMatches(rulePort, flowPort) {
    if (!rulePort && rulePort !== 0) return true;
    const fp = normalizeAclPort(flowPort);
    if (!fp) return false;
    if (rulePort && typeof rulePort === "object") {
      if (rulePort.op === "range") {
        const lo = Number(normalizeAclPort(rulePort.lo)), hi = Number(normalizeAclPort(rulePort.hi));
        return Number(fp) >= lo && Number(fp) <= hi;
      }
      if (rulePort.op === "gt") return Number(fp) > Number(normalizeAclPort(rulePort.port));
      if (rulePort.op === "lt") return Number(fp) < Number(normalizeAclPort(rulePort.port));
      if (rulePort.op === "neq") {
        const excluded = normalizeAclPort(rulePort.port);
        return [fp, excluded].every(port => /^\d{1,5}$/.test(port) && Number(port) <= 65535) && fp !== excluded;
      }
      return false;
    }
    return normalizeAclPort(rulePort) === fp;
  }

  function normalizeIcmpType(value) {
    const map = { "8": "echo", "0": "echo-reply", "3": "unreachable", "11": "time-exceeded", "13": "timestamp-request", "14": "timestamp-reply" };
    const text = String(value ?? "").toLowerCase().replace(/^0+(?=\d)/, "");
    return Object.hasOwn(map, text) ? map[text] : text;
  }

  function aclIcmpTypeMatches(rule, flow = {}) {
    return (!rule.icmpType && rule.icmpType !== 0) || normalizeIcmpType(rule.icmpType) === normalizeIcmpType(flow.icmpType);
  }

  // 同一序号、同一匹配条件的重放不是替换。原文拼写和运行态命中数均不参与比较。
  function sameAclRule(left, right) {
    const normalized = rule => {
      const copy = { ...rule, icmpType: normalizeIcmpType(rule.icmpType) };
      // 老 v2 的服务名或补零端口必须与匹配时使用同一语义，不能重放一次就清掉命中。
      for (const field of ["sourcePort", "destinationPort"]) {
        const value = rule[field];
        if (value && typeof value === "object") {
          copy[field] = value.op === "range"
            ? { ...value, lo: normalizeAclPort(value.lo), hi: normalizeAclPort(value.hi) }
            : { ...value, port: normalizeAclPort(value.port) };
        } else copy[field] = normalizeAclPort(value);
      }
      // 与 ipMatchesWildcard 一致，通配位不影响实际命中的地址集合。
      for (const field of ["source", "destination"]) {
        const key = field + "Wildcard";
        const wildcard = !rule[key] || rule[key] === "0" ? "0.0.0.0" : rule[key];
        copy[key] = wildcard;
        if (isValidIpv4(rule[field]) && isValidIpv4(wildcard)) {
          copy[field] = ipv4FromNumber(ipToNumber(rule[field]) & ~ipToNumber(wildcard));
          if (wildcard === "255.255.255.255") {
            copy[field] = "any";
            copy[key] = "0.0.0.0";
          }
        }
      }
      return formatAclRule(copy);
    };
    return normalized(left) === normalized(right);
  }

  function aclRuleMatches(rule, sourceIp, destIp, flow = {}) {
    return aclProtocolMatches(rule, flow)
      && aclPortMatches(rule.sourcePort, flow.sourcePort)
      && aclPortMatches(rule.destinationPort, flow.destinationPort)
      && aclIcmpTypeMatches(rule, flow)
      && ipMatchesWildcard(sourceIp, rule.source, rule.sourceWildcard)
      && ipMatchesWildcard(destIp, rule.destination, rule.destinationWildcard);
  }

  function findAclMatch(node, aclId, sourceIp, destIp, flow = {}) {
    const acl = readAclStore(node)[String(aclId)];
    if (!acl) return null;
    return [...acl.rules].sort((a, b) => a.seq - b.seq).find((rule) => aclRuleMatches(rule, sourceIp, destIp, flow)) || null;
  }

  function evaluateAcl(node, aclId, sourceIp, destIp, flow = {}) {
    const matched = findAclMatch(node, aclId, sourceIp, destIp, flow);
    return matched?.action || "permit";
  }

  // 纯评估：返回拒绝项与待应用命中记录，查询本身绝不修改规则计数器
  function evaluateAclOnPath(snapshot, source, dest, path, flow = {}, options = {}) {
    const context = createContext(snapshot);
    const sourceIp = flow.sourceIp || primaryIp(source);
    const destIp = flow.destIp || primaryIp(dest);
    if (!sourceIp || !destIp) return { block: null, hits: [] };
    const segments = options.segments || (ns.Engine?.Routing ? ns.Engine.Routing.analyzePathSegments(context, path, flow).segments : []);
    const inbound = new Map(segments.map((seg) => [seg.end, seg.rxIface]));
    const outbound = new Map(segments.map((seg) => [seg.start, seg.txIface]));
    const hits = [];
    for (let index = 0; index < path.length; index += 1) {
      const node = context.getNode(path[index]);
      if (!node) continue;
      const prev = path[index - 1];
      const next = path[index + 1];
      const checks = [];
      if (prev) {
        for (const iface of new Set([context.interfaceToward(node, prev), inbound.get(index)])) {
          if (iface) checks.push({ direction: "inbound", iface });
        }
      }
      if (next) {
        for (const iface of new Set([outbound.get(index), context.interfaceToward(node, next)])) {
          if (iface) checks.push({ direction: "outbound", iface });
        }
      }
      for (const check of checks) {
        const aclId = check.iface?.trafficFilters?.[check.direction];
        if (!aclId) continue;
        const matched = findAclMatch(node, aclId, sourceIp, destIp, flow);
        if (matched) hits.push({ nodeId: node.id, aclId: String(aclId), rule: matched });
        const decision = matched?.action || "permit";
        if (decision === "deny") {
          // 入向拒绝时本跳不能应答，出向拒绝时本跳仍可响应 TTL。单臂路由可能两次经过同一交换机。
          return { block: { node, iface: check.iface, direction: check.direction, aclId }, hits,
            reachedIndex: check.direction === "inbound" ? index - 1 : index };
        }
      }
      // 发端出向 ACL 在链路之前，收端入向 ACL 在链路之后。全丢时没有下一台可以匹配的设备。
      if (next && Number(context.linkBetween(node.id, next, context.linkUsableForTraffic)?.loss) >= 100) {
        return { block: null, hits, lost: true };
      }
    }
    return { block: null, hits };
  }

  function applyAclHits(hits = []) {
    for (let i = 0; i < hits.length; i += 1) {
      let rule = hits[i]?.rule;
      const legacy = legacyRuleSources.get(rule);
      if (legacy) {
        const { rules, index, source } = legacy;
        if (rules[index] !== source && rules[index] !== rule && rules[index]?.raw !== source) continue;
        if (rules[index] === source && typeof source === "string") rules[index] = rule;
        rule = rules[index];
      }
      if (rule) rule.matches = (Number(rule.matches) || 0) + 1;
    }
  }

  function aclBlocksPath(snapshot, source, dest, path, flow = {}, options = {}) {
    const { block, hits } = evaluateAclOnPath(snapshot, source, dest, path, flow, options);
    if (options.count && hits.length) applyAclHits(hits);
    return block;
  }

  function formatAclBlockReason(block) {
    if (!block) return "";
    return `ACL ${block.aclId} 在 ${block.node.name}:${block.iface?.name || "接口"} ${block.direction} 拒绝`;
  }

  ns.Engine = ns.Engine || {};
  ns.Engine.Policy = {
    MAX_ACL_RULE_ID,
    normalizeAclPort,
    parseAclPort,
    aclPortAdvance,
    parseAclNumber,
    parseAclRule,
    formatAclRule,
    sameAclRule,
    readAclStore,
    ensureAclStore,
    getAcl,
    displayAclText,
    displayTrafficFilterText,
    parseAclCounterTarget,
    resetAclCounters,
    retainAclCounters,
    aclProtocolMatches,
    aclPortMatches,
    aclIcmpTypeMatches,
    aclRuleMatches,
    findAclMatch,
    evaluateAcl,
    evaluateAclOnPath,
    applyAclHits,
    aclBlocksPath,
    formatAclBlockReason
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
