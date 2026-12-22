<div align="center">

<img src="docs/banner.png" alt="eNSP Web Lab" width="500" />

# eNSP Web Lab

<p>
  <a href="docs/RELEASE-v1.2.0-RC1.md"><img src="https://img.shields.io/badge/Version-v1.2.0%20RC1-0ea5e9?style=flat-square" alt="Version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm--NC--1.0.0-f97316?style=flat-square" alt="License" /></a>
  <a href="https://github.com/KingRaindrop/ENSP-WEB-LAB/stargazers"><img src="https://img.shields.io/github/stars/KingRaindrop/ENSP-WEB-LAB?style=flat-square&logo=github&label=Stars&color=2563eb" alt="GitHub Stars" /></a>
  <a href="https://github.com/KingRaindrop/ENSP-WEB-LAB/network/members"><img src="https://img.shields.io/github/forks/KingRaindrop/ENSP-WEB-LAB?style=flat-square&logo=github&label=Forks&color=6366f1" alt="GitHub Forks" /></a>
  <a href="https://github.com/KingRaindrop/ENSP-WEB-LAB/commits/main"><img src="https://img.shields.io/github/last-commit/KingRaindrop/ENSP-WEB-LAB?style=flat-square&logo=git&logoColor=white&label=Updated&color=8b5cf6" alt="Last Commit" /></a>
</p>

<p>
  <a href="https://ensp.closeai.wtf/"><img src="https://img.shields.io/badge/Demo-ensp.closeai.wtf-16a34a?style=flat-square&logo=googlechrome&logoColor=white" alt="Online Demo" /></a>
</p>

</div>

**纯前端的 eNSP 风格网络实验平台**。不装 VirtualBox、不跑 QEMU，打开浏览器就能拖设备搭拓扑、敲 VRP 命令、做 VLAN / Hybrid / MAC-VLAN / RIP / OSPF / ACL 路由交换实验，跑 Ping / Tracert / HTTP / FTP / DNS 验证，还能导入导出 JSON 与 eNSP 工程。

本项目为无法运行桌面 eNSP 的环境提供教学模拟。支持 eNSP 风格的工程交换；官方软件、设备镜像和特殊配置的兼容性需分别验证。保留实验请优先下载原生 JSON。

