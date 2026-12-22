# 变量和接口命名约定

目标是让调用方从名称知道**会不会修改数据、操作哪个对象、结果代表什么**。本约定用于根入口、`src/`、Cloudflare 同步脚本和 Worker；测试及工具新增代码也沿用相同词汇。历史记录、第三方代码和外部数据格式不做全局替换。

## 1. 写法

| 对象 | 约定 | 示例 |
|---|---|---|
| 变量、参数和函数 | `lowerCamelCase`，含义具体 | `projectId`、`saveResult`、`commitProjectEdit` |
| 固定枚举、上限和查找表 | `UPPER_SNAKE_CASE`；普通 `const` 仍用小驼峰 | `MAX_HISTORY`、`COMMANDS`、`const commandRegistry` |
| 类、构造函数、模块命名空间 | `PascalCase`；保留已公开的 `CLI`、`IO`、`UI`、`L2` | `EnspLab.IO.Ensp`、`XmlParser` |
| 协议、缩写、产品名 | 标识符中按单词拼写，文字和协议原样保留 | `isValidIpv4`、`parseAclRule`、`nodeMac`、`buildEnspTopologyXml`、`getEnspPortIndex` |
| 文件 | 小写，必要时用短横线；测试后缀 `.test.mjs` | `config-bundle.js`、`naming.test.mjs` |

固定词汇：设备对象 `node`，操作用 `addDevice` / `cloneDevice`，链路 `link`，物理端口 `port`，接口对象 `iface`；命令输入 `rawCommand`、展开后 `command`、小写比较值 `lowerCommand`；调用上下文 `context`、依赖 `dependencies`、可选参数 `options`；工作快照 `snapshot`，待验证项目 `candidate`，业务结果 `result`，HTTP 响应 `response`；UI 用 `element`、`button`、`deviceWindow`、`event`，异常用 `error`。

不要把 `cmd`、`ctx`、`cfg`、`res`、`opts`、`el`、`btn` 等旧缩写带回生产代码。局部索引 `i` / `j`、坐标 `x` / `y`、协议常用 `ip` / `mac`、模块内 `ns` 与入口的 DOM 查询 `$` 可保留。相同字母在不同领域含义不同，例如路由的 `edge`、命令表的 `entry` 和 UI 的 `event` 不共用 `e`。

## 2. 动词表达行为

| 名称 | 含义和约束 |
|---|---|
| `findInterface(node, name)` | 查不到返回 `undefined`；显示、诊断和补全不得创建端口。 |
| `ensureInterface(node, name)` | 返回已有接口或创建并初始化；仅在配置、模板或导入等允许修改的路径使用。 |
| `is…` / `has…` / `can…` | 返回布尔值。`validate…` 可返回明确错误或检查结果，不用它替代布尔判断。 |
| `create…` / `build…` / `plan…` | 创建新对象、构造输出、规划候选。例如 `planLink` 不写入活动拓扑；`buildTemplate` 只组装候选。 |
| `add…` / `apply…` / `remove…` | 明确修改传入对象，例如 `addLink` 校验通过才占用端口和 ID。 |
| `request…` / `commit…` | 前者代表请求或异步确认，后者提交已校验结果。`requestProjectSwitch` 和 `commitProjectCandidate` 不是互换的同义词。 |
| `executeCommand` | 低层 `EnspLab.CLI.executeCommand` 负责命令语义；工作区同名方法处理保存反馈。调用时写清接收者。 |

```js
const iface = EnspLab.Graph.findInterface(node, portName); // 只查找
if (!iface) return;
const plan = EnspLab.Topology.planLink(project, aId, bId, options);
if (!plan.ok) return showError(plan.message);
```

## 3. 兼容性边界

- 旧的 `findExistingInterface` 对应 `findInterface`，旧的 `findInterfaceByName` 对应 **`ensureInterface`**。不能因为旧名有 `find` 就改变创建行为。
- `exportEnsPFolder` → `exportEnspFolder`；`validIpv4` → `isValidIpv4`；`workspace.edited` → `workspace.commitProjectEdit`。完整映射见 [命名契约](../tests/naming-contract.mjs)。别名直接引用规范方法，不在两个地方修同一个 BUG。
- 外部格式原样保留：`enspId`、旧导入拼法 `ensPId`、`aPort` / `bPort`、`srcDeviceID`、`tarIndex`、`vrpcfg.cfg`、`exportEnsPBtn`、`/api/projects`、KV 绑定以及浏览器存储键。不能按正则修改 UI 文案、DOM 选择器、序列化字段或命令行字符串。
- 新版 CLI 处理器上下文使用 `command`、`snapshot` 和 `lowerCommand`。旧 `HANDLERS` 直接调用时的 `cmd`、`snap` 和 `lower` 仅在公开入口转换。
- 新增模块从 `EnspLab` 显式解构所需方法；无 DOM 测试中没有 `app.js` 的兼容全局。不要把兼容别名当作新模块的依赖。

## 4. 检查流程

1. 在根目录执行 `node cf_ver/scripts/sync-public.mjs` 同步共享源码。
2. `npm --prefix cf_ver test` 无需安装浏览器运行依赖，自动执行 [命名契约测试](../tests/naming.test.mjs)、其余业务回归及双入口网络诊断。
3. 首次进行开发检查时可用 `npm --prefix cf_ver ci` 安装锁定的**开发依赖**。`npm --prefix cf_ver run check:names` 用 Acorn 检查变量绑定、函数参数、部分历史方法调用和解构；`npm --prefix cf_ver run verify` 包含这项静态检查和第 2 步。检查按行列报告，不能代替对业务语义的评审。
4. 若修改公开接口，先补映射与新旧调用测试，再迁移内部调用；用 [旧版与浏览器复验流程](./RELEASE-v1.2.0.md) 检查存档、命令、事件和用户操作。不要在同一次改名中顺带更换外部格式。
