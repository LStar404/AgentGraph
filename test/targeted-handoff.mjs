// Compare serialized tool responses, including pagination. No model or network.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = mkdtempSync(join(tmpdir(), "agentgraph-targets-"));
process.env.AGENTGRAPH_HOME = join(root, "store");
process.env.CODEX_HOME = join(root, "codex");
const { open, init, update } = await import("../graph.mjs");
const { query } = await import("../context.mjs");
const db = open();
try {
  const { id } = init(db, root);
  const jobs = Array.from({ length: 550 }, (_, i) => ({
    id: "w" + i,
    title: "Verify job " + i,
    state: "review",
    deps: i ? ["w" + (i - 1)] : [],
    evidence: "test",
  }));
  update(db, id, jobs);
  const targets = Array.from(
    { length: 24 },
    (_, i) => "w" + Math.round((i * 549) / 23),
  );
  function collect(ids) {
    const items = [];
    let revision,
      chars = 0,
      calls = 0;
    for (;;) {
      const page = query(db, id, {
        view: "handoff",
        targets: ids,
        limit: 100,
        offset: items.length,
      });
      revision ??= page.revision;
      assert.equal(page.revision, revision);
      chars += JSON.stringify(page).length;
      calls++;
      items.push(...page.items);
      if (items.length === page.total) return { items, chars, calls };
      assert.ok(page.items.length);
    }
  }
  const all = collect(),
    subset = collect(targets);
  assert.deepEqual(
    subset.items,
    targets.map((id) => all.items.find((t) => t.id === id)),
  );
  assert.equal(subset.calls, 1);
  assert.equal(all.calls, 6);
  assert.ok(subset.chars < all.chars / 10);
  console.log(all.chars, subset.chars, "characters");
} finally {
  db.close();
}
