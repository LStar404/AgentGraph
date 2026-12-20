import { createHash } from "node:crypto";
import { isAbsolute, basename } from "node:path";
import { init, identify, project, rows, update } from "./graph.mjs";

/*
 * Mirror the live DSH session process into AgentGraph. DSH already records a
 * native todo/write plan and turn boundaries in its append-only session log.
 * This bridge reads those committed events only; it never writes to DSH or
 * infers work from filenames, shell commands, tool arguments or message text.
 */
const hash = (value) => createHash("sha256").update(value).digest("hex");
const sessionKey = (id) => hash("dsh-session\0" + id).slice(0, 12);
const ROOT_SUFFIX = "-session";
const TODO_PREFIX = "-i-";
export const syncTable = "dsh_session_sync";

export function isTopLevel(session) {
  const header = session?.header || {};
  return (
    header.origin !== "subagent" &&
    !(Number(header.delegationDepth) > 0) &&
    typeof header.cwd === "string" &&
    isAbsolute(header.cwd)
  );
}

export function foldSession(events, fallbackTitle = "DSH 会话") {
  let title = "";
  let titleSeq = -1;
  let todos = [];
  let todoSeq = -1;
  let todoTime = null;
  let turn = { state: "none", seq: -1, time: null, code: "" };
  for (const event of events || []) {
    const data = event?.data || {};
    if (event.type === "session/title" && typeof data.title === "string") {
      const next = data.title.trim();
      if (next) {
        title = next;
        titleSeq = event.seq;
      }
    } else if (event.type === "todo/write" && Array.isArray(data.todos)) {
      const seen = new Set();
      todos = [];
      for (const item of data.todos) {
        if (typeof item?.content !== "string") continue;
        const content = item.content.trim();
        const status = item?.status;
        if (!content || seen.has(content)) continue;
        if (!["pending", "in_progress", "completed"].includes(status)) continue;
        seen.add(content);
        todos.push({ content, status });
      }
      todoSeq = event.seq;
      todoTime = event.time ?? null;
    } else if (event.type === "turn/start") {
      turn = {
        state: "running",
        seq: event.seq,
        time: event.time ?? null,
        code: "",
      };
    } else if (event.type === "turn/end") {
      const reason = data.reason || {};
      const kind = typeof reason.kind === "string" ? reason.kind : "unknown";
      const state =
        kind === "completed"
          ? "completed"
          : ["aborted", "interrupted"].includes(kind)
            ? "aborted"
            : ["error", "blocked", "max-tokens"].includes(kind)
              ? "blocked"
              : "paused";
      const code = String(reason.error?.code || reason.error?.message || kind)
        .replace(/[\r\n\t]+/g, " ")
        .slice(0, 120);
      turn = { state, seq: event.seq, time: event.time ?? null, code, kind };
    }
  }
  return {
    title: title || fallbackTitle,
    hasTitle: Boolean(title),
    titleSeq,
    todos,
    todoSeq,
    todoTime,
    turn,
  };
}

const stamp = (time) => {
  const value = Number(time);
  return Number.isFinite(value) && value >= 0
    ? new Date(value).toISOString()
    : "时间未知";
};
const labels = { pending: "todo", in_progress: "active", completed: "done" };
const blockers = {
  error: (code) => "DSH 回合失败：" + (code || "未知错误"),
  blocked: () => "DSH 报告当前回合受阻",
  "max-tokens": () => "DSH 回合达到输出上限（max-tokens）",
};

export function desiredTasks(state, sessionId) {
  const key = sessionKey(sessionId);
  const rootId = "dsh-" + key + ROOT_SUFFIX;
  const title = state.title.trim() || "DSH 会话";
  const todosDone =
    state.todos.length > 0 &&
    state.todos.every((x) => x.status === "completed");
  const base = {
    title,
    source: "import",
    description:
      "由本机 DSH 的运行中会话自动同步；只反映会话日志中的回合边界和原生 todo_write 清单，不代表独立验收。会话 " +
      sessionId +
      "。",
  };
  let root = { ...base, id: rootId, state: "todo" };
  const turn = state.turn || { state: "none" };
  if (turn.state === "running") root.state = "active";
  else if (turn.state === "completed") {
    if (!state.todos.length || todosDone) {
      root.state = "done";
      root.evidence =
        "DSH 会话回合完成（turn/end #" +
        turn.seq +
        "，" +
        stamp(turn.time) +
        "）；由会话日志自动同步，状态来自模型执行报告，不是独立验收。";
    } else root.state = "active";
  } else if (turn.state === "blocked") {
    root.state = "blocked";
    root.blocker = (
      blockers[turn.kind] ||
      (() => "DSH 回合未正常完成（" + (turn.code || "unknown") + "）")
    )(turn.code);
  } else if (turn.state === "aborted" || turn.state === "paused")
    root.state = "paused";
  const out = [root];
  for (const item of state.todos) {
    const id =
      "dsh-" + key + TODO_PREFIX + hash("todo\0" + item.content).slice(0, 12);
    const task = {
      id,
      title: item.content,
      state: labels[item.status],
      source: "import",
      parent: rootId,
      description:
        "同步自本机 DSH 原生 todo_write（会话 " +
        sessionId +
        "）。状态是模型维护的计划：pending→todo、in_progress→active、completed→done，非独立验收。",
    };
    if (task.state === "done")
      task.evidence =
        "DSH todo_write #" +
        state.todoSeq +
        " 将此项标记为 completed（" +
        stamp(state.todoTime) +
        "）；模型清单状态，非独立验收。";
    out.push(task);
  }
  return out;
}

