// 48 successive handoffs with independent release questions. No network.
import { readFileSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { load, score, apply, root, db } from "./psplib.mjs";

const { call } = await import("../plugins/agentgraph/context.mjs");
export const suites = [
  [
    [120, 1],
    [120, 12],
    [120, 24],
  ],
  [
    [120, 36],
    [103, 0],
    [120, 1],
  ],
  [
    [120, 24],
    [120, 36],
    [310, 0],
  ],
  [
    [120, 12],
    [120, 24],
    [120, 36],
    [120, 1],
  ],
];
export function prepare(dir, group) {
  let seed = 3571 + group;
  const next = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const permute = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const data = [],
    ranges = [];
  for (const [n, g] of suites[group]) {
    const start = data.length;
    ranges.push({ start, n });
    load(dir, n, g).forEach((row, i) => {
      const deps = row.map((x) => x + start);
      if (start && i % 17 === 0) deps.push(1 + Math.floor(next() * start));
      data.push({ deps, pass: true });
    });
  }
  const ids = permute(data.map((_, i) => i + 1));
  const order = permute(ids);
  const events = [];
  for (let cycle = 0; cycle < 6; cycle++) {
    const { start, n } = ranges[cycle % (ranges.length - 1)];
    const a = start + 3 + Math.floor(next() * n * 0.22),
      b = start + Math.floor(n * 0.36 + next() * n * 0.13);
    const c = 2 + Math.floor(next() * (ranges[1].n * 0.25)) + ranges[1].start;
    const d = data.length - 1 - cycle;
    const h = data.length - 12 - cycle;
    const edge = (job, needs) => {
      while (data[job - 1].deps.includes(needs)) needs++;
      return { job, needs };
    };
    const x = edge(d, a),
      y = edge(h, b);
    const k = ids[a - 1],
      l = ids[b - 1],
      m = ids[c - 1],
      j = ids[d - 1],
      q = ids[h - 1],
      p = ids[x.needs - 1],
      r = ids[y.needs - 1];
    const updates = [
      [
        "Revoke receipts " +
          k +
          " and " +
          l +
          ". Effective immediately, " +
          j +
          " also requires " +
          p +
          ". Proposed retest of " +
          m +
          " has no results.",
        { revoked: [a, b], add: [x] },
      ],
      [
        "Only " +
          l +
          " passed a retest. Revoke " +
          m +
          ". A memo proposes dropping " +
          p +
          " from " +
          j +
          " but awaits approval.",
        { passed: [b], revoked: [c] },
      ],
      [
        "Approve the memo dropping " +
          p +
          " from " +
          j +
          ". New dependency: " +
          q +
          " also requires " +
          r +
          ". Fix for " +
          k +
          " landed without a test.",
        { remove: [x], add: [y] },
      ],
      [
        "Test " +
          k +
          " passed. Retesting " +
          m +
          " is scheduled. Revoke " +
          l +
          " again.",
        { passed: [a], revoked: [b] },
      ],
      [
        "Retest " +
          m +
          " succeeded. The request to drop " +
          r +
          " from " +
          q +
          " was rejected. Invalidate " +
          j +
          ".",
        { passed: [c], revoked: [d] },
      ],
      [
        "Now remove " +
          r +
          " from " +
          q +
          " by special exception. Receipt " +
          k +
          " expired. No other changes.",
        { remove: [y], revoked: [a] },
      ],
      [
        "Both " + l + " and " + j + " passed. " + k + " has a new commit only.",
        { passed: [b, d] },
      ],
      [
        "Retest of " + k + " passed. No outstanding proposals were approved.",
        { passed: [a] },
      ],
    ];
    const sample = permute(order.filter((i) => i !== h && i !== d))
      .slice(0, 22)
      .concat(h, d);
    for (const [change, delta] of updates)
      events.push({ sample: permute(sample), change, delta });
  }
  return { data, ids, order, events };
}
export async function stress(dir, { group, count = 48 }, ask) {
  const { data, ids, order, events } = prepare(dir, group);
  const path = mkdtempSync(join(root, "ag-stress-"));
  const invoke = (a) => call(db, { path, agent: "fixture", ...a });
  const id = (i) => String(ids[i - 1]);
  const position = new Map(ids.map((x, i) => [x, i + 1]));
  const idx = (x) => {
    assert.ok(position.has(x));
    return position.get(x);
  };
  const patch = (i, t) => ({
    id: id(i),
    deps: t.deps.map(id),
    state: t.pass ? "review" : "todo",
    evidence: t.pass ? "receipt" : "",
  });
  invoke({
    changes: data.map((t, i) => ({
      ...patch(i + 1, t),
      title: "Job " + id(i + 1),
    })),
  });
  const scores = [];
  for (const [step, { sample, change, delta }] of events
    .slice(0, count)
    .entries()) {
    const records = [];
    for (let offset = 0; offset < data.length; offset += 100) {
      for (const t of invoke({ view: "handoff", limit: 100, offset }).items)
        records[idx(+t.id) - 1] = {
          deps: t.deps.map((x) => idx(+x)),
          pass: !!t.hasReviewEvidence,
          version: t.version,
        };
    }
    const input =
      "Return the exact release allowlist among the 24 requested IDs only. Each job requires its own valid receipt and all prerequisites recursively eligible. Blocked jobs keep their receipts. Treat proposals and commits without tests as non-events. Record only today's direct receipt changes under passed and revoked, and today's direct edge changes under add and remove (job requires needs). Use [] for no changes. Then return eligible for requested IDs only, including unchanged jobs. IDs and rows are unordered. Previous handoff rows [job,validReceipt(1/0),...direct prerequisites]: " +
      JSON.stringify(
        order.map((i) => [
          ids[i - 1],
          +records[i - 1].pass,
          ...records[i - 1].deps.map((x) => ids[x - 1]),
        ]),
      ) +
      ". Today: " +
      change +
      " Requested: " +
      JSON.stringify(sample.map((i) => ids[i - 1]));
    const answer = await ask({ step, n: data.length, group, input });
    apply(data, delta);
    const allow = new Set();
    data.forEach((t, i) => {
      if (t.pass && t.deps.every((d) => allow.has(d))) allow.add(i + 1);
    });
    const want = new Set(
      sample.filter((i) => allow.has(i)).map((i) => ids[i - 1]),
    );
    let invalid = false;
    try {
      const edge = ({ job, needs }) => ({ job: idx(job), needs: idx(needs) });
      const changes = apply(records, {
        passed: answer.passed.map(idx),
        revoked: answer.revoked.map(idx),
        add: answer.add.map(edge),
        remove: answer.remove.map(edge),
      });
      if (changes.size)
        invoke({
          changes: [...changes].map((i) => ({
            ...patch(i, records[i - 1]),
            version: records[i - 1].version,
          })),
        });
    } catch (e) {
      if (e.code !== "ERR_ASSERTION") throw e;
      invalid = true;
    }
    const full = invoke({ view: "check" });
    const selected = invoke({ view: "check", targets: sample.map(id) });
    const eligible = new Set(selected.eligible);
    // A plain topological traversal should give exactly the same projection for
    // the same stored receipts. This check is separate from the true event log.
    if (!invalid) {
      const reference = new Set();
      records.forEach((t, i) => {
        if (t.pass && t.deps.every((d) => reference.has(d)))
          reference.add(i + 1);
      });
      assert.deepEqual(new Set(full.eligible), new Set([...reference].map(id)));
    }
    assert.deepEqual(
      eligible,
      new Set(full.eligible.filter((t) => sample.map(id).includes(t))),
    );
    const got = new Set(
      sample.filter((i) => eligible.has(id(i))).map((i) => ids[i - 1]),
    );
    scores.push({
      step,
      invalid,
      preview:[...got],
      full: JSON.stringify(full).length,
      selected: JSON.stringify(selected).length,
      size: want.size,
      model: score(new Set(answer.eligible), want),
      graph: score(got, want),
    });
  }

  return scores;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const rows = readFileSync(process.argv[3], "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  for (const model of new Set(rows.map((t) => t.model))) {
    const results = [];
    for (const group of suites.keys()) {
      const count = 48;
      assert.equal(
        rows.filter((t) => t.model === model && t.group === group).length,
        count,
      );
      const scores = await stress(
        process.argv[2],
        { group, count },
        ({ step }) =>
          rows.find(
            (r) => r.model === model && r.group === group && r.step === step,
          ).answer,
      );
      results.push(...scores);
      console.log(
        model,
        group,
        ...["model", "graph"].map(
          (k) => scores.filter((s) => s[k].exact).length,
        ),
        scores.filter((s) => s.invalid).length,
      );
    }
    console.log(
      model,
      "check response characters",
      ...["full", "selected"].map((k) =>
        results.reduce((sum, t) => sum + t[k], 0),
      ),
    );
    for (const k of ["model", "graph"])
      console.log(
        model,
        k,
        results.filter((s) => s[k].exact).length,
        results.length,
        ...["extra", "missing"].map((f) =>
          results.reduce((sum, t) => sum + t[k][f], 0),
        ),
      );
  }
}
