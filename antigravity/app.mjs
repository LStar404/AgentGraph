import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import {
  open,
  requireEnabled,
  check,
  identify,
  update,
  token,
} from "./graph.mjs";
import {
  viewData,
  createLocal,
  reviewActivity,
  recordAcceptance,
} from "./server.mjs";
import { call } from "./context.mjs";
import { tools } from "./tools.mjs";
import { registerProjects } from "./projects.mjs";

const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const version = JSON.parse(file("plugin.json")).version;
const actor = "Gemini-" + token();
const cache = new Map();
let db;
const mimeType = "text/html;profile=mcp-app";
const resources = ["panel", "monitor"].map((name, i) => ({
  name: i ? "实时进度卡" : "项目进度",
  uri: "ui://agentgraph/" + name + ".html",
  mimeType,
}));
const resource = (i) => ({ resourceUri: resources[i].uri });
const content = (v) => [
  { type: "text", text: typeof v === "string" ? v : JSON.stringify(v) },
];
const schema = (properties, required = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const path = { type: "string", description: "Absolute project directory" };
const [reader, writer] = structuredClone(tools);
reader.description =
  "Read the current workspace summary, task, dependencies or history. Use graph_panel for the visual board.";
reader.inputSchema.properties.view.enum =
  reader.inputSchema.properties.view.enum.filter(
    (v) => !["show", "widget", "dashboard", "overview"].includes(v),
  );
for (const tool of [reader, writer])
  tool.inputSchema.required = ["path", ...(tool.inputSchema.required || [])];
writer._meta = { ui: resource(1) };
const list = [
  reader,
  writer,
  {
    name: "graph_panel",
    description:
      "Open AgentGraph in the side panel. Omit path to select a project.",
    inputSchema: schema({ path }),
    _meta: {
      ui: resource(0),
      "com.google.antigravity/ui": {
        entrypoints: ["global", "aux_pane"].map((type) => ({
          type,
          title: "AgentGraph · 项目进度",
        })),
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "graph_monitor",
    description:
      "Show a live inline progress card for one registered workspace.",
    inputSchema: schema({ path }, ["path"]),
    _meta: { ui: resource(1) },
    annotations: { readOnlyHint: true },
  },
  {
    name: "graph_view_data",
    description: "Read data for an AgentGraph view.",
    inputSchema: schema({ route: { type: "string" } }, ["route"]),
    _meta: { ui: { visibility: ["app"] } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "graph_view_edit",
    description: "Apply a manual change from the AgentGraph editor.",
    inputSchema: schema(
      {
        route: {
          enum: ["projects", "update", "review", "acceptance"],
          type: "string",
        },
        body: { type: "object" },
      },
      ["route", "body"],
    ),
    _meta: { ui: { visibility: ["app"] } },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
];
const data = (route) => {
  if (route === "overview") registerProjects(db);
  return viewData(db, cache, route);
};
async function invoke({ name, arguments: a = {} }) {
  requireEnabled();
  db ??= open();
  if (name === "graph_view_data" || name === "graph_view_edit") {
    let value;
    if (name === "graph_view_data") value = await data(a.route);
    else if (a.route === "acceptance") value = recordAcceptance(db, a.body);
    else if (a.route === "review") value = await reviewActivity(db, a.body);
    else if (a.route === "projects") value = createLocal(db, a.body);
    else if (a.route === "update")
      value = update(db, a.body.id, a.body.changes, "user");
    else throw Error("未知操作");
    return { content: content(value), structuredContent: { value } };
  }
  check(
    list.some((t) => t.name === name),
    "未知工具",
  );
  if (name === "graph_panel" && !a.path)
    return {
      content: content("AgentGraph · 选择一个已登记项目"),
      structuredContent: { id: "" },
    };
  check(
    typeof a.path === "string" && isAbsolute(a.path),
    "请提供当前项目绝对路径",
  );
  const { id } = identify(a.path);
  if (name === "graph_read" || name === "graph_update") {
    check(
      name === "graph_update" ? Array.isArray(a.changes) : !("changes" in a),
      "无效变更",
    );
    const out = call(db, { ...a, agent: a.agent || actor });
    return { content: content(out), structuredContent: { id } };
  }
  const p = data("summary?id=" + id);
  check(p, "请先用 AgentGraph 初始化当前项目");
  return {
    content: content(
      p.name +
        " · 交付 " +
        p.done +
        "/" +
        p.total +
        " · 阻塞 " +
        p.blocked +
        " · " +
        p.focus,
    ),
    structuredContent: { id },
  };
}
function html(i) {
  const script = (name) =>
    "<script>" + file(name).replace(/<\/script/gi, "<\\/script") + "</script>";
  return (
    '<!doctype html><html lang="zh-CN" data-surface="' +
    (i ? "monitor" : "panel") +
    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
    file("dist/app.css") +
    '</style></head><body><div id="root"></div>' +
    script("bridge.js") +
    script("dist/app.js") +
    "</body></html>"
  );
}
async function handle(method, p) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: [
          "2025-11-25",
          "2025-06-18",
          "2025-03-26",
          "2024-11-05",
        ].includes(p.protocolVersion)
          ? p.protocolVersion
          : "2025-11-25",
        serverInfo: { name: "agentgraph", version },
        capabilities: { resources: {}, tools: {} },
      };
    case "ping":
      return {};
    case "resources/list":
      return { resources };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "resources/read": {
      const i = resources.findIndex((r) => r.uri === p.uri);
      check(i >= 0, "未知资源");
      return {
        contents: [
          {
            uri: p.uri,
            mimeType,
            text: html(i),
            _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } },
          },
        ],
      };
    }
    case "tools/list":
      return { tools: list };
    case "tools/call":
      try {
        return await invoke(p);
      } catch (e) {
        return { isError: true, content: content(e.message) };
      }
    default:
      throw Error("Method not found");
  }
}
for await (const line of createInterface({ input: process.stdin })) {
  let id = null;
  try {
    const req = JSON.parse(line);
    if (req.id === undefined) continue;
    id = req.id;
    console.log(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        result: await handle(req.method, req.params || {}),
      }),
    );
  } catch (e) {
    console.log(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: e.message },
      }),
    );
  }
}
db?.close();