const schema = `CREATE TABLE IF NOT EXISTS ${syncTable} (
  p TEXT NOT NULL,
  session TEXT NOT NULL,
  task TEXT NOT NULL,
  kind TEXT NOT NULL,
  version INTEGER NOT NULL,
  state TEXT,
  synced TEXT NOT NULL,
  overridden INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (p, session, task)
)`;

export class DshSessionSync {
  constructor({ db, log = () => {}, clock = () => Date.now() }) {
    this.db = db;
    this.log = log;
    this.clock = clock;
    this.closed = false;
    this.jobs = new Map();
    this.gone = new Set();
    this.chain = Promise.resolve();
    db.exec(schema);
  }
  now() {
    return new Date(this.clock()).toISOString();
  }
  actor(sessionId) {
    return "dsh-monitor-" + sessionKey(sessionId);
  }
  identity(sessionId, name) {
    const actor = this.actor(sessionId);
    return {
      id: actor,
      session: sessionId,
      channel: "dsh-monitor",
      name: String(name || "DSH 会话").slice(0, 200),
      role: "unknown",
      lastWrite: this.now(),
    };
  }
  warn(error) {
    try {
      this.log(
        "DSH 会话自动同步失败：" + (error?.stack || error?.message || error),
      );
    } catch {}
  }
  dispose() {
    this.closed = true;
    this.jobs.clear();
  }
  eligible(session) {
    return isTopLevel(session);
  }
  schedule(session) {
    if (this.closed || !this.eligible(session)) return;
    const id = String(session.id);
    this.gone.delete(id);
    const existing = this.jobs.get(id);
    if (existing) {
      existing.dirty = true;
      existing.session = session;
      return;
    }
    const job = { session, dirty: false };
    this.jobs.set(id, job);
    this.enqueue(async () => {
      try {
        do {
          job.dirty = false;
          await this.refresh(job.session);
        } while (job.dirty && !this.closed && !this.gone.has(id));
      } finally {
        if (this.jobs.get(id) === job) this.jobs.delete(id);
      }
    });
  }
  enqueue(task) {
    this.chain = this.chain.then(task, task).catch((error) => {
      if (!this.closed) this.warn(error);
    });
    return this.chain;
  }
  scan(sessions) {
    const live = new Set();
    for (const session of sessions) {
      if (!this.eligible(session)) continue;
      live.add(String(session.id));
      this.schedule(session);
    }
    return this.enqueue(() => {
      if (!this.closed) return this.pauseMissing(live);
    });
  }
  async refresh(session) {
    if (this.closed) return null;
    const id = String(session?.id || "");
    if (!id || !this.eligible(session) || this.gone.has(id)) return null;
    const events = await session.readEvents();
    if (this.closed || this.gone.has(id)) return null;
    const fallback =
      basename(session.header.cwd.replace(/[\\/]+$/, "")) || "DSH 会话";
    const state = foldSession(events, fallback);
    return this.apply(id, session.header, state);
  }
  projectFor(header) {
    const located = identify(header.cwd);
    let pr = project(this.db, located.id);
    if (!pr) pr = init(this.db, header.cwd, located.name);
    return pr;
  }
  apply(sessionId, header, state) {
    let pr;
    try {
      pr = this.projectFor(header);
    } catch (error) {
      this.warn(error);
      return null;
    }
    const p = pr.id;
    const managed = this.db
      .prepare(`SELECT * FROM ${syncTable} WHERE p=? AND session=?`)
      .all(p, sessionId);
    const recs = new Map(managed.map((r) => [r.task, r]));
    const tasks = new Map(rows(this.db, p, "tasks").map((t) => [t.id, t]));
    const desired = desiredTasks(state, sessionId);
    const desiredIds = new Set(desired.map((d) => d.id));
    const changes = [],
      changed = [];
    const markOverride = (task) =>
      this.db
        .prepare(
          `UPDATE ${syncTable} SET overridden=1 WHERE p=? AND session=? AND task=?`,
        )
        .run(p, sessionId, task);
    for (const d of desired) {
      const rec = recs.get(d.id);
      const old = tasks.get(d.id);
      if (rec?.overridden) continue;
      if (rec && !old) {
        markOverride(d.id);
        continue;
      }
      if (rec && old.version !== rec.version) {
        markOverride(d.id);
        continue;
      }
      if (!rec && old) {
        markOverride(d.id);
        continue;
      }
      const add = {};
      for (const key of ["title", "parent", "state", "source", "description"])
        if (d[key] !== undefined && old?.[key] !== d[key]) add[key] = d[key];
      if (d.state === "done") {
        if (
          (old?.state !== "done" || !old?.evidence) &&
          old?.evidence !== d.evidence
        )
          add.evidence = d.evidence;
      } else if (old?.evidence) add.evidence = "";
      if (d.state === "blocked") {
        if (old?.blocker !== d.blocker) add.blocker = d.blocker;
      } else if (old?.blocker) add.blocker = "";
      if (old && !Object.keys(add).length) continue;
      if (!old) {
        Object.assign(add, {
          title: d.title,
          state: d.state,
          source: "import",
          description: d.description,
        });
        if (d.parent !== undefined) add.parent = d.parent;
        if (d.state === "done") add.evidence = d.evidence;
        if (d.state === "blocked") add.blocker = d.blocker;
      }
      changes.push({
        ...(old ? { id: d.id, version: old.version } : { id: d.id }),
        ...add,
        reason: "DSH 会话自动同步",
      });
      changed.push(d);
    }
    const at = this.now();
    let receipt = null;
    if (changes.length) {
      receipt = update(
        this.db,
        p,
        changes,
        this.actor(sessionId),
        this.identity(sessionId, state.title),
      );
      for (let i = 0; i < changes.length; i++) {
        const d = changed[i];
        this.db
          .prepare(
            `INSERT INTO ${syncTable}(p,session,task,kind,version,state,synced,overridden) VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(p,session,task) DO UPDATE SET kind=excluded.kind,version=excluded.version,state=excluded.state,synced=excluded.synced`,
          )
          .run(
            p,
            sessionId,
            d.id,
            d.kind || (d.parent ? "todo" : "session"),
            receipt.versions[i],
            d.state,
            at,
          );
      }
    }
    const stale = [];
    for (const rec of managed) {
      if (rec.kind !== "todo" || rec.overridden || desiredIds.has(rec.task))
        continue;
      const old = tasks.get(rec.task);
      if (!old) {
        markOverride(rec.task);
        continue;
      }
      if (old.version !== rec.version) {
        markOverride(rec.task);
        continue;
      }
      if (["done", "cancelled"].includes(old.state)) continue;
      stale.push({
        id: rec.task,
        version: old.version,
        state: "cancelled",
        evidence: "",
        blocker: "",
        reason: "DSH 计划已替换，此条目不在最新 todo_write 清单",
      });
    }
    if (stale.length) {
      receipt = update(
        this.db,
        p,
        stale,
        this.actor(sessionId),
        this.identity(sessionId, state.title),
      );
      for (let i = 0; i < stale.length; i++)
        this.db
          .prepare(
            `UPDATE ${syncTable} SET version=?, state=?, synced=? WHERE p=? AND session=? AND task=?`,
          )
          .run(receipt.versions[i], "cancelled", at, p, sessionId, stale[i].id);
    }
    return {
      project: p,
      createdOrUpdated: changes.length,
      cancelled: stale.length,
    };
  }
  pauseSession(sessionId) {
    const rows = this.db
      .prepare(`SELECT * FROM ${syncTable} WHERE session=? AND kind='session'`)
      .all(sessionId);
    for (const rec of rows) {
      if (rec.overridden) continue;
      const old = this.db
        .prepare("SELECT data FROM tasks WHERE p=? AND id=?")
        .get(rec.p, rec.task);
      if (!old) continue;
      const task = JSON.parse(old.data);
      if (task.version !== rec.version) {
        this.db
          .prepare(
            `UPDATE ${syncTable} SET overridden=1 WHERE p=? AND session=? AND task=?`,
          )
          .run(rec.p, rec.session, rec.task);
        continue;
      }
      if (!["active", "todo"].includes(task.state)) continue;
      const output = update(
        this.db,
        rec.p,
        [
          {
            id: rec.task,
            version: task.version,
            state: "paused",
            evidence: "",
            blocker: "",
            reason: "DSH 会话已不在本机活跃进程中",
          },
        ],
        this.actor(sessionId),
        this.identity(sessionId, task.title),
      );
      this.db
        .prepare(
          `UPDATE ${syncTable} SET version=?, state=?, synced=? WHERE p=? AND session=? AND task=?`,
        )
        .run(
          output.versions[0],
          "paused",
          this.now(),
          rec.p,
          sessionId,
          rec.task,
        );
    }
  }
  sessionGone(sessionId) {
    if (this.closed) return;
    this.gone.add(sessionId);
    try {
      this.pauseSession(sessionId);
    } catch (error) {
      this.warn(error);
    }
  }
  pauseMissing(live) {
    if (this.closed) return;
    const recs = this.db
      .prepare(`SELECT * FROM ${syncTable} WHERE kind='session'`)
      .all();
    for (const rec of recs) {
      if (live.has(rec.session) || this.gone.has(rec.session)) continue;
      try {
        this.pauseSession(rec.session);
      } catch (error) {
        this.warn(error);
      }
    }
  }
}
