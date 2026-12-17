import { isAbsolute } from "node:path";
import { check, identify, project, snapshot } from "./graph.mjs";

// Project text is data. Keep each field on one line even in a narrow terminal.
const clean = (v, max = 64) => {
  const chars = Array.from(
    String(v ?? "")
      .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
      .trim(),
  );
  return chars.length > max
    ? chars.slice(0, max - 1).join("") + "…"
    : chars.join("");
};
const labels = {
  active: "执行中",
  ready: "可执行",
  waiting: "等待依赖",
  blocked: "已阻塞",
  done: "已完成",
  paused: "已暂停",
  review: "待验收",
  cancelled: "已取消",
  todo: "未开始",
};
export function terminal(db, { path, id }) {
  check(
    typeof path === "string" && isAbsolute(path),
    "请提供当前项目的绝对路径",
  );
  const p = identify(path);
  if (!project(db, p.id)) return "AgentGraph · 当前项目尚未登记";
  const { tasks, project: pr, acceptance: gate } = snapshot(db, p.id);
  const by = new Map(tasks.map((t) => [t.id, t]));
  const roots = tasks.filter(
    (t) => !t.parent && t.module !== "规划档案" && t.status !== "cancelled",
  );
  const count = (key) => roots.reduce((n, t) => n + t[key], 0);
  const title = (t) => "[" + clean(t.id, 48) + "] " + clean(t.title, 42);
  const lines = [
    clean(pr.name, 44) + "  ·  任务 " + count("done") + "/" + count("total"),
  ];
  if (gate.status !== "open")
    lines.push(
      {
        pending: "任务已报完成 · 待验收",
        stale: "记录已变 · 待复验",
        passed: "已验收",
        failed: "验收未通过",
      }[gate.status] + (gate.note ? " · " + clean(gate.note, 100) : ""),
    );
  if (id) {
    const t = by.get(id);
    check(t, "未找到该任务");
    lines.push(labels[t.status] + "  " + title(t));
    for (const [label, field] of [
      ["进展", "checkpoint"],
      ["阻塞", "blocker"],
      ["下一步", "next"],
      ["验收条件", "acceptance"],
      ["证据", "evidence"],
    ])
      if (t[field]) lines.push("  " + label + " · " + clean(t[field], 100));
    const deps = [...new Set([...t.waitingFor, ...t.deps])];
    for (const key of deps.slice(0, 8)) {
      const d = by.get(key);
      lines.push(
        "  ← " +
          labels[d.status] +
          " " +
          title(d) +
          (d.blocker ? " · " + clean(d.blocker) : ""),
      );
    }
    if (deps.length > 8)
      lines.push("  … 另有 " + (deps.length - 8) + " 项依赖");
    return lines.join("\n");
  }
  if (!roots.length) return lines[0] + "\n暂无交付任务";
  const groups = new Map();
  const stack = [...roots];
  while (stack.length) {
    const t = stack.pop();
    if (["done", "cancelled"].includes(t.status)) continue;
    const held = ["paused", "blocked"].includes(t.state);
    if (
      t.children.length &&
      !held &&
      !t.waitingFor.length &&
      t.status !== "review"
    ) {
      for (const key of t.children) stack.push(by.get(key));
      continue;
    }
    if (!groups.has(t.status)) groups.set(t.status, []);
    groups.get(t.status).push(t);
  }
  for (const k of [
    "active",
    "blocked",
    "review",
    "ready",
    "waiting",
    "paused",
    "todo",
  ]) {
    const group = groups.get(k);
    if (!group) continue;
    const t = group.sort(
      (a, b) =>
        a.priority.localeCompare(b.priority) ||
        b.updated.localeCompare(a.updated),
    )[0];
    lines.push(labels[k] + " " + group.length + "  " + title(t));
    const hint = t.blocker || t.next || t.checkpoint;
    if (hint) lines.push("  " + clean(hint));
    if (t.waitingFor.length)
      lines.push("  ← " + clean(t.waitingFor.join(" + ")));
  }
  return lines.join("\n");
}
