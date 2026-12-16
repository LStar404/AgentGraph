import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Search,
  Waypoints,
  RefreshCw,
} from "lucide-react";
import { api, date, states, State } from "./model";
import { Theme } from "./project";
import { shortcutKey } from "./graph";
import "./overview.css";
import { host, selectProject } from "./host";

const params = new URLSearchParams(location.search);
export const overviewEntry = !!host || params.get("overview") === "1";
export const showOverview = overviewEntry && !params.get("id");

export interface Summary {
  id: string;
  name: string;
  done: number;
  total: number;
  active: number;
  blocked: number;
  review: number;
  focus: string;
  status: State | "";
  updated: string;
  checkpoint?: string;
  lastActivity?: string;
  committed?: string;
  commit?: string;
  changed?: number;
  edited?: string;
  progressAt?: string;
  event?: string;
  pending?: boolean;
  newer?: number;
  awaiting?: boolean;
}

function Pending({ p }: { p: Summary }) {
  const since = Date.parse(p.updated) || 0;
  const pending =
    p.pending ??
    [p.edited, p.progressAt, p.committed].some(
      (t) => t && Date.parse(t) > since,
    );
  if (!pending && !p.awaiting) return null;
  return (
    <b className="pending-sync" title="仅提示本地活动。交付数以任务验收为准。">
      {pending
        ? p.newer
          ? "任务更新后有 " +
            p.newer +
            (p.newer === 100 ? "+" : "") +
            " 次提交，待核对"
          : "仓库有新进展，任务待核对"
        : "有主会话待回报进度"}
    </b>
  );
}
export function Activity({ id }: { id: string }) {
  const [p, set] = useState<Summary | null>(null);
  useEffect(() => {
    let disposed = false,
      busy = false;
    const poll = async () => {
      if (disposed || busy || document.hidden) return;
      busy = true;
      try {
        const result = await api("activity?id=" + encodeURIComponent(id));
        if (!disposed) set(result);
      } catch {
        if (!disposed) set(null);
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = setInterval(poll, 4500);
    document.addEventListener("visibilitychange", poll);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [id]);
  return p && (p.pending || p.awaiting) ? (
    <div className="sync-note" role="status">
      <Pending p={p} />
      {p.updated && <span>任务更新 {date(p.updated)}</span>}
    </div>
  ) : null;
}

export function BackToOverview() {
  return (
    <a
      href={host ? "#" : "/?overview=1"}
      onClick={
        host
          ? (e) => {
              e.preventDefault();
              selectProject(host!.monitor ? host!.id : "");
            }
          : undefined
      }
      className="back-to-overview"
    >
      <ArrowLeft size={16} />
      {host?.monitor ? "收起进度图" : "返回总览"}
    </a>
  );
}

function ProjectLink({ project: p }: { project: Summary }) {
  const status =
    p.status ||
    (p.active
      ? "active"
      : p.blocked
        ? "blocked"
        : p.review
          ? "review"
          : p.total && p.done === p.total
            ? "done"
            : "todo");
  const label = status === "ready" ? "下一步" : states[status];
  const updated = p.updated && new Date(p.updated);
  return (
    <a
      className={"overview-row " + status}
      href={host ? "#" : "/?overview=1&id=" + encodeURIComponent(p.id)}
      onClick={
        host
          ? (e) => {
              e.preventDefault();
              selectProject(p.id);
            }
          : undefined
      }
    >
      <span className="overview-name">
        <strong>{p.name}</strong>
        <span>
          交付 {p.done} / {p.total}
        </span>
      </span>
      <span className="bar">
        <i style={{ width: (p.total ? (p.done / p.total) * 100 : 0) + "%" }} />
      </span>
      <span className="overview-focus">
        {p.focus ? (
          <>
            <b>{label}</b> {p.focus}
          </>
        ) : !p.total ? (
          "暂无交付任务"
        ) : status === "done" ? (
          "交付任务已完成"
        ) : (
          label
        )}
      </span>
      {p.checkpoint && <span className="overview-detail">{p.checkpoint}</span>}
      {(p.committed || p.progressAt || !!p.changed || p.awaiting) && (
        <span className="overview-meta">
          {!!p.changed && (
            <span>
              {p.changed} 个已跟踪文件有改动
              {p.edited ? " · " + date(p.edited) : ""}
            </span>
          )}
          {p.committed && (
            <time dateTime={p.committed} title={date(p.committed)}>
              提交 {p.commit} · {date(p.committed)}
            </time>
          )}
          {p.progressAt && (
            <time dateTime={p.progressAt}>进度文档 {date(p.progressAt)}</time>
          )}
          <Pending p={p} />
        </span>
      )}
      {(p.blocked > 0 || updated || p.lastActivity) && (
        <span className="overview-meta">
          {p.blocked > 0 && <span className="blocked">{p.blocked} 项阻塞</span>}
          {updated && (
            <time dateTime={p.updated} title={date(p.updated)}>
              任务更新{" "}
              {updated.toLocaleString("zh-CN", {
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
                ...(updated.getFullYear() !== new Date().getFullYear()
                  ? { year: "numeric" }
                  : {}),
              })}
            </time>
          )}
          {p.lastActivity &&
            (!p.updated ||
              Date.parse(p.lastActivity) > Date.parse(p.updated)) && (
              <time dateTime={p.lastActivity} title={date(p.lastActivity)}>
                {p.event === "Stop"
                  ? "本轮结束"
                  : p.event === "SessionEnd"
                    ? "会话结束"
                    : "最近活动"}{" "}
                {new Date(p.lastActivity).toLocaleTimeString("zh-CN", {
                  hour12: false,
                })}
              </time>
            )}
        </span>
      )}
      <ChevronRight size={17} />
    </a>
  );
}

export function Overview() {
  const [projects, setProjects] = useState<Summary[]>();
  const [online, setOnline] = useState(true);
  const [checked, check] = useState("");
  const manual = useRef(() => {});
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    document.title = "AgentGraph · 项目进度";
    let running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const result = await api("overview");
        setProjects(result);
        check(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
        setOnline(true);
      } catch {
        setOnline(false);
      } finally {
        running = false;
      }
    }
    function search(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    refresh();
    manual.current = refresh;
    const timer = setInterval(refresh, 2000);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("keydown", search);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
      document.removeEventListener("keydown", search);
    };
  }, []);

  const needle = query.trim().toLowerCase();
  const visible = projects?.filter((p) =>
    [p.name, p.focus, p.id].some((value) =>
      value?.toLowerCase().includes(needle),
    ),
  );
  return (
    <>
      <header className="overview-header">
        <div className="brand">
          <span>
            <Waypoints size={23} strokeWidth={2.4} />
          </span>
          AgentGraph
          <small className="host-name">{host?.platform || "Codex"}</small>
        </div>
        <Theme />
      </header>
      <main className="overview" aria-label="项目总览">
        <div className="overview-title">
          <h1>项目进度</h1>
          <button
            className="check-now"
            title="立即刷新"
            aria-label="立即刷新"
            onClick={() => manual.current()}
          >
            <RefreshCw size={13} />
            {checked && "检查于 " + checked}
          </button>
          <span role="status" className={"sync " + (!online ? "offline" : "")}>
            {!online ? "离线重连中" : projects ? "本地已连接" : "正在连接…"}
          </span>
        </div>
        <div className="search">
          <Search size={16} />
          <input
            ref={input}
            type="search"
            placeholder="搜索项目或任务"
            aria-label="搜索项目"
            aria-keyshortcuts="Control+K Meta+K"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("");
            }}
          />
          {!query && <kbd>{shortcutKey} K</kbd>}
        </div>
        {!online && (
          <p>
            {projects ? "当前显示上次同步的内容。" : "尚未连接到本地服务。"}每 2
            秒自动重试。
          </p>
        )}
        {projects && !projects.length ? (
          <p>
            还没有登记项目。在项目会话中说「用 AgentGraph
            初始化当前项目」即可开始。
          </p>
        ) : visible && !visible.length ? (
          <p>
            没有匹配的项目。
            <button
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
            >
              清除筛选
            </button>
          </p>
        ) : (
          <div className="overview-list">
            {visible?.map((p) => (
              <ProjectLink key={p.id} project={p} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
