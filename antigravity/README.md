# AgentGraph · Antigravity App

需要 Antigravity App 2.34+、Node.js 24+。在本文件所在目录执行 `node install.mjs`，即可复制插件到当前用户的 `~/.gemini/config/plugins/agentgraph`。使用源码时也可以在仓库根目录执行 `node antigravity/install.mjs`。重开应用，在「自定义 → 已安装」确认 AgentGraph 已启用。

- 在左栏「插件」打开「AgentGraph · 项目进度」，选择已登记项目。在对话旁的「＋」菜单也能打开。
- 在项目中告诉 Gemini「用 AgentGraph 初始化当前项目，按真实交付拆分任务并记录检查点」。更新工具会返回实时卡片，点击展开，再点「收起进度图」。卡片随消息滚动，需要常驻时用侧面板。
- 通过「自定义 → 已安装」停用或卸载。若手动安装目录仍保留，可在退出应用后只移除上面的 agentgraph 文件夹。升级备份保留在安装器打印的目录。任务数据在 `~/.agentgraph/hosts/antigravity`。总览读取本机 `~/.gemini/config/projects` 中的本地文件夹和项目名，不导入其他平台的任务或会话。
- 通过本地 MCP 标准输入输出通信，不修改 Antigravity 或 Powertools。任务信息由助手主动提交，调用工具可能由宿主提示授权。CLI 和 IDE 仅支持文本工具。
