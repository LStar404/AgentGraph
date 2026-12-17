import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = mkdtempSync(join(tmpdir(), "ag-session-"));
process.env.CODEX_HOME = join(root, "profile");
process.env.AGENTGRAPH_HOME = join(root, "store");
const { open, init, snapshot, history } =
  await import("../plugins/agentgraph/graph.mjs");
const session = resolve("plugins/agentgraph/session.mjs");
const cwd = join(root, "demo");
mkdirSync(cwd);
mkdirSync(process.env.CODEX_HOME);
const config = join(process.env.CODEX_HOME, "config.toml");
const toggle = (yes) =>
  writeFileSync(
    config,
    '[plugins."agentgraph@agentgraph-local"]\nenabled = ' + yes + "\n",
  );
function call(thread, op, changes, where = cwd) {
  const r = spawnSync(process.execPath, [session, op], {
    cwd: where,
    env: { ...process.env, CODEX_THREAD_ID: thread },
    encoding: "utf8",
    input: changes ? JSON.stringify(changes) : "",
    timeout: 9000,
    windowsHide: true,
  });
  if (r.status !== 0) throw Error(r.stderr);
  return JSON.parse(r.stdout);
}
test("explicit session transport: IDs, evidence, concurrent edits, pause and removal", () => {
  toggle(true);
  const db = open();
  try {
    const { id } = init(db, cwd);
    const write = (items) => call("main-a", "update", items);
    assert.throws(() => call("", "update", []), /会话/);
    assert.throws(
      () =>
        call(
          "main-a",
          "update",
          [{ id: "test", version: 0, title: "X" }],
          root,
        ),
      /登记/,
    );
    const result = write([
      { id: "a", title: "检查", state: "active", version: 0 },
    ]);
    assert.deepEqual(result.versions, [1]);
    call("child", "update", [{ id: "b", title: "另一项", version: 0 }]);
    const mark = [
      { id: "a", version: 1, state: "done", evidence: "assertions passed" },
    ];
    assert.throws(
      () => write([{ id: "a", version: 1, state: "done" }]),
      /证据/,
    );
    assert.throws(
      () => write([{ id: "a", version: 0, title: "stale" }]),
      /版本冲突/,
    );
    const before = snapshot(db, id);
    toggle(false);
    assert.throws(() => write(mark), /未启用/);
    assert.throws(() => call("main-a", "read"), /未启用/);
    toggle(true);
    assert.deepEqual(before, snapshot(db, id));
    assert.deepEqual(write(mark).versions, [2]);
    assert.deepEqual(
      history(db, id).map((t) => [t.actor, t.session, t.channel]),
      [
        ["main-a", "main-a", "session"],
        ["child", "child", "session"],
        ["main-a", "main-a", "session"],
      ],
    );
    writeFileSync(config, "");
    assert.throws(() => call("main-a", "read"), /未启用/);
  } finally {
    db.close();
  }
});
test("long session: throttle, child activity, compaction, pooled MCP receipt and resume", async () => {
  const { call: tool } = await import("../plugins/agentgraph/context.mjs");
  const { overview } = await import("../plugins/agentgraph/server.mjs");
  const folder = join(root, "long");
  mkdirSync(folder);
  const hook = (event, details = {}) => {
    const result = spawnSync(
      process.execPath,
      [resolve("plugins/agentgraph/hook.mjs")],
      {
        input: JSON.stringify({
          session_id: "parent",
          cwd: folder,
          hook_event_name: event,
          prompt: "never-store-prompt",
          ...details,
        }),
        encoding: "utf8",
        timeout: 9000,
        windowsHide: true,
      },
    );
    assert.equal(result.status, 0);
    return result.stdout
      ? JSON.parse(result.stdout).hookSpecificOutput.additionalContext
      : "";
  };
  const prior = process.env.CODEX_THREAD_ID;
  delete process.env.CODEX_THREAD_ID;
  toggle(true);
  const db = open();
  try {
    assert.equal(hook("SessionStart"), "");
    assert.match(hook("UserPromptSubmit"), /initialize/);
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM projects WHERE path=?").get(folder)
        .n,
      0,
    );
    const { id } = init(db, folder);
    const summary = () => overview(db).find((x) => x.id === id);
    const checkParent = () =>
      snapshot(db, id).agents.find((a) => a.id === "parent");
    assert.match(hook("UserPromptSubmit"), /session.mjs/);
    assert.equal(hook("UserPromptSubmit"), "");
    assert.equal(hook("PostToolUse"), "");
    db.prepare(
      "UPDATE agents SET data=json_set(data,'$.lastHint','2000-01-01T00:00:00Z') WHERE p=?",
    ).run(id);
    hook("SubagentStart", { agent_id: "child" });
    const put = (changes, extra = {}) =>
      tool(db, { path: folder, agent: "pooled", changes, ...extra });
    const ack = (r) =>
      hook("PostToolUse", {
        tool_name: "mcp__agentgraph__graph_update",
        tool_response: { content: [{ text: JSON.stringify(r) }] },
      });
    const child = put([{ id: "ch", title: "Subtask" }], {
      agent: "child",
      parentAgent: "parent",
    });
    assert.match(ack(child), /milestones/);
    assert.ok(summary().awaiting);
    assert.equal(checkParent().lastWrite, undefined);
    hook("PostToolUse", { agent_id: "child" });
    const sub = snapshot(db, id).agents.find((a) => a.id === "child");
    assert.equal(sub.role, "subagent");
    assert.equal(sub.parent, "parent");
    assert.equal(hook("PostToolUse"), "");
    hook("PreCompact");
    assert.match(hook("PostToolUse"), /milestones/);
    const result = put([{ id: "main", title: "Work", state: "active" }]);
    ack({ receipt: { ...result.receipt, seq: 999999 } });
    assert.ok(summary().awaiting);
    assert.equal(ack(result), "");
    assert.equal(checkParent().lastWrite, result.receipt.at);
    assert.equal(summary().awaiting, false);
    const before = snapshot(db, id);
    assert.deepEqual(
      put([{ id: "main", version: 1, state: "active" }]).versions,
      [1],
    );
    assert.deepEqual(snapshot(db, id), before);
    toggle(false);
    assert.equal(hook("SessionStart"), "");
    assert.throws(() =>
      put([{ id: "main", version: 1, checkpoint: "ignored" }]),
    );
    toggle(true);
    assert.deepEqual(snapshot(db, id), before);
    assert.equal(JSON.stringify(before).includes("never-store-prompt"), false);
    const resumed = put([
      { id: "main", version: 1, state: "done", evidence: "two tests" },
    ]);
    ack(resumed);
    assert.equal(summary().done, 1);
    assert.equal(history(db, id).length, 3);
  } finally {
    db.close();
    if (prior != null) process.env.CODEX_THREAD_ID = prior;
  }
});
