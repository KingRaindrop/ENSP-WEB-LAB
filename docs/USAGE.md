# 使用手册

> 离线包从[实验页面](../index.html)开始，当前版本为 [v1.2.0 RC1](./RELEASE-v1.2.0-RC1.md)。重要实验先下载原生 v2 JSON，退出前确认已保存。防抖期间突然中断，最后一次编辑可能丢失。官方 eNSP 客户端互通仍待实机验证。主页、索引、部署和更新日志链接仅在完整源码目录下可用。
>
> 返回 [项目主页](../README.md) ｜ 文档索引 [docs/README.md](./README.md) ｜ 部署请见 [DEPLOY.md](./DEPLOY.md)

本文档覆盖拓扑编辑、导入导出、终端命令、Server 服务、ACL、快捷键与仿真逻辑。

---

## 目录

- [拓扑编辑](#拓扑编辑)
- [项目与导入](#项目与导入)
- [设备窗口与终端](#设备窗口与终端)
- [Server 服务](#server-服务)
- [ACL 命令集](#acl-命令集)
- [主备路由故障恢复实验](#主备路由故障恢复实验)
- [多区域选路与双断恢复实验](#多区域选路与双断恢复实验)
- [双工位 DHCP 与 ACL 交接](#双工位-dhcp-与-acl-交接)
- [三台 ABR 的出口选择与故障恢复](#三台-abr-的出口选择与故障恢复)
- [四项联动实验](#四项联动实验)
- [常用 CLI 示例](#常用-cli-示例)
- [鼠标和快捷键](#鼠标和快捷键)
- [实验模板](#实验模板)
- [仿真逻辑](#仿真逻辑)
- [数据持久化](#数据持久化)
- [当前限制与后续方向](#当前限制与后续方向)

---

## 拓扑编辑

- 支持路由器、交换机、三层交换机、防火墙、AC/AP、PC、Client、Server、Cloud、Hub 等设备。
- 左侧设备库按类别筛选，路由器菜单只显示路由器，交换机菜单只显示交换机等。
- 支持拖拽添加设备、双击打开设备窗口、单选、多选、Ctrl+左键多选、框选多设备。
- 框选后可批量启动、暂停、删除、移动；设备移动时链路线缆保持连接。
- 支持文本标注，标注可拖动、框选、持久化。缩小画布时，越界设备和标注都移到新边界；可一次撤销恢复原尺寸和位置。只改标注文字不会调整原有坐标。设备或标注拖回起点时保留导入坐标和重做记录，沿单个方向拖动时保留另一轴的坐标。
- 在属性栏改名时，画布先预览，完成编辑才更新配置。改回原名会保留原始配置文本、历史和重做。右键菜单打开时按 Esc 可收起菜单并保留选区。
- 链路可单独选中和删除。
- 创建链路时可指定起始网口、目的网口、线缆类型、带宽和时延。
- 支持 `Copper`、`Ethernet`、`Fiber`、`Serial`、`Wireless`、`Console` 等线缆类型。
- 新建连接时不能重复占用端口。无线终端应通过 AP/AC 的无线接口接入。故障实验及导入的接线即使显示物理连接，也可能因介质不兼容而不能传输业务；Console 线不承载 IP 流量。
- 粘贴与右键克隆会生成新身份、名称和 MAC，不继承租约或原设备的 ACL 命中数。右键克隆清空接口地址，快捷键粘贴保留接口配置；把粘贴的设备接回同一网段前请检查 IP 冲突。
- 鼠标中键拖动画布，滚轮按鼠标所在位置缩放。使用适配按钮或 Ctrl+0 时，画布立即回到左上角。
- 左右侧栏可收起，底部面板高度可用鼠标左键拖动调整，并会持久化。

---

## 项目与导入

- **自动保存不是项目历史**：编辑后合并写入最近工作区。切换模板、重置、打开工程时，如尚未保存到历史，会询问「保存并继续」「不保存，继续」或「取消」。选择不保存会允许下一份工作区替换自动存档。
- **草稿仅保留在当前页面内存。** 在设备之间切换时，回到原设备可继续编辑；「放弃当前草稿」只清除当前一份。切换项目前，如还有其他设备草稿，请用「返回查看草稿」逐份处理。只有当前设备有草稿时可选「应用草稿并保存后继续」。直接保存、另存或下载项目不会包含未应用的草稿；刷新或关页前请先应用或单独下载文本。
- 没有修改时点「应用配置」不再重新解析设备，不会借此清零 ACL 计数或释放租约。撤销或重做后，草稿以当前设备的配置为准重新比较；等待确认时若任何设备的草稿发生变化，请重新发起切换。
- 终端和服务面板未修改时点「应用」不会把动态地址改成静态，也不会覆盖备注。重复导入相同配置记录不清空选区和命中；撤销后若隐藏草稿与设备配置已完全一致，不再提示放弃这份草稿。
- 历史和自动存档已有相同内容时，重复点「保存」不会重新写入。仅计时流逝和保存回执不算新内容；产生新报文、有效设备变化或缺少存档时，仍需保存。历史和自动存档是两份记录，一份成功不代表另一份已成功。
- VRP 窗口的 `save` 也按实际项目内容判断。终端回翻列表不单独触发项目写入，连续相同命令只保留一次回翻；真实命令仍会执行并返回反馈。
- 删除或撤销会移除有草稿的设备时，请先应用或放弃该设备草稿。历史写入成功而自动存档失败时，请核对历史版本并下载当前项目；空间紧张时，另存副本不会用原项目的历史记录换取副本空间。
- **另存只完成第一步时**，保留当前页面，先下载 JSON 备份。清理出空间后，保持原项目、内容和副本名不变再试，系统会核对已写入的副本并只补自动存档。换项目、刷新、改名、改变实际内容或删除该副本后，不依赖这次重试记录。完整成功后再点「另存副本」会新建另一份副本。
- 重新打开当前历史项目时，「保存并继续」载入刚保存的版本；「不保存，继续」放弃修改，载入原历史版本。要保留两个版本，请先另存副本。
- 支持保存项目、另存副本、加载历史项目、删除项目。
- 如果另一页首次保存或更新了同一项目，旧页会在覆盖或删除不同版本前提示冲突。请先下载当前实验，选择「另存副本」保留两份，或明确放弃本地修改并重新打开新历史。删除其他项目时若列表内容已过期，请重新打开列表并核对版本。
- 若历史列表中同一 ID 对应多份存档，系统会保护原文、隐藏歧义条目并暂缓写入该列表。请先分别下载当前实验和历史原文，不要清空浏览器存储。
- 加载任何模板（包括空白、重置、再次加载同一模板）都会分配新的项目 ID。自动保存只保留最近工作区，切换前请先保存或下载重要实验。编辑已打开的历史或云端项目时，「保存」更新原项目，「另存副本」才创建独立项目。
- 支持导出 / 导入 JSON 项目文件。
- 支持导出 eNSP 风格工程文件夹：`项目名.topo`、GUID 设备目录、每台终端的 `PC.xml`、每台网络设备的 `vrpcfg.zip/vrpcfg.cfg`；`.topo` 按 eNSP 常见的 `<devices>/<lines>/<txttips>` 结构生成。
- 下载 JSON 不推进工程保存时间。工程文件全部写入成功后，本次页面才记住新分配的目录 GUID；已有导入 GUID 仍保留。取消、目录非空或写入中断不改变项目。若外部目录已有部分输出，请换新的空目录重试，程序不会自动清除文件。
- 有明确名称的未接线物理网卡也可随工程读回。请勿使用重复的网卡名或指向逻辑口；早期无名记录按剩余物理口顺序读取。归档中请仅保留一份有效正本，不把 `old-vrpcfg.cfg`、`old-PC.xml` 等备份认作设备配置。
- 终端网卡停用状态通过 `PC.xml` 的 `portStatus` 扩展保留。旧版本或第三方软件可能忽略该字段；故障实验请同时下载 JSON 备份。终端 XML 语法损坏时，先修复副本再导入。
- 导入 ZIP 会检查目录、文件长度和 CRC。若提示截断或校验失败，当前工程仍保留。请从原始工程重新导出完整包。设备文件明确写入 `0.0.0.0` 的网关或 DNS 会清空该值，缺省时沿用拓扑设置。
- OSPF 面板开关与已配置的进程、接口分开保存。工程配置中的 `! ensp-web-lab:ospf-paused` 和 `! ensp-web-lab:ospf-auto` 是本平台的可逆注释，不是官方 VRP 指令。旧软件可能无法还原开关，重要实验请另存 JSON。
- 支持通用 JSON、CSV、文本边列表、简化 Mermaid / Graphviz 风格拓扑。通用 JSON 的设备 ID 可以是数字 `0`；链路端点优先匹配 ID，无匹配时才使用唯一名称。名称有歧义时请改用 ID，重复 ID 需先修正。
- 只有网关或服务段的平铺 `PC.xml` 会保留首卡地址与掩码。导入工程或项目时，HTTP、FTP 的显式端口须为 1–65535 的整数，缺省或 null 分别按 80、21 处理。若旧档含非法端口，请保留原文并修正副本后重试。
- 原生 v2 存档的每个设备须保留 `interfaces` 数组；无端口时使用 `[]`，此时管理地址与掩码不可编辑。损坏的嵌套字段需根据提示修正副本后重试，不要覆盖原始文件。
- 链式写法 `PC1 --> SW --> PC2` 会生成两条连线。普通引用保留先前 CSV 声明的类型、位置与地址。请补齐设备 ID 和每条连线的两个端点后再导入。
- 若设备名恰好为 graph 或 digraph，建议使用 `graph[router]` 明示设备类型。单独的 `graph{router}` 按带类型设备处理，`graph { PC1 }` 按匿名图处理。要表示单节点 router 的图可用 `graph Lab { router }`。
- 支持导入教程 / 操作记录式 VRP 文本，例如包含 `<Huawei>`、`[AR4] interface ...`、`[AR4-acl-adv-3000] rule ...` 的 TXT，会按设备提示符分组并应用配置，也会尽量提取 Client/Server 的 IP、掩码、网关、DNS 和域名映射。
- 教程记录建议给每台设备写明 `<完整设备名>system-view`，尤其是带连字符的名称。合并时会忽略名称大小写；若已有设备重名或类型不符，请先消除歧义再操作。导入前请备份，记录会替换对应设备的配置。
- 普通查询、帮助回显及只切换视图的记录不是配置，包括 `disp ip int br`、`inter GE0/0/0`、`ret`。导入整份设备配置请保留 `display current-configuration` 或 `disp cu` 对应的配置正文；终端地址建议独立写成 `PC1 IP: 192.168.1.10 255.255.255.0 192.168.1.1`，避免与命令回显混淆。
- 合并操作记录时，如有未应用的设备草稿，会先确认再合并。撤销或另一个终端删除当前配置对象后，旧子视图不能继续写入；请重新进入目标配置视图。
- 支持 eNSP 工程文件夹导入，读取 `.topo`、`PC.xml`、`vrpcfg.zip/vrpcfg.cfg`。
- 导入目录或 ZIP 时，以选中的第一份 .topo 所在位置为准，只查找同级设备目录。请将备份和其他项目分开，避免一个工程包中出现多份 .topo。
- 支持 eNSP ZIP 工程包导入，结构可类似：

```text
123456.zip
  123456/123456.topo
  123456/<设备GUID>/PC.xml
  123456/<设备GUID>/vrpcfg.zip
```

导入后会尽量恢复设备、链路、坐标、文本标注、PC/Server 地址和 VRP 原始配置。

> 导出到本地文件夹需要浏览器支持 File System Access API。Chrome/Edge 通过 `localhost` 打开时通常可用。选择父目录后，系统会在其中创建与项目同名的文件夹；若选中的目录本身与项目同名，则直接使用它。**目标工程目录必须为空**，包含已有文件、子目录或无法检查时会拒绝导出，不会自动清空或覆盖。重复导出时请更换父目录或项目名称。

---

## 设备窗口与终端

### PC / Client / Server

双击后打开可拖动窗口：

- **配置页**：IPv4、子网掩码、网关、DNS、MAC。
  - PC / Client 的「DHCP 自动获取」按钮或 Console 的 `ipconfig /renew` 会从同一二层段中已启用 `dhcp select global` 的地址池取址，并跳过网关和已有地址；`ipconfig /release` 可释放租约。
  - 续租优先保留仍有效的原地址、服务器和网卡。如果地址已被占用、地址池变更或原服务器不可达，会尝试重新取址。续租结果与生效值一致时不重置输入框。属性栏把 `255.255.255.0` 改写成等价的 `24` 不会转成静态地址；明确换地址或前缀则会接管该网卡。
  - 只改网关或 DNS 不会接管动态 IP。撤销其他编辑仍保留租约和显式覆盖值，包括主动清空的字段。重新取址仍使用实际地址池参数。
  - 「清空」只清除当前网卡地址、掩码、网关和 DNS，并释放该卡的动态租约。MAC 输入保留在表单中，点击「应用」后才提交。
  - 多网卡终端优先从目的直连网段选择源地址，跨网段时使用默认网关所在的可用接口。手工修改另一张网卡的静态地址不会解除当前租约。
  - 窗口优先显示租约网卡，否则显示首个有地址的网卡。配置变更导致显示切到其他网卡时，旧卡的 IP 和掩码草稿不会写入新卡；同一窗口中切回底值未变的原卡可继续编辑。请勿依赖临时输入跨刷新、窗口关闭或工程替换保存。
- **Console 页**：类似终端的输入区，支持历史命令上 / 下键切换。
- **Client** 额外包含 `HttpClient` 页。请求框的主机、端口、路径可随真实保存保留，不单独触发修改提示。省略端口默认使用 80；显式指定的端口须为 1–65535 的十进制整数。非法输入不会触发 DNS 查询、ACL 命中或地址学习；合法但未监听的端口仍会发起模拟访问。
- **Server** 额外包含 HTTP、FTP、DNS 服务配置。HTTP/FTP 服务端口为 1–65535 的整数，长表单可在窗口内滚动到「应用服务」。DNS 域名忽略大小写和末尾的点；HTTP 资源优先按大小写完全相同的路径匹配，再尝试忽略大小写和按文件名查找。
- 「示例记录」只填入 DNS 输入框，不自动提交 HTTP、FTP 或 DNS。请核对整张表单后点击「应用服务」。撤销无关的标注编辑不会清空未提交输入；撤销已经应用的字段则会回填恢复值。

### 网络设备（VRP Console）

- 设备必须开机后才能进入 Console。
- 支持用户视图、系统视图、接口视图、VLAN、OSPF、ACL、DHCP、NAT、AAA、用户接口等常见配置流程。帮助和补全随视图变化，NAT 地址池在系统视图配置，出向绑定在接口视图配置。
- `display rip 1 route` 可查询当前 RIP 进程 1 的路由。离开 OSPF 区域再进入进程视图后，未明确指定区域的网络按默认区域 0 处理。要配置其他区域，请先进入对应的 area。
- `undo dhcp select global` 移除当前接口的地址分配选择，保留设备的全局 DHCP 开关。
- 支持 `int g0/0/0`、`int e0/0/1`、`ip add`、`un sh`、`dis`、`q` 等常用缩写。
- 输入框支持 VRP 命令自动补全：`Tab` 补全、方向键选择、缩写自动展开。
- 同一 OSPF 区域的数字与点分写法、精确匹配的反掩码 `0` 和 `0.0.0.0`、静态接口和地址池等价的显式掩码均不重复记编辑。交错区域的网络宣告按原先匹配顺序回写，保留真实的重叠规则。

---

## Server 服务

Server 支持：

| 服务 | 可配置项 |
|---|---|
| HTTP | 端口、根目录、默认页面、本地文件夹选择 |
| FTP | 端口、根目录、用户名、密码、本地文件夹选择 |
| DNS | 静态域名记录，每行格式为 `域名 IP` |

HTTP/FTP 可以选择本地文件夹作为服务目录。同一服务连续选两次目录，以最后一次非空选择为准。取消选择保留此前有效的读取。选择或清除目录不会提交其他待编辑的端口等字段；这些修改仍需点「应用服务」。重选内容未变的目录不产生新的编辑，换目录或实际更新可预览内容仍会生效。浏览器不会永久授权真实磁盘路径，系统会保存文件夹名、文件列表和可预览文本内容。为避免浏览器存储超限，当前限制为：

- 最多读取 180 个文件。
- 单个文本文件最多保存 64KB。
- 单次目录文本内容总预算约 768KB。

Client 可通过以下命令访问：

```text
http Web_Server/index.html
http 192.168.1.10:8080/a.txt
curl http://www.lab.local/index.html
ftp ftp.lab.local
```

---

## ACL 命令集

当前已支持基础 ACL 配置，并且会结合协议、目的端口、ICMP 类型影响 Ping、HTTP、FTP 等可达性检测。

示例：

```text
system-view
acl 3000
rule 5 permit ip source 192.168.10.10 0 destination 10.10.10.10 0
rule 10 deny ip source 192.168.10.20 0 destination 10.10.10.10 0
quit
interface g0/0/1
traffic-filter outbound acl 3000
quit
display acl
display current-configuration
```

支持命令：

- `acl 3000` / `acl number 3000`
- `rule permit ip source <ip> <wildcard> destination <ip> <wildcard>`
- `rule 5 deny ip source <ip> <wildcard> destination <ip> <wildcard>`
- `rule deny tcp source <ip> <wildcard> destination <ip> <wildcard> destination-port eq 80`
- `rule deny tcp ... destination-port range 1000 2000`（同样支持 `gt` / `lt`）
- `rule deny icmp source <ip> <wildcard> destination <ip> <wildcard> icmp-type echo`
  （也接受数字写法，如 `icmp-type 8`）
- `undo rule 5`
- `undo acl 3000`
- `traffic-filter inbound|outbound acl 3000`
- `undo traffic-filter inbound`
- `display acl` / `display acl 3000`
- `display traffic-filter applied-record`
- `reset acl counter` 清零所有 ACL 的命中数。需要指定一张表时可用 `reset acl counter Lab`。表名区分大小写，先用 `display acl Lab` 核对，找不到的目标会报错。

说明：当前 ACL 模拟支持 `ip`、`tcp`、`udp`、`icmp`，含源/目的地址、TCP/UDP 端口（支持 `www`、`ftp`、`telnet`、`dns` 等别名）和 ICMP 类型。端口缺值、范围倒置、重复条件及未建模的时间段等条件不会按更宽的规则执行。导入时原文可保留，但请用 `display acl` 核对实际生效的规则。编辑后导出会为已建模的规则写回显式序号，避免重读改变优先级。

---

## 双工位 DHCP 与 ACL 交接

导入 [examples/handover-r22.json](../examples/handover-r22.json) 并启动。CT1 是 Access 工位，CT2 通过 Hybrid 接入，两者都在 VLAN 24。路由器 HQ-2 提供 DHCP，另一侧 SV1 提供 DNS 和 HTTP。

1. 在 CT1 的终端执行 `ipconfig /renew`，再在 CT2 执行同一命令。依次获得 `192.0.2.2` 和 `192.0.2.3`，网关为 `192.0.2.1`。先申请的终端获得较小地址。若顺序反了，请以实际地址判断后续结果。
2. 两台终端都能 `ping 198.51.100.10`。分别执行 `http hq.test`，地址尾号 2 命中 ACL 3100，尾号 3 收到 `200 OK` 和 `HQ online`。
3. 在 HQ-2 查看 `display dhcp` 和 `display acl 3100`。执行 `system-view`、`interface GE0/0/0` 和 `traffic-filter inbound acl number`。终端应拒绝最后一条。`display this` 仍应显示绑定 3100，重复访问结果保持。
4. 执行 `shutdown`，此时 CT1 续租失败，两台终端都无法跨网段访问。执行 `undo shutdown`，再次测试恢复情况。
5. 执行 `quit`、`acl 3100`、`rule 5 deny tcp source 192.0.2.3 0 destination-port eq 80`，两台终端的 HTTP 放行结果对调。将源地址改回 `192.0.2.2` 即可还原。当前策略按地址生效，未绑定终端身份。

## 三台 ABR 的出口选择与故障恢复

导入 [examples/abr-r21.json](../examples/abr-r21.json)，启动后可缩小画布查看完整拓扑。两端为 PC1（192.168.1.2）与 PC2（192.168.2.2）。AR-S 从区域 1 选择出口，AR-D 服务区域 2，ABR-A、ABR-B 和 ABR-Z 连接骨干区域 0。

在 AR-S、ABR-A、ABR-B 分别执行 `display ospf 1 routing`，查看 192.168.2.0/24。A 优先使用区域 2 的区内路径，开销 21。B 的开销为 9。AR-S 到两个出口的开销均为 1，因此经 B 的总开销为 10。可先在 ABR-B 依次执行 `system-view`、`interface GE0/0/1`、`ospf cost 19`，确认 AR-S 出现两条开销 22 的路由。再执行 `ospf cost 7`、`return` 恢复初始值。

以下故障依次叠加。每步在目标路由器进入系统视图和指定接口，执行 `shutdown`，再用 `return` 回到用户视图。分别在 PC1 和 PC2 执行 `tracert 192.168.2.2` 和 `tracert 192.168.1.2`。表中仅列经过的路由器，括号内为 AR-S 与 AR-D 到对端网段的 OSPF 开销。

| 阶段 | PC1 到 PC2 | PC2 到 PC1 |
|---|---|---|
| 初始 | S → B → Z → D（10） | D → A → S（3） |
| 关闭 ABR-B 的 GE0/0/1 | S → A → D（22） | D → A → S（3） |
| 再关闭 ABR-A 的 GE0/0/1 | S → A → Z → D（4） | D → Z → A → S（4） |
| 再关闭 ABR-A 的 GE0/0/2 | 路由撤回，无法到达 | 路由撤回，无法到达 |

第二次故障切断 A 的区内路径，A 此时才会改走代价较低的区间路径。恢复时按表中相反顺序进入各接口执行 `undo shutdown`。逐步查看路由、双向 Ping 和跳点，最终应恢复为去程经 B、回程经 A。

### 配置边界与检查方法

- 静态路由的下一跳可以逐级查找。中间网关可由更具体的静态、RIP 或 OSPF 路由提供，最后必须找到真实可达的相邻三层地址。仅有缺省路由、循环引用或本机地址都不能替代网关解析。排障时同时检查中间网关的路由和最终的 `tracert` 路径。
- 高级 ACL 可使用 `rule 5 deny tcp destination-port neq 443` 匹配除 443 之外的 TCP 目的端口。回复方向还需核对源端口和实际过滤接口。交互终端重复输入相同的无序号规则不再分配新序号。明确指定不同序号仍可保留多条规则。
- 接口输入 `description West - desk` 可保留独立连字符，`vlan batch 11 - 13` 仍可创建范围。设备名等单个参数应直接写成 `West-desk`。
- 接口视图下依次输入 `port-security enable`、`port-security max-mac-num 5`、`port-security protect-action restrict` 和 `port-security mac-address sticky`，使用 `display this` 检查。可选动作包括 `protect`、`restrict` 和 `shutdown`。本教学配置支持数量 1 至 1024，保留旧 `profile <名称>` 写法。各项可并存，重复输入等价值不改工程。此处仅支持记录、显示与回读，未实现端口安全触发的真实丢帧、告警或关闭接口。

## 主备路由故障恢复实验

导入 [examples/failover-r19.json](../examples/failover-r19.json) 并启动。拓扑含 11 台设备。CT1 访问 SV1，主路从 AR1 经 SW1、SW2 到 AR2，备路经 AR3。交换机参与转发，不占 Tracert 的三层跳数。

1. 在 CT1 终端执行 `http rail.test` 和 `tracert 192.168.2.10`。正常时页面正文为 `branch online`。
2. 在 AR1 查看 `display ip routing-table protocol ospf` 和 `display ip routing-table protocol rip`。两种协议都可学到 `192.168.2.0/24`。若要确认实际使用哪条路径，结合 CT1 的逐跳结果判断。
3. 点击指定连线，在属性面板调整丢包率并应用。每一步重做上述检查。主路全损后，AR3 的 `display acl 3100` 可看到 DNS 和 HTTP 的命中变化。

| 操作 | 预期结果 | CT1 到服务器的跳点 |
|---|---|---|
| 全部正常 | 走 OSPF | 192.168.1.1 → 10.0.0.2 → 192.168.2.10 |
| SW1 与 SW2 之间设为 100% 丢包 | OSPF 撤回远端路由，RIP 接管 | 192.168.1.1 → 172.16.1.2 → 172.16.2.1 → 192.168.2.10 |
| SW5 与 SW6 之间也设为 100% | 两条路由均撤回，域名访问失败 | 无完整路径 |
| 先把 SW5 与 SW6 之间恢复为 0% | 业务恢复 | RIP 四跳 |
| 再把 SW1 与 SW2 之间恢复为 0% | 回到主路 | OSPF 三跳 |

动态路由按教学模型即时重算。100% 丢包会阻断更新，部分丢包仍允许学习。实验不测物理设备的协议超时和精确收敛时间。

### 多区域选路与双断恢复实验

导入 [examples/ospf-r20.json](../examples/ospf-r20.json) 后启动，PC1 和 PC2 分处区域 1 和 2 的两端。AR2 同时连接这两个区域，朝 AR4 的 GE0/0/2 在骨干区域 0。下方 AR5、AR6 是独立的 RIP v2 备路。

1. 在 AR2 输入 `display ospf peer brief` 和 `display ospf 1 interface`，核对三个邻居、接口区域和开销。AR4 本地进程号为 5，仍能与 AR2 建邻。
2. 在 AR1 输入 `display ospf 1 routing` 和 `display rip 2 route`。目标 192.168.2.0/24 有两条候选，OSPF 开销 3，RIP 跳数 3。PC1 执行 `tracert 192.168.2.10`，应经过 AR1、AR2、AR3 到 PC2。去分支的报文无需绕到 AR4。AR4 的环回地址会在 AR1 上显示为 10.99.9.9/32。
3. 在 AR2 执行 `system-view`、`interface GE0/0/2`、`shutdown`。在 PC1 重做跟踪，路径变为 AR1、AR5、AR6、AR3 到 PC2。AR1 不再学到该环回路由。
4. 同样在 AR5 关闭 GE0/0/1。此时 PC1 与 PC2 双向 Ping 失败。先在 AR5 当前接口执行 `undo shutdown`，确认 RIP 恢复。再在 AR2 的 GE0/0/2 执行 `undo shutdown`，确认 OSPF 优先、环回路由重现。切换终端后先检查提示符，必要时重新进入目标接口。

### 排障查询

可用 `display ospf 7 peer brief`、`display ospf 7 interface brief` 核查本机进程 7，也可以省略进程号。进程编号限本机，模拟器每台设备按一套 OSPF 拓扑计算。接口列表展示参与计算的接口，摘要内容经过简化。未手工指定 Router ID 时取最大环回地址，其次为其他接口最大地址。修改地址后按当前配置重新计算。

RIP v2 视图新增 `summary always`，在默认水平分割下强制跨主类边界汇总。`undo summary` 恢复明细。VTY 已配置范围中的单条线路可用 `display this` 核查认证模式。修改子范围后，原范围内的不同模式分段显示。

- `display current-configuration interface GigabitEthernet 0/0/1` 只查看指定接口的结构化配置，`dis cu int GE0/0/1` 可简写。输入未知端口不会创建接口。
- `display ip routing-table protocol direct`、`static`、`ospf`、`rip` 按协议筛选已有显示行。静态配置、协议学习结果和最终转发选择需要分别判断。
- `display vlan brief` 汇总已建 VLAN 的成员。`display vlan 10` 查看 VLAN 10 去标签（UT）和带标签（TG）的端口。`display mac-address vlan 10` 只看该 VLAN 已学习的动态记录。可用下方四项联动实验产生流量。
- `display arp all` 查看设备当前已学习的 ARP 记录。AAA 视图下 `display this` 会显示已配置的服务和权限等级，省略口令。整机配置与工程仍可能包含用户配置，分享前请使用实验数据。

## 四项联动实验

导入 [examples/vrp-r18.json](../examples/vrp-r18.json)，点击「启动」。工程已配好，无须重输命令。Client1 经 SW1、R1、R2 到 Server1，PC2 接在 SW1 的访客口。先在 **Client1 的终端** 运行以下两条命令。

```text
tracert 192.168.2.10
http lab.test
```

- 正常时依次看到 `192.168.1.1 → 10.0.0.2 → 192.168.2.10`。二层交换机不计跳数。网页响应为 `200 OK`，正文为 `RIP v2 OK`。PC2 的 `192.168.1.20` 应与 Client1 隔离。
- 在 SW1 的 GE0/0/1 下执行 `undo mac-vlan enable`。Client1 按 PVID 20 进入访客网，此时能 Ping PC2，无法访问服务器。执行 `mac-vlan enable` 恢复。PVID 和源 MAC 绑定特意选了不同 VLAN，以便看到差别。
- 在 R1 的 GE0/0/1 下执行 `shutdown`，确认远端路由消失、业务中断。用 `undo shutdown` 恢复后再查 `display rip 1 route`，应有 `192.168.2.0/24`，下一跳 `10.0.0.2`，代价 1。

### SW1 的配置

从用户视图起逐行输入。源 MAC 在 VLAN 视图绑定，端口在接口视图启用。`port hybrid pvid vlan` 后必须有一个 VLAN 号，`port hybrid untagged vlan` 后必须有列表。

```text
system-view
vlan batch 10 20
vlan 10
mac-vlan mac-address 5489-9801-0001 priority 3
quit
interface GE0/0/1
port link-type hybrid
port hybrid pvid vlan 20
undo port hybrid vlan 1
port hybrid untagged vlan 10 20
mac-vlan enable
quit
interface GE0/0/2
port link-type access
port default vlan 10
quit
interface GE0/0/3
port link-type access
port default vlan 20
return
display mac-vlan mac-address all
```

### R1 和 R2 的 RIP 配置

示例已配置三层接口。若提示符仍是接口视图，先 `quit` 到 `[R1]` 或 `[R2]`，直接从 `rip 1` 开始。在用户视图则从 `system-view` 开始。只有进入 `[R1-rip-1]` 或 `[R2-rip-1]` 后才输入 `version 2`。

R1 宣告互联网络与左侧 LAN。

```text
system-view
rip 1
version 2
network 10.0.0.0
network 192.168.1.0
return
display rip 1 route
```

R2 宣告同一互联网络与右侧 LAN。

```text
system-view
rip 1
version 2
network 10.0.0.0
network 192.168.2.0
return
display rip 1 route
```

若看不到动态路由，先确认设备已启动、互联接口都启用、IP 在同一网段、两端宣告包含各自 LAN 和互联段，且没有静默互联口。只看到本地直连网段时，还不能确认双向学习成功。

## 常用 CLI 示例

### VRP Console

```text
display this
display current-configuration
display ip interface brief
display routing-table
display vlan
display port vlan
display mac-vlan
display rip
display rip route
display dhcp
display ospf peer
display ospf routing
display nat
display nat address-group
display acl
display traffic-filter applied-record
reset acl counter
system-view
sysname AR-Core
interface g0/0/0
ip address 192.168.1.1 24
ospf cost 10
undo shutdown
quit
ospf 1
area 0
network 192.168.1.0 0.0.0.255
rip 1
version 2
undo summary
network 192.168.1.0
vlan 10
mac-vlan mac-address 5489-9801-0001
interface g0/0/1
port link-type hybrid
port hybrid pvid vlan 10
undo port hybrid vlan 1
port hybrid untagged vlan 10 100
mac-vlan enable
ip route-static 0.0.0.0 0.0.0.0 192.168.1.254
undo ip route-static 0.0.0.0 0.0.0.0 192.168.1.254
undo ip address
ping PC1
tracert PC1
```

缩写示例：

```text
sys
int g0/0/0
ip add 192.168.1.1 24
un sh
dis ip int br
q
```

### PC / Client / Server Console

`services` 用于 Server，`http` 和 `ftp` 用于 Client。未设置网关时，`route print` 不显示默认路由。Ping 期间输入 `clear` 会清屏并取消该窗口尚未显示的回复。已发送的报文保留，可重新 Ping。

```text
ipconfig /all
ipconfig /renew
ipconfig /release
ping Web_Server
tracert Web_Server
nslookup www.lab.local
http www.lab.local/index.html
ftp ftp.lab.local
services
arp -a
route print
clear
```

---

## 鼠标和快捷键

| 操作 | 说明 |
|---|---|
| 鼠标中键拖动 | 平移拓扑画布 |
| 鼠标滚轮 | 以鼠标所在位置缩放画布 |
| Ctrl + 左键 | 多选或取消选择设备 / 文本 |
| 拖动画布空白处 | 框选设备和文本 |
| Delete | 删除选中的设备、链路或文本 |
| Ctrl + C / V | 复制选中设备和内部链路 / 粘贴 |
| Ctrl + Z / Y | 撤销 / 重做（也可用 Ctrl+Shift+Z） |
| Ctrl + A | 选择全部设备 |
| Ctrl + S | 保存项目 |
| Ctrl + 0 | 适配画布 |
| Ctrl + = / - | 放大 / 缩小 |
| `?` | 打开快捷键帮助面板 |
| Esc | 取消当前连线、Ping、弹窗选择或选区 |

---

## 实验模板

左侧「实验模板」包含：

- 园区网、数据中心、WLAN、空白拓扑
- OSPF、ACL、Trunk 口和单臂路由、静态路由实验

模板会尽量预置 IP、链路、接口和关键配置，方便直接进入验证阶段；园区、数据中心和 WLAN 模板默认即可验证对应路径，WLAN 的无线终端经 AP 接入。

---

## 仿真逻辑

- 跨网段 Ping、HTTP、FTP 会参考终端网关、路由器直连网段和 `ip route-static`。
- 同一目的有多个等价下一跳时，自动选源跟随实际去程第一段的出接口。已有完整去程时，回程或 ACL 拒绝不会让 Tracert 改在另一支生成跳点和计数；明确指定源地址时仍按指定源检查回程。
- RIP 支持进入 `[R1-rip-1]` 视图配置 `version 1|2`、`undo summary`、主类 `network` 与 `silent-interface`，按距离矢量（最大 15 跳、水平分割、版本兼容、ECMP）学习路由。已有直连链路断开或对端关口时，不再用这条失效的直连前缀压住 RIP 备路；仅配置地址、没有接线的教学 LAN 仍可宣告。静态路由支持 `preference 1-255`（默认 60），按最长前缀、优先级和代价选路，失效的下一跳静态路由不会压住健康备路。
- OSPF 按接口启用的区域、`network`/`wildcard` 与 `ospf cost` 建立教学邻接并计算路由；只模拟区域边界和基本代价，不实现真实 OSPF 的泛洪、认证、选举与多进程隔离。`display ospf peer` 不匹配的邻居不再显示为 Full/DR。
- 仿真需要可用的源、目的 IPv4 地址。跨网段终端的默认网关必须是本二层段实际可达的三层接口；静态路由可通过非缺省路由逐级解析下一跳，最终要落到所选路径上相邻三层设备的有效接口地址。
- Console 线只表示管理连接，不参与 Ping、HTTP、FTP 转发路径。
- Access / Trunk / Hybrid 端口按带 VLAN 与 802.1Q 标签状态的二层 BFS 仿真：支持 `port hybrid pvid / untagged / tagged vlan`、`port trunk pvid / allow-pass vlan`、`mac-vlan`（按终端源 MAC 划入对应 VLAN）及单臂路由子接口 `dot1q termination vid`；去程与回程分别校验，支持同网段 Hybrid 共享服务器实验。
- `all` 的 Trunk/Hybrid 允许列表以区间差集保存，可撤销指定 VLAN；非法 VLAN 或批量越界会整体拒绝。VLANIF 和物理口/子接口一样按实际收发接口应用 ACL，管理 VLANIF 不会劫持不需要三层的透传流量。
- 跨网段访问时，两端可分别使用不同的默认网关。去程与回程分别检查路由和 ACL。RIP 静默接口可以接收更新，但不发送更新。单向放行时，学到路由并不保证回程可用。
- 普通无标签 PC 连接 access 口时使用该端口的 VLAN。每个二层段上的链路必须有共同放行的 VLAN，只有经过三层转发才能切换 VLAN。单臂路由实验的正确路径为 `PC_VLAN10 → S5700 → AR_Stick → S5700 → PC_VLAN20`。
- `tracert` 在 VRP 用户/系统视图及 PC / Client / Server 终端均可用，输出三层跳点和探测时延（跳过纯二层交换机与 Hub）。若 ACL 仅拒绝某一跳的 ICMP `time-exceeded`，该跳显示 `*`，后续跳与终点仍可能正常响应；请结合终点结果和 Ping 判断是否断网。
- DNS 解析会先检查 Client 到 DNS Server 的可达性，路由或 ACL 阻断时不会返回记录。应用完整服务器配置会替换 DNS 表；保留静态记录不等于启用 DNS，显式 `undo dns server enable` 仍有效。
- 客户端 DNS 留空时会检查服务器可达网卡，闲置首口不妨碍使用第二口。明确指定 DNS 地址时不会自动切换；可达路径上的 ACL 拒绝或全丢不会通过更换同一台服务器的地址跳过。
- Tracert 目的端断链时，实际经过的上游接口仍可命中 ACL；同一条前缀不因检查多个中间跳而重复记账。请结合探测方向和故障位置判断。
- 使用合法 IPv4 时只匹配配置了该地址的真实接口，不会回退到同名设备。按名称选择没有 IP 的目标时，不会虚构网关回复。设备名建议不要使用 IPv4 地址。
- 链路设为 100% 丢包时，发端出向过滤仍可能命中，但报文未到达的下游接口不计数。排障时请结合丢包位置、转发方向和 ACL 命中判断原因。
- Ping 会同时检查正向 `icmp echo` 和返回方向 `icmp echo-reply` 的 ACL。新产生的应答在教学模型中从终端 128、网络设备 255 开始计算 TTL，只按实际回程经过的三层转发次数递减；堆叠 Hub 或透明交换机不会降低 TTL。末端停机时，路由器发起的 Tracert 仍按目的地址选源，能收到上游跳点不代表已到达终点。
- HTTP 和 FTP 按 TCP 目的端口匹配 ACL。显式请求端口应写 1–5 位十进制数字，取值 1–65535。FTP 默认控制端口为 21，另检查数据端口 20。看到 230 后又收到 425 时，请检查数据连接的 ACL 和路径。
- AP、AC、Cloud 和 Hub 在教学模型中只透传二层帧（保留标签、断链和 Console 限制），不把中继节点当路由器；无线射频、漫游和 CAPWAP 协商不在模拟范围内。
- MAC 表与 ARP 表是运行态学习结果：按实际 VLAN/端口/下一跳记录，空闲 300 秒后老化。网络变化会按受影响的二层段清理失效邻居，不需要先执行查询；恢复后请重新发包学习。学习表不写入配置和 JSON 存档。
- 同一实验内撤销或重做标注不清空有效学习项和未变更规则的命中，也不重置老化时间；替换规则、手动清零或网卡失效后，不能通过撤销无关修改恢复旧运行态。
- DHCP 的自动取址是简化教学模型（基于接入二层段、地址池、网关和已用地址），不实现完整 DHCP 报文、租期和 DHCP Relay。NAT 支持 `nat address-group`、`nat outbound` 的配置、校验、导入导出与显示，仍不提供连接跟踪或真实地址转换数据面。

### 协议实际教学范围说明

为避免将设备属性中的协议徽标误解为完整数据面仿真，下表明确列出各功能的当前能力边界：

| 能力分级 | 涵盖功能 | 实际行为与可复测场景 |
|---|---|---|
| **已验证业务转发** | VLAN（Access/Trunk/Hybrid/MAC-VLAN/Dot1Q/VLANIF）、静态路由（含 `preference`）、RIPv1/v2、OSPF（单进程教学模型）、ACL（基本/高级、双向过滤、命中计数）、ICMP（Ping/Tracert）、DHCP（同二层段地址池）、DNS、HTTP、FTP（21/20 双通道）、物理接口与线缆兼容校验 | 均由无 DOM 引擎直接计算可达性、路径与拒绝原因；可通过 `campus`、`datacenter`、`lab-ospf`、`lab-acl`、`lab-trunk-stick`、`lab-static` 模板及严格诊断复测 |
| **简化模拟** | WLAN / CAPWAP、Serial 广域网链路 | AP/AC 按二层桥接与 `Wireless` 线缆规则透传业务（`wlan` 模板可复测），不模拟射频/信道/漫游/CAPWAP 协商；`Serial` 支持 `/31` 点对点互联与线缆校验 |
| **仅配置或展示** | NAT（地址池与 `nat outbound` 绑定）、STP / MSTP（配置保留与防环路死循环）、VRRP、AAA、防火墙 Security-Zone / Policy、Eth-Trunk / LACP、BGP、ISIS、IPSec、MPLS / LDP / EVPN | 支持命令配置、校验、配置文本往返或型号能力展示，**不等同真实 NAT 地址转换数据面、STP 根桥选举、VRRP 心跳切换或防火墙状态检测** |
| **未验证** | 官方华为 eNSP 桌面软件实机打开、真实 VRP 镜像加载、复杂多进程 OSPF 真实工程 | 需在官方 eNSP 实机环境下对照版本单独验证；课堂备份与分发优先使用原生 v2 JSON |

---

## 数据持久化

应用使用浏览器 `localStorage` 保存：

- 当前拓扑和自动保存状态。
- 命名项目和历史项目。
- 设备、链路、文本标注、报文、事件。
- 面板收起状态、底部面板高度、画布缩放和滚动位置。
- 已打开设备窗口的位置。

注意：

- 浏览器站点数据被清理后，本地项目会丢失。重要实验建议使用顶部「下载 / 导出」保存 JSON 备份。
- 自动存档损坏时，先在提示条下载原文，再尝试历史项目；确认替换前自动写入暂停。历史列表损坏时，空白处点击画布，在属性栏下载历史原文；可读条目仍可打开，但不会用不完整的列表覆盖原文。遇到存储被禁用、部分保存或配额不足，先下载当前实验。
- 已打开的页面在写入前也会检查外部变化的自动存档。若确认时已不是原来那份损坏记录，请备份当前实验，重新打开并核对。只有自动存档的编辑在备份丢失时重新提示离开风险。**这不是多页协作锁**：尚未写入历史的并行编辑、两个不同项目共用的自动存档和真正同时发生的写入仍需自行协调。
- 更换 `file://` 路径、域名、浏览器或浏览器配置时，不保证沿用原站点的存储。迁移时先下载 v2 JSON，再到新环境导入。请勿在实验中使用真实凭证，JSON 和含服务配置的工程可能带有明文口令。即使关闭 FTP，普通工程导出仍可能带有原口令。对外分享前请用脱敏导出并检查文件。
- 保存时若遇到存储配额不足，会自动淘汰最旧的历史项目并提示；仍失败时可减少 Server 目录文件数量或改用「下载」导出 JSON。

---

## 当前限制与后续方向

### 当前限制

- 本项目是教学和原型用途的 Web 模拟器，不包含真实 Huawei VRP 镜像。
- 不启动 VirtualBox、QEMU 或真实虚拟网络设备。
- 路由、ACL、DNS、HTTP、FTP、Ping 等均为前端逻辑模拟，不等同真实数据平面。
- OSPF、STP、无线和 DHCP/NAT 只覆盖本文列出的教学范围；未实现的部分不能据此推断真实设备行为。
- 当前每台设备建模一个 OSPF 进程，可包含多个区域。导入后修改常见字段会尽量保留其他原文，但复杂、多进程的真实配置请另留原始备份。
- eNSP 工程解析以常见 `.topo`、`PC.xml`、`vrpcfg.cfg` 信息为主，特殊字段可能需要继续适配。
- 本地文件夹选择受浏览器安全限制，不能长期持有真实绝对路径授权。

### 后续方向

见 [CHANGELOG.md 的未来计划](./CHANGELOG.md#-未来计划)，主要包括：暗色主题、对齐辅助线、批量配置、IndexedDB 存储、导出图片、实验引导系统、命令历史搜索等。
