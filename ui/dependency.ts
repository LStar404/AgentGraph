import type { Task } from "./model";

const cardWidth = 216,
  height = 60,
  pitch = 126,
  gap = 28;
type Vertex = {
  rank: number;
  order: number;
  x: number;
  width: number;
  up: Vertex[];
  down: Vertex[];
};
const vertex = (rank: number, width: number): Vertex => ({
  rank,
  width,
  order: 0,
  x: 0,
  up: [],
  down: [],
});
const mean = (a: Vertex[], value: (v: Vertex) => number) =>
  a.reduce((sum, v) => sum + value(v), 0) / a.length;

// Count inversions between successive layers. Add a whole fan after querying
// it so edges that share either endpoint never count as intersections.
function crossings(rows: Vertex[][]) {
  let count = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length < 2 || rows[r - 1].length < 2) continue;
    const tree = new Uint32Array(row.length + 1);
    let seen = 0;
    for (const source of rows[r - 1]) {
      for (const v of source.down) {
        count += seen;
        for (let j = v.order + 1; j; j -= j & -j) count -= tree[j];
      }
      for (const v of source.down) {
        seen++;
        for (let j = v.order + 1; j < tree.length; j += j & -j) tree[j]++;
      }
    }
  }
  return count;
}

// Cost of exchanging two neighbours, considering both incident layers.
function improvement(a: Vertex, b: Vertex) {
  let gain = 0;
  for (const side of ["up", "down"] as const) {
    if (a[side].length * b[side].length > 512) return null;
    for (const x of a[side])
      for (const y of b[side]) gain += Math.sign(x.order - y.order);
  }
  return gain;
}
function indexRow(row: Vertex[]) {
  row.forEach((v, i) => (v.order = i));
}
// A useful move can require passing a neighbour with a neutral (or
// temporarily worse) score. Try nearby insertions, not just adjacent swaps.
function sift(row: Vertex[], backwards: boolean) {
  if (row.length < 2) return;
  const order = row.slice();
  if (backwards) order.reverse();
  const radius = row.length > 80 ? 3 : 16;
  for (const v of order) {
    const from = v.order;
    let gain = 0,
      to = from;
    for (const dir of [-1, 1]) {
      let delta = 0;
      for (
        let j = from + dir;
        row[j] && Math.abs(j - from) <= radius;
        j += dir
      ) {
        const step = improvement(v, row[j]);
        if (step === null) break;
        delta += dir * step;
        if (delta > gain) {
          gain = delta;
          to = j;
        }
      }
    }
    if (to === from) continue;
    row.splice(from, 1);
    row.splice(to, 0, v);
    for (let j = Math.min(from, to); j <= Math.max(from, to); j++)
      row[j].order = j;
  }
}
function orderLayers(rows: Vertex[][]) {
  rows.forEach(indexRow);
  let best = rows.map((row) => row.slice()),
    cost = crossings(rows);
  // Alternate the direction so a merge can influence its sources too.
  // Retain the best complete layout, even if a later sweep makes it worse.
  const upward = rows.slice().reverse();
  // On smaller graphs also try a second ordering from the original rows.
  // A greedy adjacent swap and a longer move can lead to different minima.
  const initial = rows.map((row) => row.slice());
  const passes =
    rows.reduce((sum, row) => sum + row.length, 0) < 1000 ? 20 : 10;
  for (let pass = 0; pass < passes && cost; pass++) {
    if (pass === 10) {
      rows.forEach((row, i) => {
        row.splice(0, row.length, ...initial[i]);
        indexRow(row);
      });
    }
    const side = pass % 2 ? "down" : "up";
    for (const row of pass % 2 ? upward : rows) {
      if (row.length < 2) continue;
      for (const v of row) {
        const neighbours = v[side];
        if (!neighbours.length) {
          v.x = v.order;
          continue;
        }
        v.x = mean(neighbours, (n) => n.order);
        if ((pass % 10) % 4 >= 2 && neighbours.length > 2) {
          const values = neighbours.map((n) => n.order).sort((a, b) => a - b);
          v.x =
            (values[(values.length - 1) >> 1] + values[values.length >> 1]) / 2;
        }
      }
      row.sort((a, b) => a.x - b.x);
      indexRow(row);
    }
    if (pass < 10) {
      for (const row of pass % 2 ? rows : upward) sift(row, pass % 2 === 1);
    } else {
      for (const row of rows)
        for (let i = 1; i < row.length; i++) {
          const a = row[i - 1],
            b = row[i];
          if ((improvement(a, b) ?? 0) > 0) {
            row[i - 1] = b;
            row[i] = a;
            a.order = i;
            b.order = i - 1;
          }
        }
    }
    const score = crossings(rows);
    if (score < cost) {
      best = rows.map((row) => row.slice());
      cost = score;
    }
  }
  best.forEach(indexRow);
  return best;
}

