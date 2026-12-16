import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const root = mkdtempSync(join(tmpdir(), "agentgraph-split-"));
const work = join(root, "shared-project");
mkdirSync(work);
process.env.AGENTGRAPH_HOME = join(root, "store");
process.env.CODEX_HOME = join(root, "codex-home");
mkdirSync(process.env.CODEX_HOME);
const packages = [
  ["codex", "AgentGraph-Codex.tar.gz", "plugins/agentgraph"],
  ["antigravity", "AgentGraph-Antigravity.tar.gz", "agentgraph"],
  ["deepseek", "AgentGraph-DeepSeek.tgz", "package"],
];
const clients = [];
for (const [name, file, dir] of packages) {
  const target = join(root, name);
  mkdirSync(target);
  execFileSync("tar", ["-xzf", resolve("output", file)], {
    cwd: target,
    windowsHide: true,
  });
  const mod = await import(pathToFileURL(join(target, dir, "graph.mjs")));
  assert.equal(mod.platform, name);
  const db = mod.open();
  assert.deepEqual(mod.projects(db), []);
  const { id } = mod.init(db, work, "fixture " + name);
  mod.update(db, id, [{ id: "same", title: name, state: "active" }]);
  clients.push({ mod, db, name, id });
}
assert.equal(new Set(clients.map((c) => c.id)).size, 3);
for (const { db, mod, name, id } of clients) {
  assert.deepEqual(
    mod.projects(db).map((p) => p.name),
    ["fixture " + name],
  );
  assert.equal(mod.rows(db, id, "tasks")[0].title, name);
  for (const other of clients)
    if (other.id !== id) assert.equal(mod.project(db, other.id), undefined);
}
writeFileSync(
  join(process.env.CODEX_HOME, "config.toml"),
  '[plugins."agentgraph@agentgraph-local"]\nenabled = false\n',
);
for (const { db, mod, name, id } of clients) {
  const update = () =>
    mod.update(db, id, [
      { id: "same", version: 1, state: "done", evidence: "fixture" },
    ]);
  if (name === "codex") assert.throws(update);
  else update();
  db.close();
}
console.log(
  "PASS three release packages, same directory, same task ID, independent progress and switches",
);
