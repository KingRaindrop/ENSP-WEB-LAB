# r18 命令覆盖率与业务验证

[十轮测试](./AUDIT-v1.2.0-r18.md) · [r17 实测](./COMMAND-COVERAGE-r17.md) · [四项联动实验](./USAGE.md#四项联动实验)

**两种终端都成功执行过全部 123 条注册命令。** 单看常规场景，成功执行的命令与视图组合增加 7 个，同时测过成功与拒绝的命令增加 8 条。另有 421 个合法组合只在逐视图或连续会话测试中出现。这里的分母是本项目注册表，无法据此推算华为完整命令集覆盖率。

| 去重指标 | r17 常规 1,030 项 | r18 常规 1,137 项 | r18 完整 1,145 项 |
|---|---:|---:|---:|
| 至少一次成功 | 123/123（100.0%） | 123/123（100.0%） | 123/123（100.0%） |
| 底部终端成功 | 123/123（100.0%） | 123/123（100.0%） | 123/123（100.0%） |
| 浮窗成功 | 123/123（100.0%） | 123/123（100.0%） | 123/123（100.0%） |
| 两个终端均成功 | 123/123（100.0%） | 123/123（100.0%） | 123/123（100.0%） |
| 既有成功又有拒绝 | 66/123（53.7%） | 74/123（60.2%） | 123/123（100.0%） |
| 合法命令与视图组合 | 207/635（32.6%） | 214/635（33.7%） | 635/635（100.0%） |
| PC、Client、Server 终端分支 | 13/13 | 13/13 | 13/13 |

常规组排除 `matrix-r16.test.mjs` 的 4 项和 121 种起止视图连续会话的 4 项。按执行器收到的命令 ID、当前视图、结果和来源统计。多个入口的调用去重，同一命令的不同参数不会增加命令条数。终端服务分支单列。完整组同时包含逐视图测试，检查 635 个合法组合、521 个别名组合及视图外输入和错误参数。另跑 `command-matrix.mjs`，根版和 CF 的底部终端及浮窗四组各 123/123，独立命令行终端分支均 13/13。

## 逐视图统计

| 视图 | r17 常规 | r18 常规 | r18 完整 |
|---|---:|---:|---:|
| `user` | 35/35（100.0%） | 35/35（100.0%） | 35/35（100.0%） |
| `system` | 37/61（60.7%） | 37/61（60.7%） | 61/61（100.0%） |
| `interface` | 55/91（60.4%） | 56/91（61.5%） | 91/91（100.0%） |
| `vlan` | 10/55（18.2%） | 13/55（23.6%） | 55/55（100.0%） |
| `ospf` | 6/55（10.9%） | 6/55（10.9%） | 55/55（100.0%） |
| `ospf-area` | 8/55（14.5%） | 9/55（16.4%） | 55/55（100.0%） |
| `rip` | 18/62（29.0%） | 20/62（32.3%） | 62/62（100.0%） |
| `acl` | 16/57（28.1%） | 16/57（28.1%） | 57/57（100.0%） |
| `ip-pool` | 9/56（16.1%） | 9/56（16.1%） | 56/56（100.0%） |
| `aaa` | 5/54（9.3%） | 5/54（9.3%） | 54/54（100.0%） |
| `user-interface` | 8/54（14.8%） | 8/54（14.8%） | 54/54（100.0%） |

## 覆盖边界

- 本批从成功回显继续检查转发、双向路由、服务响应、ACL 计数、历史、重做、存储和重载。Hybrid 和 MAC-VLAN 覆盖源地址归类与回程，RIP 覆盖静默、版本与跳数，Tracert 覆盖未分配地址、本机、部分路径和上限。
- 常规组仍有 49 个 ID 只记录到成功。未到达执行器的输入不会落在这些 ID 下。以下清单只表示观测缺口，不能直接解释成 49 条命令接受非法输入。

`general.help`、`general.clear`、`general.save`、`view.system-view`、`view.quit`、`view.return`、`display.this`、`display.current-configuration`、`display.interface-brief`、`display.port-vlan`、`display.vlan`、`display.ip-routing-table`、`display.ospf-peer`、`display.ospf-routing`、`display.acl-all`、`display.traffic-filter`、`display.nat`、`display.mac-address`、`display.arp`、`display.dhcp`、`display.version`、`diag.ping`、`system.vlan`、`system.undo-vlan`、`system.vlan-batch`、`system.undo-vlan-batch`、`system.undo-acl`、`system.dhcp-enable`、`system.aaa`、`interface.description`、`interface.port-link-type`、`interface.undo-port-link-type`、`interface.undo-port-trunk-allow-pass-vlan`、`interface.undo-port-hybrid-vlan`、`interface.undo-mac-vlan-enable`、`interface.arp-broadcast-enable`、`interface.dhcp-select-global`、`interface.traffic-filter-inbound`、`interface.undo-traffic-filter-inbound`、`interface.undo-traffic-filter-outbound`、`interface.stp-edged-port-enable`、`interface.link-protocol-ppp`、`interface.ppp`、`rip.version-1`、`rip.version-2`、`rip.undo-version`、`rip.undo-summary`、`rip.summary`、`acl.rule-deny`

## 复验

```powershell
$files = Get-ChildItem -Path tests -Filter '*.test.mjs' | Where-Object Name -ne 'matrix-r16.test.mjs' | Sort-Object Name | Select-Object -ExpandProperty FullName
node --import ./tests/command-coverage.mjs --test --test-isolation=none --test-skip-pattern="连续会话覆盖 121" $files
node --import ./tests/command-coverage.mjs tests/run-all.mjs
node tests/command-matrix.mjs
```

前两次统计使用同一份执行器观察脚本，输出以 `CLI_COVERAGE` 开头。采集命令 ID、视图、执行结果与入口，不采集命令参数、口令或回显。