// Keep each row compact and within the widest row. Pool overlapping
// neighbours into a block so alignment never changes the chosen ordering.
function position(rows: Vertex[][]) {
  const widths = rows.map((row) =>
    row.reduce((w, v) => w + v.width + gap, -gap),
  );
  const span = Math.max(...widths);
  const center = 362;
  rows.forEach((row, r) => {
    let x = center - widths[r] / 2;
    for (const v of row) {
      v.x = x + v.width / 2;
      x += v.width + gap;
    }
  });
  const reverse = rows.slice().reverse();
  for (let pass = 0; pass < 6; pass++) {
    for (const row of pass % 2 ? reverse : rows) {
      const blocks: { start: number; offset: number; size: number }[] = [];
      let left = center - span / 2;
      for (const v of row) {
        const neighbours = v.up.concat(v.down);
        const target = neighbours.length ? mean(neighbours, (n) => n.x) : v.x;
        v.x = left + v.width / 2;
        left += v.width + gap;
        const block = { start: v.order, offset: target - v.x, size: 1 };
        while (blocks.length && blocks.at(-1)!.offset > block.offset) {
          const prev = blocks.pop()!;
          block.start = prev.start;
          block.offset =
            (block.offset * block.size + prev.offset * prev.size) /
            (block.size + prev.size);
          block.size += prev.size;
        }
        blocks.push(block);
      }
      for (const b of blocks) {
        const shift = Math.max(
          0,
          Math.min(b.offset, center + span / 2 + gap - left),
        );
        for (let i = b.start; i < b.start + b.size; i++)
          row[i].x = Math.round(row[i].x + shift);
      }
    }
  }
  return span;
}

function port(v: Vertex, other: Vertex, side: "up" | "down") {
  const fan = v[side];
  if (fan.length < 2) return v.x;
  const step = Math.min(38, (cardWidth - 48) / (fan.length - 1));
  return Math.round(v.x + step * (fan.indexOf(other) - (fan.length - 1) / 2));
}
function path(points: Vertex[], outside?: number) {
  const a = points[0],
    b = points.at(-1)!;
  let x = outside === undefined ? port(a, points[1], "down") : a.x,
    y = a.rank * pitch + height;
  let d = "M" + x + " " + y;
  const bend = (X: number, Y: number) => {
    const m = (y + Y) / 2;
    d += " C" + x + " " + m + " " + X + " " + m + " " + X + " " + Y;
    x = X;
    y = Y;
  };
  if (outside !== undefined) {
    bend(outside, y + pitch - height);
    y = b.rank * pitch - (pitch - height);
    d += " V" + y;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    bend(p.x, p.rank * pitch);
    y += height;
    d += " V" + y;
  }
  bend(
    outside === undefined ? port(b, points[points.length - 2], "up") : b.x,
    b.rank * pitch,
  );
  return d;
}

export function dependency(tasks: Task[], matches: Set<string> | null) {
  const ids = new Set<string>();
  for (const t of tasks) {
    if (
      !t.deps.length ||
      (matches && !matches.has(t.id) && !t.deps.some((id) => matches.has(id)))
    )
      continue;
    ids.add(t.id);
    for (const id of t.deps) ids.add(id);
  }
  const nodes = tasks
    .filter((t) => ids.has(t.id))
    .map((t) => ({ t, x: 0, y: 0, w: cardWidth, h: height }));
  const byId = new Map(nodes.map((n) => [n.t.id, n]));
  const vertices = new Map(nodes.map((n) => [n, vertex(0, cardWidth)]));
  const routes = nodes.flatMap((b) =>
    b.t.deps.flatMap((id) => {
      const a = byId.get(id);
      return a ? [{ a, b, points: [vertices.get(a)!, vertices.get(b)!] }] : [];
    }),
  );
  if (!routes.length) return { nodes, edges: [] };
  // Iterative longest path ranks, independent of task creation order.
  const incoming = new Map<Vertex, number>();
  for (const {
    points: [a, b],
  } of routes) {
    a.down.push(b);
    incoming.set(b, (incoming.get(b) || 0) + 1);
  }
  const queue = [...vertices.values()].filter((v) => !incoming.has(v));
  const layers: Vertex[][] = [];
  for (const v of queue) {
    (layers[v.rank] ??= []).push(v);
    for (const next of v.down) {
      next.rank = Math.max(next.rank, v.rank + 1);
      incoming.set(next, incoming.get(next)! - 1);
      if (!incoming.get(next)) queue.push(next);
    }
    v.down = [];
  }
  if (queue.length !== vertices.size) throw Error("依赖关系形成循环");
  // A zero-width waypoint reserves a gap rather than an entire task card.
  // Bound memory for dense DAGs with thousands of very long dependencies.
  let budget = 24000;
  for (const { points } of routes) {
    const [a, b] = points;
    const skip = b.rank - a.rank - 1;
    if (skip > budget) continue;
    budget -= skip;
    points.pop();
    let prev = a;
    for (let r = a.rank + 1; r <= b.rank; r++) {
      const v = r === b.rank ? b : vertex(r, 0);
      if (v !== b) layers[r].push(v);
      prev.down.push(v);
      v.up.push(prev);
      points.push(v);
      prev = v;
    }
  }
  const rows = orderLayers(layers);
  const span = position(rows);
  for (const [n, v] of vertices) {
    n.x = v.x - cardWidth / 2;
    n.y = v.rank * pitch;
    for (const fan of [v.up, v.down]) fan.sort((a, b) => a.order - b.order);
  }
  const edges = routes.map(({ a, b, points }) => {
    const outside =
      points.length === 2 && b.y - a.y > pitch
        ? 362 + (a.x + b.x + cardWidth < 724 ? -1 : 1) * (span / 2 + gap)
        : undefined;
    return { a, b, dep: true, path: path(points, outside) };
  });
  return { nodes, edges };
}
