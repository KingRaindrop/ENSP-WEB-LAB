# 文档索引

> 项目：[eNSP Web Lab](../README.md) ｜ 当前源码：**v1.2.0 RC1**（2026-12-22，候选版）

`docs/` 按「**主线 / 增强包 / 归档**」三层组织：主线文档持续维护，增强包文档对应 v1.0.0 引入的功能模块，归档目录只保存过程性报告、不再更新。

---

## 一、主线文档（持续维护）

| 文档 | 内容 | 何时看 |
|---|---|---|
| [DEPLOY.md](./DEPLOY.md) | 部署指南：纯静态托管、Cloudflare Worker、KV 与令牌、验证与回滚 | 要上线 / 部署时 |
| [USAGE.md](./USAGE.md) | 使用手册：拓扑编辑、导入导出、终端命令、ACL、快捷键、仿真逻辑 | 想知道怎么用 |
| [CHANGELOG.md](./CHANGELOG.md) | 全部版本变更记录、修复清单、未来计划 | 想了解某个版本改了什么 |
| [NAMING.md](./NAMING.md) | 变量/接口词汇、兼容字段和自动命名检查 | 接手项目或新增 API 前 |
| [稳定性修复与架构重构计划](./PLAN-v1.1.3-v1.2.0.md) | v1.1.3 → v1.2.0 任务、首轮验证记录与回退条件 | 查阅原始范围和验证基线时 |
| [追加计划：实验数据、元件仿真与工程往返正确性](./PLAN-v1.1.3-v1.2.0-ADDENDUM.md) | D01–D12 未完成事项、8 套模板往返检查与发布前验收 | 排查数据覆盖、错误转发、非法命令及 eNSP 工程兼容问题时 |
| [RELEASE-v1.2.0.md](./RELEASE-v1.2.0.md) | 八类旧版缺陷、架构边界、可复现的差异与浏览器测试 | 验证 / 升级时 |
| [v1.2.0 RC1 验收](./RELEASE-v1.2.0-RC1.md) · [数据](./RELEASE-v1.2.0-RC1.samples.json) | 第 156 轮、r22 冻结、发行条件和回退限制 | 分发候选版前 |
| [BUG-REGISTRY.md](./BUG-REGISTRY.md) | 永久缺陷编号与 1–156 轮观测映射、跨轮沿用和证据不足项 | 提交问题、追踪旧号或区分发现数与版本新增数时 |
| [COMMAND-COVERAGE-r22.md](./COMMAND-COVERAGE-r22.md) · [逐条命中](./COMMAND-COVERAGE-r22.samples.json) | 417 条正反样例、268 条旧缺口与四入口的执行计数 | 按常规实验与指定输入查看覆盖率 |
| [AUDIT-v1.2.0-r22.md](./AUDIT-v1.2.0-r22.md) · [六点数据](./AUDIT-v1.2.0-r22.samples.json) | 第 146–155 轮、535 节点双园区和三项历史问题 | 查看多区域接管、ACL、NAT 和 DHCP 对照 |
| [COMMAND-COVERAGE-r21.md](./COMMAND-COVERAGE-r21.md) · [参数数据](./COMMAND-COVERAGE-r21.samples.json) | 78 个带参数命令、45 个固定命令和 12 组参数组合 | 分开核对样例覆盖、正确拒绝和字段落地时 |
| [AUDIT-v1.2.0-r21.md](./AUDIT-v1.2.0-r21.md) · [六点数据](./AUDIT-v1.2.0-r21.samples.json) | 第 136–145 轮、21 个历史版本和 366 节点园区 | 查多 ABR 选路、跨协议网关和故障恢复证据时 |
| [COMMAND-COVERAGE-r20.md](./COMMAND-COVERAGE-r20.md) · [命令数据](./COMMAND-COVERAGE-r20.samples.json) | 常规业务 635 对组合和原 176 对缺口的双终端记录 | 核对每对命令与视图的成功来源时 |
| [AUDIT-v1.2.0-r20.md](./AUDIT-v1.2.0-r20.md) · [六点数据](./AUDIT-v1.2.0-r20.samples.json) | 第 126–135 轮、20 份历史对照、32 段骨干与多协议接管 | 复核 13 个历史主场景及开发期反例时 |
| [COMMAND-COVERAGE-r19.md](./COMMAND-COVERAGE-r19.md) · [命令数据](./COMMAND-COVERAGE-r19.samples.json) | 业务组正反覆盖、合法组合增量和缺口 | 区分真实业务执行与矩阵覆盖时 |
| [AUDIT-v1.2.0-r19.md](./AUDIT-v1.2.0-r19.md) · [六点数据](./AUDIT-v1.2.0-r19.samples.json) | 第 116–125 轮的 19 份历史对照、197 节点故障恢复与 174 节点业务联动 | 复核跨视图命令或运行[主备路由故障恢复实验](./USAGE.md#主备路由故障恢复实验)时 |
| [COMMAND-COVERAGE-r18.md](./COMMAND-COVERAGE-r18.md) | 双终端命令执行、常规与逐视图组合覆盖 | 查阅参数和业务覆盖缺口时 |
| [AUDIT-v1.2.0-r18.md](./AUDIT-v1.2.0-r18.md) · [六点数据](./AUDIT-v1.2.0-r18.samples.json) | 第 106–115 轮的 18 份历史样本、故障恢复和逐轮统计 | 复核 175 节点园区网或运行[四项联动实验](./USAGE.md#四项联动实验)时 |
| [COMMAND-COVERAGE-r17.md](./COMMAND-COVERAGE-r17.md) | 双终端业务执行、参数边界、连续会话与命令覆盖缺口 | 查看独立业务和逐视图组合的覆盖率时 |
| [AUDIT-v1.2.0-r17.md](./AUDIT-v1.2.0-r17.md) · [六点数据](./AUDIT-v1.2.0-r17.samples.json) | 第 96–105 轮的 17 版对照、永久号与逐轮统计 | 核对跨视图、异常参数、路由备份与多业务故障恢复时 |
| [COMMAND-COVERAGE-r16.md](./COMMAND-COVERAGE-r16.md) | r15 对照、业务测试与逐视图测试的独立结果 | 区分命令执行、成功与拒绝、视图和别名覆盖时 |
| [AUDIT-v1.2.0-r16.md](./AUDIT-v1.2.0-r16.md) · [六点数据](./AUDIT-v1.2.0-r16.samples.json) | 第 86–95 轮的 16 版对照、根因、反例与逐轮分类 | 检查撤销、查询、清屏、ACL 和跨视图配置时 |
| [COMMAND-COVERAGE-r15.md](./COMMAND-COVERAGE-r15.md) | 命令注册、双终端执行、回归覆盖率、各视图和缺口 | 评估命令集的可用范围与测试深度时 |
| [AUDIT-v1.2.0-r15.md](./AUDIT-v1.2.0-r15.md) · [六点数据](./AUDIT-v1.2.0-r15.samples.json) | 第 76–85 轮的 15 版对照、六类统计与候选反例 | 核对改名、服务目录、回程、RIP、配置重读和工程恢复时 |
| [AUDIT-v1.2.0-r14.md](./AUDIT-v1.2.0-r14.md) · [六点数据](./AUDIT-v1.2.0-r14.samples.json) | 第 66–75 轮的 14 版对照、六类统计与候选反例 | 核对拖动、窗口、克隆、续租、文件查找、命令和工程导入时 |
| [AUDIT-v1.2.0-r13.md](./AUDIT-v1.2.0-r13.md) · [六点数据](./AUDIT-v1.2.0-r13.samples.json) | 第 56–65 轮的 13 版对照、首次登记与分项回归 | 核对多页保存、共享对象、选路、配置和损坏归档时 |
| [AUDIT-v1.2.0-r12.md](./AUDIT-v1.2.0-r12.md) · [六点数据](./AUDIT-v1.2.0-r12.samples.json) | 第 46–55 轮：按八项约束复验，含六类计数、反例、真实回归及未交付候选 | 检查跨页保护、等价路径、配置往返和相邻入口时 |
| [AUDIT-v1.2.0-r11.md](./AUDIT-v1.2.0-r11.md) · [六点数据](./AUDIT-v1.2.0-r11.samples.json) | 第 41–45 轮：等价输入、续租与多网卡、RIP 备路、回程 TTL、查询导入和部分保存重试 | 比对 11 份历史样本、核实候选版反向测试和旧症状时 |
| [AUDIT-v1.2.0-r10.md](./AUDIT-v1.2.0-r10.md) · [六点数据](./AUDIT-v1.2.0-r10.samples.json) | 第 36–40 轮：真实表单、计数和学习表、地址冲突、分段写回与 10 版追溯 | 检查跨入口、跨撤销和多次重读后的状态时 |
| [AUDIT-v1.2.0-r9.md](./AUDIT-v1.2.0-r9.md) · [六点数据](./AUDIT-v1.2.0-r9.samples.json) | 第 31–35 轮：12 类问题的最早失败、正反例和 32 次重复操作 | 核查无变化写入、运行态和修复的连锁影响时 |
| [AUDIT-v1.2.0-r8.md](./AUDIT-v1.2.0-r8.md) | 第 26–30 轮：根因、指数级重复搜索、线性积累、跨视图覆盖与 576 组路径对照 | 区分独立缺陷数、重复故障和工作量增长时 |
| [AUDIT-v1.2.0-r7.md](./AUDIT-v1.2.0-r7.md) | 第 21–25 轮：12 类问题、14 项回归、等效命令增长与草稿保护 | 核对保存失败、重复编辑、同网段故障、配置重读及多选时 |
| [AUDIT-v1.2.0-r6.md](./AUDIT-v1.2.0-r6.md) | r6 第 16–20 轮：四方回归定位、协议状态、工程故障与单击多次提交 | 检查上版修复副作用和重复交互的连锁影响时 |
| [AUDIT-v1.2.0-r5.md](./AUDIT-v1.2.0-r5.md) | r5 第 11–15 轮：根因、连锁影响、128 次配置循环与 128 组路由故障对照 | 追查错误传播、历史增长、过期写入与搜索放大时 |
| [AUDIT-v1.2.0-r4.md](./AUDIT-v1.2.0-r4.md) | r4 第 6–10 轮：13 类复现、15 项新增回归、双向互读与浏览器验证 | 检查异常导入、编辑状态、双网卡、路由重读和操作丢失时 |
| [AUDIT-v1.2.0.md](./AUDIT-v1.2.0.md) | r3 五轮自查：20 类复现、修复结果和未验收边界 | 检查存档、仿真、工程往返和真实浏览器行为时 |
| [RELEASE-v1.1.2.md](./RELEASE-v1.1.2.md) | 历史版本（v1.1.2）变更、测试与升级说明 | 对照基线时 |
| [RELEASE-v1.1.1.md](./RELEASE-v1.1.1.md) | 上一版（v1.1.1）的变更与升级说明 | 查阅历史版本时 |
| [RELEASE-v1.1.0.md](./RELEASE-v1.1.0.md) | 上一版的云端部署和发布说明 | 查阅历史版本时 |
| [BUG.md](./BUG.md) | 逻辑审查报告（含修复状态表） | 想追溯历史缺陷与其修复情况 |
| [../reports/network-fix-report.md](../reports/network-fix-report.md) | v1.1.2 修复验证报告、兼容性边界与后续待办 | 核对实测结论、测试覆盖与待修导出项 |
| [../reports/network-audit.md](../reports/network-audit.md) | v1.1.2 修复前复测基线报告与诊断说明 | 对照修复前后问题清单 |

---

## 二、增强包文档（`enhancements/`）

对应 v1.0.0 引入的 6 个功能模块（Toast、确认对话框、加载状态、快捷键面板、命令自动补全、统一错误处理）。
这些功能**已经并入主程序并默认启用**，以下文档作为实现说明与 API 参考保留。

| 文档 | 内容 |
|---|---|
| [README-ENHANCEMENTS.md](./enhancements/README-ENHANCEMENTS.md) | 增强包总览与快速上手 |
| [INTEGRATION-GUIDE.md](./enhancements/INTEGRATION-GUIDE.md) | 详细集成步骤与测试清单 |
| [ENHANCEMENT-DOCS.md](./enhancements/ENHANCEMENT-DOCS.md) | 完整 API 参考（最详细） |
| [QUICK-REFERENCE.md](./enhancements/QUICK-REFERENCE.md) | API 速查卡片、快捷键、命令补全演示 |
| [IMPROVEMENTS.md](./enhancements/IMPROVEMENTS.md) | 当时的改进计划与优先级 |
| [ENHANCEMENTS.md](./enhancements/ENHANCEMENTS.md) | 旧导航页（已由本索引取代，保留备查） |

> 对应的实际代码：`app-improvements.js`、`command-autocomplete.js`、`styles-improvements.css`。

---

## 三、归档（`archive/`）

v1.0.0 时期的过程性交付报告，内容相互重叠且部分数据已过时，**仅作历史留存，不再更新**。

| 文档 | 说明 |
|---|---|
| [COMPLETION-REPORT.md](./archive/COMPLETION-REPORT.md) | 完善工作最终报告 |
| [FINAL-SUMMARY.md](./archive/FINAL-SUMMARY.md) | 项目完善总结 |
| [PROJECT-SUMMARY.md](./archive/PROJECT-SUMMARY.md) | 改进总结与效果对比 |
| [README-COMPLETION.md](./archive/README-COMPLETION.md) | 完成报告索引 |

---

## 维护约定

1. **发版**：在 `CHANGELOG.md` 顶部追加版本条目，并新建 `RELEASE-vX.Y.Z.md`。
2. **归档**：版本稳定后，把上一版发行说明移入 `archive/`，并把新文档登记到本索引。
3. **时效性**：过程报告、一次性总结一律放 `archive/`，不要放在根目录。
4. **链接**：文档间相互引用请用相对路径（`./` 或 `../`），提交前确认可点击。
5. **敏感信息**：任何文档都不得写入令牌、KV ID、真实域名等部署配置，模板请用占位符。

---

*最后更新：2026-12-16*
