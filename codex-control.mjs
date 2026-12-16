import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
const proc = spawn("codex", ["app-server"], {
  windowsHide: true,
  stdio: ["pipe", "pipe", "ignore"],
});
let seq = 0;
const pending = new Map();
createInterface({ input: proc.stdout }).on("line", (s) => {
  let m = JSON.parse(s);
  if (pending.has(m.id)) pending.get(m.id)(m);
});
function request(method, params, notify = false) {
  const id = ++seq;
  proc.stdin.write(
    JSON.stringify({ method, params, ...(!notify && { id }) }) + "\n",
  );
  if (!notify)
    return new Promise((resolve, reject) =>
      pending.set(id, (m) =>
        m.error ? reject(Error(m.error.message)) : resolve(m.result),
      ),
    );
}
const timer = setTimeout(() => {
  console.error("Timeout");
  proc.kill();
  process.exitCode = 1;
}, 25000);
try {
  await request("initialize", {
    clientInfo: {
      name: "agentgraph_verify",
      title: "AgentGraph",
      version: "1.5.5",
    },
  });
  request("initialized", {}, true);
  if (["on", "off"].includes(process.argv[2])) {
    const result = await request("config/value/write", {
      keyPath: 'plugins."agentgraph@agentgraph-local".enabled',
      value: process.argv[2] === "on",
      mergeStrategy: "replace",
    });
    if (result.status !== "ok") throw Error("插件设置被其他配置覆盖");
  } else {
    const skills = await request("skills/list", {
      cwds: [process.cwd()],
      forceReload: true,
    });
    const skill = skills.data
      .flatMap((x) => x.skills)
      .find(
        (s) =>
          s.name === "agentgraph:agentgraph" &&
          s.pluginId === "agentgraph@agentgraph-local",
      );
    console.log("agentgraph skill", skill?.path, skill?.enabled);
    const setup = skills.data
      .flatMap((x) => x.skills)
      .find(
        (s) =>
          s.name === "agentgraph:setup" &&
          s.pluginId === "agentgraph@agentgraph-local",
      );
    console.log("agentgraph setup", setup?.enabled);
    const progress = skills.data
      .flatMap((x) => x.skills)
      .find(
        (s) =>
          s.name === "agentgraph:progress" &&
          s.pluginId === "agentgraph@agentgraph-local",
      );
    console.log("agentgraph CLI progress", progress?.enabled);
    const mcp = await request("mcpServerStatus/list", {
      serverName: "agentgraph",
      detail: "toolsAndAuthOnly",
    });
    const server = mcp.data.find((x) => x.name === "agentgraph");
    console.log("agentgraph tools", Object.keys(server?.tools || {}));
    if (process.argv[2] === "verify-off") {
      if (
        skill?.enabled ||
        setup?.enabled ||
        progress?.enabled ||
        server?.tools.graph_update ||
        server?.tools.graph_read
      )
        throw Error("停用后 Codex 仍提供技能或更新工具");
    } else if (
      !skill?.enabled ||
      !setup?.enabled ||
      !progress?.enabled ||
      !server?.tools.graph_read?.inputSchema.properties.view.enum.includes(
        "terminal",
      ) ||
      !server?.tools.graph_read ||
      !server?.tools.graph_read.inputSchema.properties.view.enum.includes(
        "overview",
      ) ||
      !server?.tools.graph_update
    )
      process.exitCode = 1;
    if (process.argv[2] === "verify-cli") {
      // Exercise Codex's real MCP routing in the isolated installer test, without a model turn.
      const { thread } = await request("thread/start", {
        ephemeral: true,
        cwd: process.cwd(),
      });
      const result = await request("mcpServer/tool/call", {
        threadId: thread.id,
        server: "agentgraph",
        tool: "graph_read",
        arguments: { view: "terminal", path: process.cwd() },
      });
      if (
        result.isError ||
        !result.content?.[0]?.text?.includes("[fixture] initial")
      )
        throw Error(
          "Native CLI read failed: " + JSON.stringify(result).slice(0, 250),
        );
      console.log("PASS Codex native terminal MCP read");
    }
  }
} finally {
  clearTimeout(timer);
  proc.stdin.end();
}
