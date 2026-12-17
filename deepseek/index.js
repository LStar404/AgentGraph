import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import {
  open,
  requireEnabled,
  identify,
  init,
  project,
  update,
} from "./graph.mjs";
import { viewData, createLocal, reviewActivity } from "./server.mjs";
import { call } from "./context.mjs";

export const inject = [
  "webServer",
  "tools",
  "workingDirectory",
  "workspaceRegistry",
];
export const name = "agentgraph";
const prefix = "/api/agentgraph";
export function apply(ctx) {
  const db = open(),
    cache = new Map();
  let lastSync = 0;
  function syncWorkspaces() {
    if (Date.now() - lastSync < 10000) return;
    lastSync = Date.now();
    for (const w of ctx.workspaceRegistry.list()) {
      if (!w.path || !isAbsolute(w.path)) continue;
      try {
        const { id } = identify(w.path);
        if (!project(db, id)) init(db, w.path, w.title);
      } catch {
        /* Missing/unmounted folders are not projects on this host. */
      }
    }
  }
  let alive = true;
  ctx.effect(() => () => {
    alive = false;
    db.close();
  });
  function check() {
    if (!alive) throw Error("AgentGraph 已停用");
    requireEnabled();
  }
  ctx.tools.register(
    defineTool({
      name: "agentgraph",
      description:
        "For multi-stage project work read the session workspace's task summary first. Pass a JSON array string in changes to batch milestones. Use id, title, parent, deps, state; edits require version, done requires evidence and blocked requires blocker. Reuse IDs. Skip if disabled.",
      parameters: {
        view: {
          type: "string",
          description: "Optional focus, handoff, summary or check",
        },
        targets: {
          type: "string",
          description: "check only: JSON array of leaf IDs to report",
        },
        candidates: {
          type: "string",
          description:
            "check only: JSON array of leaf IDs for a read-only dependency preview",
        },
        expectedCount: {
          type: "number",
          description: "Known number of distinct task IDs in changes",
        },
        changes: { type: "string", description: "JSON array of task patches" },
        id: {
          type: "string",
          description:
            "Read a task with its version. Omit to read the project summary.",
        },
      },
      output: {
        schema: { type: "string" },
        render: (_args, value) => [{ type: "text", text: value }],
      },
      async execute(args, exec) {
        check();
        exec.signal.throwIfAborted();
        if (!exec.agent?.session) throw Error("缺少项目会话");
        const path = ctx.workingDirectory.get(exec.agent.session);
        const input = { path, agent: "DSH-" + exec.agent.id, id: args.id };
        if (args.view) {
          if (!["focus", "handoff", "summary", "check"].includes(args.view))
            throw Error("未知视图");
          input.view = args.view;
        }
        if (args.view === "check" && args.targets !== undefined)
          input.targets = JSON.parse(args.targets);
        if (args.view === "check" && args.candidates !== undefined)
          input.candidates = JSON.parse(args.candidates || "[]");
        if (args.changes !== undefined) {
          if (args.view) throw Error("读取和写入请分开调用");
          input.expectedCount = args.expectedCount;
          input.changes = JSON.parse(args.changes);
          if (!Array.isArray(input.changes)) throw Error("任务应为数组");
        }
        return JSON.stringify(call(db, input, "dsh"));
      },
    }),
  );
  const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const html =
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
    file("dist/app.css") +
    '</style></head><body><div id="root"></div><script>' +
    file("host.js") +
    "</script><script>" +
    file("dist/app.js").replaceAll("</script", "<\\/script") +
    "</script></body></html>";
  ctx.effect(() =>
    ctx.webServer.register({
      kind: "prefix",
      path: prefix,
      async handler(req, res) {
        const send = (v, status = 200, page = false) => {
          res.writeHead(status, {
            "Content-Type":
              (page ? "text/html" : "application/json") + "; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Frame-Options": "SAMEORIGIN",
            "Content-Security-Policy":
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'",
          });
          res.end(page ? v : JSON.stringify(v));
        };
        try {
          check();
          const peer = req.socket.remoteAddress;
          // DSH Desktop forwards dsh-app://app requests through its authenticated
          // host bridge, omitting Origin and Sec-Fetch-Site. The HTML shell
          // contains no project data. All data calls use a marked JSON POST.
          const site = req.headers["sec-fetch-site"];
          if (
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer) ||
            (site !== "same-origin" &&
              (site !== undefined || req.headers.origin !== undefined))
          )
            return send({}, 403);
          const path = new URL(req.url, "http://localhost").pathname;
          if (path === prefix + "/board" && req.method === "GET")
            return send(html, 200, true);
          if (
            path !== prefix ||
            req.method !== "POST" ||
            req.headers["content-type"] !== "application/json" ||
            req.headers["x-agentgraph-client"] !== "dsh"
          )
            return send({}, 405);
          let raw = "";
          req.setEncoding("utf8");
          for await (const part of req) {
            raw += part;
            if (raw.length > 4000000) throw Error("请求过大");
          }
          check();
          const { route, body } = JSON.parse(raw);
          if (route === "overview" || route === "dock") syncWorkspaces();
          if (route === "dock") {
            if (!body?.path || !isAbsolute(body.path)) return send(null);
            const id = identify(body.path).id;
            return send(viewData(db, cache, "summary?id=" + id));
          }
          if (body && route === "projects") return send(createLocal(db, body));
          if (body && route === "review")
            return send(await reviewActivity(db, body));
          if (body && route === "update")
            return send(update(db, body.id, body.changes, "user"));
          return send(await viewData(db, cache, route));
        } catch (e) {
          return send({ error: e.message }, 400);
        }
      },
    }),
  );
}
