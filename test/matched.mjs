// Identical event schedules across hosts. Each trajectory preserves its own mistakes.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { stress, suites } from "./release-stress.mjs";
const read = (name) =>
  readFileSync(
    new URL("./fixtures/" + name + ".jsonl", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
const rows = read("stress")
  .filter((t) => t.step < 8)
  .concat(read("hosts"));
assert.equal(rows.length, 160);
for (const model of new Set(rows.map((r) => r.model))) {
  const scores = [];
  for (const group of suites.keys()) {
    const records = rows.filter((r) => r.group === group && r.model === model);
    assert.equal(records.length, 8);
    const result = await stress(
      process.argv[2],
      { group, count: 8 },
      ({ step }) => records.find((r) => r.step === step).answer,
    );
    for (const r of records)
      if (model.startsWith("dsh-")) {
        assert.deepEqual(new Set(r.preview), new Set(result[r.step].preview));
      }
    scores.push(...result);
  }
  for (const arm of ["model", "graph"])
    console.log(
      model,
      arm,
      scores.filter((r) => r[arm].exact).length,
      "/",
      scores.length,
      "extra",
      scores.reduce((s, r) => s + r[arm].extra, 0),
      "missing",
      scores.reduce((s, r) => s + r[arm].missing, 0),
    );
}
