# eNSP Web Lab v1.2.0 · 本地验收记录

> 当前候选版为 [v1.2.0 RC1](./RELEASE-v1.2.0-RC1.md)。以下为冻结前截至 r22 的历史记录，浏览器、互通与回退的最新状态见候选版验收表。

2026-12-22 · Windows · 基线 `b2332a0`（v1.1.2）→ 当前工作区。**尚未创建发行标签，也未部署到正式站。**

本次本地离线包为 **r22**。[第 146–155 轮](./AUDIT-v1.2.0-r22.md)新增 89 项自动测试。用同一批 86 项业务测试检查冻结 r21 和当前两套页面，冻结包 58 项通过、28 项失败，修复后 86/86 通过。另有 3 项台账与证据校验。[永久台账](./BUG-REGISTRY.md)新增 3 个历史根因。[参数报告](./COMMAND-COVERAGE-r22.md)保留上一轮 417 条样例，四个入口分别补齐 268 条缺口。新增[双工位交接实验](./USAGE.md#双工位-dhcp-与-acl-交接)，保留旧版四份示例。

此前记录见 [r3](./AUDIT-v1.2.0.md) · [r4](./AUDIT-v1.2.0-r4.md) · [r5](./AUDIT-v1.2.0-r5.md) · [r6](./AUDIT-v1.2.0-r6.md) · [r7](./AUDIT-v1.2.0-r7.md) · [r8](./AUDIT-v1.2.0-r8.md) · [r9](./AUDIT-v1.2.0-r9.md) · [r10](./AUDIT-v1.2.0-r10.md) · [r11](./AUDIT-v1.2.0-r11.md) · [r12](./AUDIT-v1.2.0-r12.md) · [r13](./AUDIT-v1.2.0-r13.md) · [r14](./AUDIT-v1.2.0-r14.md) · [r15](./AUDIT-v1.2.0-r15.md) · [r16](./AUDIT-v1.2.0-r16.md) · [r17](./AUDIT-v1.2.0-r17.md) · [r18](./AUDIT-v1.2.0-r18.md) · [r19](./AUDIT-v1.2.0-r19.md) · [r20](./AUDIT-v1.2.0-r20.md) · [r21](./AUDIT-v1.2.0-r21.md)。

## 试用与回退

1. 在旧站下载重要实验的 JSON 备份。解压完整离线包，在独立浏览器配置里双击 `index.html`。标签页标题应为 `eNSP Web Lab v1.2.0`。无需安装 Node.js 或启动服务器。
2. 先用副本导入，核对设备、接口、链路和关键 Ping。打开旧历史项目默认暂停；启动后再测试业务。自动保存只保留最近工作区，不替代「保存」或 JSON 备份。
3. 回退时保留新旧 JSON，换回整套旧静态资源，先在隔离环境导入副本。原生格式仍为 v2，原存储键 `ensp-web-lab-autosave-v2`、`ensp-web-lab-projects-v2`、`ensp-web-lab-ui-v1` 保持不变。不要清空站点数据或用真实课堂项目做回退演练。
4. 本地文件、正式站、测试站的存储可能相互隔离。CF 测试若启用云端项目，应单独配置 KV 和访问令牌。发布副本测试不代表线上服务已更新。

## 八类线上问题：如何复验

| 问题 | 输入或操作 | 本版应观察到的结果 |
|---|---|---|
| 01 工作区覆盖 | 园区网复制一台 PC，等自动保存，切换空白模板 | 询问是否保存；取消或 Esc 保留 8 台；保存后历史有 8 台，新工作区为空 |
| 02 自动存档损坏 | 只在测试配置中提供截断 JSON | 保留原文并提示下载，确认替换前不覆盖；正常历史和临时实验可继续使用 |
| 03 快捷键穿透 | 在线缆下拉框按 Backspace / Delete，在切换弹窗按 Delete / Esc | 不删除链路或设备；Esc 关闭确认框而不清除原选区 |
| 04 非法配置 | `stp mode bogus`、`stp priority -1`、`acl 3000 trailing`、`user-interface vty 10 2` | 终端拒绝且不改设备；配置导入不将这些行写成有效结构化配置，未识别原文仍可能保留 |
| 05 重复身份 | 给 PC 设置 MAC 后复制、右键克隆，或目标 MAC 已被手填占用 | 新身份和 MAC，不继承原 eNSP GUID、租约；原设备不变 |
| 06 错误介质 | STA 的 WLAN0 通过 Copper 连 PC | 新建连线提示不兼容；引擎对保留的错误链路阻断业务，Ping 失败 |
| 07 完整域名 | DNS 中配置 `www.lab.local`，查询 `WWW.LAB.LOCAL.` | 与不带尾点的正常查询返回相同地址 |
| 08 窗口恢复 | `openWindows` 中夹杂 `null`、数字或非法坐标 | 跳过无效项，恢复有效窗口，CLI 仍正常初始化 |

额外覆盖：损坏历史列表只读保护、二次写入失败明确提示、双 CLI 保存失败返回错误、晚到的确认不得作用于新项目、坏的子记录或占用同一物理端口的存档不替换旧项目、粘贴失败不分配半份 ID、无变化提交不增加编辑修订。

## 模块与接口

| 责任 | 入口和约束 |
|---|---|
| 界面和兼容层 | `app.js` 装配服务，保留 `serialize`、`hydrate`、`requestProjectSwitch` 和旧脚本需要的函数。右侧面板、部分终端及窗口绑定仍在入口，未声称彻底消除旧代码。新模块不要直接读全局 `state`。 |
| 应用服务 | `src/application/workspace.js` 处理编辑、运行变更、项目替换、另存和终端保存结果。`commitProjectCandidate` 接收已准备的独立候选；用户发起的切换先走 `requestProjectSwitch`。加载凭证绑定序号、项目 ID、编辑修订。 |
| 设备与拓扑 | `src/topology/devices.js` 负责构造、迁移与新身份；`graph.js` 的 `planLink` 不写数据，`addLink` 校验后分配链路 ID；`editor.js` 负责集合编辑，`templates.js` 在活动项目之外构造八个模板。 |
| 项目与存储 | `src/core/store.js` 保留分域状态与旧读写门面。`src/project/` 区分编辑、持久化与计算快照，负责历史、校验、存储适配和切换确认。手动保存的历史列表与自动存档是两次写入，不把部分成功报告为完整成功。 |
| 仿真、命令与交换 | `src/engine/`、`src/services/` 独立于 DOM；底部和弹窗共用 `CLI.executeCommand`，`src/config/` 解析与生成配置。`src/io/` 处理 JSON、文本、XML、ZIP 及 eNSP 适配。`src/ui/` 与 `src/interaction/` 处理渲染、浮窗与事件。 |

## 验收结果及复现命令

以下命令在**源码仓库根目录**运行；离线试用包不包含开发工具。使用 Node.js 24.11.1、Chrome 159.0.8154.108、Edge 159.0.4402.72。所有实验数据均为合成或内置样本。

| 检查 | 实测 | 边界 |
|---|---|---|
| `npm --prefix cf_ver run verify` | 82 套、1,769/1,769，0 失败、0 取消、0 跳过。根版和 CF 各 45/45 严格诊断 | 双入口共用一批网络样本 |
| `npm --prefix cf_ver run check:names` | 33 份生产源码通过语法树命名检查 | 仅需开发环境，未改变浏览器运行方式。两入口均通过旧方法别名与查找/创建语义测试 |
| `node cf_ver/scripts/sync-public.mjs --check` | 34 个受管文件、31 个共享脚本顺序一致 | 独立维护两份 HTML 与可选的 CF 云面板 |
| 历史基线对照 | 35/35；8 个模板共 48 次六向 v2 互读，CLI 修改后另 6 次；10 组 Ping 在原始与互读环境共 90 次 | 先验证旧版 6 个资源指纹；线上 8 个缺陷在旧样本复现，新两版满足修复断言。旧版 `return` 未支持，单列预期差异 |
| r4 至 r21 ↔ r22 对照 | 各 8 套模板 × 双向 × 两个新版入口，合计 576/576。128 组及 576 组路径对照均无差异 | 另测 128 次增删、32 层静态路由与 3 个主场景的 22 个历史样本。结果限于受测拓扑 |
| 常规命令与完整矩阵 | 1,761 项常规测试覆盖 635/635 对合法组合及 417/417 条参数样例。另跑 507 条输入和 305 个参数组合 | 完整矩阵在根版和 CF 的底栏及浮窗分别测试 635 对主命令及 521 对别名。按命令 ID 单独统计成功与拒绝 |
| 浏览器交互 | Chrome / Edge × 本地文件 / 回环 HTTP × 根目录 / CF，8/8 组合。两种浏览器另在回环 HTTP 核验 r21 | 实际输入并回车，底栏与浮窗核对 ACL 保留字、DHCP 段头、命令分词、端口安全边界、AAA、VTY 继承与 OSPF 查询，并复测 Hybrid、MAC-VLAN、RIP v2、Tracert。另测双页冲突和原生 XML 解析。目录与配额失败由测试注入 |
| `node tests/perf-baseline.mjs` | 100 节点、52 条链路，双次选中中位数 2.750 ms、P95 5.636 ms、0 次存储写入。80 次编辑后保留 80 条历史 | 单次 Node 模拟 DOM 记录，非浏览器绘制耗时。计时会随机器负载变化 |
| JS/MJS 语法 | 233/233 份 `node --check` | 计入源码、CF 副本及测试脚本，不含依赖目录 |

```powershell
npm --prefix cf_ver run verify
node tests/audit-v120.test.mjs
node tests/audit-r4.test.mjs
node tests/cascade-r5.test.mjs
node --test-name-pattern='QA(16|17|18|19|20)' tests/run-all.mjs
node tests/continuity-r7.test.mjs
node --test-name-pattern='QA(26|27|28|29|30)' tests/run-all.mjs
node tests/gates-r9.test.mjs
node tests/edges-r10.test.mjs
node tests/boundaries-r11.test.mjs
node --test --test-isolation=none tests/state-r12.test.mjs tests/network-r12.test.mjs tests/config-r12.test.mjs tests/transfer-r12.test.mjs tests/ledger-r12.test.mjs
node --test --test-isolation=none tests/state-r13.test.mjs tests/network-r13.test.mjs tests/config-r13.test.mjs tests/transfer-r13.test.mjs tests/ledger-r13.test.mjs
node --test --test-isolation=none tests/state-r14.test.mjs tests/network-r14.test.mjs tests/config-r14.test.mjs tests/transfer-r14.test.mjs tests/ledger-r14.test.mjs
node --test --test-isolation=none tests/state-r15.test.mjs tests/network-r15.test.mjs tests/config-r15.test.mjs tests/transfer-r15.test.mjs tests/ledger-r15.test.mjs
node --test --test-isolation=none tests/undo-r16.test.mjs tests/display-r16.test.mjs tests/endpoint-r16.test.mjs tests/depth-r16.test.mjs tests/matrix-r16.test.mjs tests/ledger-r16.test.mjs
node --test --test-isolation=none tests/params-r17.test.mjs tests/policy-r17.test.mjs tests/workflow-r17.test.mjs tests/network-r17.test.mjs tests/ledger-r17.test.mjs
node --test --test-isolation=none tests/hybrid-r18.test.mjs tests/routes-r18.test.mjs tests/trace-r18.test.mjs tests/campus-r18.test.mjs tests/ledger-r18.test.mjs
node --test --test-isolation=none tests/switch-r19.test.mjs tests/routes-r19.test.mjs tests/policy-r19.test.mjs tests/operations-r19.test.mjs tests/ledger-r19.test.mjs
node --test --test-isolation=none tests/ospf-r20.test.mjs tests/edge-r20.test.mjs tests/branch-r20.test.mjs tests/handoff-r20.test.mjs tests/ledger-r20.test.mjs
node tests/witness-r20.mjs
node --test --test-isolation=none tests/ospf-r21.test.mjs tests/edge-r21.test.mjs tests/branch-r21.test.mjs tests/options-r21.test.mjs tests/ledger-r21.test.mjs
node --test --test-isolation=none tests/core-r22.test.mjs tests/campus-r22.test.mjs tests/policy-r22.test.mjs tests/handover-r22.test.mjs tests/metro-r22.test.mjs tests/ledger-r22.test.mjs
node tests/witness-r22.mjs
node tests/parameter-matrix-r21.mjs
node tests/parameter-products-r21.mjs
node --import ./tests/command-coverage.mjs tests/run-all.mjs
node tests/command-matrix.mjs
# 全部版本对照需要保留 dist 下已校验的无后缀首包及 r2 至 r21 离线包
node tests/compare-r5.mjs dist/eNSP-Web-Lab-v1.2.0-offline-r4.zip
node tests/compare-r6.mjs
node tests/compare-r7.mjs
node tests/compare-r8.mjs
node tests/perf-baseline.mjs

# 只读导出已知基线，不切换分支；PowerShell 7.4+ 可原样传递二进制管道。
$sample = New-Item -Type Directory (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
git archive --format=tar b2332a0 cf_ver/public | tar -xf - -C $sample.FullName
node tests/differential-v120.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r9.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r10.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r11.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r12.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r13.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r14.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r15.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r16.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r17.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r18.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r19.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r20.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r21.mjs (Join-Path $sample.FullName 'cf_ver/public')
node tests/compare-r22.mjs (Join-Path $sample.FullName 'cf_ver/public')
# 已有 r22 离线包时，加 --check-zip 核对包内文件、实测数据、8 套模板、9 组六点轨迹与五个随包实验。
node tests/compare-r22.mjs (Join-Path $sample.FullName 'cf_ver/public') --check-zip

foreach ($browser in 'chrome','edge') {
  node tests/browser-v120.mjs --browser=$browser
  node tests/browser-v120.mjs --browser=$browser --http --compare-r21
}
```

浏览器测试会列出临时配置目录，保留以便复核，完成后可自行清理。`--http` 只在回环地址临时提供入口所需静态文件，退出时关闭。

## 截至 r22 尚未验收的范围

Firefox、人工中文输入法合成、视觉布局、原生目录授权与拒绝覆盖、损坏原文的真实下载、旧版真机回退、官方华为 eNSP 桌面软件和镜像启动仍需单独验收。工程自读通过不等于官方兼容认证。教学仿真不等同于完整 VRP 或真实网络数据面；未部署 Cloudflare，也未迁移用户存档。