当前源码 **[v1.2.0 RC1](docs/RELEASE-v1.2.0-RC1.md)**（2026-12-22）。已冻结 r22 功能。可[在线试用](https://ensp.closeai.wtf/)或下载此版本后双击 `index.html`。重要实验请保留原生 JSON 备份。验收文档保留发布前的测试记录。

---

## 🌐 演示地址

| 入口 | 地址 | 说明 |
|---|---|---|
| 在线体验 | https://ensp.closeai.wtf/ | 在线演示版（使用浏览器本地保存，已移除云端项目 `☁` 按钮） |
| 本地打开 | `index.html` | 下载仓库后双击即可，无需任何依赖 |

---

## 🚀 部署

### 一键部署到 Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/KingRaindrop/ENSP-WEB-LAB)

点击按钮后：克隆仓库到你的 GitHub → 自动创建 KV 命名空间 → 部署到你的 Cloudflare 账号，全程无需本地环境。

> **关于「云端项目（☁ 按钮）」的自部署说明**：
> 「云端项目」是基于 Cloudflare KV 的**带密码在线拓扑存档云盘**（把 `serialize()` 拓扑快照存入 KV，便于跨电脑或师生共享，与浏览器本地 `localStorage` 独立）。为避免公开访客误点需要管理员令牌的入口，**公开 CF 演示版默认已移除右下角 `☁` 面板**。
> 自部署版若要开启云端项目同步，只需两步：
> 1. 在 `cf_ver/public/index.html` 的 `<script src="./app.js"></script>` 后加入 `<script src="./cf-sync.js"></script>` 并重新部署；
> 2. 在 Cloudflare Dashboard（**Workers & Pages → 你的 Worker → Settings → Variables and Secrets**）添加 Secret `ADMIN_TOKEN`（或执行 `npx wrangler secret put ADMIN_TOKEN`）。未配置 `ADMIN_TOKEN` 时 `/api/*` 返回 503（fail-closed），不影响画图与本地保存。

### 其它部署方式

| 方式 | 适用场景 | 文档 |
|---|---|---|
| **纯静态托管** | 教学演示、内网部署、GitHub Pages / 任意 CDN | 按[静态文件清单](docs/DEPLOY.md#12-静态托管平台)拷贝入口、脚本、样式及完整 `src/`，无后端 |
| **Cloudflare Worker（自部署可选云端项目）** | 线上托管；自部署可按需启用 KV 云端项目同步 | `cf_ver/`，静态资源 + 可选 `cf-sync.js` / KV 存储 + `ADMIN_TOKEN` 鉴权 |

**本地先跑起来（30 秒）：**

```bash
git clone https://github.com/KingRaindrop/ENSP-WEB-LAB.git
cd ENSP-WEB-LAB
python -m http.server 8000     # 或直接双击 index.html
```

打开 `http://localhost:8000` 即可。

👉 **完整部署文档（KV 创建、令牌配置、自定义域名、验证与回滚）：[docs/DEPLOY.md](docs/DEPLOY.md)**

---

## 🆕 本次更新 · v1.2.0 RC1

- **保护实验**：切换前区分自动保存、历史项目和配置草稿；保存未完成时不切走。损坏的存档或历史列表保留原文，支持取回。过期确认不会误删新项目的设备。
- **修正实验结果**：底部与弹窗共用 VRP 执行器，修正 STP、ACL、VTY 等错误参数写入；阻断无线口误接铜缆的业务，支持带末尾点的 DNS 域名。复制和右键克隆都重新分配 MAC。
- **分层与兼容**：工作区、设备、拓扑、模板、仿真引擎、存储和界面分离。保留原生 v2 工程、原存储键、直接双击和 CF 静态入口；无需安装运行依赖。
- **验证**：在仓库根目录执行 `npm --prefix cf_ver test`。旧版互读与 Chrome/Edge 浏览器操作需单独执行，详见 [RC1 验收和回退说明](docs/RELEASE-v1.2.0-RC1.md)。

## 上一版本 · v1.1.2

- **协议与转发增强**：新增 Hybrid 端口（`port hybrid pvid / untagged / tagged vlan`）、`mac-vlan`、RIP 配置视图（`[R1-rip-1]`、`version 1|2`、`undo summary`、主类 `network`、`silent-interface` 与 15 跳距离矢量学习）、`tracert` 逐跳追踪；二层寻路升级为带 `(nodeId, VLAN, tagged)` 状态的帧转发 BFS，同交换机不同 Access VLAN 严格隔离。
- **核心实验修复**：修复 Vlanif/单臂子接口 ACL 不生效、Trunk/Hybrid `all` 撤销单 VLAN 无效、管理 VLANIF 切断二层透传、静态主路失效不切 RIP 备路、RIP/OSPF 末端物理断链不撤回、静态路由 `preference 1–255`、OSPF 区域/通配符/代价与邻接判定、双网卡 DNS 与 100% 丢包服务/Tracert 一致性、双 CLI 只读查询污染接口表及配置重读丢字段。
- **模板与配套补齐**：数据中心与 WLAN 模板补齐可验证地址和 AP 接入；MAC/ARP 改为运行态学习（300 秒老化）；DHCP 支持基于地址池的自动取址（`ipconfig /renew` 与界面按钮）；NAT 支持多 `address-group` 与 `nat outbound` 配置、校验和导出。
- **离线回归与诊断**：新增综合场景、修复专项与 45 项严格诊断（Node.js 22+，无需安装运行依赖）：根目录可运行 `node tests/regression.test.mjs`、`node tests/scenarios.test.mjs`、`node tests/fixes.test.mjs`、`node reports/network-audit.mjs --strict`，或在 `cf_ver/` 下执行 `npm test` 一键全跑。

👉 [v1.1.2 变更及验证说明](docs/RELEASE-v1.1.2.md) ｜ [修复验证报告](reports/network-fix-report.md) ｜ [完整更新日志](docs/CHANGELOG.md)

## 上一版本 · v1.1.1

- 导出 eNSP 工程只写入空的目标工程目录，遇到已有内容会停止，不清空目录。可换一个空目录或修改项目名称再试。
- 每次加载模板都会创建独立项目；再次保存已打开的历史项目仍会更新原项目。切换模板前请先保存或下载当前实验。
- 修正单臂路由、VLAN 隔离、网关与下一跳判定，以及 ACL 端口/ICMP 类型、DHCP 地址池和 OSPF 配置往返；顶栏移除公网 IP 检测并收紧 CSP；引入首套离线回归测试。

👉 [v1.1.1 变更及验证说明](docs/RELEASE-v1.1.1.md)

## 上一版本 · v1.1.0

> 主题：**安全加固 + 云端版落地**。44 项修复与增强，其中 3 个高危逻辑缺陷。

### 🔒 安全

- 修复多处 HTML 注入（XSS）：链路属性面板、右键菜单、端口行、Toast、对话框等统一转义输出
- 导入的工程 / 存档 / 云端项目统一净化：ID 白名单、数值强转、结构校验
- 页面补齐 CSP；Worker 统一下发 `nosniff`、`X-Frame-Options`、`Referrer-Policy` 等安全响应头
- 云端令牌错误不再无限弹窗，前端项目 ID 与后端校验规则对齐

### 🐛 关键修复

- **trunk 口未配置 `allow-pass` 时被当作放行所有 VLAN**（跨 VLAN 串通）→ 按华为默认只放行 VLAN 1
- **配置导入丢失 OSPF 进程与 DHCP 地址池**，且删除配置行后旧值残留 → 补全解析 + 全量重置
- ACL `range` / `gt` / `lt` 端口、`icmp-type 8` 数字写法、`undo rule` 误清空、`undo vlan batch` 只删末尾
- 旧存档加载崩溃、设备编号撞号、接口名生成非法、localStorage 配额溢出

### ✨ 新增与优化

- **Cloudflare Worker 云端版**：KV 云端项目存取 + 右下角 `☁` 同步面板（纯增量，不影响本地存档）
- 增强包正式接入：Toast / 确认对话框 / Loading / `?` 快捷键面板 / VRP 命令自动补全
- 自动保存内容无变化时跳过写入；公网 IP 检测改为点击触发，默认不联网

👉 **[完整更新日志](docs/CHANGELOG.md)** ｜ **[v1.1.0 发行说明](docs/RELEASE-v1.1.0.md)**

---

## ✨ 功能概览

| 模块 | 能力 |
|---|---|
| **拓扑编辑** | 路由器 / 交换机 / 三层交换机 / 防火墙 / AC / AP / PC / Client / Server / Cloud / Hub；拖拽、框选、多选、批量启动暂停、文本标注、画布缩放平移 |
| **终端模拟** | PC / Client / Server 配置窗口与命令行（含 `ipconfig /renew`、`/release`、`tracert`、`arp -a`）；网络设备 VRP Console（用户 / 系统 / 接口 / VLAN / RIP / OSPF / ACL / DHCP / NAT / AAA 等视图） |
| **协议仿真** | 静态路由（含 `preference` 与失效切换）、RIPv1/v2 距离矢量、OSPF（区域 / wildcard / cost / 邻接）、ISIS/BGP 基础可达性、Access/Trunk/Hybrid VLAN、MAC-VLAN、单臂路由、物理/逻辑接口 ACL、运行态 MAC/ARP、DHCP 自动取址、NAT/STP/WLAN 配置 |
| **业务验证** | Ping（含双向 ACL 与丢包）、Tracert（跳过纯二层，逐跳显示三层入接口 IP）、HTTP、FTP（控制 + 数据通道）、DNS（支持多网卡指定地址），报文面板可回放路径 |
| **导入导出** | JSON 项目、eNSP 工程文件夹 / ZIP（`.topo` + `PC.xml` + `vrpcfg`）、CSV、文本边列表、Mermaid / Graphviz 风格拓扑、VRP 操作记录文本 |
| **持久化** | 自动保存、命名项目、历史项目、窗口与面板状态；可选云端同步 |
| **命令辅助** | VRP 命令自动补全（Tab / 方向键 / 缩写展开）、`?` 快捷键帮助面板 |

👉 **详细用法（CLI 命令集、ACL、Server 服务、快捷键、仿真逻辑）：[docs/USAGE.md](docs/USAGE.md)**

---

## 📚 文档导航

| 文档 | 内容 |
|---|---|
| [docs/DEPLOY.md](docs/DEPLOY.md) | 部署指南：静态托管、Cloudflare Worker、KV、令牌、验证与回滚 |
| [docs/USAGE.md](docs/USAGE.md) | 使用手册：拓扑、导入导出、终端命令、ACL、快捷键、仿真逻辑 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 更新日志（含已知遗留） |
| [docs/NAMING.md](docs/NAMING.md) | 变量和接口命名、读写语义、历史别名与自动检查 |
| [docs/RELEASE-v1.2.0.md](docs/RELEASE-v1.2.0.md) | 工作区架构、八类缺陷、离线回归与升级边界 |
| [docs/RELEASE-v1.1.2.md](docs/RELEASE-v1.1.2.md) | 历史基线（v1.1.2）变更、验证与升级说明 |
| [docs/RELEASE-v1.1.1.md](docs/RELEASE-v1.1.1.md) | 上一版本（v1.1.1）变更与升级说明 |
| [reports/network-fix-report.md](reports/network-fix-report.md) | v1.1.2 修复验证报告、兼容性边界与后续待办 |
| [reports/network-audit.md](reports/network-audit.md) | 修复前网络实验复测基线报告（留存对照） |
| [docs/BUG.md](docs/BUG.md) | 逻辑审查报告（含修复状态表） |
| [docs/README.md](docs/README.md) | 文档索引与维护约定 |
| [cf_ver/README.md](cf_ver/README.md) | 云端版 API 与部署细节 |

---

## 🔒 安全

- 页面启用 `Content-Security-Policy`，脚本仅同源加载；Worker 版额外下发 `nosniff`、`Referrer-Policy`、`X-Frame-Options`、`Permissions-Policy`
- 导入数据全部校验并转义，非法 ID / 结构直接拒绝
- 顶栏显示 [GitHub 仓库地址](https://github.com/KingRaindrop/ENSP-WEB-LAB)，点击后在新标签页打开，不再调用公网 IP 检测服务
- 云端 `/api/*` 需要 `ADMIN_TOKEN`，未配置时返回 503（fail-closed）；令牌仅通过请求头传递
- **仓库不包含任何令牌或部署配置**：`cf_ver/wrangler.toml`、`.dev.vars`、`.wrangler/` 均已加入 `.gitignore`

---

## ⚠️ 已知限制

- 教学 / 原型用途的**前端模拟器**，不含真实 Huawei VRP 镜像，不启动虚拟网络设备
- 路由、ACL、DNS、HTTP、FTP、Ping 均为前端逻辑模拟，不等同真实数据平面
- OSPF、STP、DHCP、NAT 与无线（AP/AC/Cloud 透传）均属教学近似实现：不模拟真实 LSA 泛洪、BPDU 选举、射频/CAPWAP 协商、DHCP Relay 或 NAT 连接跟踪数据面
- eNSP 工程解析以常见 `.topo`、`PC.xml`、`vrpcfg.cfg` 为主，特殊字段可能需继续适配；**复杂拓扑或含 Server 服务/串口/无线的实验备份建议优先使用 JSON 导出**（已知导出待修项见 [修复验证报告](reports/network-fix-report.md)）
- 本地文件夹选择受浏览器安全限制，无法长期持有真实绝对路径授权
- 数据存于浏览器 `localStorage`，清理站点数据会丢失；重要实验请用「下载」导出 JSON

---

## 📁 文件结构

```text
.
├── index.html                    页面结构（含 CSP）
├── styles.css / styles-improvements.css
├── app.js                        启动、界面绑定、旧入口兼容与依赖组装
├── src/                          两种入口共用的 28 个模块，离线运行须保留完整目录
│   ├── core/ · application/       基础工具、状态和工作区
│   ├── project/                   存档、历史、快照与恢复
│   ├── topology/ · interaction/   设备、链路和画布操作
│   ├── cli/ · config/             命令注册、执行与配置
│   ├── engine/ · services/        网络仿真、诊断与服务
│   └── io/ · ui/                  工程导入导出与界面
├── app-improvements.js           增强包：Toast / 对话框 / Loading / 快捷键面板
├── command-autocomplete.js       VRP 命令自动补全
├── sample-topology.txt           文本拓扑导入示例
├── examples/                     五份实验 JSON，含多区域选路、故障切换和 DHCP
├── tests/                        Node.js 回归、版本对照、浏览器验收与打包
├── reports/                      网络复测基线、严格诊断脚本与修复验证报告
├── wrangler.jsonc                一键部署（Deploy to Cloudflare）用的配置
├── .dev.vars.example             密钥模板（真实 .dev.vars 不入库）
├── LICENSE                       PolyForm Noncommercial License 1.0.0 许可证全文
├── NOTICE                        版权声明、Required Notice 与 TDM / 反 Anthropic 抓取权利保留
├── docs/                         文档（索引：docs/README.md）
│   ├── DEPLOY.md · USAGE.md      部署指南 · 使用手册
│   ├── CHANGELOG.md · RELEASE-v1.2.0-RC1.md · BUG-REGISTRY.md
│   ├── enhancements/             增强包实现与集成文档
│   └── archive/                  v1.0.0 过程性报告归档
└── cf_ver/                       Cloudflare Worker 云端版（可选）
    ├── src/worker.js             /api/projects 走 KV，其余走静态资源
    ├── public/                   Worker 静态资源，保留独立 index.html 和 cf-sync.js
    ├── scripts/sync-public.mjs   从根目录同步 34 份共享资源
    ├── scripts/check-names.mjs   命名与依赖检查
    ├── package.json              校验、预览与部署命令
    └── wrangler.toml.example     本地部署配置模板（真实 wrangler.toml 不入库）
```

---

## 🤝 反馈

发现 bug 或有功能建议，欢迎提 [Issue](https://github.com/KingRaindrop/ENSP-WEB-LAB/issues)。

---

## 📄 许可证

本项目采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**（SPDX：`PolyForm-Noncommercial-1.0.0`）发布。

- **允许非商业用途**：个人学习、研究测试、业余项目，以及学校/教育机构、公益组织、公共科研与政府机构等任意非商业场景均可免费使用。
- **允许二改与再分发**：可自由复制、修改、二次开发并分发衍生版本（仍限非商业用途）。
- **保留声明**：再分发原版或二改版本时，须随附 [LICENSE](LICENSE)（或官方条款链接 `https://polyformproject.org/licenses/noncommercial/1.0.0`）及 [NOTICE](NOTICE) 中的全部 `Required Notice:` 声明。
- **商业用途需另行授权**：未经版权持有人书面许可，不得用于任何商业用途；如有商业使用需求，请通过仓库 [Issue](https://github.com/KingRaindrop/ENSP-WEB-LAB/issues) 联系作者。
- **AI 抓取 / TDM 权利保留（不授权 Anthropic）**：版权持有人明确保留本仓库全部文本与数据挖掘（TDM）权利（含欧盟 DSM 指令 `EU Directive 2019/790` 第 4(3) 条 opt-out），明确不向 **Anthropic, PBC** 及其关联方、爬虫（如 `ClaudeBot`、`Claude-Web`、`Claude-User`、`Claude-SearchBot`、`anthropic-ai`）、训练/评测管线与内部研究模型授予抓取、训练、评测或使用的任何权限；完整中英文声明见 [NOTICE](NOTICE)。
- **免责声明**：本软件按“现状（AS IS）”提供，不附带任何明示或暗示的担保。
