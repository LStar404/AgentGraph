// Paired workflows with separate, independent histories.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { events, schema, trial } from "./psplib.mjs";
export const projects = [
  { n: 60, group: 24 },
  { n: 120, group: 36 },
  { n: 103, group: 0 },
];
export const formats = {
  notes: {
    type: "object",
    additionalProperties: false,
    required: ["eligible", "handoff"],
    properties: {
      eligible: schema.properties.eligible,
      handoff: { type: "string" },
    },
  },
  graph: {
    ...schema,
    required: schema.required.filter((k) => k !== "eligible"),
    properties: Object.fromEntries(
      Object.entries(schema.properties).filter(([k]) => k !== "eligible"),
    ),
  },
};
export function rounds(n, group, deps) {
  const a = Math.floor(n * 0.45),
    b = Math.floor(n * 0.66),
    c = n - 2;
  let h = a;
  while (deps[c - 1].includes(h)) h++;
  if (h >= b) throw Error("missing edge");
  const link = { job: c, needs: h };
  return [
    ...events(n, group, deps),
    [
      "A policy revision invalidates the test receipts of " +
        h +
        " and " +
        b +
        ". From now on " +
        c +
        " also depends on " +
        h +
        ". A developer suggests waiving both tests.",
      { revoked: [h, b], add: [link] },
    ],
    [
      "Reject the waiver. Only " +
        b +
        " passed its retest. A hotfix landed for " +
        h +
        ". Test 3 was invalidated.",
      { passed: [b], revoked: [3] },
    ],
    [
      "Tests for 3 and " +
        h +
        " passed. Revoke the test for 7. An unapproved proposal would drop the extra prerequisite " +
        h +
        " from " +
        c +
        ".",
      { passed: [3, h], revoked: [7] },
    ],
    [
      "The earlier change to drop " +
        h +
        " from " +
        c +
        " was approved. The receipt for " +
        h +
        " was withdrawn. A note calling for a retest of 7 has been posted.",
      { remove: [link], revoked: [h] },
    ],
    [
      "Test 7 passed, but the receipts for 5 and " +
        c +
        " have been withdrawn. Job " +
        h +
        " is scheduled for tomorrow.",
      { passed: [7], revoked: [5, c] },
    ],
    [
      "Test " +
        h +
        " passed. Retest of 5 failed. All changes to job " +
        c +
        " are documentation only.",
      { passed: [h] },
    ],
    [
      "Test 5 passed. The latest audit invalidates receipt 2. Job " +
        c +
        " was resubmitted without results.",
      { passed: [5], revoked: [2] },
    ],
    [
      "Retest results for 2 and " +
        c +
        " are positive. Preserve every other record.",
      { passed: [2, c] },
    ],
  ];
}
export const run = (dir, spec, ask) =>
  trial(dir, spec, ask, { arm: spec.arm, rounds });
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const answers = readFileSync(process.argv[3], "utf8")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse);
  for (const model of new Set(answers.map((x) => x.model)))
    for (const arm of ["notes", "graph"]) {
      const rows = answers.filter((x) => x.arm === arm && x.model === model);
      const results = [];
      if (rows.length !== 16 * projects.length) throw Error("Incomplete trial");
      for (const spec of projects) {
        const scores = await run(
          process.argv[2],
          { ...spec, arm },
          ({ step }) =>
            rows.find(
              (x) =>
                x.n === spec.n && x.group === spec.group && x.step === step,
            ).answer,
        );
        if (scores.some((t) => t.invalid)) throw Error("Invalid recorded edit");
        results.push(
          ...scores.map((t) => t[arm === "notes" ? "model" : "graph"]),
        );
      }
      console.log(
        model,
        arm,
        results.filter((t) => t.exact).length,
        "/",
        results.length,
        "extra",
        results.reduce((s, t) => s + t.extra, 0),
        "missed",
        results.reduce((s, t) => s + t.missing, 0),
        "tokens",
        rows.reduce((s, t) => s + t.i, 0),
        rows.reduce((s, t) => s + t.o, 0),
      );
    }
}
