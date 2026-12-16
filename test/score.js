import { ready } from "./plan.mjs";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
const a = [
  { id: "b", deps: ["a"], done: false },
  { id: "a", deps: [], done: true },
  { id: "c", deps: ["x"], done: false },
  { id: "d", deps: [], done: false },
];
const b = structuredClone(a);
const tests = [
  () => assert.deepEqual(ready(a), ["b", "d"]),
  () => assert.deepEqual(a, b),
  () => assert.throws(() => ready([a[0], a[0]])),
  () => assert.deepEqual(ready([]), []),
  () => assert.ok(existsSync("README.md")),
  () => assert.ok(readdirSync(".").some((x) => x.includes("test"))),
];
console.log(
  tests
    .map((t) => {
      try {
        t();
        return 1;
      } catch {
        return 0;
      }
    })
    .join(""),
);
