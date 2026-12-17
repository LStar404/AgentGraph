import {
  snapshot,
  derive,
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
    acceptance: gate,
    tasks,
    critical,

    revision,
  } = snapshot(db, p, true);
  const decision =
    gate.status === "open"
      ? {}
      : {
          acceptance: {
            status: gate.status,
            ...(gate.note && {
              note: gate.note.slice(0, 200),
              last: gate.outcome,
            }),
          },
        };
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
  function selected() {
    check(
      Array.isArray(a.targets) && a.targets.length <= 5000,
      "请提供最多 5000 个目标任务 ID",
    );
    return [...new Set(a.targets)].map(get);
  }
  if (a.view === "check") {
    // An omitted list previews recorded review evidence, never an implied pass
    // for every open task. An explicit [] is deliberately empty.
    const ids =
      a.candidates === undefined
        ? tasks
            .filter(
              (t) =>
                !t.children.length &&
                t.state === "review" &&
                t.evidence &&
                t.status !== "cancelled",
            )
            .map((t) => t.id)
        : a.candidates;
    check(
      Array.isArray(ids) && ids.length <= 5000,
      "请提供最多 5000 个候选任务 ID",
    );
    const candidates = [...new Set(ids)].map(get);
    let report = candidates;
    if (a.targets !== undefined) {
      report = selected();
      for (const t of report)
        check(!t.children.length, "请提供末级任务 " + t.id);
    }
    // Work on the detached snapshot. A hypothetical pass never writes evidence.
    const reason = (t) => {
      if (t.issues) return "issues";
      if (["cancelled", "paused", "blocked"].includes(t.status))
        return t.status;
      for (let parent = t.parent; parent;) {
        const ancestor = get(parent);
        if (["blocked", "paused"].includes(ancestor.state))
          return ancestor.state;
        parent = ancestor.parent;
      }
    };
    const held = (t) => !!reason(t);
    for (const t of candidates) {
      check(!t.children.length, "请提供末级任务 " + t.id);
      if (!held(t)) t.state = "done";
    }
    derive(tasks);
    return {
      preview: true,
      revision,
      eligible: report
        .filter((t) => !held(t) && t.status === "done")
        .map((t) => t.id),
      held: report
        .filter((t) => held(t) || t.status !== "done")
        .map((t) => ({
          id: t.id,
          waitingFor: t.waitingFor,
          ...(held(t)
            ? { reason: reason(t) }
            : t.state !== "done"
              ? { reason: "not_candidate" }
              : {}),
        })),
    };
  }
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
  if (!a.view || a.view === "focus") {
    const clip = (v, n = 120) => (v?.length > n ? v.slice(0, n - 1) + "…" : v);
    const pack = (t) => ({
      id: t.id,
      title: clip(t.title, 70),
      status: t.status,
      version: t.version,
      ...(t.agent && t.agent !== who && { agent: clip(t.agent, 60) }),
      ...Object.fromEntries(
        [
          "acceptance",
          "constraints",
          "blocker",
          "checkpoint",
          "next",
          "handoff",
          "issues",
        ]
          .filter((k) => t[k])
          .map((k) => [k, clip(t[k])]),
      ),
      ...(t.waitingFor.length && { waitingFor: t.waitingFor.slice(0, 4) }),
    });
    const rank = (t) =>
      ({ active: 0, blocked: 1, review: 2, ready: 3 })[t.status] ?? 4;
    const queue = unfinished
      .filter((t) => !t.children.length || t.blocker || t.state === "review")
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          a.priority.localeCompare(b.priority) ||
          b.updated.localeCompare(a.updated),
      );
    const mineList = queue.filter(mine).slice(0, 2);
    const resume = queue
      .filter(
        (t) =>
          !mineList.includes(t) &&
          (t.checkpoint ||
            t.handoff ||
            t.blocker ||
            t.status === "active" ||
            t.status === "review"),
      )
      .slice(0, Math.max(1, 3 - mineList.length));
    const ready = available.filter((t) => !resume.includes(t)).slice(0, 2);
    const human = db
      .prepare(
        "SELECT task, json_extract(data,'$.title') title, json_extract(data,'$.reason') reason, seq FROM events WHERE p=? AND seq >= coalesce((SELECT seq FROM events WHERE p=? ORDER BY seq DESC LIMIT 1 OFFSET 99),0) AND json_extract(data,'$.actor')='user' ORDER BY seq DESC LIMIT 2",
      )
      .all(p, p)
      .map((e) => [e.task, clip(e.title, 55), clip(e.reason, 80), e.seq]);
    return {
      ...decision,
      goal: clip(pr.goal, 280),
      revision,
      open: unfinished.length,
      mine: mineList.map(pack),
      resume: resume.map(pack),
      ready: ready.map(pack),
      ...(human.length && { human }),
    };
  }
  if (a.view === "handoff") {
    const rows = a.targets === undefined ? tasks : selected();
    return {
      revision,
      total: rows.length,
      items: page(rows).map((t) => ({
        ...brief(t),
        deps: t.deps,
        ...(t.state === "review" && t.evidence && { hasReviewEvidence: true }),
        ...(t.waitingFor.length && { waitingFor: t.waitingFor }),
        checkpoint: t.checkpoint?.slice(0, 160),
        next: t.next?.slice(0, 100),
        blocker: t.blocker?.slice(0, 100),
        acceptance: t.acceptance?.slice(0, 120),
      })),
    };
  }
  if (a.view !== "summary") {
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
    return { revision, total: results.length, items: page(results).map(brief) };
  }
  const recent = history(db, p, "", 100);
  return {
    ...decision,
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
    human: recent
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
    if (a.expectedCount !== undefined) {
      check(
        Number.isInteger(a.expectedCount) &&
          a.expectedCount > 0 &&
          a.expectedCount <= 5000,
        "expectedCount 应为 1–5000 的整数",
      );
      check(
        Array.isArray(a.changes) &&
          a.changes.every((c) => typeof c?.id === "string" && c.id),
        "校验数量时每项必须提供 ID",
      );
      const actual = new Set(a.changes.map((c) => c.id)).size;
      check(
        actual === a.expectedCount && actual === a.changes.length,
        "批量校验失败，预期 " +
          a.expectedCount +
          " 个独立 ID，收到 " +
          actual +
          " 个独立 ID（" +
          a.changes.length +
          " 条变更），请核对遗漏或重复项",
      );
    }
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
