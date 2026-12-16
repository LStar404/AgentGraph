import {
  snapshot,
  history,
  project,
  init,
  identify,
  platform,
  update,
  check,
  presence,
  tx,
} from "./graph.mjs";
export const brief = (t) => ({
  id: t.id,
  title: t.title,
  status: t.status,
  version: t.version,
  ...(t.agent && { agent: t.agent }),
});
export function query(db, p, a, who) {
  const {
    project: pr,
    tasks,
    critical,
    history: recent,
    revision,
  } = snapshot(db, p);
  const by = new Map(tasks.map((t) => [t.id, t]));
  const get = (id) => {
    check(by.has(id), "未找到 " + id);
    return by.get(id);
  };
  const limit = Math.min(100, Math.max(1, a.limit || 12));
  const page = (arr) => arr.slice(a.offset || 0, (a.offset || 0) + limit);
  const mine = (t) =>
    t.agent === who && !["done", "cancelled"].includes(t.status);
  const current = (t) => ({
    ...brief(t),
    checkpoint: t.checkpoint?.slice(0, 200),
    next: t.next?.slice(0, 200),
    blocker: t.blocker?.slice(0, 200),
    handoff: t.handoff?.slice(0, 200),
  });
  if (a.view === "history") return history(db, p, a.id || "", limit, a.before);
  if (a.id) {
    const t = get(a.id);
    let sub = t.children.map(get);
    for (
      let i = 1, layer = sub;
      i < Math.min(8, a.depth || 1) && layer.length;
      i++
    ) {
      layer = layer.flatMap((t) => t.children.map(get));
      sub = sub.concat(layer);
    }
    return {
      task: { ...t, children: t.children.length },
      subtree: page(sub).map(brief),
      dependencies: [...new Set([...t.deps, ...t.waitingFor])].map((id) =>
        current(get(id)),
      ),
      history: history(db, p, t.id, 2).map(({ reason, actor, at }) => ({
        reason,
        actor,
        at,
      })),
    };
  }
  const available = tasks
    .filter((t) => t.status === "ready" && !t.children.length && !t.agent)
    .sort((a, b) => a.priority.localeCompare(b.priority));
  const unfinished = tasks.filter(
    (t) => !["done", "cancelled"].includes(t.status),
  );
  if (a.view && a.view !== "summary") {
    const results = {
      ready: available,
      open: unfinished,
      mine: tasks.filter(mine),
      critical: critical.map(get),
      search: tasks.filter((t) =>
        [t.title, t.description, t.id, t.acceptance]
          .join(" ")
          .toLowerCase()
          .includes((a.search || "").toLowerCase()),
      ),
    }[a.view];
    check(results, "未知视图");
    return { total: results.length, items: page(results).map(brief) };
  }
  return {
    goal: pr.goal,
    revision,
    actor: who,
    roots: page(tasks.filter((t) => !t.parent)).map(brief),
    open: unfinished.length,
    mine: tasks.filter(mine).slice(0, 4).map(current),
    resume: unfinished
      .filter((t) => t.handoff || t.checkpoint || t.status === "active")
      .sort((a, b) => b.updated.localeCompare(a.updated))
      .slice(0, 4)
      .map(current),
    ready: available.slice(0, 4).map(brief),
    recent: recent.slice(0, 3).map(({ actor, task, title, reason }) => ({
      actor,
      task,
      title,
      reason,
    })),
    human: history(db, p, "", 100)
      .filter((e) => e.actor === "user")
      .slice(0, 3)
      .map((e) => [e.task, e.title, e.reason, e.seq]),
  };
}
export function call(db, a, channel = "mcp") {
  const cwd = a.path || process.cwd();
  const p = identify(cwd);
  let pr = project(db, p.id);
  const session = platform === "codex" ? process.env.CODEX_THREAD_ID || "" : "";
  let who = a.agent || session;
  if (a.changes) {
    check(who && who !== "user", "请提供独立 agent 标识");
    if (!pr) pr = init(db, cwd, a.name, a.goal);
    else if (!pr.revision && !pr.goal && (a.name || a.goal)) {
      // A preview may have registered an empty workspace before its first plan.
      db.prepare(
        "UPDATE projects SET name=?,goal=? WHERE id=? AND revision=0 AND goal=''",
      ).run(a.name || pr.name, a.goal || "", p.id);
    }
    const identity = {
      id: who,
      session: a.parentAgent ? who : session || who,
      channel,
      name: a.agent || who,
      role: a.parentAgent ? "subagent" : "unknown",
      parent: a.parentAgent || "",
    };
    return update(db, p.id, a.changes, who, identity);
  }
  if (!pr) return { initialized: false, path: p.path };
  if (a.view === "heartbeat") {
    check(who && who !== "user", "请提供身份");
    return tx(db, () => {
      let info = presence(db, p.id, { id: who, session: session || who });
      db.prepare(
        "UPDATE tasks SET data=json_set(data,'$.lease',?) WHERE p=? AND json_extract(data,'$.agent')=? AND json_extract(data,'$.state')='active'",
      ).run(Date.now() + 1800000, p.id, who);
      return info;
    });
  }
  return query(db, p.id, a, who);
}
