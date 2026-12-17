// No transcript or prompt is persisted. Hooks are advisory.
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  open,
  home,
  identify,
  project,
  presence,
  tx,
  disabled,
} from "./graph.mjs";
import { query } from "./context.mjs";
import { fileURLToPath } from "node:url";

const interval = 150000;
// Codex can pool MCP processes without forwarding a thread ID. Only credit
// a completed call whose receipt exists in this exact project.
function confirmedWrite(db, p, e) {
  if (
    e.hook_event_name !== "PostToolUse" ||
    !/^mcp__[^ ]*agentgraph[^ ]*__graph_update$/.test(e.tool_name) ||
    e.tool_response?.isError ||
    e.tool_input?.parentAgent
  )
    return;
  try {
    const { receipt } = JSON.parse(e.tool_response.content[0].text);
    if (!Number.isSafeInteger(receipt?.seq)) return;
    const row = db
      .prepare("SELECT data FROM events WHERE p=? AND seq=?")
      .get(p, receipt.seq);
    if (!row) return;
    const event = JSON.parse(row.data);
    if (
      event.at === receipt.at &&
      event.channel === "mcp" &&
      !event.parentAgent
    )
      return event.at;
  } catch {
    /* Older servers do not issue receipts. */
  }
}
const age = (at) => Date.now() - (Date.parse(at) || 0);
function hint(event, message) {
  if (!disabled())
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: event,
          additionalContext: message,
        },
      }),
    );
}
function handle(e) {
  if (disabled() || !e.session_id || !e.cwd) return;
  const event = e.hook_event_name,
    sub =
      event.startsWith("Subagent") ||
      (event === "PostToolUse" && e.agent_id && e.agent_id !== e.session_id);
  const id = sub ? e.agent_id : e.session_id;
  if (!id) return;
  const start = event === "SessionStart" || event === "UserPromptSubmit";
  const { id: p } = identify(e.cwd);
  const db = existsSync(join(home, "graph.sqlite")) ? open() : null;
  try {
    if (!db || !project(db, p)) {
      if (event === "UserPromptSubmit")
        hint(
          event,
          "For substantial multi-stage work with AgentGraph available, graph_read the workspace and initialize the plan with graph_update. Skip small requests and disabled or denied tracking.",
        );
      return;
    }
    const remind = tx(db, () => {
      const prior = JSON.parse(
        db.prepare("SELECT data FROM agents WHERE p=? AND id=?").get(p, id)
          ?.data || "{}",
      );
      const post = event === "PostToolUse";
      if (start && !prior.compacted && age(prior.lastHint) < interval)
        return false;
      const child = sub || prior.role === "subagent";
      const write = confirmedWrite(db, p, e);
      const newer =
        write &&
        (!prior.lastWrite || Date.parse(write) > Date.parse(prior.lastWrite));
      const due =
        post &&
        !write &&
        (prior.compacted ||
          (age(prior.lastHint) >= interval &&
            age(prior.lastWrite) >= interval));
      if (post && !due && !newer && age(prior.last) < 45000) return false;
      presence(
        db,
        p,
        {
          id,
          name: child
            ? e.agent_type || prior.name || id
            : "Codex " + id.slice(-6),
          role: child ? "subagent" : "main",
          session: child ? id : e.session_id,
          parent: child
            ? prior.parent || (id !== e.session_id ? e.session_id : "")
            : "",
          ...(newer ? { lastWrite: write, checkpointDue: false } : {}),
          ...(start || due
            ? {
                lastHint: new Date().toISOString(),
                compacted: false,
                checkpointDue: due,
              }
            : event === "PreCompact"
              ? { compacted: true }
              : {}),
        },
        event,
      );
      return start || due
        ? {
            bridge:
              !prior.lastHint ||
              prior.compacted ||
              age(prior.lastHint) > 1800000,
          }
        : null;
    });
    if (!remind) return;
    const s = query(db, p, {}, id);
    const ids = [
      ...new Set(
        [...s.mine, ...s.resume, ...s.ready].slice(0, 4).map((t) => t.id),
      ),
    ];
    const bridge = fileURLToPath(new URL("./session.mjs", import.meta.url));
    hint(
      event,
      "AgentGraph r" +
        s.revision +
        " [" +
        ids.join(",") +
        "]. Read once on resume. Batch real milestones, tests or blockers via graph_update. Skip small tasks or if off/denied." +
        (remind.bridge
          ? " Missing tools in enabled old sessions only: node " +
            JSON.stringify(bridge) +
            " read [ID] or update (versioned JSON array on stdin)."
          : ""),
    );
  } finally {
    db?.close();
  }
}
try {
  if (!disabled()) {
    let body = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) {
      body += chunk;
      if (body.length > 2e6) throw Error("too large");
    }
    handle(JSON.parse(body));
  }
} catch {
  /* A hook failure must not prevent the host from working. */
}
