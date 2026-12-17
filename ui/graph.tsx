import React, {
  useState,
  useRef,
  useLayoutEffect,
  useMemo,
  useEffect,
} from "react";
import {
  Check,
  Circle,
  Clock,
  Plus,
  Minus,
  Maximize,
  LocateFixed,
  GitFork,
  Network,
  Layers,
  Box,
  FlaskConical,
  BookOpen,
  Pause,
  TriangleAlert,
  LoaderCircle,
  Bot,
  ListTree,
  Flag,
  X,
  Hourglass,
} from "lucide-react";
import { states, Task, State, Context, toggle, lineage } from "./model";

export const shortcutKey = /^Mac/i.test(navigator.platform) ? "⌘" : "Ctrl";

const symbols = {
  done: Check,
  active: LoaderCircle,
  paused: Pause,
  blocked: TriangleAlert,
  review: Clock,
  cancelled: X,
  waiting: Hourglass,
  ready: Circle,
  todo: Circle,
};
export function Status({
  value,
  small = false,
}: {
  value: State;
  small?: boolean;
}) {
  const Icon = symbols[value] || Circle;
  return (
    <span className={"status " + value} title={states[value]}>
      <Icon size={14} strokeWidth={2.5} />
      {!small && states[value]}
    </span>
  );
}

type Node = {
  t: Task;
  x: number;
  y: number;
  w: number;
  h: number;
  phase?: number;
  side?: number;
};
type Edge = { a: Node; b: Node; dep?: boolean };

