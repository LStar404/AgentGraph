import {
  existsSync,
  writeFileSync,
  rmSync,
  readFileSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { open, home, disabledFile } from "./graph.mjs";

// Only used for uninstall and migration. Normal on/off uses Codex alone.
export function setTracking(on) {
  mkdirSync(home, { recursive: true });
  if (!on) writeFileSync(disabledFile, "AgentGraph paused\n");
  const db = open();
  try {
    db.exec("BEGIN IMMEDIATE");
    for (const table of ["tasks", "projects", "agents", "events"]) {
      for (const action of ["INSERT", "UPDATE", "DELETE"]) {
        const name = "agentgraph_paused_" + table + "_" + action;
        db.exec(
          on
            ? "DROP TRIGGER IF EXISTS " + name
            : "CREATE TRIGGER IF NOT EXISTS " +
                name +
                " BEFORE " +
                action +
                " ON " +
                table +
                " BEGIN SELECT RAISE(ABORT, 'AgentGraph 已关闭'); END;",
        );
      }
    }
    db.exec("COMMIT");
    if (on) rmSync(disabledFile, { force: true });
  } finally {
    db.close();
  }
}

const block =
  "<!-- AgentGraph managed -->\nFor multi-stage projects or long research, use the agentgraph skill to resume or initialize local tasks and batch meaningful updates. Skip small jobs. If unavailable or denied, continue without it.\n<!-- end AgentGraph -->";
export function removeLegacyGuide(codexHome) {
  const file = join(codexHome, "AGENTS.md");
  const get = () => (existsSync(file) ? readFileSync(file, "utf8") : "");
  const before = get();
  const existing = [block, block.replaceAll("\n", "\r\n")].find((b) =>
    before.includes(b),
  );
  if (!existing) return;
  const pos = before.indexOf(existing);
  const next =
    before.slice(0, pos).replace(/\r?\n$/, "") +
    before.slice(pos + existing.length).replace(/^\r?\n/, "");
  const temp = file + ".agentgraph-" + process.pid;
  writeFileSync(temp, next, { flag: "wx" });
  if (get() !== before) {
    rmSync(temp);
    throw Error("AGENTS.md 正在被修改，请重试");
  }
  renameSync(temp, file);
}
