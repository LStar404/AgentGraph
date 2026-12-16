// The terminal view works without a web server, model request or browser.
import { init, open, snapshot, disabled } from "./graph.mjs";
import { launch, projectURL } from "./launch.mjs";
const clean = (text) =>
  String(text || "")
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .slice(0, 90);
if (disabled()) {
  console.log("AgentGraph 已关闭。请在 Codex 插件管理中启用。");
  process.exit(0);
}
const db = open();
try {
  const { id, name } = init(db, process.cwd());
  const { tasks } = snapshot(db, id);
  const roots = tasks.filter((t) => !t.parent && t.module !== "规划档案");
  const sum = (key) => roots.reduce((n, t) => n + t[key], 0);
  const total = sum("total"),
    done = sum("done");
  const n = total ? Math.round((done / total) * 16) : 0;
  console.log("\n  " + clean(name) + "   ·   AgentGraph");
  console.log(
    "  " +
      "━".repeat(n) +
      "┄".repeat(16 - n) +
      "   " +
      done +
      " / " +
      total +
      " 项交付",
  );
  if (!tasks.length) console.log("  已关联当前目录，可在进度卡添加任务。");
  const order = {
    active: "执行中",
    blocked: "已阻塞",
    review: "待验证",
    ready: "可执行",
    waiting: "等待中",
    paused: "已暂缓",
  };
  const visible = tasks.filter(
    (t) =>
      !t.children.length ||
      t.state === "blocked" ||
      (t.status === "review" && t.done === t.total),
  );
  for (const [status, label] of Object.entries(order)) {
    const group = visible
      .filter((t) => t.status === status)
      .sort((a, b) => b.updated.localeCompare(a.updated));
    if (group.length)
      console.log(
        "  " + label + " " + group.length + "   " + clean(group[0].title),
      );
  }
  console.log();
  await launch();
  console.log("  " + projectURL(id) + "\n");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  db.close();
}
