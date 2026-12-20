import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const temp = mkdtempSync(join(tmpdir(), "dsh-monitor-"));
process.env.AGENTGRAPH_HOME = join(temp, "store");
const { open, identify, snapshot, update } = await import("../graph.mjs");
const { DshSessionSync, foldSession, desiredTasks, isTopLevel, syncTable } =
  await import("../plugins/agentgraph/monitor.mjs");

const at = (seconds) => Date.UTC(2026, 11, 20, 8, 30, seconds);
const title = (seq, value) => ({
  type: "session/title",
  seq,
  time: at(seq),
  data: { title: value },
});
const start = (seq) => ({ type: "turn/start", seq, time: at(seq), data: {} });
const finish = (seq, kind, extra = {}) => ({
  type: "turn/end",
  seq,
  time: at(seq),
  data: { reason: { kind, ...extra } },
});
const plan = (seq, todos) => ({
  type: "todo/write",
  seq,
  time: at(seq),
  data: { todos },
});
const folder = mkdtempSync(join(temp, "workspace-"));
const header = { cwd: folder, origin: undefined, delegationDepth: 0 };

test("DSH fold recognizes only committed titles, turn boundaries and native todo plans", () => {
  const events = [
    {
      type: "tool/call",
      seq: 0,
      time: at(0),
      data: { name: "write_file", arguments: '{"content":"invented task"}' },
    },
    start(1),
    title(2, "修复潮位插值"),
    plan(3, [
      { content: "确认失败用例", status: "completed" },
      { content: "修复插值", status: "in_progress" },
      { content: "补回归测试", status: "pending" },
    ]),
  ];
  const running = foldSession(events, "fallback");
  assert.equal(running.title, "修复潮位插值");
  assert.equal(running.turn.state, "running");
  assert.equal(running.todoSeq, 3);
  const desired = desiredTasks(running, "session-demo");
  assert.equal(desired.length, 4);
  assert.equal(desired[0].state, "active");
  assert.ok(desired.slice(1).every((x) => x.parent === desired[0].id));
  assert.deepEqual(
    desired.slice(1).map((x) => x.state),
    ["done", "active", "todo"],
  );
  assert.match(desired[1].evidence, /todo_write #3.*completed/);
  assert.deepEqual(
    desiredTasks(running, "session-demo"),
    desired,
    "deterministic IDs and fields",
  );
  assert.notEqual(desiredTasks(running, "session-other")[0].id, desired[0].id);
  const failed = foldSession([
    ...events,
    finish(4, "error", { error: { code: "TIMEOUT" } }),
  ]);
  const blockedRoot = desiredTasks(failed, "session-demo")[0];
  assert.equal(blockedRoot.state, "blocked");
  assert.match(blockedRoot.blocker, /TIMEOUT/);
  assert.equal(
    desiredTasks(
      foldSession([...events, finish(4, "completed")]),
      "session-demo",
    )[0].state,
    "active",
  );
  assert.equal(
    desiredTasks(
      foldSession([...events, finish(4, "aborted")]),
      "session-demo",
    )[0].state,
    "paused",
  );
  assert.equal(
    desiredTasks(foldSession([...events, plan(5, [])]), "session-demo")[0]
      .title,
    "修复潮位插值",
  );
  assert.equal(foldSession([], "潮位工作区").title, "潮位工作区");
});

test("live DSH monitor mirrors plan progress and turn state into AgentGraph", async () => {
  mkdirSync(folder, { recursive: true });
  const db = open();
  const sync = new DshSessionSync({ db, clock: () => at(20) });
  const sessionId = "session-live-fixture";
  const events = [
    start(1),
    title(2, "修复潮位插值"),
    plan(3, [
      { content: "确认失败用例", status: "completed" },
      { content: "修复插值", status: "in_progress" },
      { content: "补回归测试", status: "pending" },
    ]),
  ];
  const session = {
    id: sessionId,
    header,
    readEvents: async () => [...events],
  };
  const pid = identify(folder).id;
  assert.equal(
    await sync.refresh({
      ...session,
      header: { ...header, origin: "subagent" },
    }),
    null,
  );
  assert.equal(
    await sync.refresh({
      ...session,
      header: { ...header, delegationDepth: 1 },
    }),
    null,
  );
  assert.ok(isTopLevel(session));
  const first = await sync.refresh(session);
  assert.deepEqual(first, { project: pid, createdOrUpdated: 4, cancelled: 0 });
  let state = snapshot(db, pid);
  let root = state.tasks.find((t) => !t.parent);
  assert.equal(root.title, "修复潮位插值");
  assert.equal(root.state, "active");
  assert.equal(root.total, 3);
  assert.equal(root.done, 1);
  let tests = state.tasks.find((t) => t.title === "补回归测试");
  let completed = state.tasks.find((t) => t.title === "确认失败用例");
  let active = state.tasks.find((t) => t.title === "修复插值");
  assert.equal(tests.state, "todo");
  assert.equal(tests.source, "import");
  assert.equal(tests.parent, root.id);
  assert.equal(completed.state, "done");
  assert.match(completed.evidence, /todo_write #3/);
  assert.equal(active.state, "active");
  assert.equal(state.agents[0].channel, "dsh-monitor");
  assert.equal(state.agents[0].session, sessionId);
  const revision = state.revision;
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 0,
    cancelled: 0,
  });
  assert.equal(
    snapshot(db, pid).revision,
    revision,
    "an unchanged refresh is a no-op",
  );

  // DSH replaces the whole list: completed history stays done, unfinished
  // dropped entries are cancelled, and new items join under the same session.
  events.push(
    plan(8, [
      { content: "确认失败用例", status: "completed" },
      { content: "修复插值", status: "in_progress" },
      { content: "补回归测试", status: "pending" },
      { content: "补充边界值测试", status: "pending" },
    ]),
  );
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 1,
    cancelled: 0,
  });
  events.push(
    plan(9, [
      { content: "确认失败用例", status: "in_progress" },
      { content: "修复插值", status: "completed" },
      { content: "补充边界值测试", status: "pending" },
    ]),
  );
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 2,
    cancelled: 1,
  });
  state = snapshot(db, pid);
  completed = state.tasks.find((t) => t.title === "确认失败用例");
  active = state.tasks.find((t) => t.title === "修复插值");
  tests = state.tasks.find((t) => t.title === "补回归测试");
  const added = state.tasks.find((t) => t.title === "补充边界值测试");
  assert.equal(completed.state, "active");
  assert.equal(
    completed.evidence,
    "",
    "a reopened item loses its old completion evidence",
  );
  assert.equal(completed.finished, "");
  assert.equal(active.state, "done");
  assert.match(active.evidence, /todo_write #9/);
  assert.equal(tests.state, "cancelled");
  assert.equal(added.state, "todo");
  root = state.tasks.find((t) => !t.parent);
  assert.equal(root.state, "active");

  events.push(finish(10, "completed"));
  assert.deepEqual(
    await sync.refresh(session),
    { project: pid, createdOrUpdated: 0, cancelled: 0 },
    "an incomplete plan keeps the parent active",
  );
  events.push(
    plan(11, [
      { content: "确认失败用例", status: "completed" },
      { content: "修复插值", status: "completed" },
      { content: "补充边界值测试", status: "completed" },
    ]),
  );
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 3,
    cancelled: 0,
  });
  state = snapshot(db, pid);
  root = state.tasks.find((t) => !t.parent);
  assert.equal(root.state, "done");
  assert.match(
    root.evidence,
    /turn\/end #10.*not independent|turn\/end #10.*不是独立验收/,
  );
  assert.equal(root.status, "done");
  assert.equal(root.total, 3);
  assert.equal(root.done, 3);
  assert.equal(state.acceptance.ready, true);
  assert.equal(
    state.acceptance.status,
    "pending",
    "automatic done remains a pending AgentGraph review, not an external acceptance",
  );
  assert.equal(
    state.tasks.find((t) => t.title === "补回归测试").state,
    "cancelled",
    "history is retained",
  );

  // A human edit makes that task user-owned. Later DSH refreshes must not
  // overwrite its title or status, while other synced items may still change.
  const manual = state.tasks.find((t) => t.title === "确认失败用例");
  update(
    db,
    pid,
    [{ id: manual.id, version: manual.version, title: "我手动改的任务" }],
    "user",
  );
  const manualVersion = snapshot(db, pid).tasks.find(
    (t) => t.id === manual.id,
  ).version;
  events.push(start(12));
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 1,
    cancelled: 0,
  });
  events.push(
    plan(13, [
      { content: "确认失败用例", status: "pending" },
      { content: "修复插值", status: "in_progress" },
      { content: "补充边界值测试", status: "completed" },
    ]),
  );
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 1,
    cancelled: 0,
  });
  state = snapshot(db, pid);
  const kept = state.tasks.find((t) => t.id === manual.id);
  assert.equal(kept.title, "我手动改的任务");
  assert.equal(kept.state, "done");
  assert.equal(kept.version, manualVersion);
  assert.equal(state.tasks.find((t) => t.title === "修复插值").state, "active");
  assert.equal(
    db
      .prepare(`SELECT overridden FROM ${syncTable} WHERE session=? AND task=?`)
      .get(sessionId, manual.id).overridden,
    1,
  );
  root = state.tasks.find((t) => !t.parent);
  assert.equal(root.state, "active");

  await sync.scan([]);
  assert.equal(
    snapshot(db, pid).tasks.find((t) => !t.parent).state,
    "paused",
    "sessions absent from a fresh host are not left active",
  );
  assert.deepEqual(await sync.refresh(session), {
    project: pid,
    createdOrUpdated: 1,
    cancelled: 0,
  });
  assert.equal(snapshot(db, pid).tasks.find((t) => !t.parent).state, "active");
  sync.sessionGone(sessionId);
  assert.equal(snapshot(db, pid).tasks.find((t) => !t.parent).state, "paused");
  assert.equal(await sync.refresh(session), null);
  sync.dispose();
  db.close();
});
