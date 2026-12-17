import { tools } from "./tools.mjs";
import { terminal } from "./terminal.mjs";
import { createInterface } from "node:readline";
import { open, token, identify, disabled, requireEnabled } from "./graph.mjs";
import { call } from "./context.mjs";
import { dashboard, projectURL, healthy } from "./launch.mjs";
import { port, serve, superseded } from "./server.mjs";
let db;
// Only the Codex stdio entry point offers the in-terminal view.
const readTool = tools.find((tool) => tool.name === "graph_read");
readTool.inputSchema.properties.view.enum.push("terminal");
readTool.description +=
  " For Codex CLI use terminal with the absolute project path and optional task id. Return the text inline.";
const fallback = "mcp-" + token();
async function handle(method, p) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: [
          "2024-11-05",
          "2025-03-26",
          "2025-06-18",
          "2025-11-25",
        ].includes(p.protocolVersion)
          ? p.protocolVersion
          : "2025-06-18",
        serverInfo: { name: "agentgraph", version: "1.6.1" },
        capabilities: { tools: {} },
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools };
    case "tools/call": {
      try {
        requireEnabled();
        const a = p.arguments || {};
        if (
          !tools.some((t) => t.name === p.name) ||
          (p.name === "graph_read" && a.changes) ||
          (p.name === "graph_update" && !a.changes)
        )
          throw Error("无效的工具参数");
        if (p.name === "graph_read" && a.view === "terminal") {
          return {
            content: [{ type: "text", text: terminal((db ??= open()), a) }],
          };
        }
        if (p.name === "graph_read" && a.view === "overview") {
          const url = (await dashboard()) + "/?overview=1";
          return { content: [{ type: "text", text: JSON.stringify(url) }] };
        }
        const preview =
          p.name === "graph_read" &&
          ["widget", "dashboard", "show"].includes(a.view);
        if (preview && !a.path) throw Error("请指定当前工作区绝对路径");
        const out = preview
          ? await dashboard(a.path, false, a.view !== "dashboard")
          : call((db ??= open()), {
              ...a,
              agent: a.agent || process.env.CODEX_THREAD_ID || fallback,
            });
        if (
          p.name === "graph_update" &&
          process.env.AGENTGRAPH_PREVIEW === "1" &&
          (await previewReady())
        ) {
          const id = identify(a.path || process.cwd()).id;
          out.graphUrl = projectURL(id, false);
          out.widgetUrl = projectURL(id);
        }
        return { content: [{ type: "text", text: JSON.stringify(out) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: e.message }] };
      }
    }
    default:
      throw Error("Method not found");
  }
}
// One MCP process can host the panel for all local threads. Others take over
// when it exits. Never keep a stdio session alive for HTTP or fail MCP on bind.
let panel,
  retry,
  closing = false;
function hostPanel() {
  if (
    closing ||
    panel ||
    process.env.AGENTGRAPH_PREVIEW !== "1" ||
    superseded()
  )
    return;
  // An already connected client can survive a long disable/enable cycle.
  if (disabled()) {
    retry = setTimeout(hostPanel, 1000).unref();
    return;
  }
  try {
    panel = serve((db ??= open()));
    panel.once("error", retryPanel);
    panel.once("close", retryPanel);
    panel.listen(port, "127.0.0.1").unref();
  } catch {
    retryPanel();
  }
}
function retryPanel(error) {
  panel = undefined;
  clearTimeout(retry);
  if (!closing) retry = setTimeout(hostPanel, error ? 10000 : 1000).unref();
}
async function previewReady() {
  return panel?.listening || (await healthy());
}
for await (const line of createInterface({ input: process.stdin })) {
  let id = null;
  try {
    const req = JSON.parse(line);
    if (req.id === undefined) {
      if (req.method === "notifications/initialized") hostPanel();
      continue;
    }
    id = req.id;
    const result = await handle(req.method, req.params || {});
    console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
  } catch (e) {
    console.log(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        error: { code: id === null ? -32700 : -32601, message: e.message },
      }),
    );
  }
}
closing = true;
clearTimeout(retry);
panel?.close();
panel?.closeAllConnections();
