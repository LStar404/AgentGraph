## 会话恢复

Codex 插件 1.5.6 支持已登记项目的旧会话。正常使用 `graph_read` 和 `graph_update`。仅当旧会话缺少工具定义、插件已启用且 Codex 提供真实会话标识时，助手可在项目目录执行 `node "<插件目录>/session.mjs" read [ID]`，或将变更数组通过标准输入交给 `node "<插件目录>/session.mjs" update`。每项都要有编号和版本，新建使用版本 0。禁止为此自行填写会话标识，或在权限拒绝后改用此入口。

经审核启用的 Hook 在会话开始、用户发消息和上下文压缩后的工具调用时提供提示。长会话按各自的写入和提示时间限流。工具调用成功时，插件用项目内的事件序号和时间核对写入回执。旧服务可能只有进程编号，无法据此确定是哪一个对话。活动时间、提示发出、实际任务写入和验收完成分别计算。相同字段重复提交不会刷新任务时间。没有后台模型或定时补录。

## 项目和数据

项目 ID 来自规范化绝对路径。标准 Git 仓库和链接 worktree 按公共 Git 目录归一，非 Git 项目传相同的项目根路径。路径查询缓存 30 秒。Codex 数据默认在 `~/.agentgraph/graph.sqlite`。数据库采用 WAL、批事务、逐任务乐观版本与 schema user_version 1，高版本拒绝打开。设置 AGENTGRAPH_HOME 可给测试进程隔离数据，CODEX_HOME 可指定测试配置目录。测试时所有相关进程使用一致的环境。

```powershell
node cli.mjs list
node cli.mjs init . 项目名
node cli.mjs summary .
node cli.mjs summary . 任务ID
node cli.mjs apply . changes.json
node cli.mjs export . project.json
node cli.mjs backup snapshot.sqlite
```

示例请在仓库外新建一个空目录，例如 `New-Item -ItemType Directory "$HOME\AgentGraphExample"`，再运行 `node cli.mjs apply "$HOME\AgentGraphExample" plugins/agentgraph/example.json`。JSON 导入用 `node cli.mjs import 另一个未登记目录 project.json`，只使用可信导出。导入保留任务、历史、版本和身份。数据库级恢复先停止所有使用者，保留原 graph.sqlite、-wal、-shm 为一组，移到独立备份位置，再把在线备份复制为 graph.sqlite 并重新启动。勿在服务运行时直接替换数据库。

## MCP 约定

- Codex 插件 1.5.5 起提供 `$agentgraph:progress`。它使用 `graph_read` 的 `terminal` 视图，必须传当前项目绝对路径 `path`，可加 `id` 查看任务、前置条件和证据。无记录时不登记项目。默认显示各状态的数量和一条代表任务，依赖未满足的工作包按包展示。交付总数按未取消的末级任务统计，并排除规划档案。终端输出是只读快照，调用技能会使用 Codex 模型。

- graph_read 默认返回精简交接，view 为 summary 时返回原版的根节点、最近活动和就绪工作。支持 focus、handoff、check、ready、open、mine、critical、search、history、heartbeat、widget、dashboard、overview。id 加 depth 查询局部子树。列表支持 offset 和 limit，历史用 before。路径传工作区绝对路径。
- 已知一批应涉及多少项任务时，可在 graph_update 顶层传整数 expectedCount（1–5000）。每条变更必须有独立 ID，漏项或重复导致整批拒绝。这个数量应来自外部清单，不能发现总数相同的错填。
- graph_update 首次传 path、name、goal 和 changes。新增可用简短 ID，依赖和父项可引用同批 ID。已有节点必须带 version。子 Agent 使用独立 agent 及 parentAgent，不能取得身份时以明确认领为准。claim 为 true 认领并启动，活跃认领有效 30 分钟，检查点或 heartbeat 续期。到期后允许重新认领，原记录不会自动判失败。负责人可更新 agent 与 handoff 交接，人工分配由用户调整。mergeInto 合并并保留取消节点和变更记录。
- 状态 done 要求 evidence 且 issues 为空。blocked 需要 blocker。父项有验收条件时，子项全完后仍需验收。证据是填写者提交的记录，工具只校验是否具备证据，不能判定测试本身是否真实。权重全有时才显示工作量占比。工具不会将模型自报百分比计为进度。
- 看板断开不影响 MCP，MCP 离线不影响本地 CLI。若数据库失败，保留当前工作，下次先重读版本再补写，未送达的更新没有自动重放队列。

