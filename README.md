# AgentGraph

**仓库又多了 3 个提交，为什么交付进度还是 0？**

可能是 Agent 忘了更新任务，也可能是代码合并了，端到端回放还没通过。两个情况需要你做的事完全不同。

AgentGraph 是 **Codex、Antigravity 和 DeepSeek Harness** 的本地任务图插件。适合几个模块并行开发、验收条件互相依赖的项目。

- **分清漏记和没做完。** Codex 总览并排显示最近提交、已跟踪文件的变化和任务更新时间。仓库进展晚于任务记录时，提示「任务待核对」，交付数保持不变。
- **找出交付卡在哪。** 比如校准完成了，误差评估还在等两座站点的历史数据。沿依赖线找到缺失的前置项，就知道该先解决什么。
- **让完成数有据可查。** 父阶段和子任务不会重复计数。点开已完成的任务可以看记录的测试结果或提交。插件要求填写证据，证据是否足以验收仍由你判断。

如果只是修一个小 bug，宿主自带的计划通常就够了。

**[免安装体验 · 模拟一次提交](https://makery666.github.io/AgentGraph/?lang=zh#demo)**　[安装提示词](#复制给你的助手) · [下载插件](https://github.com/makerY666/AgentGraph/releases/latest) · [验收记录](VALIDATION.md)

**Code landed. What’s still blocking delivery?** Trace a blocked milestone to its dependencies and inspect the evidence behind the count. [Interactive demo](https://makery666.github.io/AgentGraph/?lang=en) · [English quick start](docs/english.md)

[![四个任务的模拟演示，从补齐时间戳到解锁预报评估](docs/images/handoff-zh.gif)](https://makery666.github.io/AgentGraph/?lang=zh#demo)

## 代码写完了，为什么还有任务在等？

虚构项目 **潮汐 · 海岸观测平台** 有 4 个阶段、16 个工作包和 64 项交付。数据接入已经完成，历史回放还缺两个站点的时间戳。建模组可以继续做潮位校准，误差评估需要等两个依赖都通过。

在[四项任务的交互演示](https://makery666.github.io/AgentGraph/?lang=zh#demo)里点「模拟提交」，观察提示和计数。再补齐时间戳、完成校准，看看误差评估在哪一步解锁。演示只使用虚构数据，刷新即可复原。

下图是插件实际渲染的完整示例，点开可放大查看。

![虚构的潮汐海岸观测平台，展示四个阶段、任务分支和验收详情](docs/images/coast.png)

<table><tr><td width="41%"><img src="docs/images/card.png" alt="窄面板里同时显示当前工作、阻塞和可执行任务"></td><td>

**看清真实进度**<br>
已完成 28 / 64 项。只统计未取消的末级交付，父任务不重复计数，规划归档分开显示。标记完成需要填写证据。

<br><br>**从中断处继续**<br>
点开一个任务就能看验收条件、负责人、上次验证到哪里、接下来做什么。跨会话复用同一棵树，按需要读取当前分支。

<br><br>**发现遗漏与冲突**<br>
查看依赖和未完成任务。两位协作者同时编辑同一任务时，过期版本不能覆盖新记录。用户也能直接编辑、重开和查阅历史。

<br><br>**识别进度滞后**<br>
Codex 总览分别显示任务更新时间和仓库变化。代码有改动而任务没有同步时，会提醒你核对。

</td></tr></table>

## 选择你的平台

| 平台 | 安装 | 日常查看 |
| --- | --- | --- |
| Codex Desktop | [通用插件](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex.tar.gz) 或以下 GitHub 命令 | 左栏「已置顶 → AgentGraph · 项目进度」选项目。关掉面板后点置顶对话里的总览链接 |
| Antigravity App 2.34+ | [Antigravity 插件](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Antigravity.tar.gz) | 左栏「插件 → AgentGraph · 项目进度」，或对话侧面板的 ＋ 菜单。更新任务后，消息中有可展开的实时卡片 |
| DeepSeek Harness 0.3 系列 | [DSH 组合包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz) | 左栏 AgentGraph 打开总览。已有项目对话的输入框下方显示进度、当前任务和阻塞，点击进入项目图 |

**三个平台独立存储。** 同一目录在三个平台上分别建树、分别维护。同一平台内，指向同一仓库的不同对话可以接续工作。安装包包含编译好的界面，普通用户无需拉取前端依赖。

### 复制给你的助手

**Codex**　复制这一段，在桌面端发送一次。安装和创建置顶对话会使用 Codex，今后点击入口本身不调用模型。

```text
请从 https://github.com/makerY666/AgentGraph 安装 AgentGraph 到当前用户的 Codex。先检查现有同名插件、Node.js 24+ 和 Codex CLI，保留其他配置。使用 codex plugin marketplace add makerY666/AgentGraph 和 codex plugin add agentgraph@agentgraph-local，已有插件源则复用。确认两个工具可用后，请创建并置顶「AgentGraph · 项目进度」看板，已有入口则复用。用本机 graph_read 的 overview 打开右侧总览。验证置顶和连接状态。不要代我信任 Hooks，也不要发布或上传项目数据。
```

**Gemini / Antigravity**　将这一段发给能访问本机的 Antigravity 助手。

```text
请从 https://github.com/makerY666/AgentGraph 的最新 Release 下载 AgentGraph-Antigravity.tar.gz 和对应 .sha256，核对后解压，检查 Node.js 24+。在解压后的 agentgraph 目录运行 node install.mjs。核对当前用户的 Antigravity 全局插件目录、MCP 连接和 AgentGraph 项目总览入口。只使用本机 Antigravity 工作区，不要导入 Codex 数据或修改其他插件。若缺少界面操作权限，请说明尚未验证的部分。
```

**DeepSeek Harness**　安装时选与日常使用相同的配置。桌面端的配置由桌面应用管理。

```text
请下载 https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz 和同名 .sha256 文件，验证校验值。桌面版进入「插件 → 添加插件旁的下拉菜单 → 安装第三方插件」，将下载的 .tgz 绝对路径填入「包名或地址」，安装后点「立即启用」。已有 1.5.3 时先移除旧插件，保留任务数据库。若只使用 DSH Web，则运行 dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz 并重新加载 Web 配置。确认左栏和已有项目对话下的进度入口。不要修改其他配置或发起收费模型调用。
```

### 手动安装

**Codex** 需要 [支持插件的 Codex](https://developers.openai.com/plugins/build/plugins)、Git 和 Node.js 24+。在终端中运行下面两行。

```sh
codex plugin marketplace add makerY666/AgentGraph
codex plugin add agentgraph@agentgraph-local
```

也可以解压通用包，保留隐藏的 `.agents` 目录，在该目录运行 `node install.mjs`。这种方式请保留插件源目录。首次在 Codex 发送「创建并置顶 AgentGraph 项目进度看板」。这是置顶对话，切换后手动选项目，左上角返回键回到原对话。客户端未提供对话管理工具时，可以直接使用总览链接。

Windows 用户还可下载 [自带 Node 的 x64 包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex-Windows-x64.zip) 或 [Lite 包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex-Lite.zip)，完整解压后双击 **一键接入 Codex.cmd**。两者都要求可执行 `codex` 命令。不要与 Git 插件源重复安装。兼容包会增加本地快捷方式与 PowerShell 终端入口 `~\agp`。发行包未签名，请核对校验文件。

**Antigravity** 解压专用包后，在含有 `plugin.json` 的目录执行 `node install.mjs`。也可从源码根目录执行 `node antigravity/install.mjs`。按需重启插件 MCP 服务或重新打开客户端。使用 [官方 MCP Apps](https://antigravity.google/docs/mcp-apps/)，无须 Powertools。卡片跟随消息滚动，持续监控请用侧面板。CLI 和 IDE 仅提供文本工具。[详细说明](antigravity/README.md)

**DeepSeek Harness 桌面版**（已在 Windows 0.3.0-rc.3 实测）

1. 下载 [AgentGraph-DeepSeek.tgz](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz)，无需解压。打开左栏「插件」，点「添加插件」旁的下拉箭头，选择「安装第三方插件」。
2. 把压缩包的完整本地路径粘贴到「包名或地址」，点「安装」，确认版本为 **1.5.4**，再点「立即启用」。如果旧版 1.5.3 点开只显示 `{}`，请在插件详情中先卸载旧插件，保留任务数据库，再装新版。
3. 点左栏 **AgentGraph** 看总览。已有项目会话的输入框下方约每 3 秒检查一次进度，点击进入对应项目。空白新会话可能还没有进度栏。同一工作区的多个会话共用任务树。想分别追踪不同项目，请在 DSH 里为每个项目选择自己的工作区。
4. 在「插件 → 已安装插件」里切换 **dsh-agentgraph**。停用后侧栏入口、进度栏和工具一起卸载，重新启用保留进度。

**DeepSeek Harness Web** 在下载目录执行下面的[组合包安装命令](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md)，保留下载文件以备重装。桌面版和 Web 版需要分别启用，工具名为 `agentgraph`。

```sh
dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz
```

## 记录、刷新与停用

1. 在项目会话告诉助手「用 AgentGraph 根据现有计划建立任务树，复用已有任务编号，完成里程碑时记录测试证据和下一步」。无需把整段对话导入插件。也可在看板创建和编辑任务。
2. **完成度取决于实际写入。** 助手调用工具或你手工修改后，总览与任务图约每 2 秒检查一次，重新获得焦点时立即检查。模型是否主动调用工具由宿主、技能和会话决定。安装前已打开的会话可能缺少新工具。工具缺失时可在新对话接续，或手动更新。证据字段由填写人负责。
3. Codex 打开总览时，本地服务会检查已登记项目的 Git 提交、已跟踪文件变化和常见 `PROGRESS.md` 修改时间。工作区改动约每 12 秒检查一次，时间取至多 80 个改动文件。未跟踪文件不计入 Git 数量。仓库变化不会自动勾选交付。可在 Codex 的 Hooks 设置里自行审核可选会话提醒和活动记录。它们不保存提示词或会话原文。
4. **收起面板只影响显示。** 在各宿主的插件管理页停用 AgentGraph 可停止该宿主的更新，重新启用时保留进度。Antigravity 在「插件 → 已安装 → AgentGraph → ⋯ → 禁用」操作，恢复时在详情页点「启用」。Codex 请切换整个插件。卸载时移除对应插件，DSH Web 可运行 `dsh plugin --profile web remove dsh-agentgraph`。Windows 兼容包可双击「移除 AgentGraph.cmd」。

## 数据与隐私

| 宿主 | 默认数据库 | 登记来源 |
| --- | --- | --- |
| Codex | `~/.agentgraph/graph.sqlite` | 使用工具登记的项目和手动创建的项目 |
| Antigravity | `~/.agentgraph/hosts/antigravity/graph.sqlite` | 本机 `~/.gemini/config/projects` 中可用的本地项目目录、工具和手动创建 |
| DeepSeek Harness | `~/.agentgraph/hosts/deepseek/graph.sqlite` | DSH 工作区、工具和手动创建 |

SQLite 文件、备份和导出包含明文。插件不自行上传数据，助手调用工具时的输入和返回值会进入相应宿主的模型上下文。请勿录入密钥。Codex 使用本机回环端口 47321，Antigravity 使用本地 MCP，DSH 使用宿主本地路由。仅建议在可信单用户环境使用。卸载插件保留数据库。删除数据前请单独备份，避免影响其他平台。

## 开发与验证

使用 Node.js 24+、Git 和系统 tar。浏览器测试使用 Chrome。提交界面修改时一并提交 `plugins/agentgraph/dist`。

```sh
npm ci
npm run build
npx tsc --noEmit
npm test
node native/package.mjs
node antigravity/install.mjs --package
node deepseek/package.mjs
node test/host-isolation.mjs
node test/antigravity.mjs
node test/deepseek.mjs
node test/overview-browser.mjs
```

[命令与数据格式](docs/reference.md) · [验收范围](VALIDATION.md) · [生成虚构示例图](test/demo.mjs) · [反馈问题](https://github.com/makerY666/AgentGraph/issues)

反馈问题时请注明宿主版本、操作系统、复现步骤和预期结果，截图请遮盖真实项目名与个人信息。

## 许可与反馈

AgentGraph 自有代码采用 [MIT 许可](LICENSE)。第三方依赖保留各自的许可声明。涉及敏感数据的问题请按[私下报告说明](SECURITY.md)反馈。
