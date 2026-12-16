// Optional real Codex comparison. Uses configured model quota, no project input.
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
mkdirSync("output", { recursive: true });
const root = mkdtempSync(resolve("output", "agentgraph-ab-"));
console.log(root);
const prompt =
  "在当前空项目实现一个小型多阶段交付。用 Node.js 写 plan.mjs 导出 ready(tasks)，输入为 {id, deps, done} 数组。按原顺序返回所有未完成且依赖全部完成的 ID，缺失依赖不可执行，重复 ID 抛错，不改变输入。用 node:test 写边界和正常测试、运行测试，再写一份简短 README.md 交接。仅操作此目录。";
for (const on of [false, true]) {
  const cwd = join(root, on ? "on" : "off");
  mkdirSync(cwd);
  spawnSync("git", ["init", "-q"], { cwd });
  const opts = ["-c", "mcp_servers.agentgraph.enabled=" + on];
  if (on) {
    const folder = join(cwd, ".agents", "skills", "agentgraph");
    mkdirSync(folder, { recursive: true });
    copyFileSync("plugins/agentgraph/skills/agentgraph/SKILL.md", join(folder, "SKILL.md"));
    opts.push(
      "-c",
      "mcp_servers.agentgraph.command=" + JSON.stringify(process.execPath),
      "-c",
      "mcp_servers.agentgraph.args=" + JSON.stringify([resolve("mcp.mjs")]),
      "-c",
      "mcp_servers.agentgraph.env.AGENTGRAPH_HOME=" +
        JSON.stringify(join(root, "store")),
    );
  }
  const start = Date.now();
  const r = spawnSync(
    "codex",
    [
      "exec",
      "--ephemeral",
      "--json",
      "-C",
      cwd,
      "-s",
      "workspace-write",
      ...opts,
      prompt +
        " 项目目录为 " +
        cwd +
        " 。" +
        (on
          ? "本次为 AgentGraph 集成测试，请使用 graph_read 和 graph_update 记录层级计划和验证证据。"
          : ""),
    ],
    {
      cwd,
      windowsHide: true,
      timeout: 180000,
      encoding: "utf8",
      maxBuffer: 8e6,
    },
  );
  const events = (r.stdout || "")
    .split("\n")
    .filter(Boolean)
    .flatMap((x) => {
      try {
        return [JSON.parse(x)];
      } catch {
        return [];
      }
    });
  const items = events
    .filter((x) => x.type === "item.completed")
    .map((x) => x.item);
  const score = spawnSync(
    process.execPath,
    [
      "--permission",
      "--allow-fs-read=" + cwd,
      "--input-type=module",
      "-e",
      readFileSync("test/score.js", "utf8"),
    ],
    { cwd, encoding: "utf8", timeout: 10000 },
  );
  const report = {
    on,
    ms: Date.now() - start,
    status: r.status,
    usage: events.find((x) => x.usage)?.usage,
    tools: items.map((x) => x.tool || x.type),
    score: score.stdout,
    scorable: score.status === 0 && /^[01]{6}$/.test(score.stdout?.trim()),
    errors: events
      .filter((x) => x.type === "error")
      .map((e) => e.message.slice(0, 100)),
    error: r.error?.message,
  };
  console.log(
    report,
    items
      .filter((x) => x.type === "error" || x.type === "agent_message")
      .map((x) => (x.message || x.text || "").slice(0, 350)),
    r.stderr?.slice(-240),
  );
  writeFileSync(
    join(root, on ? "on.json" : "off.json"),
    JSON.stringify(report),
  );
}
