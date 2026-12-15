# eNSP Web Lab｜修复验证报告

**2026-12-14 · v1.1.1 工作区 · 修复后复测**

本次按 [修复前复测报告](./network-audit.md) 的验收清单修复了可复现缺陷，并将原先 6 项“只观察”也升级为明确断言。原有用户改动保留；未修改或部署线上站点，未新增运行依赖。

## 1. 验证结果

| 验证 | 结果 |
|---|---|
| 原有回归 `node tests/regression.test.mjs` | **28/28 通过** |
| 原有综合场景 `node tests/scenarios.test.mjs` | **12/12 通过** |
| 修复专项 `node tests/fixes.test.mjs` | **17/17 通过** |
| 本地版诊断 `node reports/network-audit.mjs --strict` | **45 PASS，0 DIFF，0 OBS，0 ERROR** |
| 发布副本诊断 `node reports/network-audit.mjs --strict --cloud` | **45 PASS，0 DIFF，0 OBS，0 ERROR**；与本地版逐项一致 |
| `cf_ver` 的 `npm test` | 已接入以上两套回归、修复专项和严格诊断 |
| 无头 Chrome 158 页面抽检 | 关键模板与交互通过，**未捕获页面 JS 异常** |

浏览器抽检使用独立临时用户数据目录，不读取用户浏览器配置。实际通过 DOM 按钮、弹窗与表单检查了：园区网 Ping、静态路由 Ping、ACL 模板拒绝、OSPF 模板 `tracert` 与接口 `ospf cost`、单臂路由 Ping、`display port vlan`、配置导出无连续空行、Trunk 撤销 `all` 中的 VLAN 20、子接口 ACL 命中并计数、只读查询不新增接口、WLAN 终端到服务器 Ping 与 `WLAN0` 的 `ipconfig`、数据中心服务器互通、`display dhcp` / `display nat` / 静态路由 `preference` 显示，以及双击 PC 弹窗点击「DHCP 自动获取」按钮完成取址。

## 2. 修复内容对应关系

| 原编号 | 修复 |
|---|---|
| A01、A02 | ACL 改用报文实际经过的三层收发接口，覆盖 Vlanif 与单臂子接口；同时保留物理口顺序并避免重复计数；回程与 Tracert 中途判断复用同一套段信息。 |
| V01、V02、V06 | `all` 改为可求差集的区间表示，支持撤销单 VLAN/区间、文本往返和增量操作；中途三层交换机只有在本次报文确实选择它作为网关/下一跳时才切段，管理 Vlanif 不再切断透传。 |
| V03–V05 | Trunk/Hybrid 批量参数和 Access 默认 VLAN 先校验后写入；`4095` 等越界值整体拒绝；显式撤销 `all` 后不再自动复活 VLAN 1。 |
| R01–R06 | 静态路由掩码统一规范化、添加幂等、支持 `preference 1–255` 及文本往返；非法路由不再写入；失效下一跳静态路由不再压住健康备路；同前缀黑洞静态的既有优先行为保留。RIP 在有物理链路且全部不可用时撤回宣告，无接线教学 LAN 保持兼容。源地址选择、直连路由规范网络号和接口关闭后的直连撤销均已修正。 |
| S02–S04 | DNS 按指定目的地址查询并记录 ACL 命中；DNS/HTTP/FTP 与 Ping/Tracert 共用 100% 丢包判断；PC 报文中实际探测数与内部探测数一致，回程丢包也能反映在失败原因里；FTP 显式端口由控制/数据连接分别校验。 |
| C01–C06 | 两套 CLI 的只读查询不再创建接口；逻辑接口创建统一走受控入口；STP、PPP、VRRP、Eth-Trunk、端口安全等文本字段可恢复；大小写无关读取但不破坏名称/密码原文；接口地址、静态路由参数由两套 CLI 和导入共同校验；组播/回环地址不再作为跨主机业务地址。 |
| K01、K02、K03 | 数据中心与 WLAN 模板补齐可验证地址和 AP 接入；底部与弹窗都能创建受支持逻辑口；MAC/ARP 按实际 VLAN、端口和下一跳学习，300 秒老化，运行态表不写入配置和存档。 |
| K04、K05 | OSPF 邻居与路由按实际宣告网段、区域、代价和双向可达性计算；静态路由支持 `preference` 1–255（默认 60）。NAT 地址池与绑定可正确配置、校验、显示和文本往返，不再生成固定示例池。DHCP 回显显示实际地址池，并增加基于同一二层段和地址池的自动取址、`ipconfig /renew` 与 `release`。 |
| T07 | AP、AC、Cloud 与 Hub 在本模型中只透传原二层帧；链路断开或 Console 线仍会阻断，不把它们当路由器。 |

对应诊断断言见 [network-audit.mjs](./network-audit.mjs)，专项反例见 [fixes.test.mjs](../tests/fixes.test.mjs)。

## 3. 兼容性边界

本次修复仍限定在教学模拟器范围内：

- OSPF 是区域、wildcard、代价和双向邻接的教学近似，不实现真实 LSA 泛洪、认证、选举或多进程隔离。
- STP 仍只建模模式、优先级、根桥和边缘口等配置，不模拟 BPDU 选举；AP/AC/Cloud 不模拟射频、漫游、CAPWAP 或隧道。
- DHCP 自动取址按接入二层段选择已启用的全局地址池，跳过网关和已用地址；不实现完整 DHCP 报文、租期状态机或 DHCP Relay。
- NAT 支持 `nat address-group`、`nat outbound` 的配置、校验、导入导出与显示，**不模拟连接跟踪、真实报文转换或 NAT 会话数据面**。
- MAC/ARP 表属于运行态学习结果，会老化，不写入拓扑/配置存档；不是完整 ARP 代理或交换机硬件学习表。
- 静态路由仍要求下一跳位于本机活动三层地址的同网段；物理链路失效时会剔除该静态候选，但仍有物理可达路径的黑洞静态优先行为保持不变。
- 未验证线上 Cloudflare 部署、真实设备、抓包、VPN、邮件、802.1X 或攻击演示。

