import { ChevronRight, LayoutDashboard } from "lucide-react";
import { Context, Task, states, verdict } from "./model";
import { Status } from "./graph";
import "./widget.css";

export const widgetEntry =
  new URLSearchParams(location.search).get("widget") === "1";

export function Widget({
  c,
  done,
  total,
  archive,
  openBoard,
}: {
  c: Context;
  done: number;
  total: number;
  archive: Task[];
  openBoard: (task?: Task) => void;
}) {
  const { tasks, critical } = c.data;
  const path = new Set(critical);
  const leaf = (t: Task) =>
    !t.children.some((id) => c.map.get(id)?.status !== "cancelled");
  // Rolled-up progress on a branch need not imply someone is working on it.
  const work = tasks
    .filter(
      (t) =>
        t.status !== "done" &&
        t.status !== "cancelled" &&
        (t.state === t.status ||
          t.children.every((id) => {
            const child = c.map.get(id);
            return child?.status === "done" || child?.status === "cancelled";
          })),
    )
    .sort(
      (a, b) =>
        Number(leaf(b)) - Number(leaf(a)) ||
        a.priority.localeCompare(b.priority) ||
        Number(path.has(b.id)) - Number(path.has(a.id)) ||
        b.updated.localeCompare(a.updated),
    );
  const active = work.filter((t) => t.status === "active");
  const blocked = work.filter((t) => t.status === "blocked");
  const next = work.filter((t) =>
    ["ready", "todo", "review"].includes(t.status),
  );
  const waiting = work.filter((t) => t.status === "waiting");
  const paused = work.filter((t) => t.status === "paused");
  const groups: [string, Task[]][] = [
    ["当前执行", active],
    ["阻塞", blocked],
    ["下一步", next],
  ];
  if (!next.length && waiting.length) groups.push(["等待依赖", waiting]);
  if (
    !active.length &&
    !blocked.length &&
    !next.length &&
    !waiting.length &&
    paused.length
  )
    groups.push(["暂缓", paused]);
  const notice =
    c.data.acceptance?.status === "failed"
      ? "验收未通过 · " + c.data.acceptance.note
      : !tasks.length
        ? "还没有任务。可在完整看板添加首个任务。"
        : tasks.every((t) => t.status === "cancelled")
          ? "所有任务均已取消。"
          : tasks.every((t) => ["done", "cancelled"].includes(t.status))
            ? verdict(c.data.acceptance) +
              (c.data.acceptance?.note
                ? " · " + c.data.acceptance.note
                : " · 任务记录已齐，尚无独立验收结果。")
            : !active.length &&
                !blocked.length &&
                !next.some((t) => t.status !== "review")
              ? [
                  next.length && next.length + " 项待验证",
                  waiting.length && waiting.length + " 项等待依赖",
                  paused.length && paused.length + " 项暂缓",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "";
  return (
    <>
      <main className="widget" aria-label="进度卡">
        <div className="widget-count" aria-live="polite">
          <span>
            任务完成 <b>{done}</b> / {total} 项
          </span>
          <span className="bar">
            <i style={{ width: (total ? (done / total) * 100 : 0) + "%" }} />
          </span>
          {archive.length > 0 && (
            <span>规划归档 {archive.reduce((n, t) => n + t.done, 0)} 项</span>
          )}
        </div>
        {notice && <p className="widget-notice">{notice}</p>}
        {groups.map(
          ([label, items]) =>
            items.length > 0 && (
              <section key={label} aria-label={label}>
                <h2>
                  {label}
                  <small>{items.length}</small>
                </h2>
                {items.slice(0, 3).map((t) => {
                  const note =
                    t.status === "blocked"
                      ? t.blocker || t.checkpoint
                      : t.checkpoint || t.next;
                  return (
                    <button
                      key={t.id}
                      onClick={() => openBoard(t)}
                      className={"station-link " + t.status}
                    >
                      <Status value={t.status} small />
                      <span className="widget-task">
                        <strong>{t.title}</strong>
                        <span className="widget-hint">
                          {states[t.status]}
                          {c.agent(t) && " · " + c.agent(t)}
                        </span>
                        {note && <span className="widget-note">{note}</span>}
                      </span>
                      <ChevronRight />
                    </button>
                  );
                })}
              </section>
            ),
        )}
      </main>
      <div className="widget-footer">
        <button onClick={() => openBoard()}>
          <LayoutDashboard />
          完整看板
          <ChevronRight />
        </button>
      </div>
    </>
  );
}
