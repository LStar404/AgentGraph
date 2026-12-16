<p align="center">
  <img src="plugins/agentgraph/assets/icon.svg" width="64" height="64" alt="">
</p>
<h1 align="center">AgentGraph</h1>
<p align="center"><strong>在 Codex、Antigravity 和 DeepSeek Harness 里追踪项目交付</strong></p>
<p align="center">
  <strong>简体中文</strong> · <a href="docs/english.md">English</a> · <a href="docs/japanese.md">日本語</a>
</p>
<p align="center">
  <a href="https://makery666.github.io/AgentGraph/?lang=zh#demo">交互演示</a> ·
  <a href="#快速安装">快速安装</a> ·
  <a href="https://github.com/makerY666/AgentGraph/releases/latest">下载插件</a> ·
  <a href="VALIDATION.md">验收记录</a> ·
  <a href="LICENSE">MIT</a>
</p>

**仓库多了 3 个提交，交付进度怎么还停在原地？** 可能是助手漏记了进度，也可能是代码已经合并，回放测试还没通过。AgentGraph 把任务依赖、验收记录和完成数放在一张本地任务图里，方便你决定该补记录，还是先解决阻塞。

[![模拟提交后完成数保持不变，补齐历史数据并完成校准后，预报评估解锁](docs/images/handoff-zh.gif)](https://makery666.github.io/AgentGraph/?lang=zh#demo)

## 快速安装

选用一个平台即可。安装包已包含编译好的界面，请用发行页的同名 `.sha256` 文件核对下载。三个平台各自保存项目，同一平台内的多个对话可以共用同一项目的任务树。

| 平台 | 下载 | 从哪里打开 |
| :--- | :--- | :--- |
| Codex 桌面版 | [通用包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex.tar.gz) | 点击左栏置顶的「AgentGraph · 项目进度」，再选择项目 |
| Antigravity 2.34+ | [插件包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Antigravity.tar.gz) | 从左栏插件或侧面板打开，也可以展开消息里的实时卡片 |
| DeepSeek Harness 0.3 系列 | [组合包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz) | 点击左栏总览，或点击已有对话输入框下方的进度栏 |

### 复制给你的助手

展开对应平台，复制整段提示词发给能操作本机的助手。也可以直接跳到[手动安装](#手动安装)。

<details>
<summary><strong>Codex · 安装并置顶看板</strong></summary>

复制这一段，在桌面端发送一次。安装和创建置顶对话会使用 Codex，今后点击入口本身不调用模型。

```text
请从 https://github.com/makerY666/AgentGraph 安装 AgentGraph 到当前用户的 Codex。先检查现有同名插件、Node.js 24+ 和 Codex CLI，保留其他配置。使用 codex plugin marketplace add makerY666/AgentGraph 和 codex plugin add agentgraph@agentgraph-local，已有插件源则复用。确认两个工具可用后，请创建并置顶「AgentGraph · 项目进度」看板，已有入口则复用。用本机 graph_read 的 overview 打开右侧总览。验证置顶和连接状态。不要代我信任 Hooks，也不要发布或上传项目数据。
```

</details>

<details>
<summary><strong>Antigravity · 交给 Gemini 安装</strong></summary>

将这一段发给能访问本机的 Antigravity 助手。

```text
请从 https://github.com/makerY666/AgentGraph 的最新 Release 下载 AgentGraph-Antigravity.tar.gz 和对应 .sha256，核对后解压，检查 Node.js 24+。在解压后的 agentgraph 目录运行 node install.mjs。核对当前用户的 Antigravity 全局插件目录、MCP 连接和 AgentGraph 项目总览入口。只使用本机 Antigravity 工作区，不要导入 Codex 数据或修改其他插件。若缺少界面操作权限，请说明尚未验证的部分。
```

</details>

<details>
<summary><strong>DeepSeek Harness · 安装并启用</strong></summary>

安装时选与日常使用相同的配置。桌面端的配置由桌面应用管理。

```text
请下载 https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz 和同名 .sha256 文件，验证校验值。桌面版进入「插件 → 添加插件旁的下拉菜单 → 安装第三方插件」，将下载的 .tgz 绝对路径填入「包名或地址」，安装后点「立即启用」。已有 1.5.3 时先移除旧插件，保留任务数据库。若只使用 DSH Web，则运行 dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz 并重新加载 Web 配置。确认左栏和已有项目对话下的进度入口。不要修改其他配置或发起收费模型调用。
```

</details>

### 手动安装

<details>
<summary><strong>Codex · 命令行、通用包与 Windows 安装包</strong></summary>

**Codex** 需要 [支持插件的 Codex](https://developers.openai.com/plugins/build/plugins)、Git 和 Node.js 24+。在终端中运行下面两行。

```sh
codex plugin marketplace add makerY666/AgentGraph
codex plugin add agentgraph@agentgraph-local
```

也可以解压通用包，保留隐藏的 `.agents` 目录，在该目录运行 `node install.mjs`。这种方式请保留插件源目录。首次在 Codex 发送「创建并置顶 AgentGraph 项目进度看板」。这是置顶对话，切换后手动选项目，左上角返回键回到原对话。客户端未提供对话管理工具时，可以直接使用总览链接。

Windows 用户还可下载 [自带 Node 的 x64 包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex-Windows-x64.zip) 或 [Lite 包](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-Codex-Lite.zip)，完整解压后双击 **一键接入 Codex.cmd**。两者都要求可执行 `codex` 命令。不要与 Git 插件源重复安装。兼容包会增加本地快捷方式与 PowerShell 终端入口 `~\agp`。发行包未签名，请核对校验文件。

</details>

<details>
<summary><strong>Antigravity · 桌面插件</strong></summary>

**Antigravity** 解压专用包后，在含有 `plugin.json` 的目录执行 `node install.mjs`。也可从源码根目录执行 `node antigravity/install.mjs`。按需重启插件 MCP 服务或重新打开客户端。使用 [官方 MCP Apps](https://antigravity.google/docs/mcp-apps/)，无须 Powertools。卡片跟随消息滚动，持续监控请用侧面板。CLI 和 IDE 仅提供文本工具。[详细说明](antigravity/README.md)

</details>

<details>
<summary><strong>DeepSeek Harness · 桌面版与网页版</strong></summary>

**DeepSeek Harness 桌面版**（已在 Windows 0.3.0-rc.3 实测）

1. 下载 [AgentGraph-DeepSeek.tgz](https://github.com/makerY666/AgentGraph/releases/latest/download/AgentGraph-DeepSeek.tgz)，无需解压。打开左栏「插件」，点「添加插件」旁的下拉箭头，选择「安装第三方插件」。
2. 把压缩包的完整本地路径粘贴到「包名或地址」，点「安装」，确认版本为 **1.5.4**，再点「立即启用」。如果旧版 1.5.3 点开只显示 `{}`，请在插件详情中先卸载旧插件，保留任务数据库，再装新版。
3. 点左栏 **AgentGraph** 看总览。已有项目会话的输入框下方约每 3 秒检查一次进度，点击进入对应项目。空白新会话可能还没有进度栏。同一工作区的多个会话共用任务树。想分别追踪不同项目，请在 DSH 里为每个项目选择自己的工作区。
4. 在「插件 → 已安装插件」里切换 **dsh-agentgraph**。停用后侧栏入口、进度栏和工具一起卸载，重新启用保留进度。

**DeepSeek Harness Web** 在下载目录执行下面的[组合包安装命令](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md)，保留下载文件以备重装。桌面版和 Web 版需要分别启用，工具名为 `agentgraph`。

```sh
dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz
```

</details>

### 创建第一张任务图

安装后，在项目对话中发送下面这段话。也可以直接在看板上创建或编辑任务。

```text
用 AgentGraph 按现有计划建立任务树，复用已有任务编号。列出哪些工作可以并行、哪些需要等待。完成里程碑时记录测试证据、阻塞和下一步。
```

## 从一项阻塞追到整条依赖

在虚构的「潮汐」海岸观测平台里，12 个站点已经接入，其中两个站点的历史数据缺少时间戳。**潮位校准可以先做，预报误差评估仍要等历史回放通过。**

在[交互演示](https://makery666.github.io/AgentGraph/?lang=zh#demo)中点「模拟提交」，完成数仍是 **1/4**。先做潮位校准，点开预报误差评估，就能看到还缺哪项结果。补齐时间戳后，评估才会解锁。刷新页面可重置演示。

![潮汐项目的完整任务图，包含 4 个阶段、16 个工作包和 64 项交付](docs/images/coast.png)

| 想确认什么 | 在图里怎么看 |
| :--- | :--- |
| 28 / 64 是怎么算的？ | 只统计未取消的末级交付。父阶段不重复计数，已归档的规划单独显示。 |
| 哪些任务真的通过了验收？ | 点开完成项查看填写的测试结果、提交或其他证据。插件要求填写证据，仍需你判断它是否满足验收条件。 |
| 两个助手同时更新会怎样？ | 过期版本无法覆盖新记录。可以查看历史、编辑任务或重新打开已完成项。 |

[查看窄面板示例](docs/images/card.png)

## 刷新与停用

**谁来更新进度？** 你或助手写入任务后，总览与任务图约每 2 秒检查一次，重新获得焦点时立即检查。安装前打开的旧对话可能没有加载工具，遇到这种情况可以在新对话里接续，或手工更新。

**代码变了，进度为什么没变？** 只有 Codex 总览会对照仓库活动与任务更新时间。发现较新的提交、已跟踪文件变动或常见的 `PROGRESS.md` 更新时，会提示核对。仓库活动不会自动增加交付数，无关改动也可能触发提示。

<details>
<summary><strong>查看检查频率与可选提醒</strong></summary>

工作区变化约每 12 秒检查一次，修改时间最多取 80 个改动文件。未跟踪文件不计入 Git 数量。可在 Codex 的钩子设置中自行审核会话提醒和活动记录，它们不保存提示词或会话原文。

</details>

**如何停止更新？** 关闭面板只隐藏视图。在对应平台的插件管理页停用整个插件即可停止该平台的更新，重新启用后保留进度。

<details>
<summary><strong>查看停用与卸载步骤</strong></summary>

Antigravity 在「插件 → 已安装 → AgentGraph → ⋯ → 禁用」操作，恢复时在详情页点「启用」。Codex 请切换整个插件。卸载时移除对应插件，DSH Web 可运行 `dsh plugin --profile web remove dsh-agentgraph`。Windows 兼容包可双击「移除 AgentGraph.cmd」。

</details>

## 数据与隐私

| 宿主 | 默认数据库 | 登记来源 |
| --- | --- | --- |
| Codex | `~/.agentgraph/graph.sqlite` | 使用工具登记的项目和手动创建的项目 |
| Antigravity | `~/.agentgraph/hosts/antigravity/graph.sqlite` | 本机 `~/.gemini/config/projects` 中可用的本地项目目录、工具和手动创建 |
| DeepSeek Harness | `~/.agentgraph/hosts/deepseek/graph.sqlite` | DSH 工作区、工具和手动创建 |

SQLite 文件、备份和导出包含明文。插件不自行上传数据，助手调用工具时的输入和返回值会进入相应宿主的模型上下文。请勿录入密钥。Codex 使用本机回环端口 47321，Antigravity 使用本地 MCP，DSH 使用宿主本地路由。仅建议在可信单用户环境使用。卸载插件保留数据库。删除数据前请单独备份，避免影响其他平台。

## 开发与验证

<details>
<summary><strong>本地构建与测试命令</strong></summary>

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
node test/site.mjs
```

</details>

[命令与数据格式](docs/reference.md) · [验收范围](VALIDATION.md) · [生成虚构示例图](test/demo.mjs) · [反馈问题](https://github.com/makerY666/AgentGraph/issues)

反馈问题时请注明宿主版本、操作系统、复现步骤和预期结果，截图请遮盖真实项目名与个人信息。

## 许可与反馈

AgentGraph 自有代码采用 [MIT 许可](LICENSE)。第三方依赖保留各自的许可声明。涉及敏感数据的问题请按[私下报告说明](SECURITY.md)反馈。
