# eNSP Web Lab v1.1.1 · 2026-12-14

本版除修复工程保存、配置往返和网络实验结果不一致外，还补齐了 Hybrid、MAC-VLAN、RIP 配置视图与距离矢量、OSPF 区域/代价/邻接、`tracert`、逻辑口 ACL、静态主备切换、DHCP 自动取址与 NAT 地址池配置。详见 [更新日志](./CHANGELOG.md) 与 [修复验证报告](../reports/network-fix-report.md)。

## 升级前后

- 升级前请下载重要项目的 JSON 备份。本版沿用原来的本地存储和云端 KV，不能找回以前已被覆盖或删除的数据。
- 静态版更新根目录前端资源；Cloudflare 版使用 `cf_ver/public/`。部署方式见 [部署指南](./DEPLOY.md)，无需重建 KV 或重新配置令牌。
- 页面会优先恢复上一次自动保存的内容。要使用更正后的内置拓扑，请先保存现有项目，再重新加载对应模板；不会自动改写已有拓扑配置。
- 导出前请确保目标工程目录为空。不要使用旧版本向含有其他文件的目录导出。

## 离线测试

在仓库根目录使用 Node.js 22+，不依赖 npm 包、浏览器、真实文件夹授权或 Cloudflare 账号：

```sh
node tests/regression.test.mjs
node tests/scenarios.test.mjs
node tests/fixes.test.mjs
node reports/network-audit.mjs --strict
node reports/network-audit.mjs --strict --cloud
```

也可以在 `cf_ver/` 目录直接执行 `npm test` 一键运行前四项。修改根目录共享资源后，先运行 `node cf_ver/scripts/sync-public.mjs` 再测试。测试通过内存 DOM 按入口顺序加载脚本，使用虚拟文件夹和内存 KV 校验导出与云端存取，不替代浏览器交互或真实 eNSP 兼容性验收。

## 浏览器复核建议

1. 通过 localhost 打开页面，分别加载并保存两个不同实验，确认历史列表可分别恢复。
2. 加载单臂路由并启动全部设备，双向 Ping，检查报文经过路由器；停止路由器后应失败。
3. 选择新建的空父目录导出工程。重复向同一位置导出应提示非空，原工程应保持不变。
4. 用「下载」获得 JSON 备份，再通过「导入工程」中的文件入口恢复，核对项目名称、接口地址和链路。
5. 在单臂路由模板中对 `GE0/0/0.10` 绑定入向 `deny icmp` ACL，确认 Ping 被阻断且 `display acl` 命中计数递增；在交换机 Trunk 上对 `all` 执行 `undo port trunk allow-pass vlan 20`，确认 VLAN 20 隔离生效。
6. 配置路由器 `dhcp enable`、`ip pool` 与接口 `dhcp select global` 后，双击同网段 PC 窗口点击「DHCP 自动获取」（或在终端执行 `ipconfig /renew`），核对获取的地址、网关与 `display dhcp` 回显。
