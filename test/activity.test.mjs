import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const base = mkdtempSync(join(tmpdir(), "ag-review-"));
process.env.AGENTGRAPH_HOME = join(base, "store");
process.env.CODEX_HOME = join(base, "codex");
const { open, init, snapshot, disabledFile, update } =
  await import("../graph.mjs");
const { serve, dump } = await import("../server.mjs");
test("review is per activity, survives restart, and never accepts or edits tasks", async (t) => {
  const path = mkdtempSync(join(base, "repo-"));
  const git = (...args) =>
    execFileSync("git", ["-C", path, ...args], {
      windowsHide: true,
      env: {
        ...process.env,
        GIT_COMMITTER_DATE: "2024-01-01T00:00:00Z",
        GIT_AUTHOR_DATE: "2024-01-01T00:00:00Z",
      },
    });
  git("init", "-q");
  mkdirSync(join(path, "docs"));
  const commit = (file) => {
    writeFileSync(join(path, file), "secret");
    git("add", "--", file);
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=test@example.org",
      "commit",
      "--no-gpg-sign",
      "-qm",
      "secret",
    );
    return git("rev-parse", "HEAD").toString().trim().slice(0, 8);
  };
  const code = commit("app.ts"),
    contract = commit("docs/接口.md"),
    doc = commit("README.md");
  let db = open(),
    server,
    url;
  const { id } = init(db, path, "demo");
  update(db, id, [
    {
      id: "api",
      title: "contract",
      state: "done",
      evidence: "checked `docs/接口.md`",
      files: "app.ts",
    },
    { id: "other", title: "other", acceptance: "other/README.md, myapp.ts" },
  ]);
  db.prepare(
    "UPDATE tasks SET data=json_set(data,'$.updated','2022-01-01T00:00:00Z') WHERE p=?",
  ).run(id);
  const start = async () => {
    server = serve(db);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    url = "http://127.0.0.1:" + server.address().port + "/api/";
  };
  await start();
  t.after(() => {
    server.close();
    db.close();
  });
  const read = async () => (await fetch(url + "activity?id=" + id)).json();
  const review = (key, reviewed = true, p = id) =>
    fetch(url + "review", {
      method: "POST",
      headers: {
        Origin: new URL(url).origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: p, key, reviewed }),
    });
  const before = dump(db, id);
  const activity = await read();
  assert.equal(activity.newer, 3, JSON.stringify(activity));
  assert.doesNotMatch(JSON.stringify(activity), /secret|README|接口/);
  const item = (hash) => activity.items.find((i) => i.commit === hash);
  assert.deepEqual(item(doc).tasks, []);
  assert.deepEqual(item(contract).tasks, [
    { id: "api", title: "contract", status: "done" },
  ]);
  assert.deepEqual(item(code).tasks, item(contract).tasks);
  const key = item(doc).key;
  assert.equal((await review(key, true, "other")).ok, false);
  assert.equal((await review("bogus")).ok, false);
  assert.ok((await review(key)).ok);
  assert.ok((await review(key)).ok);
  assert.deepEqual(dump(db, id), before);
  await new Promise((r) => server.close(r));
  db.close();
  db = open();
  await start();
  assert.deepEqual(
    (await read()).items
      .filter((i) => !i.reviewed)
      .map((i) => i.commit)
      .sort(),
    [code, contract].sort(),
  );
  assert.equal((await read()).newer, 2);
  assert.ok((await review(key, false)).ok);
  assert.equal((await read()).newer, 3);
  assert.deepEqual(
    snapshot(db, id).tasks.find((t) => t.id === "api").version,
    1,
  );
  update(db, id, [
    { id: "other", version: 1, checkpoint: "independent change" },
  ]);
  assert.equal((await read()).newer, 2);
  writeFileSync(disabledFile, "");
  try {
    assert.equal((await review(item(code).key)).ok, false);
  } finally {
    unlinkSync(disabledFile);
  }
  assert.equal((await read()).newer, 2);
  update(db, id, [
    { id: "api", version: 1, state: "review", reason: "recheck contract" },
  ]);
  assert.equal((await read()).pending, false);
  // Acknowledging one dirty version cannot suppress a later edit to the same file.
  await new Promise((r) => server.close(r));
  db.close();
  const source = join(path, "app.ts");
  writeFileSync(source, "second revision");
  db = open();
  await start();
  db.prepare(
    "UPDATE tasks SET data=json_set(data,'$.updated','2025-01-01T00:00:00Z') WHERE p=?",
  ).run(id);
  const dirty = (await read()).items.find((i) => i.kind === "file");
  assert.deepEqual(
    dirty.tasks.map((t) => t.id),
    ["api"],
  );
  assert.ok((await review(dirty.key)).ok);
  assert.equal((await read()).pending, false);
  await new Promise((r) => server.close(r));
  db.close();
  writeFileSync(source, "revision three is different");
  db = open();
  await start();
  const next = (await read()).items.find((i) => i.kind === "file");
  assert.notEqual(next.key, dirty.key);
  assert.ok(!next.reviewed);
});
