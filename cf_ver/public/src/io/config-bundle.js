(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Utils || !ns.Graph || !ns.Config || !ns.Services || !ns.CLI?.Registry) {
    throw new Error("EnspLab.IO.ConfigBundle 依赖 Utils、Graph、Config、Services 与 CLI.Registry。");
  }
  const { cloneData, cleanFileName, isEndpointNode } = ns.Utils;
  const { ensureInterface } = ns.Graph;
  const { normalizeConfigLine, parseConfig } = ns.Config;
  const { ensureServerServices } = ns.Services;
  const { expandCliCommand, matchCommand } = ns.CLI.Registry;

  // M1.10 VRP 配置记录与终端配置包解析与候选合并（纯适配器，仅操作候选副本）
  function applyVrpConfig(node, configText) {
    node.rawConfig = configText;
    parseConfig(node, configText);
  }

  function parseEndpointConfigsFromText(raw) {
    const endpoints = new Map();
    const lines = String(raw || "").split(/\r?\n/);
    lines.forEach((line) => {
      if (/^\s*(?:<[^>]+>|\[[^\]]+\])/.test(line)) return;
      const name = line.match(/((?:Client|PC|Server)\s*\d+)/i)?.[1]?.replace(/\s+/g, "");
      if (!name) return;
      const ips = line.match(/(?:\d{1,3}\.){3}\d{1,3}/g) || [];
      if (!ips.length) return;
      const isServer = /^Server/i.test(name);
      if (!isServer && ips.length < 2) return;
      const score = ips.length + (/\bIP\s*[:：]/i.test(line) ? 3 : 0) + (/gateway|网关/i.test(line) ? 1 : 0) + (/dns/i.test(line) ? 1 : 0);
      const key = name.toLowerCase();
      if ((endpoints.get(key)?.score || 0) > score) return;
      endpoints.set(key, {
        name,
        type: isServer ? "server" : "client",
        ip: ips[0],
        mask: ips[1] || "255.255.255.0",
        gateway: ips[2] || "",
        dns: ips[3] || "",
        score
      });
    });
    return Array.from(endpoints.values()).map(({ score, ...item }) => item);
  }

  function parseDnsHintsFromText(raw) {
    const domains = [...new Set((String(raw || "").match(/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+){2,}\b/gi) || [])
      .map((item) => item.toLowerCase())
      .filter((item) => !/^\d+\.\d+\.\d+/.test(item)))];
    return domains.map((host) => ({ host, ip: "" }));
  }

  // 连字符既可能属于主机名，也可能分隔子视图。优先采用完整提示符，仅剥离已识别的视图后缀。
  function transcriptDevice(prompt, known) {
    const text = prompt.trim();
    if (known.has(text.toLowerCase())) return known.get(text.toLowerCase());
    const suffix = /-(?:(?:GigabitEthernet|Ethernet|GE|Eth|Serial|LoopBack|Vlanif|Eth-Trunk|XGigabitEthernet)\s*\d[\d/.]*|(?:acl-(?:adv-|basic-)?|vlan-?|rip-|ospf-)\d+(?:-area-[\d.]+)?|aaa|ip-pool-.+|ui-.+)$/i;
    return text.replace(suffix, "");
  }

  function parseVrpTranscriptBundle(raw, fileName) {
    if (!/(^|\n)\s*(<[^>]+>|\[[^\]]+\])[ \t]*(?:system-view|sys|sysname|interface|int|inter|ip route-static|acl|rule|traffic-filter|vlan|ospf|rip|ip pool|display|dis|disp)\b/i.test(raw)) return null;
    const configs = new Map();
    const known = new Map();
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const name = line.match(/^\s*<([^>]+)>/)?.[1]?.trim();
      const renamed = normalizeConfigLine(line).match(/^sysname\s+(.+)$/i)?.[1]?.trim();
      for (const entry of [name, renamed]) if (entry) known.set(entry.toLowerCase(), entry);
    }
    let currentName = "";
    let skipOutput = false;
    const inputLines = [];
    const ensure = (name) => {
      const clean = String(name || "").trim();
      if (!clean || /^huawei$/i.test(clean)) return null;
      const key = clean.toLowerCase();
      if (!configs.has(key)) configs.set(key, { name: clean, lines: [] });
      return configs.get(key).lines;
    };
    lines.forEach((line) => {
      const promptMatch = line.match(/^\s*(?:<([^>]+)>|\[([^\]]+)\])/);
      if (promptMatch) {
        currentName = promptMatch[1]?.trim() || transcriptDevice(promptMatch[2], known);
        skipOutput = false;
      }
      const rawCommand = normalizeConfigLine(line);
      if (!rawCommand) return;
      // 提示符后的命令沿用终端缩写表，不改写无提示符的原文。完整配置回显是可导入的例外。
      const command = promptMatch ? expandCliCommand(rawCommand) : rawCommand;
      // 只读命令的回显可能包含地址、网卡名和表头，不能用它替换配置或新建终端。
      if (promptMatch) {
        const { entry } = matchCommand(command, "system");
        if (entry?.effect === "readonly" || entry?.effect === "runtime" || /^(?:display|disp|dis)(?:\s|$)/i.test(command)) {
          skipOutput = !/^display current-configuration$/i.test(command);
          return;
        }
      }
      if (skipOutput && !/^\s*(?:Client|PC|Server)\s*\d+\s+IP\s*[:：]/i.test(line)) return;
      if (/^(?:Enter system view\b|Info:|Error:|Warning:)/i.test(command)) return;
      inputLines.push(line);
      if (!promptMatch && /^\s*(?:Client|PC|Server)\s*\d+\b.*\d+\.\d+\.\d+\.\d+/i.test(line)) return;
      const sysname = command.match(/^sysname\s+(.+)$/i)?.[1]?.trim();
      if (sysname) currentName = sysname;
      const bucket = ensure(currentName);
      if (bucket) bucket.push(command);
    });
    const input = inputLines.join("\n");
    const endpoints = parseEndpointConfigsFromText(input);
    const devices = [...configs.values()]
      .filter(item => item.lines.some(command => !/^(?:system-view|sys|quit|q|return|save|#.*|(?:interface|int|display|dis|ping|tracert)(?:\s+.*)?)$/i.test(command)))
      .map(item => ({ name: item.name, config: item.lines.join("\n") }));
    if (!devices.length && !endpoints.length) throw new Error(`${fileName}: 没有可应用的设备配置。`);
    return {
      mode: "config-bundle",
      projectName: cleanFileName(fileName),
      configs: devices,
      endpoints,
      dnsRecords: parseDnsHintsFromText(input)
    };
  }

  function findBundleTarget(nodes, item, endpoint) {
    const matches = nodes.filter(node => node.name.toLowerCase() === item.name.toLowerCase());
    if (matches.length > 1) throw new Error(`设备名称不唯一：${item.name}，请先区分同名设备。`);
    const node = matches[0];
    if (node && (isEndpointNode(node) !== endpoint || (endpoint && (node.type === "server") !== (item.type === "server")))) {
      throw new Error(`设备类型与配置记录不符：${item.name}`);
    }
    return node;
  }

  function applyEndpointConfigBundleToCandidate(target, endpoints, offset = 0, dnsRecords = [], dependencies = {}) {
    if (!Array.isArray(endpoints) || !endpoints.length) return;
    const server2 = endpoints.find((item) => /^server\s*2$/i.test(item.name));
    const dnsHost = endpoints.find((item) => item.type === "server")?.name || "";
    endpoints.forEach((item, index) => {
      let node = findBundleTarget(target.nodes, item, true);
      if (!node) {
        const id = `n${target.counters.node++}`;
        node = dependencies.createDeviceObject(
          item.type,
          { x: 120 + (index % 4) * 170, y: 520 + Math.floor((index + offset) / 4) * 130 },
          { name: item.name, running: Boolean(dependencies.running) },
          id,
          target.nodes
        );
        target.nodes.push(node);
      }
      const iface = node.interfaces[0] || ensureInterface(node, "Ethernet0/0/1");
      iface.ip = item.ip;
      iface.mask = item.mask;
      node.gateway = item.gateway || node.gateway || "";
      node.dns = item.dns || node.dns || "";
      if (node.type === "server") {
        const services = ensureServerServices(node);
        services.http.enabled = true;
        services.ftp.enabled = true;
        if (node.dns || node.name === dnsHost) {
          services.dns.enabled = true;
          services.dns.records[`www.${node.name.toLowerCase()}.local`] = item.ip;
          (dnsRecords || []).forEach((record) => {
            const ip = record.ip || server2?.ip || item.ip;
            if (record.host && ip) services.dns.records[record.host] = ip;
          });
        }
        node.protocols.HTTP = true;
        node.protocols.FTP = true;
        node.protocols.DNS = services.dns.enabled;
      }
      dependencies.updateEndpointNotes?.(node);
    });
  }

  function mergeConfigBundleIntoCandidate(baseSnapshot, imported, dependencies) {
    const candidate = cloneData(baseSnapshot);
    const cols = Math.ceil(Math.sqrt((imported.configs || []).length || 1));
    (imported.configs || []).forEach((item, index) => {
      let node = findBundleTarget(candidate.nodes, item, false);
      if (!node) {
        const id = `n${candidate.counters.node++}`;
        node = dependencies.createDeviceObject(
          "router",
          { x: 160 + (index % cols) * 190, y: 140 + Math.floor(index / cols) * 150 },
          { name: item.name, model: "AR2220", running: Boolean(dependencies.running) },
          id,
          candidate.nodes
        );
        candidate.nodes.push(node);
      }
      applyVrpConfig(node, item.config);
    });
    applyEndpointConfigBundleToCandidate(candidate, imported.endpoints || [], (imported.configs || []).length, imported.dnsRecords || [], dependencies);
    return candidate;
  }

  ns.IO = ns.IO || {};
  ns.IO.ConfigBundle = {
    applyVrpConfig,
    parseEndpointConfigsFromText,
    parseDnsHintsFromText,
    parseVrpTranscriptBundle,
    applyEndpointConfigBundleToCandidate,
    mergeConfigBundleIntoCandidate
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
