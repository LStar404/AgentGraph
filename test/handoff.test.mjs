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
test("preview across pages keeps review evidence, excludes cancelled branches, honours active holds and never writes", () => {
  const db = open(),
    { id } = init(db, mkdtempSync(join(root, "wide-")));
  const chain = Array.from({ length: 120 }, (_, i) => ({
    id: "k" + i,
    title: "task " + i,
    state: "review",
    evidence: "receipt",
    deps: i ? ["k" + (i - 1)] : [],
  }));
  update(db, id, [
    ...chain,
    { id: "skip", title: "no receipt", state: "review" },
    ...["paused", "cancelled", "blocked"].flatMap((state) => [
      {
        id: state,
        title: state,
        state,
        ...(state === "blocked" ? { blocker: "testing" } : {}),
      },
      {
        id: state + "-leaf",
        title: "test",
        state: "review",
        parent: state,
        evidence: "receipt",
      },
    ]),
    {
      id: "issue",
      title: "unresolved",
      state: "review",
      issues: "regression",
      evidence: "receipt",
    },
    {
      id: "downstream",
      title: "test",
      state: "review",
      evidence: "receipt",
      deps: ["paused-leaf"],
    },
  ]);
  const preview = (candidates) => query(db, id, { view: "check", candidates });
  const ids = chain.map((t) => t.id),
    before = snapshot(db, id);
  assert.deepEqual(preview().eligible, ids);
  assert.deepEqual(preview(ids).eligible, ids);
  assert.deepEqual(preview([]).eligible, []);
  const pick = (targets) => query(db, id, { view: "handoff", targets });
  assert.deepEqual(pick([]).items, []);
  assert.throws(() => pick(["k119", "missing"]), /未找到/);
  assert.deepEqual(
    pick(["k119", "k0", "k119"]).items.map((t) => t.id),
    ["k119", "k0"],
  );
  assert.deepEqual(pick(["k119"]).items[0].deps, ["k118"]);
  assert.equal(pick(["k119"]).revision, preview().revision);
  const targeted = (targets) => query(db, id, { view: "check", targets });
  assert.deepEqual(targeted(["k119", "k119", "skip"]).eligible, ["k119"]);
  assert.equal(targeted(["skip"]).held[0].reason, "not_candidate");
  assert.deepEqual(targeted([]).eligible, []);
  assert.throws(() => targeted(["no-id"]), /未找到/);
  assert.throws(() => targeted(["paused"]), /末级/);
  assert.throws(() => targeted("k119"), /5000/);
  assert.deepEqual(
    preview()
      .held.map((t) => t.id)
      .sort(),
    ["blocked-leaf", "downstream", "issue", "paused-leaf"],
  );
  assert.throws(() => preview(Array(5001).fill("k1")), /5000/);
  assert.deepEqual(snapshot(db, id), before);
  update(db, id, [{ id: "k80", version: 1, state: "todo", evidence: "" }]);
  assert.deepEqual(preview().eligible, ids.slice(0, 80));
  assert.deepEqual(targeted(["k119"]).held[0].waitingFor, ["k118"]);
  assert.equal(
    query(db, id, { view: "handoff", offset: 119, limit: 1 }).items[0]
      .hasReviewEvidence,
    true,
  );
  db.close();
});
test("an external batch count rejects omissions and duplicates before project or task writes", async () => {
  const { call } = await import("../context.mjs");
  const db = open(),
    path = mkdtempSync(join(root, "batch-"));
  const batch = Array.from({ length: 60 }, (_, i) => ({
    id: String(251 + i),
    title: "Job " + (251 + i),
  }));
  const send = (changes, expectedCount = 60) =>
    call(db, { path, agent: "test", changes, expectedCount });
  assert.throws(() => send(batch.filter((t) => t.id !== "289")), /59/);
  assert.equal(call(db, { path }).initialized, false);
  send(batch);
  const original = call(db, { path, view: "summary" });
  assert.throws(() => send([batch[0], batch[0]], 2), /重复/);
  assert.throws(() => send([{ title: "no ID" }], 1), /ID/);
  assert.throws(() => send(batch, "60"), /整数/);
  assert.deepEqual(call(db, { path, view: "summary" }), original);
  db.close();
});
