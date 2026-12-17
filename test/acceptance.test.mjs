import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = mkdtempSync(join(tmpdir(), "agentgraph-accept-"));
process.env.AGENTGRAPH_HOME = join(root, "store");
process.env.CODEX_HOME = join(root, "codex");
const {
  init,
  open,
  update,
  snapshot,
  recordAcceptance,
  disabledFile,
  presence,
} = await import("../graph.mjs");
const { query } = await import("../context.mjs");
test("task completion, review, failed dependency and renewed acceptance stay distinct", () => {
  let db = open();
  const { id } = init(db, root);
  const snap = () => snapshot(db, id),
    gate = () => snap().acceptance;
  const decide = (status, extra = {}) =>
    recordAcceptance(db, { ...gate(), id, status, note: "checks", ...extra });
  assert.equal(gate().status, "open");
  assert.throws(() => decide("passed"), /未完成/);
  update(
    db,
    id,
    [
      { id: "a", title: "Build", state: "done", evidence: "unit checks" },
      {
        id: "b",
        title: "Package",
        deps: ["a"],
        state: "done",
        evidence: "local",
      },
    ],
    "agent",
  );
  assert.equal(gate().status, "pending");
  assert.equal(query(db, id, {}).acceptance.status, "pending");
  const original = gate();
  assert.throws(() => decide("passed", { note: " " }), /验收依据/);
  assert.throws(() => decide("failed", { failedTask: "unknown" }), /末级/);
  assert.equal(decide("passed").status, "passed");
  const pass = gate();
  presence(db, id, { id: "worker", session: "worker" });
  update(db, id, [{ id: "a", version: 1, title: "Build" }], "agent");
  assert.deepEqual(gate(), pass);
  assert.throws(
    () => decide("failed", { ...original, status: "failed" }),
    /重新核对/,
  );
  const fail = decide("failed", { failedTask: "a", note: "regression" });
  assert.equal(fail.status, "failed");
  assert.equal(fail.ready, false);
  assert.equal(query(db, id, {}).acceptance.note, "regression");
  assert.equal(snap().tasks.find((t) => t.id === "b").status, "waiting");
  const parent = snap().tasks.find((t) => t.id === "a");
  assert.equal(parent.evidence, "");
  assert.throws(() => decide("passed"), /未完成/);
  assert.throws(
    () => update(db, id, [{ id: "a", version: 2, state: "done" }], "agent"),
    /证据/,
  );
  update(
    db,
    id,
    [{ id: "a", version: 2, state: "done", evidence: "rerun", blocker: "" }],
    "agent",
  );
  assert.equal(gate().status, "stale");
  assert.equal(gate().outcome, "failed");
  const fresh = decide("passed");
  assert.equal(fresh.status, "passed");
  db.close();
  db = open();
  assert.deepEqual(gate(), fresh);
  writeFileSync(disabledFile, "disabled");
  try {
    assert.throws(() => decide("failed"), /关闭|停用/);
  } finally {
    unlinkSync(disabledFile);
  }
  assert.deepEqual(gate(), fresh);
  db.close();
});

test("mixed stale and missing versions return one scoped reread and no partial writes", () => {
  const db = open(),
    { id } = init(db, mkdtempSync(join(root, "stale-")));
  const put = (changes) => update(db, id, changes, "worker");
  put([
    { id: "x", title: "Research" },
    { id: "y", title: "Verify" },
  ]);
  put([{ id: "y", version: 1, checkpoint: "changed elsewhere" }]);
  const before = snapshot(db, id);
  assert.throws(
    () =>
      put([
        { id: "new", title: "New" },
        { id: "x", state: "active" },
        { id: "y", state: "active", version: 1 },
      ]),
    /缺少 version 1 项。版本不符 1 项。.*targets=\["x","y"\]/,
  );
  assert.deepEqual(snapshot(db, id), before);
  const rows = query(db, id, { view: "handoff", targets: ["x", "y"] }).items;
  assert.deepEqual(
    rows.map((t) => t.version),
    [1, 2],
  );
  assert.equal(rows[1].checkpoint, "changed elsewhere");
  assert.deepEqual(
    put(rows.map(({ id, version }) => ({ id, version, state: "active" })))
      .versions,
    [2, 3],
  );
  db.close();
});
