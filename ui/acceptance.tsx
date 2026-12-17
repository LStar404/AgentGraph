import { useRef, useState } from "react";
import { BadgeCheck, ClipboardCheck, CircleAlert } from "lucide-react";
import { api, date, Snapshot, verdict } from "./model";

export function AcceptanceControl({
  data,
  reload,
}: {
  data: Snapshot;
  reload: (id: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    a = data.acceptance;
  const [review, setReview] = useState(a);
  const [failedTask, setFailedTask] = useState("");
  const [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  if (!a || a.status === "open") return null;
  const Icon =
    a.status === "passed"
      ? BadgeCheck
      : a.status === "failed"
        ? CircleAlert
        : ClipboardCheck;
  async function submit(status: "passed" | "failed") {
    if (!review || !note.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await api("acceptance", {
        id: data.project.id,
        decision: review.decision,
        seq: review.seq,
        status,
        note: note.trim(),
        failedTask: status === "failed" ? failedTask : "",
      });
      dialog.current?.close();
      await reload(data.project.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const changed = a.seq !== review?.seq || a.decision !== review?.decision;
  return (
    <>
      <button
        className={"ag-verdict ag-result " + a.status}
        onClick={() => {
          setReview(a);
          setFailedTask("");
          setNote("");
          setError("");
          dialog.current?.showModal();
        }}
      >
        <Icon size={16} />
        <strong>{verdict(a)}</strong>
        <span>
          {a.status === "pending"
            ? "任务已报完成，核对交付结果后再确认"
            : a.status === "stale"
              ? "任务有变化，上次验收不再代表当前版本"
              : a.note}
        </span>
        <b>核对交付</b>
      </button>
      <dialog ref={dialog} aria-label="核对交付" className="ag-accept">
        <h2>核对交付</h2>
        <p>请根据独立测试或人工检查记录结论。任务完成数和验收结果分开保留。</p>
        {review?.note && (
          <p>
            上次{review.outcome === "passed" ? "通过" : "未通过"} ·{" "}
            {date(review.at || "")}
            <br />
            {review.note}
          </p>
        )}
        <label>
          未通过时重新打开
          <select
            value={failedTask}
            onChange={(e) => setFailedTask(e.target.value)}
          >
            <option value="">只记录项目结论，不改动任务</option>
            {data.tasks
              .filter((t) => t.status === "done" && !t.children.length)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id} · {t.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          验收依据
          <textarea
            value={note}
            maxLength={800}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
            placeholder="写下检查范围、测试结果或仍需修复的现象"
          />
        </label>
        {(error || changed) && (
          <p role="alert">
            {changed ? "任务或验收记录已更新，请关闭后重新核对。" : error}
          </p>
        )}
        {!a.ready && <p>请先完成未结任务，再确认通过。</p>}
        <div>
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            关闭
          </button>
          <button
            disabled={busy || !note.trim() || changed}
            onClick={() => submit("failed")}
          >
            未通过
          </button>
          <button
            className="ag-pass"
            disabled={
              busy || !note.trim() || changed || !a.ready || !!failedTask
            }
            onClick={() => submit("passed")}
          >
            确认通过
          </button>
        </div>
      </dialog>
    </>
  );
}
