(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});

  /**
   * @typedef {Object} NetworkInterface
   * @property {string} name
   * @property {string} ip
   * @property {string} mask
   * @property {"up"|"down"} status
   * @property {string} vlan
   * @property {string} pvid
   * @property {"access"|"trunk"|"hybrid"} linkType
   * @property {string[]} trunkAllow
   * @property {string[]} hybridUntagged
   * @property {string[]} hybridTagged
   * @property {boolean} macVlanEnabled
   * @property {string} dot1q
   * @property {boolean} arpBroadcast
   * @property {Object|null} ospf
   * @property {string} dhcpSelect
   * @property {Array} natOutbound
   * @property {Object} trafficFilters
   * @property {string} desc
   */

  const catalog = [
    { type: "router", model: "AR2220", title: "路由器", glyph: "AR", color: "#2463ad", cpu: 12, mem: 18, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "Serial0/0/0"], protocols: ["OSPF", "RIP", "Static", "NAT", "VRRP"] },
    { type: "switch", model: "S5700", title: "二层交换机", glyph: "SW", color: "#167c51", cpu: 8, mem: 12, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "GE0/0/5", "GE0/0/6"], protocols: ["VLAN", "STP", "MSTP", "LACP"] },
    { type: "l3switch", model: "S7700", title: "三层交换机", glyph: "L3", color: "#158f80", cpu: 14, mem: 20, ports: ["GE1/0/1", "GE1/0/2", "GE1/0/3", "GE1/0/4", "Vlanif10", "Vlanif20"], protocols: ["VLAN", "STP", "OSPF", "VRRP", "ACL"] },
    { type: "firewall", model: "USG6000V", title: "防火墙", glyph: "FW", color: "#b91c1c", cpu: 18, mem: 26, ports: ["GE0/0/0", "GE1/0/0", "GE1/0/1", "GE1/0/2"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy"] },
    { type: "ac", model: "AC6605", title: "无线控制器", glyph: "AC", color: "#6b4fb3", cpu: 11, mem: 17, ports: ["GE0/0/1", "GE0/0/2", "Wlan-Bss1", "Wlan-Bss2"], protocols: ["CAPWAP", "WLAN", "VLAN", "AAA"] },
    { type: "ap", model: "AP6050DN", title: "无线 AP", glyph: "AP", color: "#7c3aed", cpu: 6, mem: 9, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2"] },
    { type: "pc", model: "PC", title: "终端 PC", glyph: "PC", color: "#475569", cpu: 3, mem: 5, ports: ["Ethernet0/0/1"], protocols: ["ICMP", "DHCP", "DNS"] },
    { type: "client", model: "Client", title: "客户端", glyph: "CT", color: "#334155", cpu: 3, mem: 5, ports: ["Ethernet0/0/1"], protocols: ["ICMP", "DHCP", "DNS", "HTTP Client"] },
    { type: "server", model: "Server", title: "服务器", glyph: "SV", color: "#a16207", cpu: 9, mem: 16, ports: ["Ethernet0/0/1", "Ethernet0/0/2"], protocols: ["HTTP", "DNS", "DHCP", "FTP"] },
    { type: "cloud", model: "Cloud", title: "云/公网", glyph: "CL", color: "#0f766e", cpu: 5, mem: 8, ports: ["GE0/0/0", "GE0/0/1", "WAN0"], protocols: ["WAN", "NAT", "GRE"] },
    { type: "hub", model: "Hub", title: "集线器", glyph: "HB", color: "#64748b", cpu: 2, mem: 4, ports: ["E0/1", "E0/2", "E0/3", "E0/4"], protocols: ["Ethernet"] },
    { type: "router", model: "AR1220", title: "接入路由器", glyph: "AR", color: "#2463ad", cpu: 10, mem: 15, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2"], protocols: ["OSPF", "RIP", "Static", "NAT"] },
    { type: "router", model: "AR2240", title: "企业路由器", glyph: "AR", color: "#1d4ed8", cpu: 15, mem: 22, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "GE0/0/3", "Serial0/0/0"], protocols: ["OSPF", "BGP", "Static", "NAT", "VRRP"] },
    { type: "router", model: "AR3260", title: "高性能路由器", glyph: "AR", color: "#1e40af", cpu: 18, mem: 28, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "Serial0/0/0"], protocols: ["OSPF", "ISIS", "BGP", "MPLS", "VRRP"] },
    { type: "router", model: "NE40E", title: "运营商路由器", glyph: "NE", color: "#1f4f99", cpu: 20, mem: 30, ports: ["GE0/0/0", "GE0/0/1", "10GE0/0/0", "10GE0/0/1"], protocols: ["OSPF", "ISIS", "BGP", "MPLS", "LDP"] },
    { type: "switch", model: "S3700", title: "接入交换机", glyph: "SW", color: "#167c51", cpu: 6, mem: 10, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4"], protocols: ["VLAN", "STP", "MSTP"] },
    { type: "switch", model: "S5720", title: "千兆交换机", glyph: "SW", color: "#15803d", cpu: 9, mem: 13, ports: ["GE0/0/1", "GE0/0/2", "GE0/0/3", "GE0/0/4", "GE0/0/5", "GE0/0/6", "10GE0/0/1"], protocols: ["VLAN", "STP", "MSTP", "LACP"] },
    { type: "switch", model: "S6720", title: "万兆交换机", glyph: "10G", color: "#047857", cpu: 12, mem: 18, ports: ["10GE0/0/1", "10GE0/0/2", "10GE0/0/3", "10GE0/0/4", "GE0/0/1"], protocols: ["VLAN", "STP", "MSTP", "LACP", "Stack"] },
    { type: "l3switch", model: "CE6800", title: "数据中心交换机", glyph: "CE", color: "#0f766e", cpu: 18, mem: 26, ports: ["10GE1/0/1", "10GE1/0/2", "10GE1/0/3", "40GE1/0/1", "Vlanif10"], protocols: ["VLAN", "STP", "OSPF", "BGP", "EVPN"] },
    { type: "firewall", model: "USG5500", title: "企业防火墙", glyph: "FW", color: "#991b1b", cpu: 14, mem: 22, ports: ["GE0/0/0", "GE0/0/1", "GE0/0/2"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy"] },
    { type: "firewall", model: "USG6600", title: "下一代防火墙", glyph: "FW", color: "#7f1d1d", cpu: 20, mem: 32, ports: ["GE0/0/0", "GE1/0/0", "GE1/0/1", "GE1/0/2", "10GE1/0/0"], protocols: ["Security-Zone", "ACL", "NAT", "IPSec", "Policy", "UTM"] },
    { type: "ac", model: "AC6005", title: "小型无线控制器", glyph: "AC", color: "#6d28d9", cpu: 9, mem: 14, ports: ["GE0/0/1", "GE0/0/2", "Wlan-Bss1"], protocols: ["CAPWAP", "WLAN", "VLAN", "AAA"] },
    { type: "ap", model: "AP4050DN", title: "室内 AP", glyph: "AP", color: "#7c3aed", cpu: 5, mem: 8, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2"] },
    { type: "ap", model: "AP5030DN", title: "双频 AP", glyph: "AP", color: "#8b5cf6", cpu: 6, mem: 9, ports: ["GE0/0/0", "WLAN-Radio0", "WLAN-Radio1"], protocols: ["CAPWAP", "SSID", "WPA2", "Roaming"] },
    { type: "cloud", model: "FrameRelay", title: "帧中继云", glyph: "FR", color: "#0f766e", cpu: 4, mem: 6, ports: ["Serial0", "Serial1", "Serial2"], protocols: ["WAN", "Frame-Relay"] },
    { type: "cloud", model: "ATM", title: "ATM 云", glyph: "ATM", color: "#115e59", cpu: 4, mem: 6, ports: ["ATM0", "ATM1", "ATM2"], protocols: ["WAN", "ATM"] },
    { type: "cloud", model: "Internet", title: "Internet 云", glyph: "NET", color: "#0e7490", cpu: 4, mem: 6, ports: ["GE0/0/0", "GE0/0/1", "WAN0"], protocols: ["WAN", "NAT", "DNS"] },
    { type: "pc", model: "Laptop", title: "无线/有线终端", glyph: "NB", color: "#475569", cpu: 3, mem: 5, ports: ["Ethernet0/0/1", "WLAN0"], protocols: ["ICMP", "DHCP", "DNS", "WLAN"] },
    { type: "pc", model: "STA", title: "无线 STA", glyph: "STA", color: "#52525b", cpu: 3, mem: 5, ports: ["WLAN0"], protocols: ["ICMP", "DHCP", "WLAN"] },
    { type: "server", model: "DHCP Server", title: "DHCP 服务器", glyph: "DH", color: "#a16207", cpu: 8, mem: 15, ports: ["Ethernet0/0/1"], protocols: ["DHCP", "DNS"] },
    { type: "server", model: "HTTP Server", title: "Web 服务器", glyph: "WEB", color: "#92400e", cpu: 9, mem: 16, ports: ["Ethernet0/0/1"], protocols: ["HTTP", "DNS", "FTP"] }
  ];

  const deviceCategories = [
    { id: "router", label: "路由器", types: ["router"] },
    { id: "switch", label: "交换机", types: ["switch", "l3switch"] },
    { id: "security", label: "安全", types: ["firewall"] },
    { id: "wlan", label: "WLAN", types: ["ac", "ap"] },
    { id: "endpoint", label: "终端", types: ["pc", "client", "server"] },
    { id: "other", label: "云与其他", types: ["cloud", "hub"] }
  ];

  const labTemplates = [
    { id: "lab-ospf", title: "OSPF 实验", desc: "三路由 OSPF 区域 0，双终端互通验证。" },
    { id: "lab-acl", title: "ACL 实验", desc: "内网访问服务器，预置 ACL 规则与验证目标。" },
    { id: "lab-trunk-stick", title: "Trunk 口和单臂路由", desc: "VLAN10/20、交换机 Trunk、路由器子接口。" },
    { id: "lab-static", title: "静态路由实验", desc: "两端 LAN 通过双路由静态路由互通。" }
  ];

  function deviceInfo(type, model = "") {
    return catalog.find((d) => d.type === type && (!model || d.model === model))
      || catalog.find((d) => d.type === type)
      || catalog[0];
  }

  function defaultProtocols(type) {
    return Object.fromEntries(deviceInfo(type).protocols.map((p) => [p, false]));
  }

  // D11 协议实际教学能力边界分级：不以协议徽标代替已实现的转发数据面
  const PROTOCOL_CAPABILITIES = {
    VLAN: { level: "已验证业务转发", note: "Access/Trunk/Hybrid、PVID、MAC-VLAN、子接口 Dot1Q 与 VLANIF 双向二三层校验" },
    Static: { level: "已验证业务转发", note: "最长前缀、优先级(preference)、可达下一跳校验与主备切换" },
    OSPF: { level: "已验证业务转发", note: "单进程教学邻接、区域、network/wildcard、接口 cost 选路与断链撤回（不含泛洪/认证/选举）" },
    RIP: { level: "已验证业务转发", note: "v1/v2 兼容、主类宣告、undo summary、15 跳上限、ECMP 与静默接口" },
    ACL: { level: "已验证业务转发", note: "基本/高级 ACL、协议/端口/ICMP 类型匹配、双向过滤与命中计数" },
    ICMP: { level: "已验证业务转发", note: "Ping 多探测（含丢包与时延）及三层逐跳 Tracert" },
    DHCP: { level: "已验证业务转发", note: "同二层段全局地址池自动取址、冲突避免、renew/release（不含 DHCP Relay）" },
    DNS: { level: "已验证业务转发", note: "先校验到 DNS 服务器可达性与 ACL，再解析静态域名记录" },
    HTTP: { level: "已验证业务转发", note: "按 TCP 目的端口、服务开关与根目录文件模拟 HTTP GET 响应" },
    FTP: { level: "已验证业务转发", note: "按 21 控制通道与 20 数据通道独立校验 ACL 与目录列表" },
    "HTTP Client": { level: "已验证业务转发", note: "客户端发起域名/IP HTTP 请求并展示响应正文" },
    Ethernet: { level: "已验证业务转发", note: "以太网接口与物理线缆/双工链路状态校验" },
    WLAN: { level: "简化模拟", note: "按二层桥接与 Wireless 线缆规则模拟接入，不模拟无线射频、信道与漫游" },
    CAPWAP: { level: "简化模拟", note: "教学拓扑中 AP/AC 透传二层帧，不模拟 CAPWAP 隧道协商" },
    WAN: { level: "简化模拟", note: "支持 Serial 线缆与 /31 点对点互联，不模拟完整广域网链路状态机" },
    NAT: { level: "仅配置或展示", note: "支持 nat address-group / nat outbound 配置、校验与显示，不模拟真实地址转换数据面" },
    STP: { level: "仅配置或展示", note: "二层 BFS 防死循环并保留 stp mode/priority/root/edged-port 配置，不执行真实根桥选举" },
    MSTP: { level: "仅配置或展示", note: "仅配置标记与展示，不执行多实例生成树计算" },
    VRRP: { level: "仅配置或展示", note: "支持接口 vrrp vrid 配置往返与展示，不模拟主备心跳切换" },
    AAA: { level: "仅配置或展示", note: "支持 local-user 与 user-interface 认证配置往返，不拦截模拟终端登录" },
    "Security-Zone": { level: "仅配置或展示", note: "防火墙转发使用 ACL 规则与接口过滤，不等同完整安全域与状态检测" },
    Policy: { level: "仅配置或展示", note: "防火墙策略以 ACL 过滤模拟，不含完整域间安全策略引擎" },
    LACP: { level: "仅配置或展示", note: "保留 eth-trunk 配置记录，不模拟链路聚合协商" },
    BGP: { level: "仅配置或展示", note: "设备型号能力标签，未实现 BGP 邻居与路由计算" },
    ISIS: { level: "仅配置或展示", note: "设备型号能力标签，未实现 IS-IS 路由计算" },
    IPSec: { level: "仅配置或展示", note: "设备型号能力标签，未实现加密隧道数据面" },
    MPLS: { level: "仅配置或展示", note: "设备型号能力标签，未实现标签转发" },
    LDP: { level: "仅配置或展示", note: "设备型号能力标签，未实现标签分发" },
    EVPN: { level: "仅配置或展示", note: "设备型号能力标签，未实现 EVPN 控制面" },
    Stack: { level: "仅配置或展示", note: "设备型号能力标签，未实现堆叠虚拟化" },
    GRE: { level: "仅配置或展示", note: "设备型号能力标签，未实现 GRE 隧道封装" },
    "Frame-Relay": { level: "仅配置或展示", note: "设备型号能力标签，按二层中继模型处理" },
    ATM: { level: "仅配置或展示", note: "设备型号能力标签，未实现 ATM 信元交换" },
    SSID: { level: "仅配置或展示", note: "WLAN 教学配置字段，不模拟射频广播" },
    WPA2: { level: "仅配置或展示", note: "无线认证能力标签，不模拟加密握手" },
    Roaming: { level: "仅配置或展示", note: "无线漫游能力标签，不模拟终端切换" },
    UTM: { level: "仅配置或展示", note: "防火墙能力标签，未实现深度内容检测" }
  };

  function protocolCapability(name) {
    return PROTOCOL_CAPABILITIES[name] || { level: "仅配置或展示", note: "教学标识，未实现独立转发数据面" };
  }

  ns.Constants = {
    VERSION: "1.2.0-rc.1",
    catalog,
    deviceCategories,
    labTemplates,
    PROTOCOL_CAPABILITIES,
    protocolCapability,
    STORAGE_KEY: "ensp-web-lab-autosave-v2",
    LEGACY_STORAGE_KEY: "ensp-web-lab",
    PROJECTS_KEY: "ensp-web-lab-projects-v2",
    UI_STATE_KEY: "ensp-web-lab-ui-v1",
    SERVER_FOLDER_MAX_FILES: 180,
    SERVER_FILE_PREVIEW_LIMIT: 64 * 1024,
    SERVER_FOLDER_CONTENT_BUDGET: 768 * 1024,
    SAFE_ID_PATTERN: /^[A-Za-z0-9_-]{1,128}$/,
    PROJECT_ID_PATTERN: /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/,
    MAX_SAVED_PROJECTS: 24,
    MAX_HISTORY: 80,
    deviceInfo,
    defaultProtocols
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
