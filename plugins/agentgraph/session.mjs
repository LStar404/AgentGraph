// Explicit Codex session transport. Uses the same switch, project identity,
// version checks, evidence requirements and transaction as the MCP tools.
import {
  check,
  disabled,
  identify,
  open,
  project,
  platform,
} from "./graph.mjs";
import { call } from "./context.mjs";

let db;
try {
  const [op, id, ...extra] = process.argv.slice(2);
  const thread = process.env.CODEX_THREAD_ID;
  const enabled = () =>
    check(
      platform === "codex" && !disabled(true),
      "AgentGraph 未启用，已停止。",
    );
  enabled();
  check(thread && thread !== "user", "仅供具有会话标识的 Codex 使用");
  check(
    !extra.length && (op === "read" || (op === "update" && !id)),
    "session.mjs read [ID] | session.mjs update < changes.json",
  );
  const path = process.cwd();
  const p = identify(path);
  const args = { path, agent: thread };
  if (op === "update") {
    let input = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) {
      input += chunk;
      check(input.length <= 1_000_000, "请拆分变更");
    }
    const changes = JSON.parse(input.replace(/^\uFEFF/, ""));
    check(
      Array.isArray(changes) &&
        changes.length &&
        changes.every(
          (c) => c?.id && Number.isInteger(c.version) && c.version >= 0,
        ),
      "请提供 [{id,version,...}]，新任务使用版本 0",
    );
    args.changes = changes;
  } else if (id) args.id = id;
  enabled();
  db = open();
  if (op === "update") check(project(db, p.id), "请先在 AgentGraph 登记项目");
  const result = call(db, args, "session");
  console.log(JSON.stringify(result));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  db?.close();
}
