(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Utils || !ns.Services) throw new Error("EnspLab.Snapshot 依赖 Constants、Utils 与 Services。");
  const { isValidServicePort } = ns.Services;
  const { SAFE_ID_PATTERN, PROJECT_ID_PATTERN } = ns.Constants;
  const { isPlainObject, cloneData, finiteNumber, clamp, slugId, normalizeStageSize, normalizeInterfaceName, createNodeEditSnapshot } = ns.Utils;

  function serializeLink(link) {
    const { flash, ...stable } = link;
    return stable;
  }

  function sanitizeLink(link, idMap) {
    return {
      ...link,
      a: idMap.get(String(link.a ?? "")) ?? String(link.a ?? ""),
      b: idMap.get(String(link.b ?? "")) ?? String(link.b ?? ""),
      aPort: String(link.aPort ?? ""),
      bPort: String(link.bPort ?? ""),
      status: link.status === "down" ? "down" : "up",
      cable: String(link.cable || "Auto"),
      bandwidth: Math.max(1, finiteNumber(link.bandwidth, 1000)),
      latency: Math.max(0, finiteNumber(link.latency, 1)),
      loss: clamp(finiteNumber(link.loss, 0), 0, 100)
    };
  }

  function restoreItemIds(items, prefix, savedCounter, idMap = null) {
    const isValidCounter = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
    const saved = Number(savedCounter);
    let next = Math.max(items.length + 1, isValidCounter(saved) ? saved : 1);
    const pattern = new RegExp(`^${prefix}(\\d+)$`);
    const normalized = items.map((item) => {
      const raw = String(item.id ?? "");
      if (!SAFE_ID_PATTERN.test(raw)) return null;
      const match = raw.match(pattern);
      if (!match) return prefix ? raw : null;
      const n = Number(match[1]);
      if (!isValidCounter(n)) return null;
      next = Math.max(next, n + 1);
      return prefix ? raw : n;
    });
    const used = new Set();
    items.forEach((item, index) => {
      const raw = String(item.id ?? "");
      let id = normalized[index];
      if (id === null || used.has(id)) id = prefix ? `${prefix}${next++}` : next++;
      used.add(id);
      if (idMap && !idMap.has(raw)) idMap.set(raw, id);
      item.id = id;
    });
    return next;
  }

  // 1) 编辑快照：仅包含可编辑项目内容，不含时间戳、日志、报文、时钟与运行态电源
  function createEditSnapshot(projectDomain) {
    return {
      version: 2,
      project: {
        id: projectDomain.meta.id,
        name: projectDomain.meta.name,
        createdAt: projectDomain.meta.createdAt
      },
      stage: cloneData(projectDomain.stage),
      nodes: projectDomain.nodes.map(createNodeEditSnapshot),
      links: projectDomain.links.map((link) => cloneData(serializeLink(link))),
      annotations: cloneData(projectDomain.annotations),
      counters: {
        node: projectDomain.counters.node,
        link: projectDomain.counters.link,
        text: projectDomain.counters.text
      }
    };
  }

  // 2) 持久化快照：深拷贝原生 v2 兼容结构，绝不泄露实时对象引用
  function createPersistenceSnapshot(projectDomain, runtimeDomain) {
    return cloneData({
      version: 2,
      project: projectDomain.meta,
      stage: projectDomain.stage,
      nodes: projectDomain.nodes,
      links: projectDomain.links.map(serializeLink),
      annotations: projectDomain.annotations,
      packets: runtimeDomain.packets.slice(0, 80),
      events: runtimeDomain.events.slice(0, 120),
      counters: projectDomain.counters,
      seconds: runtimeDomain.seconds
    });
  }

  // 3) 计算快照：供无 DOM 引擎只读消费的拓扑与运行输入视图
  function createComputeSnapshot(projectDomain, runtimeDomain, networkRev, learnedTables) {
    return {
      nodes: projectDomain.nodes,
      links: projectDomain.links,
      running: Boolean(runtimeDomain.running),
      seconds: Number(runtimeDomain.seconds) || 0,
      networkRev: Number(networkRev) || 0,
      learnedTables: learnedTables || null
    };
  }

  // 在迁移补默认值、替换工作区之前校验嵌套字段，避免存档看似导入成功，打开控制台才报错。
  function validateNodeFields(node, index, version) {
    const path = `nodes[${index}]`;
    if (version === 2 && !Array.isArray(node.interfaces)) throw new Error(`${path}.interfaces 必须为数组`);
    if (node.rawConfig != null && typeof node.rawConfig !== "string") throw new Error(`${path}.rawConfig 必须为字符串`);
    const names = new Set();
    for (const [i, iface] of (node.interfaces || []).entries()) {
      const field = `${path}.interfaces[${i}]`;
      const name = normalizeInterfaceName(iface.name);
      if (typeof iface.name !== "string" || !name) throw new Error(`${field}.name 必须为非空字符串`);
      if (names.has(name)) throw new Error(`${field}.name 接口重复：${iface.name}`);
      names.add(name);
      if (iface.ppp != null && (!Array.isArray(iface.ppp) || !iface.ppp.every(line => typeof line === "string"))) {
        throw new Error(`${field}.ppp 必须为字符串数组`);
      }
      if (iface.natOutbound != null && (!Array.isArray(iface.natOutbound) || !iface.natOutbound.every(isPlainObject))) {
        throw new Error(`${field}.natOutbound 必须为对象数组`);
      }
      if (iface.trafficFilters != null && !isPlainObject(iface.trafficFilters)) throw new Error(`${field}.trafficFilters 必须为对象`);
    }
    for (const key of ["http", "ftp", "dns"]) {
      const service = node.services?.[key];
      if (service == null) continue;
      if (!isPlainObject(service)) throw new Error(`${path}.services.${key} 必须为对象`);
      // 早期项目加载后也会保存为 v2，不能放入会在下一次读取时被拒绝的端口。
      if (node.type === "server" && key !== "dns" && service.port != null
        && (!["string", "number"].includes(typeof service.port) || !isValidServicePort(service.port))) {
        throw new Error(`${path}.services.${key}.port 必须是 1 到 65535 的整数`);
      }
      if (key !== "dns" && service.files != null && (!Array.isArray(service.files) || !service.files.every(isPlainObject))) {
        throw new Error(`${path}.services.${key}.files 必须为对象数组`);
      }
      if (key === "dns" && service.records != null && !isPlainObject(service.records)) {
        throw new Error(`${path}.services.dns.records 必须为对象`);
      }
    }
  }

  function prepareProjectCandidate(data, migrateNode) {
    if (!isPlainObject(data)) throw new Error("项目数据无效（顶层必须为对象）");
    if (data.project !== undefined && !isPlainObject(data.project)) throw new Error("字段 project 必须为对象");
    if (data.counters !== undefined && !isPlainObject(data.counters)) throw new Error("字段 counters 必须为对象");
    if (data.stage !== undefined && !isPlainObject(data.stage)) throw new Error("字段 stage 必须为对象");
    if (!Array.isArray(data.nodes)) throw new Error("字段 nodes 必须为数组");
    if (data.links !== undefined && !Array.isArray(data.links)) throw new Error("字段 links 必须为数组");
    if (data.annotations !== undefined && !Array.isArray(data.annotations)) throw new Error("字段 annotations 必须为数组");
    if (data.packets !== undefined && !Array.isArray(data.packets)) throw new Error("字段 packets 必须为数组");
    if (data.events !== undefined && !Array.isArray(data.events)) throw new Error("字段 events 必须为数组");

    const projectRaw = data.project || {};
    const project = {
      ...cloneData(projectRaw),
      id: PROJECT_ID_PATTERN.test(String(projectRaw.id ?? "")) ? String(projectRaw.id) : slugId(projectRaw.name),
      name: String(projectRaw.name || "EnterpriseCampus.lab"),
      createdAt: String(projectRaw.createdAt || new Date().toISOString()),
      updatedAt: String(projectRaw.updatedAt || "")
    };
    const savedCounters = data.counters || {};
    const idMap = new Map();
    const arrayFields = ["interfaces", "routes", "vlans", "macVlans", "dhcpPools", "natAddressGroups", "users", "userInterfaces", "trunkPorts", "securityZones"];
    const objectFields = ["protocols", "ospf", "rip", "stp", "acls", "services"];
    const nodes = data.nodes.map((rawNode, index) => {
      if (!isPlainObject(rawNode)) throw new Error(`nodes[${index}] 必须为对象`);
      for (const field of arrayFields) {
        if (rawNode[field] !== undefined && rawNode[field] !== null && !Array.isArray(rawNode[field])) {
          throw new Error(`nodes[${index}].${field} 必须为数组`);
        }
      }
      for (const field of objectFields) {
        if (rawNode[field] !== undefined && rawNode[field] !== null && !isPlainObject(rawNode[field])) {
          throw new Error(`nodes[${index}].${field} 必须为对象`);
        }
      }
      for (const field of ["interfaces", "routes", "dhcpPools", "natAddressGroups", "users", "userInterfaces"]) {
        for (const [i, record] of (rawNode[field] || []).entries()) {
          if (!isPlainObject(record)) throw new Error(`nodes[${index}].${field}[${i}] 必须为对象`);
          if (field === "userInterfaces" && typeof record.name !== "string") {
            throw new Error(`nodes[${index}].userInterfaces[${i}].name 必须为字符串`);
          }
        }
      }
      const ospf = rawNode.ospf;
      if (ospf?.networks != null && (!Array.isArray(ospf.networks) || !ospf.networks.every(isPlainObject))) {
        throw new Error(`nodes[${index}].ospf.networks 必须为对象数组`);
      }
      if (ospf?.areas != null && !Array.isArray(ospf.areas)) {
        throw new Error(`nodes[${index}].ospf.areas 必须为数组`);
      }
      validateNodeFields(rawNode, index, data.version);
      return cloneData(rawNode);
    });
    // 先校验原文件里的身份再生成新编号。否则悬空端点可能碰巧等于分配的新 ID。
    const originalIds = new Set();
    for (const node of nodes) {
      const id = String(node.id ?? "");
      if (!id.trim()) continue;
      if (originalIds.has(id)) throw new Error(`设备 ID 重复，无法唯一解析引用：${id}`);
      originalIds.add(id);
    }
    const nodeCounter = restoreItemIds(nodes, "n", savedCounters.node, idMap);
    const mapReference = id => originalIds.has(String(id)) ? idMap.get(String(id)) : id;
    for (const node of nodes) {
      if (node.dhcpLease?.serverId != null) node.dhcpLease.serverId = mapReference(node.dhcpLease.serverId);
    }
    if (typeof migrateNode === "function") nodes.forEach(migrateNode);

    const occupied = new Set();
    const links = (data.links || []).map((rawLink, index) => {
      if (!isPlainObject(rawLink)) throw new Error(`links[${index}] 必须为对象`);
      if (![rawLink.a, rawLink.b].every(id => id != null && originalIds.has(String(id)))) {
        throw new Error(`links[${index}] 端点引用无效（${rawLink.a} -> ${rawLink.b}）`);
      }
      const sanitized = sanitizeLink(serializeLink(cloneData(rawLink)), idMap);
      if (sanitized.a === sanitized.b) {
        throw new Error(`links[${index}] 端点引用无效（${sanitized.a} -> ${sanitized.b}）`);
      }
      for (const side of ["a", "b"]) {
        const name = ns.Utils.normalizeInterfaceName(sanitized[`${side}Port`]);
        if (!name) continue; // 早期存档允许缺省端口，不把两个缺省值误判为同一端口。
        const key = `${sanitized[side]}:${name}`;
        if (occupied.has(key)) throw new Error(`links[${index}] 端口冲突：${key} 已被占用`);
        occupied.add(key);
      }
      return sanitized;
    });

    const annotations = (data.annotations || []).map((rawNote, index) => {
      if (!isPlainObject(rawNote)) throw new Error(`annotations[${index}] 必须为对象`);
      const note = cloneData(rawNote);
      return {
        ...note,
        text: String(note.text ?? ""),
        x: finiteNumber(note.x, 80),
        y: finiteNumber(note.y, 80)
      };
    });
    const packets = (data.packets || []).map((rawPacket, index) => {
      if (!isPlainObject(rawPacket)) throw new Error(`packets[${index}] 必须为对象`);
      const packet = cloneData(rawPacket);
      // 历史报文允许引用已经删除的设备，仍在项目中的设备则必须和链路使用同一份映射。
      packet.pathIds = Array.isArray(packet.pathIds) ? packet.pathIds.map(mapReference) : [];
      if (Array.isArray(packet.hops)) {
        for (const hop of packet.hops) if (hop?.nodeId != null) hop.nodeId = mapReference(hop.nodeId);
      }
      return packet;
    });
    const events = (data.events || []).map((rawEvent, index) => {
      if (!isPlainObject(rawEvent)) throw new Error(`events[${index}] 必须为对象`);
      return cloneData(rawEvent);
    });
    const counters = {
      node: nodeCounter,
      link: restoreItemIds(links, "l", savedCounters.link),
      packet: restoreItemIds(packets, "", savedCounters.packet),
      text: restoreItemIds(annotations, "t", savedCounters.text)
    };
    return {
      project,
      stage: normalizeStageSize(data.stage),
      nodes,
      links,
      annotations,
      packets,
      events,
      counters,
      seconds: finiteNumber(data.seconds, 0)
    };
  }

  ns.Snapshot = {
    serializeLink,
    sanitizeLink,
    restoreItemIds,
    createEditSnapshot,
    createPersistenceSnapshot,
    createComputeSnapshot,
    prepareProjectCandidate
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
