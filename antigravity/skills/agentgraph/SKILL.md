---
name: agentgraph
description: 维护多阶段项目的本地任务树、显示项目进度和阻塞、恢复跨会话检查点。Use AgentGraph for multi-stage work and explicit progress requests.
---

Use the AgentGraph tools on this server with the current workspace's absolute path. Do not guess a project from recency. If no workspace is selected, graph_panel without arguments opens the project list. Do not scan conversations or copy their contents into tasks.

Task completion does not accept a project. Preserve the scope of test evidence, use review for outstanding checks, and address failed or stale acceptance. For a substantial project, read graph_read once, check user changes and resume existing task IDs. For an uninitialized project use graph_update with a short project name, goal and a batch of changes representing the actual plan. Use stable IDs, parent, deps, title and acceptance. Set source to user for explicit requirements. Supply version for edits, use claim for active work, record blockers, and only mark done with evidence. Batch meaningful milestones with next steps and handoffs. Do not log every tool call. Use a distinct agent name per worker. Re-read conflicts before merging.

For a live status card use graph_monitor. graph_update already renders a live card, so do not immediately call graph_monitor again. Use graph_panel for an explicit sidebar request. Do not open a browser. Skip tracking when stopped, unavailable or denied. Never enable the plugin, queue writes, or backfill on your own.