const center = (node: Node) => node.y + node.h / 2;
function branches(c: Context, open: Set<string>, matches: Set<string> | null) {
  const nodes: Node[] = [],
    edges: Edge[] = [];
  const visible = (t: Task) => !matches || matches.has(t.id);
  const children = (t: Task) =>
    open.has(t.id)
      ? t.children.map((id) => c.map.get(id)!).filter(visible)
      : [];
  const height = (t: Task): number =>
    Math.max(
      76,
      children(t).reduce((h, x) => h + height(x), 0),
    );
  function branch(t: Task, parent: Node, side: number, y: number) {
    const node = {
      t,
      x: side < 0 ? parent.x - 250 : parent.x + parent.w + 48,
      y: y + height(t) / 2 - 30,
      w: 202,
      h: 60,
      side,
    };
    nodes.push(node);
    edges.push({ a: parent, b: node });
    for (let sub of children(t)) {
      branch(sub, node, side, y);
      y += height(sub);
    }
  }
  let top = 0,
    prev: Node | undefined;
  c.data.tasks
    .filter((t) => !t.parent)
    .forEach((t, i) => {
      if (!visible(t)) return;
      let sides = [[] as Task[], [] as Task[]],
        sums = [0, 0];
      for (let sub of children(t)) {
        let k = sums[0] <= sums[1] ? 0 : 1;
        sides[k].push(sub);
        sums[k] += height(sub);
      }
      const mid = top + Math.max(106, ...sums) / 2;
      let root = { t, x: 250, y: mid - 53, w: 224, h: 106, phase: i + 1 };
      if (prev) edges.push({ a: prev, b: root });
      prev = root;
      nodes.push(root);
      sides.forEach((side, k) => {
        let y = mid - sums[k] / 2;
        for (let s of side) {
          branch(s, root, k ? 1 : -1, y);
          y += height(s);
        }
      });
      top += Math.max(106, ...sums) + 34;
    });
  return { nodes, edges };
}
function dependency(c: Context, matches: Set<string> | null) {
  const nodes: Node[] = [],
    edges: Edge[] = [];
  const levels = new Map<string, number>(),
    ids = new Set<string>(),
    byId = new Map<string, Node>(),
    counts: number[] = [];
  for (const t of c.data.tasks)
    if (
      t.deps.length &&
      (!matches || matches.has(t.id) || t.deps.some((id) => matches.has(id)))
    ) {
      ids.add(t.id);
      for (let id of t.deps) ids.add(id);
    }
  const level = (t: Task): number => {
    if (!levels.has(t.id))
      levels.set(
        t.id,
        t.deps.reduce(
          (r, id) => (ids.has(id) ? Math.max(r, 1 + level(c.map.get(id)!)) : r),
          0,
        ),
      );
    return levels.get(t.id)!;
  };
  for (const t of c.data.tasks.filter((t) => ids.has(t.id))) {
    let l = level(t),
      index = counts[l] || 0;
    counts[l] = index + 1;
    let n = { t, x: index, y: l * 112, w: 216, h: 60 };
    nodes.push(n);
    byId.set(t.id, n);
  }

  const width = Math.max(...counts);
  const rows: Node[][] = [];
  for (const n of nodes) (rows[level(n.t)] ??= []).push(n);
  for (let row of rows) {
    function lane(n: Node) {
      const prev = n.t.deps.map((id) => byId.get(id)).filter(Boolean) as Node[];
      return prev.length
        ? prev.reduce((s, p) => s + p.x, 0) / prev.length
        : n.x;
    }
    row.sort((a, b) => lane(a) - lane(b));
    row.forEach(
      (n, i) =>
        (n.x =
          254 +
          (row.length === 1
            ? 0
            : Math.round((i * (width - 1)) / (row.length - 1)) -
              (width - 1) / 2) *
            244),
    );
  }
  for (let b of nodes) {
    for (let id of b.t.deps) {
      let a = byId.get(id);
      if (a) edges.push({ a, b, dep: true });
    }
  }
  return { nodes, edges };
}
function curve({ a, b, dep }: Edge) {
  if (dep && b.y >= a.y + a.h) {
    const x = a.x + a.w / 2,
      X = b.x + b.w / 2,
      y = a.y + a.h,
      Y = b.y,
      m = (y + Y) / 2;
    if (Y - y > 64) {
      const lane = X + (x > X ? 122 : -122);
      return (
        "M" +
        x +
        " " +
        y +
        " C" +
        x +
        " " +
        (y + 24) +
        " " +
        lane +
        " " +
        (y + 24) +
        " " +
        lane +
        " " +
        (y + 48) +
        " V" +
        (Y - 48) +
        " C" +
        lane +
        " " +
        (Y - 24) +
        " " +
        X +
        " " +
        (Y - 24) +
        " " +
        X +
        " " +
        Y
      );
    }
    return (
      "M" +
      x +
      " " +
      y +
      " C" +
      x +
      " " +
      m +
      " " +
      X +
      " " +
      m +
      " " +
      X +
      " " +
      Y
    );
  }
  if (a.phase && b.phase) return "M362 " + (a.y + a.h) + "V" + b.y;
  const reverse = b.x < a.x,
    x1 = reverse ? a.x : a.x + a.w,
    x2 = reverse ? b.x + b.w : b.x,
    y1 = center(a),
    y2 = center(b),
    mid = (x1 + x2) / 2;
  return (
    "M" +
    x1 +
    " " +
    y1 +
    " C" +
    mid +
    " " +
    y1 +
    " " +
    mid +
    " " +
    y2 +
    " " +
    x2 +
    " " +
    y2
  );
}
const icons = [BookOpen, Layers, ListTree, FlaskConical, Box, Flag];
function Card({
  node: n,
  c,
  open,
  expand,
  dep,
}: {
  node: Node;
  c: Context;
  open: boolean;
  expand: () => void;
  dep: boolean;
}) {
  const t = n.t,
    Icon = n.phase ? icons[(n.phase - 1) % icons.length] : GitFork,
    Chevron = open ? Minus : Plus,
    action = open ? "折叠" : "展开";
  const has = t.children.length > 0,
    who = c.agent(t),
    label =
      !n.w && /^[a-f\d]{8}-[a-f\d-]{27}$/i.test(who) ? who.slice(0, 8) : who;
  return (
    <div
      className={
        "node " +
        t.status +
        (n.phase ? " phase" : "") +
        (c.selected === t ? " chosen" : "")
      }
      style={n.w ? { left: n.x, top: n.y, width: n.w, height: n.h } : undefined}
    >
      <button
        type="button"
        className="nodebody"
        onClick={() => c.pick(t)}
        title={t.title + (who ? " · " + who : "")}
      >
        {n.phase ? (
          <>
            <span className="phasehead">
              <Icon size={16} />
              <b>阶段 {String(n.phase).padStart(2, "0")}</b>
              <Status value={t.status} />
            </span>
            <strong>{t.title}</strong>
            <span className="metadata">
              <span className="bar">
                <i
                  style={{
                    width: (t.total ? (t.done / t.total) * 100 : 0) + "%",
                  }}
                />
              </span>
              <span>
                {t.done} / {t.total}
              </span>
              {who && <span className="owner">{label}</span>}
            </span>
          </>
        ) : (
          <>
            <strong>
              <Status small value={t.status} />
              <span>{t.title}</span>
            </strong>
            <span className="metadata">
              <span className="statetext">{states[t.status]}</span>
              {has && (
                <span>
                  {t.done} / {t.total}
                </span>
              )}
              {who && (
                <span className="owner">
                  <Bot size={13} />
                  {label}
                </span>
              )}
            </span>
          </>
        )}
      </button>
      {!dep && has && (
        <button
          title={action + " · " + t.title}
          aria-label={
            action + " · " + t.title + "，" + t.children.length + " 个子任务"
          }
          aria-expanded={open}
          className={"expand " + (n.side === -1 ? "left" : "")}
          onClick={expand}
        >
          <Chevron size={16} />
          {!n.w && action}
        </button>
      )}
    </div>
  );
}
/** Natural document flow keeps station labels readable inside a narrow Codex pane.
 * Zoom changes typography, leaving the tracks within the available width. */
