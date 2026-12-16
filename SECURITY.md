# Reporting a security issue

[Send a private report to the maintainer](https://github.com/makerY666/AgentGraph/security/advisories/new). Include the plugin version, operating system, host and the smallest reproducible example using fictional tasks. Keep tokens, chat transcripts, local databases and private project paths out of public issues.

## Local data and access

AgentGraph is designed for a trusted, single-user computer. Task notes, history, backups and exports are plaintext. A host may send tool inputs and results to its model. Do not store credentials in tasks.

- Codex uses a local SQLite store and a loopback preview on port 47321 by default. Its overview checks registered folders for Git activity and progress document timestamps. Hooks are optional.
- Antigravity uses a local stdio MCP server. It reads local workspace directory entries and stores its graph under `~/.agentgraph/hosts/antigravity`.
- DeepSeek Harness uses the host workspace registry and a local plugin route. Its store is under `~/.agentgraph/hosts/deepseek`.
- The public demo uses fictional tasks in the browser and has no connection to these stores.

Disable the plugin in the affected host to stop its tools. Closing a view only hides it. Preserve the original database if you need to investigate unexpected edits.