## 4. 后续待办：已知问题与待优化项（暂不修复）

### 4.1 拓扑导出评估与已知问题

2026-12-14 对 7 套内置模板及 `Serial /31` 拓扑做了实测导出与往返导入评估，结论与待修项记录如下（本次未修改导出实现）：

- **原生 JSON 导出（`exportProject` → `ensp-web-lab.json`）**：全部模板往返无损，优先用于本工具内备份与迁移。
- **配置文本（`downloadConfig` / `vrpcfg.cfg`）**：本工具内往返整洁无空行；但路由器接口默认仍导出 `port link-type access` / `port default vlan 1` 及 `# Static enabled` 等教学注释，在真实 VRP 设备上加载时二层语句会报错。
- **eNSP 工程文件夹导出（`exportEnsPFolder` → `.topo` + `PC.xml` + `vrpcfg.zip`）**：`campus`、`lab-ospf`、`lab-trunk-stick`、`lab-static` 往返连通；以下问题留待后续修复：
  1. **端口索引撞号与非 GE 还原错误**（`enspPortIndex` / `enspPortName`，`app.js:7808-7815`、`8712-8721`）：只截取末尾数字导致防火墙 `GE0/0/0` 与 `GE1/0/0`、AP `GE0/0/0` 与 `WLAN-Radio0` 均映射为 `0`，重导撞口丢链（`datacenter` 9→8 条链且错位断网、`wlan` 8→6 条链断网）；`Serial0/0/0` 重导被误还原为 `GE0/0/0`（串口 `/31` 往返失败）。
  2. **线缆类型压扁**（`normalizeCableName`，`app.js:7719-7724`）：`Wireless` 与 `Console` 在 `.topo` 中被导出为 `Copper`，导回后 `Console` 会误变为业务链路。
  3. **Server 服务、多网卡与设备子型号丢失**（`exportEnsPFolder` / `buildPcXml` / `applyImportedTopology`，`app.js:7588-7592`、`7802-7806`、`8339`）：`server` 仅导出单口 `PC.xml`，丢弃 HTTP/FTP/DNS 服务配置（`lab-acl`、`datacenter`、`wlan` 的 Server HTTP 均丢失）；双网卡终端只导出首网卡；`applyImportedTopology` 建设备未向 `addDevice` 传入 `model`（如 `STA` 丢失 `WLAN0`）。
  4. **`.topo` XML 细节与真 eNSP 兼容差异**（`buildEnsPTopoXml` / `ensPDeviceSlots`，`app.js:7628-7706`）：XML 头声明 `encoding="UNICODE"` 但实际按 UTF-8 写入；逻辑子接口（如 `GE0/0/0.10`）被计入物理 `GE` 口数量；`Serial` 的 `sztype` 仍写为 `"Ethernet"`；链路 `down`、时延、丢包率等本模拟器参数在 `.topo` 中无对应字段。

### 4.2 画布连线与链路标签排版

2026-12-15 在 `datacenter`（Leaf-Spine）等交叉拓扑中确认以下纯渲染层问题，暂不改动：

1. **连线未吸附到端口圆点**（`renderLinks`，`app.js:421-424`、`470-479`；`.port-dot`，`styles.css:751-774`）：连线按两设备中心 `(x + 48, y + 37)` 直连，斜线会从卡片四角斜穿、紧贴甚至压过右上角 `.status-dot` 电源灯，而四边装饰性 `.port-dot` 空置；选中态的 `.link-endpoint` 高亮圆点也埋在设备卡片正中不可见。
2. **链路文字向右偏并被右侧设备卡片遮挡**（`app.js:457-461`；`.link-label`，`styles.css:639-646`）：SVG `<text>` 未设 `text-anchor: middle`（默认左对齐），且 `x = (x1 + x2) / 2 + 8` 继续右移，导致约 85px 宽的 `Auto 1000M 1ms` 从中点偏右伸进右侧设备卡片下方被裁切。
3. **交叉链路标签重合叠死**：对称交叉线（如 `Leaf1 ↔ Spine2` 与 `Leaf2 ↔ Spine1`）几何中点一致，两条线标签画在完全相同坐标上相互遮盖。
4. **可选优化梯度（待后续择一实施）**：
   - **轻改**：端点吸附至对应方向 `.port-dot`（或同边多线分束微偏移）；`.link-label` 改为 `text-anchor: middle` 并取消 `+8` 偏右；重合中点沿线错开 `±25%`。
   - **中改**：默认精简重复的 `Auto 1000M 1ms`（悬停/选中或异常时展示），改为在两端近设备处标注端口名（如 `G0/0/1`）与接口状态点，更接近真实 eNSP。
   - **深改**：为平行多链路和 Leaf-Spine 交叉网引入贝塞尔曲线或正交折线与按连线数动态分布的端口锚点。

## 5. 复跑方法

```powershell
# 正式工作区
node tests/regression.test.mjs
node tests/scenarios.test.mjs
node tests/fixes.test.mjs
node reports/network-audit.mjs --strict
node reports/network-audit.mjs --strict --cloud

# 从 cf_ver 运行统一入口（静态资源已同步）
cd cf_ver
npm test
```

诊断仍支持只跑指定编号，例如 `node reports/network-audit.mjs A01 V01 R06`；`--strict` 在出现 DIFF 时返回 1，执行异常或编号非法返回 2。修复前基线保存在 [network-audit.md](./network-audit.md)，不要用基线中的旧数字代替当前验证结果。
