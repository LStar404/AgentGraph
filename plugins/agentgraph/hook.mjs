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
try {
  if (!disabled() && existsSync(join(home, "graph.sqlite"))) {
    let body = "";
    process.stdin.setEncoding("utf8");
    for await (let part of process.stdin) {
      body += part;
      if (body.length > 2e6) break;
    }
    if (disabled()) throw Error("disabled");
    let e = JSON.parse(body);
    let { id: p } = identify(e.cwd),
      db = open();
    if (project(db, p) && e.session_id) {
      const event = e.hook_event_name;
      const sub = event.startsWith("Subagent");
      const id = sub ? e.agent_id : e.session_id;
      if (event === "PostToolUse") {
        const last = db
          .prepare(
            "SELECT json_extract(data,'$.last') AS at FROM agents WHERE p=? AND id=?",
          )
          .get(p, id)?.at;
        if (last && Date.now() - Date.parse(last) < 45000) process.exit(0);
      }
      if (id)
        tx(db, () =>
          presence(
            db,
            p,
            {
              id,
              name: sub ? e.agent_type || id : "Codex " + id.slice(-6),
              role: sub ? "subagent" : "main",
              session: e.session_id,
              parent: sub ? e.session_id : "",
            },
            event,
          ),
        );
      if (event === "SessionStart" || event === "UserPromptSubmit") {
        const s = query(db, p, {}, id);
        const ids = [
          ...new Set(
            [...s.mine, ...s.resume, ...s.ready].slice(0, 4).map((t) => t.id),
          ),
        ];
        console.log(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: event,
              additionalContext:
                "AgentGraph project revision " +
                s.revision +
                ". For substantial work use graph_read, record changed scope, meaningful checkpoints and blockers via graph_update as they occur, and verify before completion. Task IDs: " +
                ids.join(", "),
            },
          }),
        );
      }
    }
  }
} catch {}
