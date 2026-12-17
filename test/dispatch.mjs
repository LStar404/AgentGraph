// Next dispatch decision from real PSPLIB j120 resource/duration rows.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { load, db, root } from "./psplib.mjs";
const { call } = await import("../plugins/agentgraph/context.mjs");
const sizes = Array.from({ length: 12 }, (_, i) => 5 * i + 1);
export const sets = [
  ...sizes.map((g) => [g]),
  ...sizes.map((g) => [g + 1, g + 2, g + 3, g + 4]),
  ...[12, 20].flatMap((width) =>
    Array.from({ length: 60 / width }, (_, block) =>
      Array.from({ length: width }, (_, i) => 1 + block * width + i),
    ),
  ),
];
const sum = (a, b, f = 1) => a.map((x, i) => x + b[i] * f);
const numeric = (row) => row.trim().split(/\s+/).map(Number);
const priority = (a, b) => b.days - a.days || a.id - b.id;
export function scenario(dir, group) {
  const jobs = [];
  let cap = [0, 0, 0, 0];
  for (const g of sets[group]) {
    const deps = load(dir, 120, g);
    const raw = execFileSync(
      "tar",
      ["-xOf", join(dir, "j120.tgz"), "j120" + g + "_1.sm"],
      { encoding: "utf8", windowsHide: true },
    );
    const [requests, limits] = raw
      .split("REQUESTS/DURATIONS:")[1]
      .split("RESOURCEAVAILABILITIES:");
    cap = sum(cap, numeric(limits.trim().split(/\r?\n/)[1]));
    const rows = requests
      .split(/-{10,}/)[1]
      .trim()
      .split(/\r?\n/)
      .slice(1, 121);
    const base = jobs.length;
    rows.forEach((row, i) => {
      const [j, mode, days, ...use] = numeric(row);
      assert.ok(j === i + 2 && mode === 1 && days > 0 && use.length === 4);
      jobs.push({
        id: base + i + 1,
        days,
        use,
        deps: deps[i].map((d) => d + base),
      });
    });
  }
  // Choose two challenging, reproducible snapshots by the number of ready
  // jobs. No model results are used in selection.
  const status = jobs.map(() => -1),
    peaks = [];
  let free = cap.slice();
  for (let tick = 0; tick < 10000; tick++) {
    const done = status.filter((t) => t === 0).length;
    if (done === jobs.length) break;
    const ready = jobs
      .filter(
        (t) =>
          status[t.id - 1] === -1 && t.deps.every((d) => status[d - 1] === 0),
      )
      .sort(priority);
    const snapshot = {
      jobs,
      status: status.slice(),
      free: free.slice(),
      ready,
      dispatch: [],
    };
    for (const t of ready) {
      const remain = sum(free, t.use, -1);
      if (remain.some((x) => x < 0)) continue;
      free = remain;
      status[t.id - 1] = t.days;
      snapshot.dispatch.push(t.id);
    }
    const fraction = done / jobs.length,
      part = +(fraction >= 0.5);
    if (
      fraction >= 0.15 &&
      fraction < 0.85 &&
      snapshot.dispatch.length &&
      (!peaks[part] || peaks[part].ready.length < ready.length)
    )
      peaks[part] = snapshot;
    const dt = Math.min(...status.filter((t) => t > 0));
    assert.ok(isFinite(dt));
    jobs.forEach((t) => {
      if (status[t.id - 1] > 0 && (status[t.id - 1] -= dt) === 0)
        free = sum(free, t.use);
    });
  }
  assert.ok(peaks[0] && peaks[1] && status.every((t) => t === 0));
  return peaks;
}
export function prompts({ jobs, status, free, ready }) {
  const path = mkdtempSync(join(root, "dispatch-"));
  const invoke = (a) => call(db, { path, agent: "dispatch", ...a });
  invoke({
    changes: jobs.map(({ id, deps }) => ({
      id: String(id),
      title: "Task " + id,
      deps: deps.map(String),
      ...((t) =>
        t === 0
          ? { state: "done", evidence: "finished" }
          : t > 0
            ? { state: "active" }
            : {})(status[id - 1]),
    })),
  });
  const unlocked = new Set();
  for (let offset = 0; offset < jobs.length; offset += 100) {
    const page = invoke({ view: "ready", limit: 100, offset });
    page.items.forEach((t) => unlocked.add(Number(t.id)));
    if (offset + 100 >= page.total) break;
  }
  assert.deepEqual(unlocked, new Set(ready.map((t) => t.id)));
  const text =
    "Dispatch jobs now. Ready = unstarted with every direct prerequisite finished. Consider ready jobs by descending duration, breaking ties by ascending numeric ID. In that order start each that fits all four remaining resource capacities simultaneously, subtracting demands immediately, skipping any that do not fit. No other completions occur during this decision. Free capacities after running jobs (do not subtract their demands again): " +
    JSON.stringify(free) +
    ". Return ready (all ready IDs before resource checks, any order) and dispatch (IDs to start now, in required order). ";
  const row = (t) => [t.id, t.days, ...t.use];
  return {
    direct:
      text +
      "Rows [id,duration,demand1,demand2,demand3,demand4,status,...prerequisite IDs]. Status -1 unstarted, 0 finished, positive running. " +
      JSON.stringify(jobs.map((t) => [...row(t), status[t.id - 1], ...t.deps])),
    graph:
      text +
      "AgentGraph has already filtered to all and only ready jobs. Rows [id,duration,demand1,demand2,demand3,demand4]. " +
      JSON.stringify(jobs.filter((t) => unlocked.has(t.id)).map(row)),
  };
}
export const schema = {
  type: "object",
  properties: {
    ready: { type: "array", items: { type: "integer" } },
    dispatch: { type: "array", items: { type: "integer" } },
  },
  required: ["ready", "dispatch"],
  additionalProperties: false,
};
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const rows = readFileSync(process.argv[3], "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  assert.equal(rows.length, sets.length * 4);
  const results = [];
  for (const group of sets.keys())
    for (const [step, s] of scenario(process.argv[2], group).entries()) {
      prompts(s);
      for (const arm of ["direct", "graph"]) {
        const { answer, i, o } = rows.find(
          (t) => t.group === group && t.step === step && t.arm === arm,
        );
        const same = (a, b) =>
          a.length === b.length && a.every((x, i) => x === b[i]);
        const ready = same(
          answer.ready.slice().sort((a, b) => a - b),
          s.ready.map((t) => t.id).sort((a, b) => a - b),
        );
        const dispatch = same(answer.dispatch, s.dispatch);
        results.push({
          arm,
          n: s.jobs.length,
          ready,
          dispatch,
          both: ready && dispatch,
          i,
          o,
        });
      }
    }
  for (const [key, subset] of Object.entries(
    Object.groupBy(results, (t) => [t.arm, t.n]),
  ))
    console.log(
      key,
      subset.length,
      ...["ready", "dispatch", "both", "i", "o"].map((k) => [
        k,
        subset.reduce((s, t) => s + Number(t[k]), 0),
      ]),
    );
}
