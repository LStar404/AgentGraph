# AgentGraph 验收范围

1.5.5 新增 Codex CLI 进度技能。Windows x64 隔离测试使用 Codex CLI 0.178.0 实际安装插件，创建临时会话并通过 Codex 的 MCP 接口读取预置任务，验证停用和恢复。未发起模型对话。示例项目的终端和图形界面均为 28/64。组合包经过自动化回归，以下桌面手工测试保留原版本记录。

Windows x64 本机验证，Node.js 24、Chrome。安装和使用不要求单独的数据库服务。Codex 和 Antigravity 插件版本 1.5.3，DeepSeek Harness 插件版本 1.5.4。桌面实测使用临时样例，结束后清理样例并恢复启用状态。自动化测试使用隔离数据。

| 检查范围 | 已验证 | 尚未覆盖 |
| --- | --- | --- |
| Codex 0.178.0 | 通过实际 CLI 注册 Git 源、安装和检查工具。桌面端创建并核对置顶对话。浏览器端切换项目、同步、离线恢复、编辑和版本冲突。Windows 两个 ZIP 安装、交替停用恢复、升级后旧启动配置重连、卸载 | 不同版本的桌面菜单位置、已开旧对话的工具热加载、所有可选 Hooks 的人工信任流程 |
| Antigravity App 2.41.1 | 桌面应用左栏出现 AgentGraph，可进入项目图并返回。实机总览从 0/1 自动更新到 1/1，禁用后插件进程退出，启用后恢复 1/1。自动化用真实 stdio 服务和模拟宿主 iframe 测试卡片实时刷新、展开和收起 | 卡片在实际 Gemini 回复中的渲染、所有平台的升级热重载 |
| DeepSeek Harness 0.3.0-rc.3 | 桌面插件管理安装 .tgz，先复现 1.5.3 空白页，再更新 1.5.4。总览自动加载，已有会话进度栏跟随任务变化，点击后任务图从 1/2 刷新至 2/2。原生停用后两处入口消失，重新启用后保留 2/2。另用随附的 CLI 在隔离的 Web 配置安装组合包。测试会话通过宿主工具写入，浏览器实际显示侧栏和输入框下进度，点击可进对应任务图、返回总览 | 空白草稿不显示进度栏，未测试远程和多人部署 |
| 共用核心 | 14 组 Node 测试涵盖依赖、环、证据、冲突、并发、恢复、停用保护等。浏览器实测 1,000 个节点及窄屏深浅主题。三份发布包在同一目录使用相同任务编号，核对数据隔离 | 长期压力、断电恢复和 macOS / Linux 实机 |

[Windows、macOS 和 Linux 自动化检查](https://github.com/makerY666/AgentGraph/actions/workflows/portable.yml) 包含构建、三端数据隔离和浏览器测试。Linux 还从公开 GitHub 源执行 Codex 安装。宿主桌面应用的手动验收范围见上表。

## 复测

先按 [README](README.md) 构建三个包。以下验证命令需要本地安装 Codex CLI、Chrome，Windows ZIP 测试还需要 PowerShell 7。

```sh
node test/portable.mjs
node test/git-install.mjs
node test/browser.mjs
node test/widget-browser.mjs
node test/overview-browser.mjs
node test/antigravity.mjs
node test/deepseek.mjs
node test/host-isolation.mjs
```

DeepSeek 自动化回归测试在最小宿主中加载发布包，模拟桌面转发和 Web 内嵌两种请求，检查停用后旧工具及页面处理器拒绝操作，并核对重连后数据。实机检查使用本地写入，不消耗模型额度。

Git 安装测试将测试进程内的示例 GitHub 地址映射到新建的本地 Git 仓库，使用真实 `codex plugin marketplace add` 流程。公开仓库推送时 CI 另做公开源安装检查。总览测试先修改进度文件并核对完成数保持不变，再写检查点、提交验收证据，并模拟断网重连。独立 Git 回归测试在临时仓库提交并修改文件，确认总览显示提交与变更数量，且任务须另行提交验收证据才会计入完成数。

```powershell
npm run package:win
pwsh -File test/package.ps1 -Bundle Lite
pwsh -File test/package.ps1 -Bundle Windows-x64
```

## 如何解读

这些结果说明被测环境下的功能与集成表现。没有证据证明插件可以提高模型正确率、降低 token 使用量或保证每个会话都会主动更新。可选的 `test/ab.mjs` 会消耗模型额度，常规测试不会运行它。
