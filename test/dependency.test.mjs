import { test } from "node:test";
import assert from "node:assert/strict";
import { dependency } from "../ui/dependency.ts";

const tasks = (rows) =>
  rows.map((d, i) => ({ id: String(i), deps: d.map(String) }));
const launch = tasks([
  [],
  [],
  [],
  [],
  [2, 3],
  [1],
  [0, 1],
  [2],
  [7, 4],
  [6, 5],
  [5],
  [4],
  [9, 10, 0],
  [8, 11, 3],
  [12, 13],
]);
const dense = tasks([
  [],
  [],
  [],
  [],
  [2, 3],
  [0, 2],
  [1, 3],
  [0, 1],
  [0, 7, 5],
  [7, 4, 2],
  [4, 5, 6],
  [4, 5, 1],
  [6, 11, 9],
  [8, 3, 10],
  [12, 13],
]);
// All cubic segments between the same ranks share the same y parametrization.
// Their relative x order flips exactly once for each inversion.
function inspect({ nodes, edges }) {
  const layers = new Map();
  for (const { a, b, path } of edges) {
    assert.ok(b.y > a.y);
    let y = a.y + a.h;
    const pieces = path.split(" C");
    let x = Number(pieces.shift().slice(1).split(" ")[0]);
    assert.ok(a.x < x && x < a.x + a.w);
    for (const step of pieces) {
      const [, , , , X, Y] = step.split(" ").map(Number);
      assert.ok(y < Y);
      if (!layers.has(y)) layers.set(y, []);
      layers.get(y).push([x, X]);
      if (Y < b.y)
        assert.ok(!nodes.some((n) => n.y === Y && X >= n.x && X <= n.x + n.w));
      x = X;
      y = Y + a.h;
    }
    assert.equal(y, b.y + b.h);
    assert.ok(b.x < x && x < b.x + b.w);
  }
  let count = 0;
  for (const row of layers.values())
    for (const [x, X] of row)
      for (const [u, U] of row) if (x < u && X > U) count++;
  return count;
}
test("layer ordering separates launch branches, routes past cards and preserves every dependency", () => {
  for (const rows of [launch, dense]) {
    const result = dependency(rows, null);
    assert.deepEqual(result, dependency(rows, null));
    assert.equal(result.nodes.length, rows.length);
    assert.equal(result.edges.length, rows.flatMap((t) => t.deps).length);
    assert.ok(inspect(result) <= (rows === launch ? 0 : 19));
  }
});
test("filtered dependency layouts, unsorted inputs and large chains are deterministic", () => {
  assert.deepEqual(dependency(launch, new Set(["missing"])), {
    nodes: [],
    edges: [],
  });
  const result = dependency(launch.slice().reverse(), new Set(["13"]));
  assert.deepEqual(result.nodes.map((n) => n.t.id).sort(), [
    "11",
    "12",
    "13",
    "14",
    "3",
    "8",
  ]);
  inspect(result);
  const chain = tasks(
    Array.from({ length: 1000 }, (_, i) => (i ? [i - 1] : [])),
  );
  assert.equal(dependency(chain.reverse(), null).edges.length, 999);
  assert.throws(() => dependency(tasks([[1], [0]]), null), /循环/);
});
