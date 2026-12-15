# eNSP Web Lab v1.1.2 · 2026-12-15

本版重点增强二三层协议仿真与 CLI 一致性，集中修复复测阶段发现的全部可复现缺陷与边界问题，并补齐离线综合场景与严格诊断回归。详细改动见 [更新日志](./CHANGELOG.md) 与 [修复验证报告](../reports/network-fix-report.md)。

## 主要变化

- **协议与转发增强**：
  - 支持 Hybrid 端口（`port hybrid pvid / untagged / tagged vlan` 及 `undo`）与 `mac-vlan`（VLAN 视图 MAC 绑定 + 接口 `mac-vlan enable` + `display mac-vlan`）。
  - 支持 RIP 配置视图（`[R1-rip-1]`、`version 1|2`、`undo summary`、主类 `network`、`silent-interface`、`display rip [route]`），按距离矢量（15 跳上限、水平分割、ECMP）真实学习路由。
  - 支持 PC / Client / Server 与两套 VRP 视图的 `tracert` 逐跳追踪（跳过纯二层交换机与 Hub）。
  - 二层寻路升级为带 `(nodeId, VLAN, tagged)` 状态的帧转发 BFS，同交换机不同 Access VLAN 严格隔离。
- **核心缺陷修复**：
  - **ACL 与 VLAN**：Vlanif / 单臂子接口入出向 ACL 按实际收发接口生效并保留计数；Trunk/Hybrid `all` 改为可求差集的区间表示，支持撤销单个 VLAN；管理 VLANIF 不再切断二层透传；非法 VLAN 整体拒绝，显式撤销 `all` 后不再自动复活 VLAN 1。
  - **路由与故障切换**：静态路由支持 `preference 1–255`、掩码规范化撤销与重复幂等；物理/经交换机失效的主静态路由不再压住健康 RIP 备路（保留同前缀黑洞静态优先级）；RIP/OSPF 末端物理断链自动撤回宣告；OSPF 邻居与路由改按宣告网段、区域与接口 `ospf cost` 计算；直连路由规范显示网络号。
  - **服务、丢包与 CLI**：双网卡 DNS 按指定目的地址解析并正确计入 ACL 命中；100% 丢包对 Ping / Tracert / DNS / HTTP / FTP 行为一致；两套 CLI 只读查询（`dis int br`、`display interface`、`display port vlan`）不再污染接口表，逻辑口创建与输入校验统一，文本配置重读恢复 PPP / VRRP / Eth-Trunk / 端口安全 / STP 边缘口并消除导出多余空行。
  - **模板与配套**：数据中心与 WLAN 模板默认具备可验证地址和 AP 接入；MAC/ARP 表按实际通信动态学习并 300 秒老化；DHCP 支持基于地址池的自动取址（PC/Client 弹窗按钮与 `ipconfig /renew`、`/release`）；NAT 支持多 `address-group` 与 `nat outbound` 配置、校验及导出。

## 升级说明

- 静态版替换根目录前端脚本；Cloudflare Worker 版已同步至 `cf_ver/public/`，在 `cf_ver/` 目录执行 `npm run deploy` 即可更新，无需重建 KV 或修改 `ADMIN_TOKEN`。
- 页面仍优先恢复上次自动保存的拓扑；如需体验更新后的「数据中心」「WLAN」等内置模板，请先保存现有实验后再点击加载模板。
- 本版仍为教学模拟器，OSPF、STP、DHCP、NAT、AP/AC/Cloud 透传边界以及待修的 eNSP 导出事项均记录于 [修复验证报告](../reports/network-fix-report.md)。

## 离线测试

在仓库根目录使用 Node.js 22+（不依赖外部网络、浏览器或 Cloudflare 账号）：

```sh
node tests/regression.test.mjs          # 28 项基础回归
node tests/scenarios.test.mjs           # 12 项联合拓扑与乱序场景
node tests/fixes.test.mjs               # 17 项缺陷修复与反例回归
node reports/network-audit.mjs --strict         # 45 项本地版严格诊断
node reports/network-audit.mjs --strict --cloud # 45 项发布副本严格诊断
```

或在 `cf_ver/` 目录直接执行 `npm test` 一键运行前四项（修改根目录共享资源后先运行 `node cf_ver/scripts/sync-public.mjs`）。

## 浏览器复核建议

1. 加载单臂路由模板，在 `AR_Stick` 的 `GE0/0/0.10` 绑定入向 `deny icmp` ACL，确认 Ping 失败且 `display acl` 命中计数递增；在 `S5700` Trunk 上对 `all` 撤销 VLAN 20，确认隔离生效。
2. 在交换机执行 `display port vlan`、`dis int br` 与 `display interface GE0/0/42`，确认不报错/不凭空新增接口；在路由器接口下执行 `ospf cost 15`，确认停留在接口视图且配置导出无多余空行。
3. 在路由器配置 `dhcp enable`、`ip pool` 与接口 `dhcp select global`，双击同网段 PC 窗口点击「DHCP 自动获取」（或在终端执行 `ipconfig /renew`），核对地址、网关与 `display dhcp` 回显。
4. 加载「WLAN」「数据中心」模板并启动设备，确认 `Wireless_Client` 经 `AP_Office` 可 Ping 通 `WLAN_Server`，`AppSrv` 与 `DbSrv`/`DC_Border` 可直接验证。