function StationList({
  c,
  open,
  matches,
  expand,
  focus,
  reveal,
  links,
  toggleLinks,
  dep,
  sorted,
}: {
  c: Context;
  open: Set<string>;
  matches: Set<string> | null;
  expand: (id: string) => void;
  focus: { id: string } | null;
  reveal: (id: string) => void;
  links: boolean;
  toggleLinks: () => void;
  dep: boolean;
  sorted: Node[];
}) {
  const [scale, setScale] = useState(100);
  const scroll = useRef<HTMLDivElement>(null);
  const stations = useRef(new Map<string, HTMLDivElement>());
  const anchor = useRef<string | undefined>(undefined);
  const zoom = (step: number) => {
    const pane = scroll.current;
    if (pane) {
      const top = pane.getBoundingClientRect().top;
      anchor.current = [...stations.current].find(
        ([, el]) => el.getBoundingClientRect().bottom > top,
      )?.[0];
    }
    setScale(step ? Math.min(140, Math.max(90, scale + step)) : 100);
  };
  useLayoutEffect(() => {
    if (anchor.current)
      stations.current.get(anchor.current)?.scrollIntoView({ block: "start" });
    anchor.current = undefined;
  }, [scale]);
  useLayoutEffect(() => {
    if (!focus) return;
    const station = stations.current.get(focus.id);
    station?.scrollIntoView({ block: "center" });
  }, [focus]);
  useEffect(() => {
    const el = scroll.current!;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoom(e.deltaY > 0 ? -10 : 10);
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [scale]);
  function render(t: Task, depth: number, phase?: number): React.ReactNode {
    if (!dep && matches && !matches.has(t.id)) return null;
    const expanded = !dep && open.has(t.id);
    const station = { t, x: 0, y: 0, w: 0, h: 0, phase };
    return (
      <div
        key={t.id}
        className={"station " + t.status + (phase ? " root-station" : "")}
        style={
          { "--indent": depth < 5 ? "14px" : "0px" } as React.CSSProperties
        }
      >
        <div
          className="station-anchor"
          ref={(el) => {
            if (el) stations.current.set(t.id, el);
            else stations.current.delete(t.id);
          }}
        >
          <Card
            node={station}
            c={c}
            open={expanded}
            dep={dep || !!matches}
            expand={() => expand(t.id)}
          />
          {(dep || links) && t.deps.length > 0 && (
            <div className="incoming">
              <Network size={13} />
              前置
              {t.deps.map((id) => (
                <button key={id} onClick={() => c.pick(c.map.get(id)!)}>
                  {c.map.get(id)?.title}
                </button>
              ))}
            </div>
          )}
        </div>
        {expanded && t.children.length > 0 && (
          <div className="spurs">
            {t.children.map((id) => render(c.map.get(id)!, depth + 1))}
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <div
        className="station-list"
        tabIndex={0}
        aria-label={dep ? "任务依赖列表" : "项目进度分支"}
        ref={scroll}
        style={{ "--zoom": scale / 100 } as React.CSSProperties}
      >
        {dep
          ? [...sorted]
              .sort((a, b) => a.y - b.y || a.x - b.x)
              .map((n) => render(n.t, 0))
          : c.data.tasks
              .filter((t) => !t.parent)
              .map((t, i) => render(t, 0, i + 1))}
      </div>
      <div className="controls box">
        <button title="缩小" disabled={scale <= 90} onClick={() => zoom(-10)}>
          <Minus />
        </button>
        <button title="默认视图" onClick={() => zoom(0)}>
          {scale}%
        </button>
        <button title="放大" disabled={scale >= 140} onClick={() => zoom(10)}>
          <Plus />
        </button>
        <span className="divider" />
        <button
          title="定位所选任务"
          disabled={
            !c.selected ||
            (!!matches && !matches.has(c.selected.id)) ||
            (dep && !sorted.some((n) => n.t === c.selected))
          }
          onClick={() => reveal(c.selected!.id)}
        >
          <LocateFixed />
        </button>
        {!dep && (
          <button
            title="显示可见节点的依赖"
            aria-pressed={links}
            onClick={toggleLinks}
          >
            <Network />
          </button>
        )}
      </div>
    </>
  );
}

export function Graph({
  c,
  dep,
  matches,
  focus,
  initial,
}: {
  c: Context;
  dep: boolean;
  matches: Set<string> | null;
  focus: { id: string } | null;
  initial: string[];
}) {
  const [open, setOpen] = useState(
      () =>
        new Set(
          initial.filter(
            (id) =>
              innerWidth > 720 ||
              c.map.get(id)?.module !== "规划档案" ||
              c.map.get(id)?.status !== "done",
          ),
        ),
    ),
    [links, setLinks] = useState(false);
  const pane = useRef<HTMLDivElement>(null),
    [size, setSize] = useState({ w: 0, h: 0 }),
    [camera, setCamera] = useState<{ x: number; y: number; k: number } | null>(
      null,
    );
  const [target, jump] = useState<{ id: string } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([r]) =>
      setSize({ w: r.contentRect.width, h: r.contentRect.height }),
    );
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, []);
  const compact = size.w > 0 && size.w < 720;
  const opened = matches ? new Set([...open, ...matches]) : open;
  const layout = useMemo(
    () => (dep ? dependency(c, matches) : branches(c, opened, matches)),
    [dep, c.data, open, matches],
  );
  const { nodes, edges } = layout;
  const index = new Map(nodes.map((n) => [n.t.id, n]));
  const selected = c.selected && index.get(c.selected.id);
  const critical = new Set(c.data.critical);
  const oldSize = useRef(size);
  useLayoutEffect(() => {
    const previous = oldSize.current;
    oldSize.current = size;
    if (previous.w < 720 && size.w >= 720) {
      setCamera(null);
      return;
    }
    if (previous.w && previous.h) {
      setCamera((cam) =>
        cam
          ? {
              ...cam,
              x: cam.x + (size.w - previous.w) / 2,
              y: cam.y + (size.h - previous.h) / 2,
            }
          : null,
      );
    }
  }, [size]);
  const k = Math.min(
    1.12,
    Math.max(0.36, (size.w - (size.w < 540 ? 20 : 54)) / 724),
  );
  const cam = camera || { x: size.w / 2 - 362 * k, y: 30, k };
  const zoom = (factor: number, x = size.w / 2, y = size.h / 2) => {
    const scale = Math.max(0.14, Math.min(2.2, cam.k * factor));
    setCamera({
      x: x + ((cam.x - x) * scale) / cam.k,
      y: y + ((cam.y - y) * scale) / cam.k,
      k: scale,
    });
  };
  const fit = () => {
    const left = Math.min(...nodes.map((n) => n.x)),
      right = Math.max(...nodes.map((n) => n.x + n.w)),
      bottom = Math.max(...nodes.map((n) => n.y + n.h));
    const k = Math.max(
      0.14,
      Math.min(1.2, (size.w - 44) / (right - left), (size.h - 100) / bottom),
    );
    setCamera({
      x: (size.w - (right + left) * k) / 2,
      y: (size.h - 56 - bottom * k) / 2,
      k,
    });
  };
  function reveal(id: string) {
    const task = c.map.get(id);
    if (task) {
      setOpen(
        (old) =>
          new Set([
            ...old,
            ...lineage(task, c.map)
              .slice(0, -1)
              .map((t) => t.id),
          ]),
      );
      jump({ id });
    }
  }
  useLayoutEffect(() => {
    if (focus) reveal(focus.id);
  }, [focus]);
  const key = matches ? [...matches].join(",") : null;
  useLayoutEffect(() => {
    if (matches && !dep) {
      const n = nodes.find((n) => !n.t.children.some((id) => matches.has(id)));
      if (n) jump({ id: n.t.id });
    } else setCamera(null);
  }, [key]);
  useLayoutEffect(() => {
    if (target && size.w) {
      const n = index.get(target.id);
      if (n && !compact)
        setCamera({
          ...cam,
          x: size.w / 2 - (n.x + n.w / 2) * cam.k,
          y: (size.h - 48) / 2 - center(n) * cam.k,
        });
      jump(null);
    }
  }, [target, size, layout]);
  useEffect(() => {
    if (compact) return;
    const p = pane.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      let r = p.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey || e.altKey)
        zoom(
          Math.exp(-e.deltaY * 0.003),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      else
        setCamera({
          ...cam,
          x: cam.x - e.deltaX - (e.shiftKey ? e.deltaY : 0),
          y: cam.y - (e.shiftKey ? 0 : e.deltaY),
        });
    };
    p.addEventListener("wheel", wheel, { passive: false });
    return () => p.removeEventListener("wheel", wheel);
  }, [cam, compact]);
  const visible = (n: Node) =>
    n.x * cam.k + cam.x < size.w + 400 &&
    (n.x + n.w) * cam.k + cam.x > -400 &&
    n.y * cam.k + cam.y < size.h + 400 &&
    (n.y + n.h) * cam.k + cam.y > -400;
  const extra: Edge[] = [];
  if (links && !dep)
    for (let b of nodes)
      for (let id of b.t.deps) {
        let a = index.get(id);
        if (a) extra.push({ a, b, dep: true });
      }
  const adjust = (n: Node) => {
    if (matches) return;
    const next = toggle(open, n.t.id),
      nextLayout = branches(c, next, matches).nodes;
    const root = nextLayout.find((m) => m.t === n.t)!;
    setOpen(next);
    const family = nextLayout.filter(
      (m) => m === root || m.t.parent === root.t.id,
    );
    const left = Math.min(...family.map((m) => m.x)),
      right = Math.max(...family.map((m) => m.x + m.w));
    const top = Math.min(...family.map((m) => m.y)),
      bottom = Math.max(...family.map((m) => m.y + m.h));
    const k = Math.min(cam.k, Math.max(0.58, (size.w - 50) / (right - left)));
    const x =
      right - left > (size.w - 50) / k
        ? size.w / 2 - ((right + left) * k) / 2
        : Math.min(
            size.w - 25 - right * k,
            Math.max(25 - left * k, cam.x + (n.x - root.x) * k),
          );
    const y =
      bottom - top > (size.h - 100) / k
        ? 28 - top * k
        : Math.min(
            size.h - 75 - bottom * k,
            Math.max(25 - top * k, cam.y + (n.y - root.y) * k),
          );
    setCamera({ x, y, k });
  };
  return (
    <div
      className={compact ? "graph compact" : "graph"}
      ref={pane}
      style={{ backgroundPosition: cam.x + "px " + cam.y + "px" }}
      onPointerDown={(e) => {
        if (
          compact ||
          e.button !== 0 ||
          (e.target as Element).closest("button")
        )
          return;
        drag.current = { x: e.clientX - cam.x, y: e.clientY - cam.y };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current)
          setCamera({
            ...cam,
            x: e.clientX - drag.current.x,
            y: e.clientY - drag.current.y,
          });
      }}
      onLostPointerCapture={() => (drag.current = null)}
    >
      {!nodes.length ? (
        <div className="empty">
          {matches ? (
            "没有匹配的节点"
          ) : dep ? (
            "尚未设置任务依赖"
          ) : (
            <>
              <GitFork size={28} />
              <h2>还没有任务</h2>
              <p>从一个里程碑开始，再按需拆分子任务。</p>
              <button className="primary" onClick={() => c.edit()}>
                <Plus />
                添加首个任务
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {compact ? (
            <StationList
              c={c}
              matches={matches}
              open={opened}
              focus={target}
              expand={(id) => setOpen((old) => toggle(old, id))}
              reveal={reveal}
              links={links}
              toggleLinks={() => setLinks((v) => !v)}
              dep={dep}
              sorted={nodes}
            />
          ) : (
            <>
              <div
                className="world"
                style={{
                  transform:
                    "translate(" +
                    cam.x +
                    "px," +
                    cam.y +
                    "px) scale(" +
                    cam.k +
                    ")",
                }}
              >
                <svg width="1" height="1" overflow="visible">
                  <defs>
                    <marker
                      id="arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto"
                    >
                      <path d="M0 0L10 5L0 10Z" fill="var(--link)" />
                    </marker>
                  </defs>
                  {[...edges, ...extra].map((e, i) => {
                    const { a, b } = e,
                      main = a.phase && b.phase,
                      hit = selected === a || selected === b,
                      hot =
                        e.dep && critical.has(a.t.id) && critical.has(b.t.id);
                    return (
                      <g key={i} className={b.t.status}>
                        <path
                          d={curve(e)}
                          fill="none"
                          strokeWidth={main ? 4 : hit || hot ? 3 : 2}
                          stroke={
                            hit || hot
                              ? "var(--link)"
                              : e.dep
                                ? "#8094bb"
                                : "var(--line)"
                          }
                          strokeDasharray={e.dep && !dep ? "5 4" : undefined}
                          markerEnd={e.dep ? "url(#arrow)" : undefined}
                        />
                        {main && (
                          <circle
                            cx="362"
                            cy={(a.y + a.h + b.y) / 2}
                            r={5}
                            fill="var(--surface)"
                            stroke="var(--line)"
                            strokeWidth={3}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>
                {nodes.filter(visible).map((n) => (
                  <Card
                    key={n.t.id}
                    node={n}
                    c={c}
                    open={opened.has(n.t.id)}
                    expand={() => adjust(n)}
                    dep={dep || !!matches}
                  />
                ))}
              </div>
              <div className="controls box">
                <button title="缩小" onClick={() => zoom(0.8)}>
                  <Minus />
                </button>
                <button title="默认视图" onClick={() => setCamera(null)}>
                  {Math.round(cam.k * 100)}%
                </button>
                <button title="放大" onClick={() => zoom(1.25)}>
                  <Plus />
                </button>
                <span className="divider" />
                <button title="适应画布" onClick={fit}>
                  <Maximize />
                </button>
                <button
                  title="定位所选任务"
                  disabled={!c.selected || (dep && !selected)}
                  onClick={() => reveal(c.selected!.id)}
                >
                  <LocateFixed />
                </button>
                {!dep && (
                  <button
                    title="显示可见节点的依赖"
                    aria-pressed={links}
                    onClick={() => setLinks((v) => !v)}
                  >
                    <Network />
                  </button>
                )}
              </div>
              <span className="hint">
                {dep
                  ? "箭头指向后续任务"
                  : matches
                    ? "按计划顺序排列"
                    : "点 ＋ 展开，点 − 折叠"}{" "}
                · 拖动画布 · {shortcutKey} + 滚轮缩放
              </span>
            </>
          )}
        </>
      )}
    </div>
  );
}
