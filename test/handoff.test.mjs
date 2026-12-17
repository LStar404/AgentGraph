import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = mkdtempSync(join(tmpdir(), "handoff-"));
process.env.AGENTGRAPH_HOME = join(root, "data");
process.env.CODEX_HOME = join(root, "codex");
const { open, init, update, snapshot } = await import("../graph.mjs");
const { query } = await import("../context.mjs");
test("preview transitive gates, revocation, added and removed edges across restarts without accepting anything", () => {
  let db = open();
  const { id } = init(db, root);
  const read = (a) => query(db, id, a, "handoff");
  const put = (changes) => update(db, id, changes, "test");
  const deps = {
    M: [],
    L: ["M"],
    Q: ["L"],
    S: ["M"],
    T: ["S"],
    P: [],
    K: ["P"],
    R: ["Q", "T", "K"],
  };
  put(Object.entries(deps).map(([id, deps]) => ({ id, title: id, deps })));
  function check(candidates, expected) {
    db.close();
    db = open();
    const before = snapshot(db, id);
    const r = read({ view: "check", candidates: [...candidates] });
    assert.equal(r.preview, true);
    assert.equal(r.eligible.sort().join(""), [...expected].sort().join(""));
    assert.deepEqual(snapshot(db, id), before);
  }
  check("MLPS", "MLPS");
  check("MQSTPKR", "MPSTK");
  put([{ id: "K", version: 1, deps: ["P", "S"] }]);
  check("MLQTPKR", "MLQP");
  put([{ id: "R", version: 1, deps: ["Q", "K"] }]);
  check("MLQSKR", "MLQS");
  check("MLQSPKR", "MLQSPKR");
  check("LQSTPKR", "P");
  put([{ id: "S", version: 1, state: "blocked", blocker: "missing input" }]);
  check("MLQSPKR", "MLQP");
  assert.throws(
    () => read({ view: "check", candidates: ["missing"] }),
    /未找到/,
  );
  assert.throws(() => put([{ id: "S", version: 2, deps: [""] }]), /ID/);
  assert.deepEqual(read({ view: "handoff", offset: 7 }).items[0].deps, [
    "Q",
    "K",
  ]);
  db.close();
});
test("compact handoff preserves acceptance, recent human edits and leaves details on demand", () => {
  const db = open();
  const { id } = init(db, mkdtempSync(join(root, "more-")), "project", "goal");
  update(db, id, [
    {
      id: "a",
      title: "build",
      state: "active",
      agent: "me",
      acceptance: "must replay",
      checkpoint: "x".repeat(3000),
    },
  ]);
  update(
    db,
    id,
    Array.from({ length: 40 }, (_, i) => ({
      id: "b" + i,
      title: "backlog",
      priority: "P3",
    })),
    "worker",
  );
  const focus = query(db, id, {}, "me");
  assert.equal(focus.human[0][0], "a");
  assert.equal(focus.mine[0].acceptance, "must replay");
  assert.equal(focus.resume.length, 0);
  assert.ok(JSON.stringify(focus).length < 1000);
  assert.equal(query(db, id, { id: "a" }).task.checkpoint.length, 3000);
  assert.ok(query(db, id, { view: "summary" }).roots.length > 5);
  db.close();
});
