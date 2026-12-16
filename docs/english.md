# AgentGraph

**Start a new chat without rebuilding the project plan from memory.** See which tasks can run, which tests passed and what the last agent left unfinished. Each host keeps its own local SQLite database. Chats in the same host can pick up the same project without mixing it with work from another host.

[Try the interactive handoff](https://makery666.github.io/AgentGraph/?lang=en) · [MIT license](../LICENSE) · [Report a problem privately](../SECURITY.md)

Restore two missing timestamps, run a calibration and see what unlocks. The demo uses fictional data and resets on refresh. In the plugin, progress reflects checkpoints written by you or an agent. A commit alone never marks a task complete.

[![Four fictional tasks show how restoring the replay and calibrating tides unlocks evaluation](images/handoff-en.gif)](https://makery666.github.io/AgentGraph/?lang=en#demo)

[See the full 64-deliverable example rendered by the plugin](images/coast.png)

## Quick start

Download the matching [release](https://github.com/makerY666/AgentGraph/releases/latest) and compare its SHA-256 before installation. Prebuilt views are included. For the portable installers, use Node.js 24 or later.

**Codex Desktop** with Git and a plugin-capable Codex CLI

```sh
codex plugin marketplace add makerY666/AgentGraph
codex plugin add agentgraph@agentgraph-local
```

Ask Codex once to “Create and pin the AgentGraph project dashboard.” Open that pinned conversation, then select a project. The link inside the conversation reopens the live panel. Pinning requires the desktop conversation tools.

**Antigravity App 2.34+** — extract `AgentGraph-Antigravity.tar.gz`, then run `node install.mjs` inside the extracted agentgraph folder. Open AgentGraph from Plugins or the side pane. Progress cards are inline in chat. Restart the plugin MCP server after an update.

**DeepSeek Harness** — open Plugins → Add plugin dropdown → Install third-party plugin. Paste the full local path to `AgentGraph-DeepSeek.tgz`, install and enable it. If 1.5.3 shows an empty object, uninstall the old plugin first and install 1.5.4. Toggle `dsh-agentgraph` in Installed Plugins. Conversations sharing a workspace share one graph. Blank drafts may have no progress indicator. For Web, run `dsh plugin --profile web add ./AgentGraph-DeepSeek.tgz` for the Web profile. Open the sidebar panel or click the progress indicator below an existing conversation's composer.

Ask the assistant to “Initialize AgentGraph from the project plan, reuse existing task IDs, and record checkpoints, blockers and verified results as work progresses.” You can edit tasks directly. An agent needs the tools loaded in its session to write updates. Repository changes are separate signals in the Codex overview and never constitute completion evidence on their own.

Disable AgentGraph in the host to stop its updates. Closing a tab only hides the view. Databases and exports are local plaintext. Model-visible tool output is subject to the host's data handling. Keep secrets out of the graph. See [verification notes](../VALIDATION.md) for tested surfaces and limitations.
