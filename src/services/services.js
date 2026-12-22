(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});
  if (!ns.Constants || !ns.Utils || !ns.Engine?.L2 || !ns.Engine?.Diagnostics) {
    throw new Error("EnspLab.Services 依赖 Constants、Utils、Engine.L2 与 Engine.Diagnostics。");
  }
  const { SERVER_FOLDER_MAX_FILES, SERVER_FILE_PREVIEW_LIMIT } = ns.Constants;
  const {
    isValidIpv4, isValidUnicastIpv4, isValidMask, ipToNumber, ipv4FromNumber, maskToPrefix, maskToDotted,
    ipInNetwork, isValidInterfaceAddress, isActiveIpInterface, primaryIp, releaseDhcpLease
  } = ns.Utils;
  const { createContext, discoverL2Reachable, evaluateL2Segment } = ns.Engine.L2;
  const { pathLossPercent, serviceDeliveryStatus, applyFlowEffects } = ns.Engine.Diagnostics;

  function normalizeServerFiles(files) {
    return Array.isArray(files)
      ? files.slice(0, SERVER_FOLDER_MAX_FILES).map((file) => ({
        path: String(file.path || file.name || "").replace(/^\/+/, ""),
        name: String(file.name || file.path || "").split("/").pop(),
        size: Number(file.size) || 0,
        type: String(file.type || ""),
        modified: Number(file.modified) || 0,
        content: typeof file.content === "string" ? file.content.slice(0, SERVER_FILE_PREVIEW_LIMIT) : "",
        truncated: Boolean(file.truncated)
      })).filter((file) => file.path)
      : [];
  }

  function defaultServerServices() {
    return {
      http: { enabled: false, port: 80, root: "wwwroot", index: "eNSP Web Server", folderName: "", files: [] },
      ftp: { enabled: false, port: 21, user: "admin", password: "admin", root: "ftp-root", folderName: "", files: [] },
      dns: { enabled: false, records: {} }
    };
  }

  function isValidServicePort(value) {
    return /^\d{1,5}$/.test(String(value)) && Number(value) >= 1 && Number(value) <= 65535;
  }

  function readServerServices(node) {
    if (node.type !== "server") return null;
    const base = defaultServerServices();
    const services = {
      http: { ...base.http, ...(node.services?.http || {}) },
      ftp: { ...base.ftp, ...(node.services?.ftp || {}) },
      dns: { ...base.dns, ...(node.services?.dns || {}) }
    };
    services.http.port ??= base.http.port;
    services.ftp.port ??= base.ftp.port;
    services.http.files = normalizeServerFiles(services.http.files);
    services.ftp.files = normalizeServerFiles(services.ftp.files);
    services.dns.records ||= {};
    return services;
  }

  function ensureServerServices(node) {
    if (node.type !== "server") return null;
    node.services = readServerServices(node);
    return node.services;
  }

  function normalizeDnsName(host) {
    return String(host || "").trim().toLowerCase().replace(/\.+$/, "");
  }

  function parseDnsRecords(raw) {
    const records = {};
    String(raw || "").split(/\r?\n/).forEach((line) => {
      const cleaned = line.trim();
      if (!cleaned || cleaned.startsWith("#")) return;
      const [host, ip] = cleaned.split(/[\s,=]+/);
      const name = normalizeDnsName(host);
      if (name && ip) records[name] = ip;
    });
    return records;
  }

  function formatDnsRecords(records = {}) {
    return Object.entries(records).map(([host, ip]) => `${host} ${ip}`).join("\n");
  }

  function guessMimeType(name) {
    const lowerFileName = String(name || "").toLowerCase();
    if (lowerFileName.endsWith(".html") || lowerFileName.endsWith(".htm")) return "text/html";
    if (lowerFileName.endsWith(".css")) return "text/css";
    if (lowerFileName.endsWith(".js")) return "application/javascript";
    if (lowerFileName.endsWith(".json")) return "application/json";
    if (lowerFileName.endsWith(".xml")) return "application/xml";
    if (lowerFileName.endsWith(".txt") || lowerFileName.endsWith(".cfg")) return "text/plain";
    return "application/octet-stream";
  }

  function formatBytes(size) {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / 1024 / 1024).toFixed(1)} MB`;
  }

  function findServerFile(files, url = "/") {
    const list = normalizeServerFiles(files);
    if (!list.length) return null;
    let targetPath = String(url || "/").split(/[?#]/)[0];
    try {
      targetPath = decodeURIComponent(targetPath);
    } catch {
      // 按字面匹配含孤立百分号的文件名，保留已去掉查询和片段的路径。
    }
    targetPath = targetPath.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!targetPath) {
      return list.find((file) => /^index\.(html?|txt)$/i.test(file.path))
        || list.find((file) => /^index\.(html?|txt)$/i.test(file.name))
        || list.find((file) => file.content)
        || list[0];
    }
    const normalized = targetPath.toLowerCase();
    return list.find((file) => file.path === targetPath)
      || list.find((file) => file.path.toLowerCase() === normalized)
      || list.find((file) => file.name === targetPath)
      || list.find((file) => file.name.toLowerCase() === normalized) || null;
  }

  function dhcpPoolRange(pool) {
    if (!isValidIpv4(pool.network) || !isValidMask(pool.mask) || !pool.mask) return null;
    const prefix = maskToPrefix(pool.mask);
    if (prefix < 2 || prefix > 30) return null;
    const maskNum = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const network = (ipToNumber(pool.network) & maskNum) >>> 0;
    const broadcast = (network | (~maskNum >>> 0)) >>> 0;
    return { network, broadcast, mask: maskToDotted(prefix) };
  }

  function requestDhcpLease(snapshot, client) {
    const context = createContext(snapshot);
    if (!client?.running) return { ok: false, reason: "终端未启动" };
    const servers = context.nodes.filter((node) => node.running && node !== client && node.dhcpEnabled
      && (node.dhcpPools || []).length && (node.interfaces || []).some((iface) => iface.dhcpSelect === "global"));
    // 先向原服务器续租。只有原地址、网卡或池不再可用时才按发现顺序重新取址。
    const lease = client.dhcpLease;
    if (lease && isValidIpv4(lease.ip)) {
      const renewed = tryDhcpLease(context, client, servers, lease);
      if (renewed) return renewed;
    }
    return tryDhcpLease(context, client, servers)
      || { ok: false, reason: "未发现同一二层段中可用的 DHCP 地址池（需要 dhcp enable、ip pool 与接口 dhcp select global）" };
  }

  // 探测与实际分配用同一地址。池比服务接口网段宽时，不能借用前一个地址的可达性。
  function findReachableOffer(context, client, iface, server, serverIfaces, range, used, renewal) {
    for (const serverIface of serverIfaces) {
      const prefix = maskToPrefix(serverIface.mask);
      const size = 2 ** (32 - prefix);
      const base = Math.floor(ipToNumber(serverIface.ip) / size) * size;
      const first = Math.max(range.network + 1, base + Number(prefix < 31));
      const last = Math.min(range.broadcast - 1, base + size - 1 - Number(prefix < 31));
      let leaseIp = renewal?.ip || "";
      if (leaseIp && (used.has(leaseIp) || ipToNumber(leaseIp) < first || ipToNumber(leaseIp) > last)) continue;
      for (let value = first; !leaseIp && value <= last; value += 1) {
        const candidate = ipv4FromNumber(value);
        if (!used.has(candidate)) leaseIp = candidate;
      }
      if (!leaseIp) continue;
      const probe = { ...iface, ip: leaseIp, mask: range.mask };
      // 广播发现时即排除完全丢包的链路，否则不可达的短路会抢先占用二层访问标记。
      const reachable = discoverL2Reachable(context, client, [probe], (candidate) => candidate.id === server.id,
        link => (Number(link.loss) || 0) < 100);
      const match = reachable.some((item) => {
        if (item.rxIface !== serverIface || pathLossPercent(context, item.pathFragment) >= 100) return false;
        const revPath = [...item.pathFragment].reverse();
        if (pathLossPercent(context, revPath) >= 100) return false;
        return evaluateL2Segment(context, revPath.map(context.getNode), 0, revPath.length - 1, [serverIface], [probe]).pairs
          .some((pair) => pair.remote === probe);
      });
      if (match) return { serverIface, leaseIp };
    }
    return null;
  }

  function tryDhcpLease(context, client, servers, renewal) {
    // 换卡成功后 applyDhcpLease 会释放同一终端旧租约。只排除确实要释放的地址，
    // 不能先清空旧网卡，也不能忽略别的终端或该终端的静态地址。
    const current = client.dhcpLease;
    const previous = current && client.interfaces?.find(item => item.name === current.ifaceName && item.ip === current.ip);
    for (const iface of client.interfaces || []) {
      if (iface.status === "down") continue;
      if (renewal && (iface.name !== renewal.ifaceName || iface.ip !== renewal.ip)) continue;
      for (const server of servers) {
        if (renewal && server.id !== renewal.serverId) continue;
        for (const pool of server.dhcpPools || []) {
          if (renewal && pool.name !== renewal.pool) continue;
          const range = dhcpPoolRange(pool);
          if (!range) continue;
          const serverIfaces = server.interfaces.filter((item) => {
            if (item.dhcpSelect !== "global" || !isActiveIpInterface(item) || !ipInNetwork(item.ip, pool.network, pool.mask)) return false;
            // 建池可分步迁移。显式网关及回退的接口地址都须按客户端掩码核对。
            const gateway = pool.gateway || item.ip;
            return isValidInterfaceAddress(gateway, range.mask) && ipInNetwork(gateway, pool.network, pool.mask);
          });
          if (!serverIfaces.length) continue;
          const used = new Set();
          for (const node of context.nodes) {
            for (const item of node.interfaces || []) {
              if (node === client && (item === iface || item === previous)) continue;
              if (isValidIpv4(item.ip) && ipInNetwork(item.ip, pool.network, pool.mask)) used.add(item.ip);
            }
          }
          if (pool.gateway) used.add(pool.gateway);
          const offer = findReachableOffer(context, client, iface, server, serverIfaces, range, used, renewal);
          if (!offer) continue;
          const { serverIface, leaseIp } = offer;
          const gateway = pool.gateway || serverIface.ip;
          const lease = { serverId: server.id, pool: pool.name, ifaceName: iface.name, ip: leaseIp, mask: range.mask, gateway, dns: pool.dns || "" };
          // 可达性和冲突检查不能跳过；只有租约及网卡实际生效值均一致时才省略重绑。
          const unchanged = Object.keys(lease).every(key => client.dhcpLease?.[key] === lease[key])
            && iface.ip === lease.ip && iface.mask === lease.mask && client.gateway === lease.gateway && client.dns === lease.dns;
          if (!unchanged) applyDhcpLease(client, iface, lease);
          return {
            ok: true, unchanged, client, iface, server, pool,
            serverId: server.id, poolName: pool.name, ifaceName: iface.name,
            ip: leaseIp, mask: range.mask, gateway, dns: pool.dns || ""
          };
        }
      }
    }
    return null;
  }

  function applyDhcpLease(client, iface, lease) {
    if (client.dhcpLease) releaseDhcpLease(client);
    Object.assign(iface, { ip: lease.ip, mask: lease.mask });
    client.gateway = lease.gateway;
    client.dns = lease.dns;
    client.dhcpLease = { ...lease };
  }

  function resolveDnsName(snapshot, host, sourceNode, options = {}) {
    const context = createContext(snapshot);
    const name = normalizeDnsName(host);
    if (!name) return "";
    const preferredDns = sourceNode?.dns || "";
    const servers = context.nodes.filter((node) => {
      if (node.type !== "server" || !node.running) return false;
      const services = node.services;
      if (!services?.dns?.enabled) return false;
      if (!preferredDns) return true;
      return node.interfaces.some((iface) => iface.ip === preferredDns);
    });
    const countAcl = options.countAcl !== false;
    for (const server of servers) {
      if (sourceNode && sourceNode.id !== server.id) {
        const addresses = preferredDns ? [preferredDns] : server.interfaces.filter(isActiveIpInterface).map(iface => iface.ip);
        let delivery;
        for (const destIp of addresses) {
          // 选址只读。不能因闲置首口漏掉可达网卡，也不得用换地址绕开实际路径上的 ACL 或全丢。
          delivery = serviceDeliveryStatus(context, sourceNode.id, server.id, { protocol: "udp", destinationPort: 53, destIp });
          if (delivery.ok || ["ACL_DENY", "TOTAL_LOSS"].includes(delivery.failure?.code)) break;
        }
        if (countAcl && delivery) applyFlowEffects(context, delivery);
        if (!delivery?.ok) continue;
      }
      const records = server.services?.dns?.records || {};
      // 旧存档可能保留大小写或末点。只读取显式记录，避免返回继承的对象属性。
      const key = Object.hasOwn(records, name) ? name : Object.keys(records).find(host => normalizeDnsName(host) === name);
      if (key && typeof records[key] === "string" && isValidIpv4(records[key])) return records[key];
    }
    return "";
  }

  function findEndpointTargetInfo(snapshot, target, sourceNode, options = {}) {
    const context = createContext(snapshot);
    // 未分配的单播地址也可追踪到最后一台可达路由器，其他服务仍要求找到真实目的设备。
    const byAddress = ip => {
      const node = context.nodes.find(item => item.interfaces.some(iface => iface.ip === ip)) || null;
      return node || (options.allowUnassigned && isValidUnicastIpv4(ip)) ? { node, ip } : null;
    };
    // 数字地址优先且只按接口精确匹配，不能因名称相同而改发到另一台设备的主网卡。
    if (isValidIpv4(target)) return byAddress(target);
    const direct = context.nodes.find(node => node.name.toLowerCase() === target.toLowerCase());
    if (direct) return { node: direct, ip: primaryIp(direct) };
    // 准许带空格的设备全名。额外参数不能当域名发出查询并产生 ACL 命中。
    if (/\s/.test(target)) return null;
    const resolvedIp = resolveDnsName(context, target, sourceNode, options);
    return resolvedIp ? byAddress(resolvedIp) : null;
  }

  function simulateHttpRequest(snapshot, sourceNode, target, port = 80, url = "/", options = {}) {
    if (!isValidServicePort(port)) return "HttpClient Error: invalid HTTP port.";
    const context = createContext(snapshot);
    const targetInfo = findEndpointTargetInfo(context, target, sourceNode, options);
    const dest = targetInfo?.node;
    const services = dest ? readServerServices(dest) : null;
    if (!dest || dest.type !== "server") return `HttpClient Error: could not resolve host ${target}.`;
    const countAcl = options.countAcl !== false;
    const reachable = serviceDeliveryStatus(context, sourceNode.id, dest.id, { protocol: "tcp", destinationPort: Number(port), destIp: targetInfo.ip, countAcl });
    if (!reachable.ok) return `HttpClient Error: ${target} network unreachable. (${reachable.reason})`;
    if (!services.http.enabled) return `HttpClient Error: ${dest.name} HTTP service disabled.`;
    if (Number(services.http.port) !== Number(port)) return `HttpClient Error: ${dest.name} has no HTTP service on port ${port}.`;
    const file = findServerFile(services.http.files, url);
    if (file) {
      const body = file.content || (file.size ? `[binary file: ${file.name}, ${formatBytes(file.size)}]` : "");
      return [
        `GET ${url || "/"} HTTP/1.1`,
        `Host: ${target}`,
        "",
        "HTTP/1.1 200 OK",
        `Server: ${dest.name}:${services.http.port}`,
        `Root: /${services.http.root}`,
        `Content-Type: ${file.type || guessMimeType(file.name)}`,
        `Content-Length: ${file.size}`,
        "",
        file.truncated ? `${body}\n\n[content truncated in browser storage]` : body
      ].join("\n");
    }
    if (services.http.files?.length) {
      return [
        `GET ${url || "/"} HTTP/1.1`,
        `Host: ${target}`,
        "",
        "HTTP/1.1 404 Not Found",
        `Server: ${dest.name}:${services.http.port}`,
        "",
        `File not found: ${url || "/"}`,
        "Available files:",
        ...services.http.files.slice(0, 12).map((item) => `  /${item.path}`)
      ].join("\n");
    }
    return [
      `GET ${url || "/"} HTTP/1.1`,
      `Host: ${target}`,
      "",
      "HTTP/1.1 200 OK",
      `Server: ${dest.name}:${services.http.port}`,
      `Root: /${services.http.root}`,
      "",
      services.http.index
    ].join("\n");
  }

  ns.Services = {
    normalizeServerFiles,
    defaultServerServices,
    isValidServicePort,
    readServerServices,
    ensureServerServices,
    parseDnsRecords,
    formatDnsRecords,
    guessMimeType,
    formatBytes,
    findServerFile,
    dhcpPoolRange,
    requestDhcpLease,
    applyDhcpLease,
    releaseDhcpLease,
    resolveDnsName,
    findEndpointTargetInfo,
    simulateHttpRequest
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
