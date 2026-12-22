(function (root) {
  "use strict";
  const ns = (root.EnspLab = root.EnspLab || {});

  // M3.4 结构化 VRP 命令单一数据源：同时驱动帮助文本、自动补全、缩写展开与命令执行分发
  const CONFIG_VIEWS = [
    "system",
    "interface",
    "vlan",
    "ospf",
    "ospf-area",
    "rip",
    "acl",
    "ip-pool",
    "aaa",
    "user-interface"
  ];
  const ALL_VIEWS = ["user", ...CONFIG_VIEWS];

  const VIEW_ALIASES = {
    ospfArea: "ospf-area",
    pool: "ip-pool"
  };

  function normalizeView(mode) {
    if (!mode) return "user";
    return VIEW_ALIASES[mode] || mode;
  }

  // 每条命令为可独立补全/匹配/执行的原子定义，严禁把组合语法符号（[]/<>/|）混入 command 字段
  const COMMANDS = [
    // ---------- 通用与视图切换 ----------
    { id: "general.help", command: "help", syntax: "help | ?", aliases: ["?"], views: ["*"], args: [], effect: "readonly", handler: "help", category: "general", description: "显示支持的 VRP 命令列表" },
    { id: "general.clear", command: "clear", syntax: "clear", aliases: [], views: ["*"], args: [], effect: "readonly", handler: "clear", category: "general", description: "清空终端屏幕" },
    { id: "general.save", command: "save", syntax: "save", aliases: [], views: ["*"], args: [], effect: "runtime", handler: "save", category: "general", description: "保存当前实验项目" },
    { id: "view.system-view", command: "system-view", syntax: "system-view", aliases: ["sys"], views: ["*"], args: [], effect: "session", handler: "systemView", category: "view", description: "进入系统视图" },
    { id: "view.quit", command: "quit", syntax: "quit", aliases: ["q"], views: ["*"], args: [], effect: "session", handler: "quit", category: "view", description: "退出当前视图" },
    { id: "view.return", command: "return", syntax: "return", aliases: ["ret"], views: ["*"], args: [], effect: "session", handler: "returnUser", category: "view", description: "直接返回用户视图" },

    // ---------- 只读查询（display） ----------
    { id: "display.this", command: "display this", syntax: "display this", aliases: ["dis this"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看当前视图配置" },
    { id: "display.current-configuration", command: "display current-configuration", syntax: "display current-configuration [interface <name>]", aliases: ["dis cu", "dis cur", "display cu", "display cur"], views: ["*"], args: [{ name: "scope", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看设备当前完整配置" },
    { id: "display.ip-interface-brief", command: "display ip interface brief", syntax: "display ip interface brief", aliases: ["dis ip int br", "display ip int br", "display ip int brief"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看接口 IP 摘要" },
    { id: "display.interface-brief", command: "display interface brief", syntax: "display interface brief", aliases: ["dis int br", "display int br", "display int brief"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看接口状态摘要" },
    { id: "display.interface", command: "display interface", syntax: "display interface [name]", aliases: ["dis interface", "dis int"], views: ["*"], args: [{ name: "name", type: "interface", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看接口详细信息" },
    { id: "display.port-vlan", command: "display port vlan", syntax: "display port vlan", aliases: ["dis port vlan"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看端口 VLAN 摘要" },
    { id: "display.vlan", command: "display vlan", syntax: "display vlan [brief|<vlan-id>]", aliases: ["dis vlan"], views: ["*"], args: [{ name: "scope", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 VLAN 端口成员" },
    { id: "display.mac-vlan", command: "display mac-vlan", syntax: "display mac-vlan [mac-address all]", aliases: ["dis mac-vlan"], views: ["*"], args: [{ name: "scope", type: "enum", values: ["mac-address all"], optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 MAC-VLAN 绑定表" },
    { id: "display.ip-routing-table", command: "display ip routing-table", syntax: "display ip routing-table [protocol direct|static|ospf|rip]", aliases: ["dis ip route", "display ip route"], views: ["*"], args: [{ name: "scope", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 IPv4 路由表" },
    { id: "display.rip", command: "display rip", syntax: "display rip [process-id] [route]", aliases: ["dis rip"], views: ["*"], args: [{ name: "process", type: "number", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 RIP 进程状态或路由表" },
    { id: "display.rip-route", command: "display rip route", syntax: "display rip route", aliases: ["dis rip route"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看 RIP 路由表" },
    { id: "display.ospf", command: "display ospf", syntax: "display ospf [process-id] [peer [brief]|interface [brief]|routing]", aliases: ["dis ospf"], views: ["*"], args: [], allowExtraArgs: true, effect: "readonly", handler: "display", category: "display", description: "查看 OSPF 进程、邻居、接口与路由" },
    { id: "display.ospf-peer", command: "display ospf peer", syntax: "display ospf peer [brief]", aliases: ["dis ospf peer"], views: ["*"], args: [{ name: "scope", type: "enum", values: ["brief"], optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 OSPF 邻居表" },
    { id: "display.ospf-routing", command: "display ospf routing", syntax: "display ospf routing", aliases: ["dis ospf routing"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看 OSPF 路由表" },
    { id: "display.acl", command: "display acl", syntax: "display acl [all|<number>]", aliases: ["dis acl"], views: ["*"], args: [{ name: "target", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看指定或全部 ACL" },
    { id: "display.acl-all", command: "display acl all", syntax: "display acl all", aliases: ["dis acl all"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看全部 ACL 规则与计数" },
    { id: "display.traffic-filter", command: "display traffic-filter applied-record", syntax: "display traffic-filter applied-record", aliases: ["dis traffic-filter applied-record"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看接口 ACL 过滤绑定" },
    { id: "display.nat", command: "display nat", syntax: "display nat [address-group|outbound]", aliases: ["dis nat"], views: ["*"], args: [], allowExtraArgs: true, effect: "readonly", handler: "display", category: "display", description: "查看 NAT 全部配置" },
    { id: "display.nat-address-group", command: "display nat address-group", syntax: "display nat address-group [all|<id>]", aliases: ["dis nat address-group"], views: ["*"], args: [{ name: "id", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看 NAT 地址池" },
    { id: "display.nat-outbound", command: "display nat outbound", syntax: "display nat outbound [all|interface <name>]", aliases: ["dis nat outbound"], views: ["*"], args: [], allowExtraArgs: true, effect: "readonly", handler: "display", category: "display", description: "查看 NAT 出向转换绑定" },
    { id: "display.mac-address", command: "display mac-address", syntax: "display mac-address [vlan <vlan-id>]", aliases: ["dis mac-address"], views: ["*"], args: [{ name: "scope", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看动态 MAC 地址表" },
    { id: "display.arp", command: "display arp", syntax: "display arp [all]", aliases: ["dis arp"], views: ["*"], args: [{ name: "scope", type: "string", optional: true }], effect: "readonly", handler: "display", category: "display", description: "查看动态 ARP 表" },
    { id: "display.dhcp", command: "display dhcp", syntax: "display dhcp", aliases: ["dis dhcp"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看 DHCP 服务与地址池" },
    { id: "display.version", command: "display version", syntax: "display version", aliases: ["dis version"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看设备 VRP 版本与运行时间" },
    { id: "display.topology", command: "display topology", syntax: "display topology", aliases: ["dis topology"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看当前拓扑设备状态", sources: ["bottom", "popup", "headless"] },
    { id: "display.device", command: "display device", syntax: "display device", aliases: ["dis device"], views: ["*"], args: [], effect: "readonly", handler: "display", category: "display", description: "查看拓扑设备型号与接口数" },

    // ---------- 运行态诊断与计数 ----------
    { id: "runtime.reset-acl-counter", command: "reset acl counter", syntax: "reset acl counter [number]", aliases: [], views: ["*"], args: [{ name: "acl", type: "string", optional: true }], effect: "runtime", handler: "resetAclCounter", category: "runtime", description: "清零 ACL 命中计数" },
    { id: "diag.ping", command: "ping", syntax: "ping <name|ip>", aliases: [], views: ["*"], args: [{ name: "target", type: "target" }], effect: "runtime", handler: "ping", category: "diag", description: "发起 ICMP 连通性测试" },
    { id: "diag.tracert", command: "tracert", syntax: "tracert <name|ip>", aliases: ["traceroute"], views: ["*"], args: [{ name: "target", type: "target" }], effect: "runtime", handler: "tracert", category: "diag", description: "发起逐跳路径追踪" },

    // ---------- 系统与全局配置视图 ----------
    { id: "system.sysname", command: "sysname", syntax: "sysname <name>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "name", type: "string" }], effect: "project", handler: "sysname", category: "system", description: "修改设备主机名" },
    { id: "system.interface", command: "interface", syntax: "interface <name>", aliases: ["int", "inter"], views: CONFIG_VIEWS, args: [{ name: "name", type: "interface" }], effect: "session", handler: "shared", category: "interface", description: "进入接口视图或按需创建逻辑接口" },
    { id: "system.vlan", command: "vlan", syntax: "vlan <id>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "id", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "创建并进入 VLAN 视图" },
    { id: "system.undo-vlan", command: "undo vlan", syntax: "undo vlan <id>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "id", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "删除指定 VLAN" },
    { id: "system.vlan-batch", command: "vlan batch", syntax: "vlan batch <ids>", aliases: ["vlan b"], views: CONFIG_VIEWS, args: [{ name: "ids", type: "vlan-list" }], effect: "project", handler: "shared", category: "l2", description: "批量创建 VLAN" },
    { id: "system.undo-vlan-batch", command: "undo vlan batch", syntax: "undo vlan batch <ids>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "ids", type: "vlan-list" }], effect: "project", handler: "shared", category: "l2", description: "批量删除 VLAN" },
    { id: "system.ip-route-static", command: "ip route-static", syntax: "ip route-static <dest> <mask> <next-hop> [preference <1-255>]", aliases: ["ip route", "ip route static"], views: CONFIG_VIEWS, args: [{ name: "dest", type: "ipv4" }, { name: "mask", type: "mask" }, { name: "nextHop", type: "ipv4" }], effect: "project", handler: "shared", category: "routing", description: "配置 IPv4 静态路由" },
    { id: "system.undo-ip-route-static", command: "undo ip route-static", syntax: "undo ip route-static <dest> <mask> [next-hop]", aliases: ["undo ip route", "undo ip route static"], views: CONFIG_VIEWS, args: [{ name: "dest", type: "ipv4" }, { name: "mask", type: "mask" }], effect: "project", handler: "shared", category: "routing", description: "删除 IPv4 静态路由" },
    { id: "system.ospf", command: "ospf", syntax: "ospf [process-id] [router-id <ip>]", aliases: [], views: CONFIG_VIEWS.filter((v) => v !== "interface"), args: [{ name: "process", type: "number", optional: true }], effect: "project", handler: "shared", category: "routing", description: "创建并进入 OSPF 进程视图" },
    { id: "system.rip", command: "rip", syntax: "rip [process-id]", aliases: [], views: CONFIG_VIEWS.filter((v) => v !== "interface"), args: [{ name: "process", type: "number", optional: true }], effect: "project", handler: "shared", category: "routing", description: "创建并进入 RIP 进程视图" },
    { id: "system.undo-rip", command: "undo rip", syntax: "undo rip [process-id]", aliases: [], views: CONFIG_VIEWS, args: [{ name: "process", type: "number", optional: true }], effect: "project", handler: "shared", category: "routing", description: "关闭并清空 RIP 进程" },
    { id: "system.acl", command: "acl", syntax: "acl <number>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "number", type: "string" }], effect: "project", handler: "shared", category: "policy", description: "进入或创建 ACL 视图" },
    { id: "system.acl-number", command: "acl number", syntax: "acl number <number>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "number", type: "string" }], effect: "project", handler: "shared", category: "policy", description: "按编号进入或创建 ACL 视图" },
    { id: "system.undo-acl", command: "undo acl", syntax: "undo acl [number] <id>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "number", type: "string" }], effect: "project", handler: "shared", category: "policy", description: "删除指定 ACL 及接口引用" },
    { id: "system.nat-address-group", command: "nat address-group", syntax: "nat address-group <0-255> <start-ip> <end-ip>", aliases: [], views: ["system"], args: [{ name: "id", type: "number" }, { name: "startIp", type: "ipv4" }, { name: "endIp", type: "ipv4" }], effect: "project", handler: "shared", category: "nat", description: "配置 NAT 公网地址池" },
    { id: "system.undo-nat-address-group", command: "undo nat address-group", syntax: "undo nat address-group <id>", aliases: [], views: ["system"], args: [{ name: "id", type: "number" }], effect: "project", handler: "shared", category: "nat", description: "删除 NAT 公网地址池" },
    { id: "system.dhcp-enable", command: "dhcp enable", syntax: "dhcp enable", aliases: [], views: CONFIG_VIEWS, args: [], effect: "project", handler: "dhcpEnable", category: "services", description: "启用全局 DHCP 服务" },
    { id: "system.ip-pool", command: "ip pool", syntax: "ip pool <name>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "name", type: "string" }], effect: "project", handler: "ipPool", category: "services", description: "创建并进入 DHCP 全局地址池视图" },
    { id: "system.aaa", command: "aaa", syntax: "aaa", aliases: [], views: CONFIG_VIEWS, args: [], effect: "project", handler: "aaa", category: "security", description: "进入 AAA 视图" },
    { id: "system.user-interface", command: "user-interface", syntax: "user-interface <name>", aliases: [], views: CONFIG_VIEWS, args: [{ name: "name", type: "string" }], effect: "project", handler: "userInterface", category: "security", description: "进入用户接口视图" },
    { id: "system.stp-enable", command: "stp enable", syntax: "stp enable", aliases: [], views: ["system"], args: [], effect: "project", handler: "tutorial", category: "l2", description: "启用 STP 生成树协议" },
    { id: "system.stp-mode", command: "stp mode", syntax: "stp mode <stp|rstp|mstp>", aliases: [], views: ["system"], args: [{ name: "mode", type: "enum", values: ["stp", "rstp", "mstp"] }], effect: "project", handler: "tutorial", category: "l2", description: "配置 STP 运行模式" },
    { id: "system.stp-priority", command: "stp priority", syntax: "stp priority <value>", aliases: [], views: ["system"], args: [{ name: "priority", type: "number" }], effect: "project", handler: "tutorial", category: "l2", description: "配置 STP 桥优先级" },
    { id: "system.stp-root", command: "stp root", syntax: "stp root <primary|secondary>", aliases: [], views: ["system"], args: [{ name: "role", type: "enum", values: ["primary", "secondary"] }], effect: "project", handler: "tutorial", category: "l2", description: "配置 STP 根桥角色" },
    { id: "system.bpdu-enable", command: "bpdu enable", syntax: "bpdu enable", aliases: [], views: ["system"], args: [], effect: "project", handler: "bpduEnable", category: "l2", description: "启用 BPDU 处理" },
    { id: "system.wlan", command: "wlan", syntax: "wlan", aliases: [], views: ["system"], args: [], effect: "project", handler: "wlan", category: "tutorial", description: "启用 WLAN 功能标记" },

    // ---------- 接口视图（interface） ----------
    { id: "interface.ip-address", command: "ip address", syntax: "ip address <ip> <mask>", aliases: ["ip add"], views: ["interface"], args: [{ name: "ip", type: "ipv4" }, { name: "mask", type: "mask" }], effect: "project", handler: "shared", category: "interface", description: "配置接口 IPv4 地址" },
    { id: "interface.undo-ip-address", command: "undo ip address", syntax: "undo ip address", aliases: [], views: ["interface"], args: [], effect: "project", handler: "undoConfig", category: "interface", description: "删除接口 IPv4 地址" },
    { id: "interface.shutdown", command: "shutdown", syntax: "shutdown", aliases: ["sh"], views: ["interface"], args: [], effect: "project", handler: "shutdown", category: "interface", description: "关闭当前接口" },
    { id: "interface.undo-shutdown", command: "undo shutdown", syntax: "undo shutdown", aliases: ["un sh", "undo sh"], views: ["interface"], args: [], effect: "project", handler: "undoShutdown", category: "interface", description: "开启当前接口" },
    { id: "interface.description", command: "description", syntax: "description <text>", aliases: [], views: ["interface"], args: [{ name: "text", type: "string" }], effect: "project", handler: "tutorial", category: "interface", description: "配置接口描述信息" },
    { id: "interface.port-link-type", command: "port link-type", syntax: "port link-type <access|trunk|hybrid>", aliases: [], views: ["interface"], args: [{ name: "type", type: "enum", values: ["access", "trunk", "hybrid"] }], effect: "project", handler: "shared", category: "l2", description: "配置端口链路类型" },
    { id: "interface.undo-port-link-type", command: "undo port link-type", syntax: "undo port link-type", aliases: [], views: ["interface"], args: [], effect: "project", handler: "undoConfig", category: "l2", description: "恢复端口默认 access 类型" },
    { id: "interface.port-default-vlan", command: "port default vlan", syntax: "port default vlan <id>", aliases: [], views: ["interface"], args: [{ name: "vlan", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "配置 Access 端口缺省 VLAN" },
    { id: "interface.undo-port-default-vlan", command: "undo port default vlan", syntax: "undo port default vlan", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "l2", description: "恢复 Access 端口缺省 VLAN 1" },
    { id: "interface.port-trunk-allow-pass-vlan", command: "port trunk allow-pass vlan", syntax: "port trunk allow-pass vlan <ids|all>", aliases: ["trunk allow-pass vlan"], views: ["interface"], args: [{ name: "vlans", type: "vlan-list", values: ["all", "to"] }], effect: "project", handler: "shared", category: "l2", description: "配置 Trunk 端口放行 VLAN" },
    { id: "interface.undo-port-trunk-allow-pass-vlan", command: "undo port trunk allow-pass vlan", syntax: "undo port trunk allow-pass vlan <ids|all>", aliases: [], views: ["interface"], args: [{ name: "vlans", type: "vlan-list", values: ["all", "to"] }], effect: "project", handler: "shared", category: "l2", description: "撤销 Trunk 端口放行 VLAN" },
    { id: "interface.port-trunk-pvid-vlan", command: "port trunk pvid vlan", syntax: "port trunk pvid vlan <id>", aliases: [], views: ["interface"], args: [{ name: "vlan", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "配置 Trunk 端口 PVID" },
    { id: "interface.port-hybrid-pvid-vlan", command: "port hybrid pvid vlan", syntax: "port hybrid pvid vlan <id>", aliases: [], views: ["interface"], args: [{ name: "vlan", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "配置 Hybrid 端口 PVID" },
    { id: "interface.port-hybrid-untagged-vlan", command: "port hybrid untagged vlan", syntax: "port hybrid untagged vlan <ids|all>", aliases: [], views: ["interface"], args: [{ name: "vlans", type: "vlan-list", values: ["all", "to"] }], effect: "project", handler: "shared", category: "l2", description: "配置 Hybrid 端口去标签 VLAN" },
    { id: "interface.port-hybrid-tagged-vlan", command: "port hybrid tagged vlan", syntax: "port hybrid tagged vlan <ids|all>", aliases: [], views: ["interface"], args: [{ name: "vlans", type: "vlan-list", values: ["all", "to"] }], effect: "project", handler: "shared", category: "l2", description: "配置 Hybrid 端口带标签 VLAN" },
    { id: "interface.undo-port-hybrid-vlan", command: "undo port hybrid vlan", syntax: "undo port hybrid vlan <ids|all>", aliases: [], views: ["interface"], args: [{ name: "vlans", type: "vlan-list", values: ["all", "to"] }], effect: "project", handler: "shared", category: "l2", description: "撤销 Hybrid 端口 VLAN 成员" },
    { id: "interface.mac-vlan-enable", command: "mac-vlan enable", syntax: "mac-vlan enable", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "l2", description: "在 Hybrid 接口启用 MAC-VLAN" },
    { id: "interface.undo-mac-vlan-enable", command: "undo mac-vlan enable", syntax: "undo mac-vlan enable", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "l2", description: "关闭接口 MAC-VLAN" },
    { id: "interface.dot1q-termination-vid", command: "dot1q termination vid", syntax: "dot1q termination vid <id>", aliases: [], views: ["interface"], args: [{ name: "vlan", type: "vlan" }], effect: "project", handler: "shared", category: "l2", description: "配置子接口 Dot1Q 终结 VLAN" },
    { id: "interface.undo-dot1q-termination-vid", command: "undo dot1q termination vid", syntax: "undo dot1q termination vid", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "l2", description: "删除子接口 Dot1Q 终结" },
    { id: "interface.arp-broadcast-enable", command: "arp broadcast enable", syntax: "arp broadcast enable", aliases: [], views: ["interface"], args: [], effect: "project", handler: "arpBroadcastEnable", category: "interface", description: "在子接口启用 ARP 广播" },
    { id: "interface.undo-arp-broadcast-enable", command: "undo arp broadcast enable", syntax: "undo arp broadcast enable", aliases: [], views: ["interface"], args: [], effect: "project", handler: "undoConfig", category: "interface", description: "关闭子接口 ARP 广播" },
    { id: "interface.ospf-enable", command: "ospf enable", syntax: "ospf enable <process-id> area <area-id>", aliases: [], views: ["interface"], args: [{ name: "process", type: "number" }], effect: "project", handler: "shared", category: "routing", description: "在接口启用 OSPF" },
    { id: "interface.undo-ospf-enable", command: "undo ospf enable", syntax: "undo ospf enable", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "routing", description: "取消接口 OSPF 启用" },
    { id: "interface.ospf-cost", command: "ospf cost", syntax: "ospf cost <1-65535>", aliases: [], views: ["interface"], args: [{ name: "cost", type: "number" }], effect: "project", handler: "shared", category: "routing", description: "配置接口 OSPF 开销" },
    { id: "interface.undo-ospf-cost", command: "undo ospf cost", syntax: "undo ospf cost", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "routing", description: "恢复接口默认 OSPF 开销" },
    { id: "interface.dhcp-select-global", command: "dhcp select global", syntax: "dhcp select global", aliases: [], views: ["interface"], args: [], effect: "project", handler: "dhcpSelectGlobal", category: "services", description: "配置接口采用全局 DHCP 地址池" },
    { id: "interface.undo-dhcp-select-global", command: "undo dhcp select global", syntax: "undo dhcp select global", aliases: [], views: ["interface"], args: [], effect: "project", handler: "undoConfig", category: "services", description: "取消接口全局 DHCP 地址池" },
    { id: "interface.traffic-filter-inbound", command: "traffic-filter inbound acl", syntax: "traffic-filter inbound acl <number>", aliases: [], views: ["interface"], args: [{ name: "acl", type: "string" }], effect: "project", handler: "shared", category: "policy", description: "在接口入方向绑定 ACL" },
    { id: "interface.traffic-filter-outbound", command: "traffic-filter outbound acl", syntax: "traffic-filter outbound acl <number>", aliases: [], views: ["interface"], args: [{ name: "acl", type: "string" }], effect: "project", handler: "shared", category: "policy", description: "在接口出方向绑定 ACL" },
    { id: "interface.undo-traffic-filter-inbound", command: "undo traffic-filter inbound", syntax: "undo traffic-filter inbound", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "policy", description: "取消接口入方向 ACL 绑定" },
    { id: "interface.undo-traffic-filter-outbound", command: "undo traffic-filter outbound", syntax: "undo traffic-filter outbound", aliases: [], views: ["interface"], args: [], effect: "project", handler: "shared", category: "policy", description: "取消接口出方向 ACL 绑定" },
    { id: "interface.nat-outbound", command: "nat outbound", syntax: "nat outbound <2000-3999> [address-group <id>]", aliases: [], views: ["interface"], args: [{ name: "acl", type: "string" }], effect: "project", handler: "shared", category: "nat", description: "配置接口出方向 NAT 转换" },
    { id: "interface.undo-nat-outbound", command: "undo nat outbound", syntax: "undo nat outbound <2000-3999> [address-group <id>]", aliases: [], views: ["interface"], args: [{ name: "acl", type: "string" }], effect: "project", handler: "shared", category: "nat", description: "取消接口出方向 NAT 转换" },
    { id: "interface.stp-edged-port-enable", command: "stp edged-port enable", syntax: "stp edged-port enable", aliases: ["stp edged enable"], views: ["interface"], args: [], effect: "project", handler: "tutorial", category: "l2", description: "配置端口为 STP 边缘端口" },
    { id: "interface.vrrp-vrid", command: "vrrp vrid", syntax: "vrrp vrid <id> virtual-ip <ip> | priority <val>", aliases: [], views: ["interface"], args: [{ name: "vrid", type: "number" }], effect: "project", handler: "tutorial", category: "tutorial", description: "配置接口 VRRP 备份组" },
    { id: "interface.eth-trunk", command: "eth-trunk", syntax: "eth-trunk <id>", aliases: [], views: ["interface"], args: [{ name: "id", type: "number" }], effect: "project", handler: "tutorial", category: "l2", description: "将接口加入 Eth-Trunk 聚合组" },
    { id: "interface.link-protocol-ppp", command: "link-protocol ppp", syntax: "link-protocol ppp", aliases: [], views: ["interface"], args: [], effect: "project", handler: "tutorial", category: "tutorial", description: "配置广域网接口 PPP 封装" },
    { id: "interface.ppp", command: "ppp", syntax: "ppp <options>", aliases: [], views: ["interface"], args: [{ name: "options", type: "string" }], effect: "project", handler: "tutorial", category: "tutorial", description: "配置接口 PPP 认证参数" },
    { id: "interface.port-security", command: "port-security", syntax: "port-security enable | max-mac-num <1-1024> | protect-action <protect|restrict|shutdown> | mac-address sticky | profile <name>", aliases: [], views: ["interface"], args: [{ name: "options", type: "string" }], effect: "project", handler: "tutorial", category: "tutorial", description: "配置端口安全参数" },

    // ---------- VLAN 视图（vlan） ----------
    { id: "vlan.mac-vlan-mac-address", command: "mac-vlan mac-address", syntax: "mac-vlan mac-address <mac> [priority <0-7>]", aliases: [], views: ["vlan"], args: [{ name: "mac", type: "mac" }], effect: "project", handler: "shared", category: "l2", description: "在当前 VLAN 绑定源 MAC" },
    { id: "vlan.undo-mac-vlan-mac-address", command: "undo mac-vlan mac-address", syntax: "undo mac-vlan mac-address <mac|all>", aliases: [], views: ["vlan"], args: [{ name: "mac", type: "string" }], effect: "project", handler: "shared", category: "l2", description: "解除当前 VLAN 的 MAC 绑定" },

    // ---------- RIP 视图（rip） ----------
    { id: "rip.version-1", command: "version 1", syntax: "version 1", aliases: ["ver 1"], views: ["rip"], args: [], effect: "project", handler: "shared", category: "routing", description: "配置 RIP 版本 1" },
    { id: "rip.version-2", command: "version 2", syntax: "version 2", aliases: ["ver 2"], views: ["rip"], args: [], effect: "project", handler: "shared", category: "routing", description: "配置 RIP 版本 2" },
    { id: "rip.undo-version", command: "undo version", syntax: "undo version", aliases: [], views: ["rip"], args: [], effect: "project", handler: "shared", category: "routing", description: "恢复 RIP 默认版本" },
    { id: "rip.network", command: "network", syntax: "network <major-network>", aliases: [], views: ["rip"], args: [{ name: "network", type: "ipv4" }], effect: "project", handler: "shared", category: "routing", description: "在 RIP 中宣告主类网段" },
    { id: "rip.undo-network", command: "undo network", syntax: "undo network <major-network>", aliases: [], views: ["rip"], args: [{ name: "network", type: "ipv4" }], effect: "project", handler: "shared", category: "routing", description: "撤销 RIP 主类网段宣告" },
    { id: "rip.undo-summary", command: "undo summary", syntax: "undo summary", aliases: ["un sum", "undo sum", "un summary"], views: ["rip"], args: [], effect: "project", handler: "shared", category: "routing", description: "关闭 RIPv2 自动汇总" },
    { id: "rip.summary", command: "summary", syntax: "summary [always]", aliases: [], views: ["rip"], args: [{ name: "mode", type: "enum", values: ["always"], optional: true }], effect: "project", handler: "shared", category: "routing", description: "开启 RIP 自动汇总，always 强制跨主类汇总" },
    { id: "rip.silent-interface", command: "silent-interface", syntax: "silent-interface <interface|all>", aliases: [], views: ["rip"], args: [{ name: "target", type: "interface" }], effect: "project", handler: "shared", category: "routing", description: "配置 RIP 静默接口" },
    { id: "rip.undo-silent-interface", command: "undo silent-interface", syntax: "undo silent-interface <interface|all>", aliases: [], views: ["rip"], args: [{ name: "target", type: "interface" }], effect: "project", handler: "shared", category: "routing", description: "取消 RIP 静默接口" },

    // ---------- OSPF / OSPF-Area 视图 ----------
    { id: "ospf.area", command: "area", syntax: "area <area-id>", aliases: [], views: ["ospf", "ospf-area"], args: [{ name: "areaId", type: "string" }], effect: "project", handler: "shared", category: "routing", description: "进入 OSPF 区域视图" },
    { id: "ospf.network", command: "network", syntax: "network <ip> <wildcard-mask>", aliases: [], views: ["ospf", "ospf-area"], args: [{ name: "network", type: "ipv4" }, { name: "wildcard", type: "ipv4" }], effect: "project", handler: "shared", category: "routing", description: "在 OSPF 区域中宣告网段" },

    // ---------- ACL 视图（acl） ----------
    { id: "acl.rule", command: "rule", syntax: "rule [seq] <permit|deny> <protocol> ...", aliases: [], views: ["acl"], args: [{ name: "action", type: "enum", values: ["permit", "deny"] }], effect: "project", handler: "shared", category: "policy", description: "添加或更新 ACL 规则" },
    { id: "acl.rule-permit", command: "rule permit", syntax: "rule permit <protocol> ...", aliases: [], views: ["acl"], args: [], allowExtraArgs: true, effect: "project", handler: "shared", category: "policy", description: "添加允许类 ACL 规则" },
    { id: "acl.rule-deny", command: "rule deny", syntax: "rule deny <protocol> ...", aliases: [], views: ["acl"], args: [], allowExtraArgs: true, effect: "project", handler: "shared", category: "policy", description: "添加拒绝类 ACL 规则" },
    { id: "acl.undo-rule", command: "undo rule", syntax: "undo rule <seq>", aliases: [], views: ["acl"], args: [{ name: "seq", type: "number" }], effect: "project", handler: "shared", category: "policy", description: "删除指定序号的 ACL 规则" },

    // ---------- DHCP 地址池视图（ip-pool） ----------
    { id: "pool.network", command: "network", syntax: "network <ip> mask <mask>", aliases: [], views: ["ip-pool"], args: [{ name: "network", type: "ipv4" }], effect: "project", handler: "poolNetwork", category: "services", description: "配置 DHCP 地址池网段与掩码" },
    { id: "pool.gateway-list", command: "gateway-list", syntax: "gateway-list <ip>", aliases: [], views: ["ip-pool"], args: [{ name: "gateway", type: "ipv4" }], effect: "project", handler: "poolGateway", category: "services", description: "配置 DHCP 默认网关" },
    { id: "pool.dns-list", command: "dns-list", syntax: "dns-list <ip>", aliases: [], views: ["ip-pool"], args: [{ name: "dns", type: "ipv4" }], effect: "project", handler: "poolDns", category: "services", description: "配置 DHCP DNS 服务器地址" },

    // ---------- AAA 与用户接口视图 ----------
    { id: "aaa.local-user", command: "local-user", syntax: "local-user <name> password|service-type|privilege ...", aliases: [], views: ["aaa"], args: [{ name: "name", type: "string" }], effect: "project", handler: "localUser", category: "security", description: "配置 AAA 本地用户" },
    { id: "ui.authentication-mode", command: "authentication-mode", syntax: "authentication-mode <aaa|password|none>", aliases: [], views: ["user-interface"], args: [{ name: "mode", type: "enum", values: ["aaa", "password", "none"] }], effect: "project", handler: "authMode", category: "security", description: "配置用户接口认证模式" }
  ];

  // 缩写与接口类型提示（仅保留真实支持的缩写与接口类型）
  const SHORT_ABBREVIATIONS = {
    sys: "system-view",
    int: "interface",
    inter: "interface",
    dis: "display",
    disp: "display",
    q: "quit",
    ret: "return",
    sh: "shutdown",
    "un sh": "undo shutdown",
    "undo sh": "undo shutdown",
    "ip add": "ip address",
    "vlan b": "vlan batch",
    ver: "version",
    "un sum": "undo summary",
    "undo sum": "undo summary",
    traceroute: "tracert"
  };

  const INTERFACE_TYPES = [
    "GigabitEthernet",
    "Ethernet",
    "Serial",
    "Vlanif",
    "LoopBack",
    "Eth-Trunk",
    "NULL"
  ];

  const PARAM_SUGGESTIONS = {
    "display mac-vlan": ["mac-address all"],
    "port link-type": ["access", "trunk", "hybrid"],
    "port trunk allow-pass vlan": ["all", "to"],
    "undo port trunk allow-pass vlan": ["all", "to"],
    "port hybrid untagged vlan": ["all", "to"],
    "port hybrid tagged vlan": ["all", "to"],
    "undo port hybrid vlan": ["all", "to"],
    version: ["1", "2"],
    rule: ["permit", "deny"],
    "stp mode": ["stp", "rstp", "mstp"],
    "stp root": ["primary", "secondary"],
    "authentication-mode": ["aaa", "password", "none"]
  };

  function isViewAllowed(entry, mode) {
    const view = normalizeView(mode);
    return entry.views.includes("*") || entry.views.includes(view);
  }

  function getCommandsForView(mode = "user", source = null) {
    const view = normalizeView(mode);
    return COMMANDS.filter((entry) => {
      if (!isViewAllowed(entry, view)) return false;
      if (source && Array.isArray(entry.sources) && !entry.sources.includes(source)) return false;
      return true;
    });
  }

  function getAutocompleteCommands(mode = "user") {
    return getCommandsForView(mode).map((entry) => entry.command);
  }

  function getAbbreviationsForView(mode = "user") {
    const available = new Set(getAutocompleteCommands(mode));
    const filtered = {};
    Object.entries(SHORT_ABBREVIATIONS).forEach(([abbr, target]) => {
      if (available.has(target) || [...available].some((command) => command.startsWith(`${target} `))) {
        filtered[abbr] = target;
      }
    });
    return filtered;
  }

  function expandInterfaceAlias(name) {
    return String(name || "")
      .replace(/^g(?=\d)/i, "GE")
      .replace(/^ge(?=\d)/i, "GE")
      .replace(/^gi(?=\d)/i, "GigabitEthernet")
      .replace(/^gig(?=\d)/i, "GigabitEthernet")
      .replace(/^e(?=\d)/i, "Ethernet")
      .replace(/^eth(?=\d)/i, "Ethernet");
  }

  function expandCliCommand(command) {
    let text = String(command || "").trim().replace(/\s+/g, " ");
    // VLAN 区间由 parseVlanList 解释。保留独立的连字符，避免拼接名称或改写描述。
    const lowerCommand = text.toLowerCase();
    if (/^sys$|^sys\s*$/.test(lowerCommand)) return "system-view";
    if (/^q$|^quit$/.test(lowerCommand)) return "quit";
    if (/^ret$|^return$/.test(lowerCommand)) return "return";
    if (/^dis\s+/.test(lowerCommand)) text = text.replace(/^dis\s+/i, "display ");
    if (/^disp\s+/.test(lowerCommand)) text = text.replace(/^disp\s+/i, "display ");
    if (/^int\s+/.test(lowerCommand)) text = text.replace(/^int\s+/i, "interface ");
    if (/^inter\s+/.test(lowerCommand)) text = text.replace(/^inter\s+/i, "interface ");
    if (/^ip add\s+/.test(text.toLowerCase())) text = text.replace(/^ip add\s+/i, "ip address ");
    if (/^trunk allow-pass vlan\s+/.test(text.toLowerCase())) text = text.replace(/^trunk allow-pass vlan\s+/i, "port trunk allow-pass vlan ");
    if (/^un sh$|^undo sh$|^undo shutdown$/.test(text.toLowerCase())) return "undo shutdown";
    if (/^sh$|^shutdown$/.test(text.toLowerCase())) return "shutdown";
    if (/^vlan b\s+/.test(text.toLowerCase())) text = text.replace(/^vlan b\s+/i, "vlan batch ");
    if (/^ver\s+/.test(text.toLowerCase())) text = text.replace(/^ver\s+/i, "version ");
    if (/^(?:un|undo)\s+sum(?:mary)?$/.test(text.toLowerCase())) return "undo summary";
    if (/^traceroute\s+/.test(text.toLowerCase())) text = text.replace(/^traceroute\s+/i, "tracert ");
    if (/^ip route static\s+/.test(text.toLowerCase())) text = text.replace(/^ip route static\s+/i, "ip route-static ");
    if (/^ip route\s+/.test(text.toLowerCase())) text = text.replace(/^ip route\s+/i, "ip route-static ");
    if (/^undo ip route static\s+/.test(text.toLowerCase())) text = text.replace(/^undo ip route static\s+/i, "undo ip route-static ");
    if (/^undo ip route\s+/.test(text.toLowerCase())) text = text.replace(/^undo ip route\s+/i, "undo ip route-static ");
    if (/^interface\s+/.test(text.toLowerCase())) {
      const name = text.slice(text.indexOf(" ") + 1).trim();
      text = `interface ${expandInterfaceAlias(name)}`;
    }
    const normalized = text.toLowerCase();
    if (/^display (?:cu|cur)(?: |$)/.test(normalized)) return text.replace(/^display (?:cu|cur)(?= |$)/i, "display current-configuration");
    if (/^display\s+ip\s+int\s+(br|brief)$/.test(normalized)) return "display ip interface brief";
    if (/^display\s+int\s+(br|brief)$/.test(normalized)) return "display interface brief";
    if (/^display int(?: |$)/.test(normalized)) return text.replace(/^display int/i, "display interface");
    if (/^display ip route(?: |$)/.test(normalized)) return text.replace(/^display ip route/i, "display ip routing-table");
    if (/^display\s+(g|ge|gi|gig|e|eth|ethernet)/.test(normalized)) {
      const name = text.replace(/^display\s+/i, "");
      return `display interface ${expandInterfaceAlias(name)}`;
    }
    return text;
  }

  // 按最长精确词头匹配注册表条目，优先返回当前视图允许的条目
  function matchCommand(expandedCommand, mode = "user") {
    const lowerCommand = String(expandedCommand || "").trim().toLowerCase();
    if (!lowerCommand) return { entry: null, illegalView: false, matchedPrefix: "", rest: "" };
    const view = normalizeView(mode);
    const candidates = [];
    for (let i = 0; i < COMMANDS.length; i += 1) {
      const entry = COMMANDS[i];
      const names = [entry.command, ...(entry.aliases || [])];
      for (let j = 0; j < names.length; j += 1) {
        const prefix = names[j].toLowerCase();
        if (lowerCommand === prefix || lowerCommand.startsWith(`${prefix} `)) {
          const rest = lowerCommand === prefix ? "" : String(expandedCommand).trim().slice(prefix.length).trim();
          candidates.push({ entry, len: prefix.length, allowed: isViewAllowed(entry, view), matchedPrefix: prefix, rest });
        }
      }
    }
    if (!candidates.length) return { entry: null, illegalView: false, matchedPrefix: "", rest: "" };
    candidates.sort((a, b) => {
      if (b.len !== a.len) return b.len - a.len;
      if (a.allowed !== b.allowed) return a.allowed ? -1 : 1;
      return 0;
    });
    const bestAllowed = candidates.find((c) => c.allowed);
    if (bestAllowed) {
      return { entry: bestAllowed.entry, illegalView: false, matchedPrefix: bestAllowed.matchedPrefix, rest: bestAllowed.rest };
    }
    return { entry: candidates[0].entry, illegalView: true, matchedPrefix: candidates[0].matchedPrefix, rest: candidates[0].rest };
  }

  // D06 注册表级基础参数个数校验：拒绝无参命令携带多余参数（如 shutdown nonsense）
  function validateEntryArgs(entry, rest) {
    if (!entry) return null;
    const args = Array.isArray(entry.args) ? entry.args : [];
    const trimmed = String(rest || "").trim();
    if (args.length === 0 && !entry.allowExtraArgs && trimmed.length > 0) {
      return `Error: unexpected extra argument '${trimmed}' for '${entry.command}'.`;
    }
    const requiredCount = args.filter((a) => !a.optional).length;
    if (requiredCount > 0 && trimmed.length === 0) {
      return `Error: incomplete command. Usage: ${entry.syntax}`;
    }
    return null;
  }

  // M3.6 从同一注册表自动生成 Help 输出，包含当前视图与通用核心命令（含占位符说明）
  function formatHelpLines(source = "popup", mode = "user") {
    const view = normalizeView(mode);
    const viewEntries = getCommandsForView(view, source);
    const uniqueSyntaxes = [...new Set(viewEntries.map((entry) => entry.syntax))];
    const scopeLine = "Simulation scope: [已验证业务转发] VLAN/Static/OSPF/RIP/ACL/ICMP/DHCP/DNS/HTTP/FTP | [简化模拟] WLAN(二层桥接)/Serial | [仅配置或展示] NAT数据面/STP选举/VRRP/AAA/BGP/ISIS/IPSec";
    return [uniqueSyntaxes.join(" | "), scopeLine];
  }

  ns.CLI = ns.CLI || {};
  ns.CLI.Registry = {
    ALL_VIEWS,
    CONFIG_VIEWS,
    COMMANDS,
    SHORT_ABBREVIATIONS,
    INTERFACE_TYPES,
    PARAM_SUGGESTIONS,
    normalizeView,
    isViewAllowed,
    getCommandsForView,
    getAutocompleteCommands,
    getAbbreviationsForView,
    expandInterfaceAlias,
    expandCliCommand,
    matchCommand,
    validateEntryArgs,
    formatHelpLines,
    viewAllowed: isViewAllowed
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
