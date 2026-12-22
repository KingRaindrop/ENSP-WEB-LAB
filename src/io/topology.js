(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Utils || !ns.Graph?.addLink || !ns.Snapshot || !ns.IO?.Codec || !ns.IO?.Ensp || !ns.IO?.ConfigBundle) {
    throw new Error("EnspLab.IO.Topology 依赖 Constants、Utils、Graph、Snapshot、IO.Codec、IO.Ensp 与 IO.ConfigBundle。");
  }
  const { catalog } = ns.Constants;
  const {
    isPlainObject,
    finiteNumber,
    clamp,
    cleanFileName,
    isEnspGuid,
    slugId
  } = ns.Utils;
  const { ensureInterface } = ns.Graph;
  const { restoreItemIds } = ns.Snapshot;
  const { attr } = ns.IO.Codec;
  const { parseEnspTopologyDocument } = ns.IO.Ensp;
  const { parseVrpTranscriptBundle } = ns.IO.ConfigBundle;

  // M1.8 JSON/文本/XML 拓扑解析与严格候选构建（零全局 state 依赖，支持注入 DOMParser）
  const catalogByModel = new Map((catalog || []).map((item) => [String(item.model || "").toLowerCase(), item]));

  // E07 显式区分已识别型号与未知型号，避免未知型号静默变 PC 无提示
  function resolveDeviceType(value) {
    const text = String(value || "").trim().toLowerCase();
    if (!text) return { type: "pc", unknown: false };
    const exact = catalogByModel.get(text);
    if (exact) return { type: exact.type, unknown: false };
    if (["router", "switch", "l3switch", "firewall", "ac", "ap", "pc", "client", "server", "cloud", "hub"].includes(text)) {
      return { type: text, unknown: false };
    }
    if (/(?:usg\d*|firewall|\bfw\b|防火墙)/.test(text)) return { type: "firewall", unknown: false };
    if (/(?:\bl3(?:switch)?\b|s77\d*|ce\d{4}|core|三层)/.test(text)) return { type: "l3switch", unknown: false };
    if (/(?:switch|s[356]\d{2,3}|\bsw\b|交换)/.test(text)) return { type: "switch", unknown: false };
    if (/(?:router|\bar\d*|\bne\d+\w*|路由)/.test(text)) return { type: "router", unknown: false };
    if (/(?:server|\bsrv\b|服务器)/.test(text)) return { type: "server", unknown: false };
    if (/(?:client|httpclient|客户端)/.test(text)) return { type: "client", unknown: false };
    if (/(?:cloud|framerelay|frame.?relay|\batm\b|internet|\bwan\b|公网|云)/.test(text)) return { type: "cloud", unknown: false };
    if (/(?:\bac\d*\b|controller|控制器)/.test(text)) return { type: "ac", unknown: false };
    if (/(?:\bap\d*\w*\b|access.?point)/.test(text)) return { type: "ap", unknown: false };
    if (/(?:\bhub\b|集线器)/.test(text)) return { type: "hub", unknown: false };
    if (/(?:\bpc\d*\b|laptop|\bsta\d*\b|host|terminal|终端|主机)/.test(text)) return { type: "pc", unknown: false };
    return { type: "pc", unknown: true };
  }

  function normalizeDeviceType(value) {
    return resolveDeviceType(value).type;
  }

  function normalizeCable(value) {
    const text = String(value || "Auto").toLowerCase();
    if (/wireless|无线/.test(text)) return "Wireless";
    if (/copper|铜/.test(text)) return "Copper";
    if (/fiber|光/.test(text)) return "Fiber";
    if (/serial|串/.test(text)) return "Serial";
    if (/console|控制/.test(text)) return "Console";
    if (/ether|ge|fast|电/.test(text)) return "Ethernet";
    return "Auto";
  }

  function firstReference(...values) {
    return values.map(value => String(value ?? "").trim()).find(Boolean) || "";
  }

  function normalizeImportedNode(node, index = 0) {
    if (!isPlainObject(node)) throw new Error(`nodes[${index}] 必须为对象`);
    const id = firstReference(node.id, node.name, `imported-${index + 1}`);
    const name = String(node.name || node.label || node.hostname || id).trim();
    const explicitHint = node.type || node.kind || node.category || node.model || "";
    const resolved = resolveDeviceType(explicitHint || name);
    return {
      id,
      enspId: node.enspId || node.ensPId || node.guid || "",
      name,
      type: resolved.type,
      unknownModel: Boolean(explicitHint && resolved.unknown),
      model: node.model || "",
      gateway: node.gateway || "",
      systemMac: node.systemMac || node.mac || "",
      // XML 缺属性和 CSV 空单元格都是空串，不能用 Number("") 抢占自动布局的缺省位置。
      x: Number(firstReference(node.x, node.left) || NaN),
      y: Number(firstReference(node.y, node.top) || NaN),
      ip: node.ip || node.address || node.managementIp || ""
    };
  }

  function normalizeImportedLink(link) {
    const source = firstReference(link.source, link.src, link.from, link.a, link.start, link.sourceId);
    const target = firstReference(link.target, link.dst, link.to, link.b, link.end, link.targetId);
    if (!source || !target) return null;
    return {
      source,
      target,
      aPort: link.aPort || link.sourcePort || link.fromPort || "",
      bPort: link.bPort || link.targetPort || link.toPort || "",
      cable: normalizeCable(link.cable || link.type || "Auto"),
      status: link.status === "down" ? "down" : "up",
      bandwidth: Number.isFinite(Number(link.bandwidth)) && Number(link.bandwidth) > 0 ? Number(link.bandwidth) : 1000,
      latency: Number.isFinite(Number(link.latency)) && Number(link.latency) >= 0 ? Number(link.latency) : 1,
      loss: Number.isFinite(Number(link.loss)) ? clamp(Number(link.loss), 0, 100) : 0
    };
  }

  function parseEndpoint(text, inferType = true) {
    const cleaned = String(text).trim().replace(/^["']|["']$/g, "");
    const matched = cleaned.match(/^([A-Za-z0-9_.-]+)\s*(?:\[|\(|\{)\s*([^\]\)\}]+)\s*(?:\]|\)|\})/);
    if (matched) return { id: matched[1], name: matched[1], type: matched[2] };
    const parts = cleaned.split(/\s+/);
    return { id: parts[0], name: parts[0], type: parts[1] || (inferType ? parts[0] : "") };
  }

  function ensureTextNode(nodes, name, type = "") {
    const current = nodes.get(name);
    // 连线中的裸 ID 只是引用。后置的显式类型可补充设备，但不抹掉 CSV 的地址与位置。
    if (current && !type) return;
    const node = normalizeImportedNode({ id: name, name, type: type || name }, nodes.size);
    if (current) Object.assign(current, { type: node.type, unknownModel: node.unknownModel });
    else nodes.set(name, node);
  }

  function layoutImportedNodes(nodes) {
    const cols = Math.ceil(Math.sqrt(nodes.length || 1));
    return nodes.map((node, index) => ({
      ...node,
      x: Number.isFinite(node.x) ? node.x : 130 + (index % cols) * 220,
      y: Number.isFinite(node.y) ? node.y : 120 + Math.floor(index / cols) * 160
    }));
  }

  function parseJsonTopology(data, fileName) {
    if (!isPlainObject(data)) throw new Error(`${fileName}: JSON 顶层必须为对象`);
    // 有原生 v2 标识的项目必须交给存档校验，不能因单个接口列表损坏而退回通用导入、丢失其余配置。
    const nativeProject = data.version === 2 && Array.isArray(data.nodes) && (
      data.counters != null || data.packets != null || data.events != null || data.project?.createdAt != null
      || data.nodes.some(node => isPlainObject(node) && (Object.hasOwn(node, "interfaces") || node.rawConfig != null))
    );
    if (nativeProject || (Array.isArray(data.nodes) && data.nodes.every((n) => isPlainObject(n) && Array.isArray(n.interfaces)))) {
      return { mode: "native", data };
    }
    const nodes = data.nodes || data.devices || data.vertices || data.topology?.nodes || data.topology?.devices;
    const links = data.links || data.edges || data.connections || data.topology?.links || data.topology?.edges;
    if (!Array.isArray(nodes)) throw new Error(`${fileName}: 缺少 nodes 数组`);
    if (links !== undefined && !Array.isArray(links)) throw new Error(`${fileName}: links 必须为数组`);
    return {
      mode: "topology",
      projectName: data.project?.name || data.name || cleanFileName(fileName),
      nodes: nodes.map((node, index) => normalizeImportedNode(node, index)),
      links: Array.isArray(links)
        ? links.map((rawLink, index) => {
            if (!isPlainObject(rawLink)) throw new Error(`${fileName}: links[${index}] 必须为对象`);
            const normalized = normalizeImportedLink(rawLink);
            if (!normalized) throw new Error(`${fileName}: links[${index}] 缺少有效的 source/target 端点`);
            return { ...normalized, _rawIndex: index };
          })
        : []
    };
  }

  function parseXmlTopology(raw, fileName, options = {}) {
    const XmlParser = options.DOMParser || root.DOMParser;
    if (typeof XmlParser !== "function") {
      throw new Error(`${fileName}: 当前运行环境不支持 XML 解析`);
    }
    const doc = new XmlParser().parseFromString(raw, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
      throw new Error(`${fileName}: XML 语法无效`);
    }
    const ensp = parseEnspTopologyDocument(doc, fileName, { normalizeImportedNode, normalizeImportedLink });
    if (ensp) return ensp;
    const elements = Array.from(doc.getElementsByTagName("*"));
    const nodeElements = elements.filter((element) => {
      const tag = (element.localName || element.tagName).toLowerCase();
      // interface、graphics 等元数据也可能带有 UUID。AP / AC 仅按设备名或型号识别。
      if (/^(?:graph|graphml|nodes|devices|routers|switches|firewalls|pcs|servers|clouds|aps|acs)$/.test(tag)) return false;
      const wireless = /^(?:(?:wireless|wlan)?(?:ap|ac)(?:\d+[\w.-]*)?|access[._-]?point)$/.test(tag);
      return (wireless || ["node", "device", "router", "switch", "firewall", "pc", "server", "cloud"].some((name) => tag.includes(name)))
        && firstReference(attr(element, "id"), attr(element, "uuid"), attr(element, "name"));
    });
    if (!nodeElements.length) {
      throw new Error(`${fileName}: XML 中未找到可识别设备`);
    }
    const linkElements = elements.filter((element) => {
      const tag = (element.localName || element.tagName).toLowerCase();
      // 只忽略集合外壳。真实链路遗漏端点时仍由 normalizeImportedLink 拒绝。
      if (/^(?:links|edges|connections|lines|cables)$/.test(tag)
        && !Array.from(element.attributes || []).some(item => /^(?:source|src|from|a|start|sourceId|target|dst|to|b|end|targetId)$/i.test(item.name))) return false;
      return ["link", "edge", "connection", "line", "cable"].some((name) => tag.includes(name));
    });
    return {
      mode: "topology",
      projectName: cleanFileName(fileName),
      nodes: nodeElements.map((element, index) => normalizeImportedNode({
        id: firstReference(attr(element, "id"), attr(element, "uuid"), attr(element, "name")),
        name: attr(element, "name") || attr(element, "label") || attr(element, "id"),
        type: attr(element, "type") || attr(element, "deviceType") || attr(element, "class") || element.tagName,
        model: attr(element, "model"),
        x: attr(element, "x") || attr(element, "left"),
        y: attr(element, "y") || attr(element, "top"),
        ip: attr(element, "ip") || attr(element, "address")
      }, index)),
      links: linkElements.map((element, index) => {
        const normalized = normalizeImportedLink({
          source: attr(element, "source") || attr(element, "src") || attr(element, "from") || attr(element, "a") || attr(element, "start") || attr(element, "sourceId"),
          target: attr(element, "target") || attr(element, "dst") || attr(element, "to") || attr(element, "b") || attr(element, "end") || attr(element, "targetId"),
          aPort: attr(element, "sourcePort") || attr(element, "aPort") || attr(element, "fromPort"),
          bPort: attr(element, "targetPort") || attr(element, "bPort") || attr(element, "toPort"),
          cable: attr(element, "type") || attr(element, "cable"),
          status: attr(element, "status"),
          bandwidth: attr(element, "bandwidth").trim() || undefined,
          latency: attr(element, "latency").trim() || undefined,
          loss: attr(element, "loss").trim() || undefined
        });
        if (!normalized) throw new Error(`${fileName}: links[${index}] 缺少有效的 source/target 端点`);
        return { ...normalized, _rawIndex: index };
      })
    };
  }

  function parseTextTopology(raw, fileName) {
    const nodes = new Map();
    const links = [];
    let lines = raw.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^(?:#|\/\/|%%)/.test(line));
    const mermaid = /^(?:graph|flowchart)\s+(?:TD|TB|BT|LR|RL)\s*(?:;|$)/i;
    const dot = /^(?:strict\s+)?(?:di)?graph(?:\s+(?:"[^"]*"|[\w.-]+))?\s*\{/i;
    const edgeSeparator = /\s*(?:-->|---|--|<->|->)\s*/;
    // graph{router} 也可以是单台设备。明确的设备类型、型号或后续连线优先按端点解释。
    const typedStart = /^(?:di)?graph\s*\{([^{};]+)\}/i.exec(lines[0]);
    const hint = typedStart?.[1].trim().toLowerCase();
    const typedNode = typedStart && (lines.length > 1 || edgeSeparator.test(lines[0].slice(typedStart[0].length))
      || catalogByModel.has(hint) || resolveDeviceType(hint).type === hint);
    const graphviz = dot.test(lines[0]) && /}\s*;?$/.test(lines[lines.length - 1])
      && !typedNode;
    if (mermaid.test(lines[0]) || graphviz) {
      lines[0] = lines[0].replace(graphviz ? dot : mermaid, "");
      if (graphviz) lines[lines.length - 1] = lines[lines.length - 1].replace(/}\s*;?$/, "");
      lines = lines.flatMap(line => line.split(";")).map(line => line.trim()).filter(Boolean);
    }
    function addEdge(link) {
      const normalized = normalizeImportedLink(link);
      if (!normalized) throw new Error(`${fileName}: links[${links.length}] 缺少有效的 source/target 端点`);
      links.push({ ...normalized, _rawIndex: links.length });
    }
    lines.forEach((line, index) => {
      const csv = line.split(",").map((part) => part.trim());
      if (/^(node|device)$/i.test(csv[0]) && csv.length >= 2) {
        if (!csv[1]) throw new Error(`${fileName}: 缺少设备 ID`);
        const node = normalizeImportedNode({ id: csv[1], name: csv[1], type: csv[2], x: csv[3], y: csv[4], ip: csv[5] }, index);
        nodes.set(node.id, node);
        return;
      }
      if (/^(link|edge|connection)$/i.test(csv[0]) && csv.length >= 2) {
        addEdge({ source: csv[1], target: csv[2], aPort: csv[3], bPort: csv[4], cable: csv[5] });
        ensureTextNode(nodes, csv[1]);
        ensureTextNode(nodes, csv[2]);
        return;
      }
      const endpoints = line.replace(/;$/, "").split(edgeSeparator).map(text => parseEndpoint(text, false));
      endpoints.forEach(({ id, type }, i) => {
        if (!id) throw new Error(`${fileName}: 缺少设备 ID 或链路端点`);
        ensureTextNode(nodes, id, type);
        if (i) addEdge({ source: endpoints[i - 1].id, target: id });
      });
    });
    if (!nodes.size) throw new Error("text topology empty");
    return { mode: "topology", projectName: cleanFileName(fileName), nodes: Array.from(nodes.values()), links };
  }

  function parseImportedTopology(text, fileName = "Imported.lab", options = {}) {
    const raw = String(text || "").replace(/^\uFEFF/, "").trim();
    const ext = String(fileName || "").toLowerCase();
    if (!raw) throw new Error(`${fileName}: 导入内容为空`);
    if (ext.endsWith(".json")) {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        throw new Error(`${fileName}: JSON 解析失败（${error.message}）`);
      }
      return parseJsonTopology(parsed, fileName);
    }
    if (ext.endsWith(".xml") || ext.endsWith(".topo")) {
      return parseXmlTopology(raw, fileName, options);
    }
    let jsonParsed;
    let isValidJson = false;
    try {
      jsonParsed = JSON.parse(raw);
      isValidJson = true;
    } catch {
      isValidJson = false;
    }
    if (isValidJson) return parseJsonTopology(jsonParsed, fileName);
    const configBundle = parseVrpTranscriptBundle(raw, fileName);
    if (configBundle) return configBundle;
    if (raw.startsWith("<")) return parseXmlTopology(raw, fileName, options);
    return parseTextTopology(raw, fileName);
  }

  function buildImportedTopologyCandidate(imported, fileName, dependencies) {
    if (!imported || !Array.isArray(imported.nodes)) {
      throw new Error(`${fileName}: 拓扑节点列表无效`);
    }
    const stage = dependencies.stage ? { ...dependencies.stage } : { width: 1800, height: 1100 };
    const projectName = imported.projectName || cleanFileName(fileName);
    const candidate = {
      project: { id: slugId(projectName), name: projectName, createdAt: new Date().toISOString(), updatedAt: "" },
      stage,
      nodes: [],
      links: [],
      annotations: [],
      packets: [],
      events: [],
      counters: { node: 1, link: 1, packet: 1, text: 1 },
      seconds: 0
    };
    const withLayout = layoutImportedNodes(imported.nodes);
    const idMap = new Map();
    const nameMap = new Map();
    const nodeById = new Map();
    const warnings = [];
    const runningFlag = Boolean(dependencies.running);
    withLayout.forEach((node) => {
      if (idMap.has(node.id)) throw new Error(`${fileName}: 设备 ID 重复（${node.id}）`);
      const id = `n${candidate.counters.node++}`;
      if (node.unknownModel) {
        warnings.push(`未知设备型号「${node.model || node.name}」未在目录中匹配，已暂按 PC 处理`);
      }
      const created = dependencies.createDeviceObject(
        node.type,
        { x: node.x, y: node.y },
        { name: node.name, model: node.model || undefined, running: runningFlag },
        id,
        candidate.nodes
      );
      created.model = node.model || created.model;
      created.enspId = isEnspGuid(node.enspId) ? node.enspId : created.enspId;
      created.gateway = node.gateway || "";
      created.dns = node.dns || "";
      created.mac = node.systemMac || "";
      created.notes = [created.gateway ? `Gateway: ${created.gateway}` : "", created.mac ? `MAC: ${created.mac}` : ""].filter(Boolean).join("\n");
      if (node.ip) {
        const [ip, mask] = String(node.ip).split("/");
        if (created.interfaces[0]) {
          created.interfaces[0].ip = ip;
          created.interfaces[0].mask = mask || "";
        }
      }
      candidate.nodes.push(created);
      nodeById.set(created.id, created);
      idMap.set(node.id, created.id);
      if (node.name) nameMap.set(node.name, nameMap.has(node.name) ? null : created.id);
    });
    // 显式 ID 永远优先；仅当名称唯一、且没有同名 ID 时才把名称作为引用别名。
    for (const [name, id] of nameMap) {
      if (id && !idMap.has(name)) idMap.set(name, id);
    }
    (imported.links || []).forEach((link, index) => {
      const linkIndex = Number.isInteger(link?._rawIndex) ? link._rawIndex : index;
      if (!link || !link.source || !link.target) {
        throw new Error(`${fileName}: links[${linkIndex}] 缺少有效的 source/target 端点`);
      }
      const aId = idMap.get(link.source);
      const bId = idMap.get(link.target);
      if (!aId || !bId) {
        const ambiguous = [link.source, link.target].find(key => !idMap.has(key) && nameMap.get(key) === null);
        if (ambiguous) throw new Error(`${fileName}: links[${linkIndex}] 设备名称不唯一（${ambiguous}），请使用 ID`);
        const missing = !aId && !bId ? `${link.source}、${link.target}` : (!aId ? link.source : link.target);
        throw new Error(`${fileName}: links[${linkIndex}] 引用了不存在的设备端点（${missing}）`);
      }
      if (aId === bId) {
        throw new Error(`${fileName}: links[${linkIndex}] 不允许设备自环连接（${link.source}）`);
      }
      // 只在独立导入候选中登记目录外的显式端口，随后和画布/模板共用校验与 ID 分配。
      if (link.aPort) ensureInterface(nodeById.get(aId), link.aPort);
      if (link.bPort) ensureInterface(nodeById.get(bId), link.bPort);
      try {
        ns.Graph.addLink(candidate, aId, bId, link);
      } catch (error) {
        throw new Error(`${fileName}: links[${linkIndex}] ${error.message}`, { cause: error });
      }
    });
    if (Array.isArray(imported.annotations)) {
      candidate.annotations = imported.annotations.map((note) => ({
        id: note.id,
        text: String(note.text || "文本标注"),
        x: clamp(finiteNumber(note.x, 80), 0, stage.width - 40),
        y: clamp(finiteNumber(note.y, 80), 0, stage.height - 24)
      }));
      candidate.counters.text = restoreItemIds(candidate.annotations, "t");
    }
    return { candidate, idMap, warnings };
  }

  ns.IO = ns.IO || {};
  ns.IO.Topology = {
    resolveDeviceType,
    normalizeDeviceType,
    normalizeCable,
    normalizeImportedNode,
    normalizeImportedLink,
    parseEndpoint,
    ensureTextNode,
    layoutImportedNodes,
    parseJsonTopology,
    parseXmlTopology,
    parseTextTopology,
    parseImportedTopology,
    buildImportedTopologyCandidate
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
