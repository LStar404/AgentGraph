import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
const temp = mkdtempSync(join(tmpdir(), "ag-switch-"));
process.env.AGENTGRAPH_HOME = join(temp, "data");
process.env.CODEX_HOME = join(temp, "codex");
mkdirSync(process.env.CODEX_HOME);
const { setTracking, removeLegacyGuide } = await import("../switch.mjs");
const { open, init, update, snapshot } = await import("../graph.mjs");
function nativeToggle(on) {
  writeFileSync(
    join(process.env.CODEX_HOME, "config.toml"),
    '[plugins."agentgraph@agentgraph-local"]\r\nenabled = ' +
      on +
      "\r\n[features]\r\nother=true\r\n",
  );
}

test(
  "pause fences active clients, earlier SQLite connections, HTTP and hook writes, then resumes without replay",
  { timeout: 15000 },
  async () => {
    const portCheck = createServer();
    portCheck.listen(0, "127.0.0.1");
    await once(portCheck, "listening");
    const port = String(portCheck.address().port);
    portCheck.close();
    await once(portCheck, "close");
    const db = open(),
      { id } = init(db, temp);
    const child = spawn(process.execPath, ["mcp.mjs"], {
      windowsHide: true,
      env: { ...process.env, AGENTGRAPH_PORT: port, AGENTGRAPH_PREVIEW: "1" },
    });
    const lines = createInterface({ input: child.stdout })[
      Symbol.asyncIterator
    ]();
    let seq = 0;
    const send = (method, params, id) =>
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n",
      );
    const req = async (method, params) => {
      send(method, params, ++seq);
      const { result, error } = JSON.parse((await lines.next()).value);
      assert.ifError(error);
      return result;
    };
    const change = (item) =>
      req("tools/call", {
        name: "graph_update",
        arguments: { path: temp, agent: "alice", changes: [item] },
      });
    try {
      await req("initialize", { protocolVersion: "2025-06-18" });
      send("notifications/initialized", {});
      const first = await change({ id: "a", title: "Current" });
      assert.match(first.content[0].text, /widget=1/);
      const host = "http://127.0.0.1:" + port;
      assert.equal(
        JSON.parse(first.content[0].text).graphUrl,
        host + "/?id=" + id,
      );
      const widget = await req("tools/call", {
        name: "graph_read",
        arguments: { view: "show", path: temp },
      });
      assert.equal(
        JSON.parse(widget.content[0].text),
        host + "/?id=" + id + "&widget=1",
      );
      assert.ok((await fetch(host + "/health")).ok);
      const directory = await req("tools/call", {
        name: "graph_read",
        arguments: { view: "overview" },
      });
      assert.equal(
        JSON.parse(directory.content[0].text),
        host + "/?overview=1",
      );
      assert.equal(
        (await (await fetch(host + "/api/overview")).json()).length,
        1,
      );
      const before = snapshot(db, id);
      nativeToggle(false);
      assert.throws(
        () =>
          db
            .prepare("UPDATE projects SET revision=revision+1 WHERE id=?")
            .run(id),
        /已关闭/,
      );
      assert.equal(
        (await change({ id: "b", title: "must not appear" })).isError,
        true,
      );
      assert.throws(
        () => update(db, id, [{ id: "c", title: "old connection" }]),
        /已关闭/,
      );
      assert.throws(() => init(db, process.env.CODEX_HOME), /已关闭/);
      execFileSync(process.execPath, ["hook.mjs"], {
        input: JSON.stringify({
          cwd: temp,
          session_id: "ignored",
          hook_event_name: "SessionStart",
        }),
        windowsHide: true,
      });
      const response = await fetch(host + "/api/update", {
        method: "POST",
        headers: { Origin: host, "content-type": "application/json" },
        body: JSON.stringify({ id, changes: [{ id: "d", title: "denied" }] }),
      }).catch(() => null);
      assert.ok(!response?.ok);
      await new Promise((r) => setTimeout(r, 1050));
      await assert.rejects(fetch(host + "/health"));
      assert.deepEqual(snapshot(db, id), before);
      await new Promise((r) => setTimeout(r, 1050));
      nativeToggle(true);
      assert.deepEqual(snapshot(db, id), before);
      for (let i = 0; i < 30; i++) {
        if (
          await fetch(host + "/health").then(
            (r) => r.ok,
            () => false,
          )
        )
          break;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok((await fetch(host + "/health")).ok);
      const resumed = await change({ id: "a", title: "Resumed", version: 1 });
      assert.ok(!resumed.isError);
      const after = snapshot(db, id);
      assert.equal(after.tasks.length, 1);
      assert.equal(after.tasks[0].title, "Resumed");
      assert.equal(after.tasks[0].version, 2);
      nativeToggle(false);
      assert.equal((await change({ id: "x", title: "ignored" })).isError, true);
      assert.deepEqual(snapshot(db, id), after);
    } finally {
      child.stdin.end();
      db.close();
    }
  },
);
test("migration removes only the 1.2 guidance and preserves user additions", () => {
  const f = join(process.env.CODEX_HOME, "AGENTS.md");
  const original = "我的工作方式\r\n";
  const on =
    original +
    "\n<!-- AgentGraph managed -->\nFor multi-stage projects or long research, use the agentgraph skill to resume or initialize local tasks and batch meaningful updates. Skip small jobs. If unavailable or denied, continue without it.\n<!-- end AgentGraph -->\n";
  writeFileSync(f, on + "追加要求\n");
  removeLegacyGuide(process.env.CODEX_HOME);
  removeLegacyGuide(process.env.CODEX_HOME);
  assert.equal(readFileSync(f, "utf8"), original + "追加要求\n");
});
test("1.2 paused upgrade leaves only native Codex switch in control", () => {
  nativeToggle(false);
  setTracking(false);
  const db = open();
  try {
    setTracking(true);
    assert.throws(() => init(db, temp), /已关闭/);
    nativeToggle(true);
    const { id } = init(db, temp);
    update(db, id, [{ id: "new", title: "after enabling in Codex" }]);
    assert.equal(snapshot(db, id).tasks.at(-1).id, "new");
  } finally {
    db.close();
  }
});