## 交接与依赖预检

只需要几项依赖时，用 `handoff` 加 `targets`，按给定顺序去重后分页。每页默认 12 项，最多 100 项。分页过程中若 `revision` 改变，请重新读取，避免混用旧记录。DeepSeek Harness 的 `targets` 需要传 JSON 数组字符串。

在同一项目调用 `graph_read` 时，传入工作区绝对路径 `path`。下列示例省略该字段。

| 参数 | 用途 |
| --- | --- |
| `{}` | 优先显示手头任务、验收条件、卡点和下一步。长字段可能被截断，按 ID 取原文。 |
| `{"view":"ready","limit":20}` | 只列当前就绪且尚未分配的末级任务。用返回的 total 判断是否翻页，需要资源和验收信息时再按 ID 取详情。 |
| `{"view":"handoff","targets":["forecast","replay"]}` | 只读两条记录，保留其直接依赖和版本。 |
| `{"view":"handoff","offset":0,"limit":12}` | 分页取直接依赖、仍在等待的任务、版本和检查点，避免对每项分别请求。 |
| `{"view":"check","targets":["forecast"]}` | 在全图预检有证据的待验证任务，只返回 forecast 的结果。未列入候选且尚未完成时，原因是 not_candidate。 |
| `{"view":"check","candidates":["replay","forecast"]}` | 假设两个末级任务本身均已通过，按当前依赖图预检能否一同交付。 |
| `{"id":"replay"}` | 查看完整任务和相关依赖，决定应补测试、修改证据还是重新打开。 |

省略 candidates 时，预检自动选择有证据且状态为 review 的有效末级任务，跨页检查依赖。显式传入 [] 表示不选任何任务。显式列表最多接收 5000 项，返回 `preview: true`、当前项目版本、可通过依赖检查的 `eligible` 和仍受阻的 `held`。既有完成项仍参与计算。要撤回失效证据，先实际重开相关任务。预检只在内存里计算，不能验证外部测试或写入完成状态。DeepSeek Harness 的 agentgraph 工具使用 JSON 字符串传 candidates 和 targets。

只修改发生变化的字段。更新检查点时省略 `deps`，传空数组会清空前置条件。助手应记录相对路径，含空格时用反引号括起。核对仓库活动使用独立的本地标记，绑定项目和完整提交哈希，或工作区文件的一次元数据变化。活动核对不产生任务事件，不随任务 JSON 导出。仅在该活动仍处于扫描窗口和提醒范围内时可撤销。

## 技术与验证

React、TypeScript、Lucide、esbuild 与自定义 SVG 分支布局。Node 内置 SQLite 和 stdio 服务，运行时不需要额外数据库进程。[Beads](https://github.com/gastownhall/beads) 的依赖查询、任务认领与版本管理值得复用，但采用 Dolt。此版本直接实现所需子集，以便在本机统一管理层次验收、人工变更前后值和会话租约，降低部署依赖。代价是没有跨机同步或数据库分支合并。

执行 `npm ci`、`npm run build`、`npx tsc`、`npm test`、`node test/browser.mjs`、`node test/widget-browser.mjs`。安装插件的真实环境可额外执行 `pwsh -File test/package.ps1 -Bundle Lite` 和 `pwsh -File test/package.ps1 -Bundle Windows-x64`。浏览器测试默认使用已安装 Chrome，也可设置 CHANNEL=msedge。详见 [验收与性能报告](../VALIDATION.md)。

