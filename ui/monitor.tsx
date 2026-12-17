import { verdict } from "./model";
import { useEffect, useState } from "react";
import { ChevronRight, LoaderCircle, Waypoints } from "lucide-react";
import { api, states } from "./model";
import type { Summary } from "./overview";
import "./monitor.css";

export function Monitor({ id, expand }: { id: string; expand: () => void }) {
  const [data, set] = useState<Summary | null>();
  const [online, connect] = useState(true);
  useEffect(() => {
    if (!id) return;
    let live = true,
      inflight = false;
    const poll = async () => {
      if (inflight || document.hidden) return;
      inflight = true;
      try {
        const record = await api("summary?id=" + encodeURIComponent(id));
        if (live) {
          set(record);
          connect(true);
        }
      } catch {
        if (live) connect(false);
      } finally {
        inflight = false;
      }
    };
    poll();
    const timer = setInterval(poll, 3000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [id]);
  if (!data)
    return (
      <div className="empty">
        {!online
          ? "连接中断，正在重试…"
          : data === null
            ? "未找到当前项目"
            : "正在读取项目…"}
      </div>
    );
  const pct = data.total ? Math.round((100 * data.done) / data.total) : 0;
  return (
    <button
      className="live-progress"
      onClick={expand}
      title="展开进度图"
      aria-label={"展开进度图 · " + data.name}
    >
      <span>
        {online && data.status === "active" ? (
          <LoaderCircle className="running-icon" size={16} />
        ) : (
          <Waypoints size={16} />
        )}
        <strong>{data.name}</strong>
        <b>
          {data.done} / {data.total}
        </b>
        <ChevronRight size={16} />
      </span>
      <span className="bar">
        <i style={{ width: pct + "%" }} />
      </span>
      <span>
        <small>
          {!online
            ? "离线"
            : data.acceptance?.status === "failed"
              ? "验收未通过"
              : data.status
                ? states[data.status]
                : data.total
                  ? verdict(data.acceptance)
                  : "未开始"}
        </small>
        <span>{data.focus || "查看项目"}</span>
        {data.blocked > 0 && <em>{data.blocked} 项阻塞</em>}
      </span>
    </button>
  );
}
