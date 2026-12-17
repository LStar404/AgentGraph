export const states = {
  todo: "待执行",
  ready: "可执行",
  active: "执行中",
  waiting: "等待依赖",
  blocked: "已阻塞",
  review: "待验证",
  done: "已完成",
  paused: "暂缓",
  cancelled: "已取消",
};
export type State = keyof typeof states;
export const fields = {
  description: "详细需求",
  acceptance: "验收标准",
  checkpoint: "当前检查点",
  next: "下一步",
  blocker: "阻塞原因",
  issues: "问题与风险",
  solution: "技术方案",
  decision: "关键决策",
  failed: "失败尝试",
  files: "相关文件",
  result: "实施结果",
  tests: "测试结果",
  evidence: "验收证据",
  commit: "Git 提交",
  handoff: "交接说明",
  constraints: "限制条件",
  input: "输入",
  output: "输出",
  edgeCases: "边界情况",
  notes: "补充说明",
};
export type Task = Record<keyof typeof fields, string> & {
  id: string;
  title: string;
  parent: string;
  status: State;
  state: State;
  source: string;
  agent: string;
  milestone: string;
  priority: string;
  created: string;
  updated: string;
  started: string;
  finished: string;
  module: string;
  discovered: string;
  waitingFor: string[];
  deps: string[];
  children: string[];
  version: number;
  weight: number | null;
  total: number;
  done: number;
};
export type Project = { id: string; name: string; path: string; goal: string };
export type Agent = {
  id: string;
  name: string;
  session: string;
  role: string;
  parent: string;
  device: string;
  last: string;
  event: string;
};
export type Acceptance = {
  seq: number;
  decision: number;
  status: "open" | "pending" | "stale" | "passed" | "failed";
  ready: boolean;
  note?: string;
  outcome?: "passed" | "failed";
  at?: string;
};
export const verdict = (a?: Acceptance) =>
  ({
    open: "未验收",
    pending: "待验收",
    passed: "已验收",
    failed: "验收未通过",
    stale: "待复验",
  })[a?.status ?? "pending"];
export type Snapshot = {
  acceptance?: Acceptance;
  project: Project;
  tasks: Task[];
  agents: Agent[];
  history: {
    seq: number;
    previous?: Record<string, unknown>;
    at: string;
    actor: string;
    task: string;
    title: string;
    reason: string;
    changes: Record<string, unknown>;
  }[];
  weighted: number | null;
  critical: string[];
  revision: number;
};
export interface Context {
  data: Snapshot;
  map: Map<string, Task>;
  selected?: Task;
  pick: (task: Task) => void;
  locate: (task: Task) => void;
  agent: (task: Task) => string;
  edit: (task?: Task, parent?: string) => void;
}
export const date = (s: string) =>
  s ? new Date(s).toLocaleString("zh-CN", { hour12: false }) : "未记录";
export const sources: Record<string, string> = {
  user: "用户需求",
  agent: "Agent 补充",
  import: "导入记录",
};
import { host } from "./host";
export async function api(url: string, body?: unknown) {
  if (host) return host.api(url, body);
  const res = await fetch("/api/" + url, {
    cache: "no-store",
    signal: AbortSignal.timeout(body ? 30000 : 6000),
    ...(body
      ? {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "请求失败");
  return data;
}
export function lineage(t: Task, map: Map<string, Task>) {
  const a = [t];
  while (t.parent && map.has(t.parent)) {
    t = map.get(t.parent)!;
    a.unshift(t);
  }
  return a;
}
export function toggle(set: Set<string>, key: string) {
  let copy = new Set(set);
  if (copy.has(key)) copy.delete(key);
  else copy.add(key);
  return copy;
}
