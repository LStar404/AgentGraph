// Offline replay of the public workflow experiment. Never calls a model.
// node test/psplib.mjs output/workflows test/fixtures/delivery.jsonl
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const hashes = {
  30: "c18202a56588e3cdf3c1aebc5fa59d06b22ee634c74ddf554b6df6bc100044ff",
  60: "45e5e13393bf925466f57dc3beb757e221faf107695f134cebd78fa4848d7f6f",
  120: "0a87c78e36247b493b8339d1d12d486d44021416a8ed841381a10d3e988b4464",
};
export const root = mkdtempSync(join(tmpdir(), "ag-psplib-"));
process.env.AGENTGRAPH_HOME = join(root, "db");
process.env.CODEX_HOME = join(root, "profile");
delete process.env.CODEX_THREAD_ID;
const { open } = await import("../plugins/agentgraph/graph.mjs");
const { call } = await import("../plugins/agentgraph/context.mjs");
export const db = open();
process.once("exit", () => {
  db.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 4 });
});
export const cases = [1, 12, 24, 36].flatMap((group) =>
  [30, 60, 120].map((n) => ({ n, group })),
);
export const montageCases = [
  { n: 58, group: 0 },
  { n: 103, group: 0 },
  { n: 310, group: 0 },
];
const montage = {
  58: [
    "montage.json",
    "ce48aaae97f9ac253d6df48d0da86a244cb40bcff02229e30c10af0db72629fa",
  ],
  103: [
    "montage-01d.json",
    "7f615b37a39ea359a7b33eb80dd26a0e89764343b2ed8e18109a4e6fe871c977",
  ],
  310: [
    "montage-015d.json",
    "4a3c38d92b80f6d98627f388899f302653b46857d8a8524372110256653e3da3",
  ],
};
export function load(dir, n, group) {
  if (group === 0) {
    const [file, digest] = montage[n];
    const buf = readFileSync(resolve(dir, file));
    assert.equal(createHash("sha256").update(buf).digest("hex"), digest);
    const tasks = JSON.parse(buf).workflow.specification.tasks;
    const index = new Map(tasks.map((t, i) => [t.id, i + 1]));
    assert.equal(tasks.length, n);
    return tasks.map((t, i) =>
      t.parents.map((name) => {
        const id = index.get(name);
        assert.ok(id <= i);
        return id;
      }),
    );
  }
  const file = resolve(dir, "j" + n + ".tgz");
  assert.equal(
    createHash("sha256").update(readFileSync(file)).digest("hex"),
    hashes[n],
  );
  const raw = execFileSync("tar", ["-xOf", file, "j" + n + group + "_1.sm"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const rows = raw
    .split(/#successors\s+successors/i)[1]
    .trim()
    .split(/\r?\n/)
    .slice(0, n + 2);
  const deps = Array.from({ length: n }, () => []);
  for (const line of rows) {
    const [a, , size, ...out] = line.trim().split(/\s+/).map(Number);
    assert.equal(out.length, size);
    for (const b of out)
      if (a > 1 && b < n + 2) {
        assert.ok(a < b);
        deps[b - 2].push(a - 1);
      }
  }
  return deps;
}
export const schema = {
  type: "object",
  additionalProperties: false,
  required: ["passed", "revoked", "add", "remove", "eligible"],
  properties: Object.fromEntries(
    ["passed", "revoked", "add", "remove", "eligible"].map((key) => [
      key,
      {
        type: "array",
        items:
          key === "add" || key === "remove"
            ? {
                type: "object",
                additionalProperties: false,
                required: ["job", "needs"],
                properties: {
                  job: { type: "integer" },
                  needs: { type: "integer" },
                },
              }
            : { type: "integer" },
      },
    ]),
  ),
};
export function events(n, group, deps) {
  const a = 2 + (group % 3),
    b = Math.floor(n * 0.33),
    c = Math.floor(n * 0.6),
    d = Math.floor(n * 0.81);
  const extra = (job, needs) => {
    while (deps[job - 1].includes(needs)) needs++;
    assert.ok(needs < job);
    return { job, needs };
  };
  const e = extra(d, b),
    f = extra(n - 1, c);
  const range = (lo, hi) =>
    Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const phase = Math.floor(n * 0.7);
  return [
    [
      "Tests passed for every job from " +
        (phase + 1) +
        " through " +
        d +
        " inclusive. The test for " +
        a +
        " was invalidated. Job " +
        n +
        " was committed without tests.",
      { passed: range(phase + 1, d), revoked: [a] },
    ],
    [
      "Retest " +
        a +
        " passed. Job " +
        b +
        " lost its receipt. New rule: job " +
        e.job +
        " now also needs " +
        e.needs +
        ". A release note mentions " +
        c +
        ".",
      { passed: [a], revoked: [b], add: [e] },
    ],
    [
      "All remaining jobs from " +
        (d + 1) +
        " to " +
        n +
        " inclusive passed tests. No retest of " +
        b +
        ". Remove only the prerequisite " +
        e.needs +
        " of job " +
        e.job +
        ".",
      { passed: range(d + 1, n), remove: [e] },
    ],
    [
      "Job " +
        b +
        " passed retesting. Both " +
        c +
        " and " +
        a +
        " had their receipts revoked. Job " +
        f.job +
        " now requires " +
        f.needs +
        " as an additional prerequisite.",
      { passed: [b], revoked: [c, a], add: [f] },
    ],
    [
      "Job " +
        a +
        " passed. Fix for " +
        c +
        " committed but no retest. Removing the prerequisite " +
        f.needs +
        " from " +
        f.job +
        " was proposed but NOT approved.",
      { passed: [a] },
    ],
    [
      "The earlier proposal is now approved: drop " +
        f.needs +
        " from " +
        f.job +
        " only. Test for " +
        d +
        " failed, revoking its receipt. No tests ran on " +
        c +
        ".",
      { remove: [f], revoked: [d] },
    ],
    [
      "Tests for " +
        d +
        " and " +
        c +
        " passed. A revised contract invalidated job 1. No other changes.",
      { passed: [d, c], revoked: [1] },
    ],
    [
      "The retest of 1 passed. Documentation for " +
        b +
        " was reformatted. All other prior records stay in effect.",
      { passed: [1] },
    ],
  ];
}
export function apply(data, delta) {
  const changed = new Set();
  const item = (i) => {
    assert.ok(Number.isInteger(i) && i > 0 && i <= data.length);
    changed.add(i);
    return data[i - 1];
  };
  for (const i of delta.passed || []) item(i).pass = true;
  for (const i of delta.revoked || []) item(i).pass = false;
  for (const { job, needs } of delta.add || []) {
    assert.ok(needs >= 1 && needs < job);
    const t = item(job);
    t.deps = [...new Set([...t.deps, needs])];
  }
  for (const { job, needs } of delta.remove || []) {
    const t = item(job);
    t.deps = t.deps.filter((i) => i !== needs);
  }
  return changed;
}
export function score(got, want) {
  const extra = [...got].filter((id) => !want.has(id)).length,
    missing = [...want].filter((id) => !got.has(id)).length;
  return { exact: !extra && !missing, extra, missing };
}
export async function trial(
  dir,
  { n, group },
  ask,
  { arm = "paired", rounds = events } = {},
) {
  let note = "";
  const deps = load(dir, n, group);
  const truth = deps.map((row, i) => ({
    deps: row.slice(),
    pass: i < Math.floor(n * 0.7),
  }));
  const path = mkdtempSync(join(root, "run-"));
  const invoke = (a) => call(db, { path, agent: "fixture", ...a });
  const patch = (id, t) => ({
    id: String(id),
    deps: t.deps.map(String),
    state: t.pass ? "review" : "todo",
    evidence: t.pass ? "test receipt" : "",
  });
  invoke({
    changes: truth.map((t, i) => ({
      ...patch(i + 1, t),
      title: "Job " + (i + 1),
    })),
  });
  const scores = [];
  for (const [step, [change, delta]] of rounds(n, group, deps).entries()) {
    const records = [];
    for (let offset = 0; offset < n; offset += 100) {
      const page = invoke({ view: "handoff", offset, limit: 100 });
      records.push(
        ...page.items.map((t) => ({
          deps: t.deps.map(Number),
          pass: !!t.hasReviewEvidence,
          version: t.version,
        })),
      );
    }
    const input =
      "Prepare an exact release allowlist for jobs 1 to " +
      n +
      ". A job is eligible iff its own test receipt is valid AND every direct prerequisite is eligible, recursively. A blocked job keeps its receipt. Only explicit tests or invalidations change receipts. Commits and proposals alone do nothing. IDs are topologically ordered. First record today's direct changes only in passed/revoked (IDs) and add/remove (job requires needs, one edge per object). Then compute eligible (all eligible IDs after changes, including unchanged jobs). Use [] when empty. Previous handoff, one row per job in ID order, format [job,validReceipt(1 or 0),...direct prerequisite IDs]: " +
      JSON.stringify(records.map((t, i) => [i + 1, +t.pass, ...t.deps])) +
      ". Today's update: " +
      change;
    const goal =
      "Prepare an exact release allowlist for jobs 1 to " +
      n +
      ". A job is eligible iff its own test receipt is valid AND every direct prerequisite is eligible, recursively. A blocked job keeps its receipt. Only explicit tests or invalidations change receipts. Commits and proposals alone do nothing. IDs are topologically ordered. ";
    const initial =
      "Previous handoff, format [job,validReceipt(1 or 0),...direct prerequisite IDs]: " +
      JSON.stringify(records.map((t, i) => [i + 1, +t.pass, ...t.deps]));
    const prompt =
      arm === "paired"
        ? input
        : goal +
          (arm === "notes"
            ? "Return eligible (all eligible IDs after changes, including unchanged jobs) and a handoff string for your successor. Preserve everything needed for future changes. Use any format, including compact structured data. Your successor gets these same rules and the handoff only. " +
              (step ? "Previous handoff: " + note : initial)
            : "The task graph stores your edits for the next handoff and computes the allowlist. Return only today's direct changes in passed/revoked (IDs) and add/remove (job requires needs, one edge per object). Use [] when empty. " +
              initial) +
          ". Today's update: " +
          change;
    const answer = await ask({ step, n, group, input: prompt });
    apply(truth, delta);
    // Independent forward evaluation, without AgentGraph or model-generated state.
    const want = new Set();
    truth.forEach((t, i) => {
      if (t.pass && t.deps.every((id) => want.has(id))) want.add(i + 1);
    });
    if (arm === "notes") {
      note = answer.handoff;
      scores.push({ step, model: score(new Set(answer.eligible), want) });
      continue;
    }
    let invalid = false;
    try {
      const ids = apply(records, answer);
      if (ids.size)
        invoke({
          changes: [...ids].map((id) => ({
            ...patch(id, records[id - 1]),
            version: records[id - 1].version,
          })),
        });
    } catch (error) {
      if (error.code !== "ERR_ASSERTION") throw error;
      invalid = true;
    }
    const check = invoke({ view: "check" });
    assert.ok(check.preview);
    scores.push({
      step,
      invalid,
      model: score(new Set(answer.eligible), want),
      graph: score(new Set(check.eligible.map(Number)), want),
    });
  }
  return scores;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const answers = readFileSync(process.argv[3], "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  for (const model of new Set(answers.map((x) => x.model))) {
    const all = [];
    for (const spec of [...cases, ...montageCases]) {
      const byStep = answers.filter(
        (x) => x.model === model && x.n === spec.n && x.group === spec.group,
      );
      assert.equal(byStep.length, 8);
      const result = await trial(
        process.argv[2],
        spec,
        ({ step }) => byStep.find((x) => x.step === step).answer,
      );
      all.push(...result);
    }
    assert.ok(
      all.every((t) => !t.invalid),
      "unexpected invalid update in saved answers",
    );
    for (const arm of ["model", "graph"]) {
      console.log(
        model,
        arm,
        all.filter((t) => t[arm].exact).length,
        "/",
        all.length,
        "extra",
        all.reduce((s, t) => s + t[arm].extra, 0),
        "missed",
        all.reduce((s, t) => s + t[arm].missing, 0),
      );
    }
  }
}
