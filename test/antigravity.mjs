import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const home = mkdtempSync(join(tmpdir(), "agentgraph ag-"));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  CODEX_HOME: join(home, "codex"),
  AGENTGRAPH_HOME: join(home, "store"),
};
mkdirSync(env.CODEX_HOME);
writeFileSync(
  join(env.CODEX_HOME, "config.toml"),
  '[plugins."agentgraph@agentgraph-local"]\nenabled = false\n',
);
const run = (bin, ...args) =>
  execFileSync(bin, args, { cwd: home, env, windowsHide: true });
run("tar", "-xzf", resolve("output/AgentGraph-Antigravity.tar.gz"));
run(process.execPath, "agentgraph/install.mjs");
run(process.execPath, "agentgraph/install.mjs");
const folder = join(home, ".gemini/config/plugins/agentgraph");
const { command, args } = JSON.parse(
  readFileSync(join(folder, "mcp_config.json")),
).mcpServers.progress;
const child = spawn(command, [args[0].replace("${PLUGIN_ROOT}", folder)], {
  cwd: home,
  env,
  windowsHide: true,
  stdio: ["pipe", "pipe", "inherit"],
});
let seq = 0;
const replies = new Map();
createInterface({ input: child.stdout }).on("line", (line) => {
  const m = JSON.parse(line);
  replies.get(m.id)?.(m);
  replies.delete(m.id);
});
const rpc = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++seq;
    const timer = setTimeout(() => rej(Error(method)), 10000);
    replies.set(id, (m) => {
      clearTimeout(timer);
      m.error ? rej(Error(m.error.message)) : res(m.result);
    });
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method, params, id }) + "\n",
    );
  });
const call = (name, args) => rpc("tools/call", { name, arguments: args });
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  await rpc("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: { extensions: { "io.modelcontextprotocol/ui": {} } },
  });
  const { tools } = await rpc("tools/list");
  assert.deepEqual(
    tools
      .find((t) => t.name === "graph_panel")
      ._meta["com.google.antigravity/ui"].entrypoints.map((x) => x.type),
    ["global", "aux_pane"],
  );
  const path = join(home, "参考项目");
  mkdirSync(path);
  const catalog = join(home, ".gemini/config/projects");
  mkdirSync(catalog, { recursive: true });
  const pathB = join(home, "新项目");
  mkdirSync(pathB);
  writeFileSync(
    join(catalog, "local.json"),
    JSON.stringify({
      name: "原生工作区",
      projectResources: {
        resources: [{ gitFolder: { folderUri: pathToFileURL(pathB).href } }],
      },
    }),
  );
  const first = await call("graph_update", {
    path,
    name: "青屿计划",
    changes: [{ id: "r", title: "索引验收", state: "active" }],
  });
  assert.ok(first.structuredContent?.id, JSON.stringify(first));
  assert.deepEqual(
    JSON.parse(
      (await call("graph_read", { path, view: "check", candidates: ["r"] }))
        .content[0].text,
    ).eligible,
    ["r"],
  );
  const { resources } = await rpc("resources/list");
  const errors = [];
  async function view(i, result) {
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(9000);
    await page.exposeFunction("invoke", rpc);
    const [{ text }] = (await rpc("resources/read", { uri: resources[i].uri }))
      .contents;
    assert.ok(Buffer.byteLength(text) < 10485760);
    await page.route("http://localhost/fixture", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<iframe sandbox="allow-scripts" style="width:430px;height:740px"></iframe>',
      }),
    );
    await page.goto("http://localhost/fixture");
    await page.evaluate(
      ({ text, result }) => {
        const f = document.querySelector("iframe");
        window.addEventListener("message", async (e) => {
          const m = e.data;
          const send = (x) =>
            f.contentWindow.postMessage({ jsonrpc: "2.0", ...x }, "*");
          if (m.method === "ui/initialize")
            send({ id: m.id, result: { hostContext: { theme: "dark" } } });
          if (m.method === "ui/notifications/initialized")
            send({ method: "ui/notifications/tool-result", params: result });
          if (m.method === "ui/notifications/size-changed")
            f.style.height = m.params.height + "px";
          if (m.method === "tools/call")
            send({ id: m.id, result: await window.invoke(m.method, m.params) });
        });
        f.srcdoc = text;
      },
      { text, result },
    );
    return page.frameLocator("iframe");
  }
  const panel = await view(0, await call("graph_panel", {}));
  await panel.getByText("原生工作区").waitFor();
  await panel.getByText("青屿计划").click();
  await panel.locator("nav").waitFor();
  writeFileSync(join(path, "PROGRESS.md"), "new local activity");

  await panel.locator(".review-open").click();
  await panel.locator(".review-action").first().click();
  await panel.getByRole("button", { name: "撤销标记" }).click();
  await panel.getByRole("button", { name: "关闭核对" }).click();
  await panel.getByRole("link", { name: "返回总览" }).click();
  await panel.locator(".overview-row").first().waitFor();
  assert.equal(await panel.locator(".overview-row").count(), 2);
  const card = await view(1, first);
  await card.getByText("索引验收").waitFor();
  await card.locator(".live-progress .running-icon").waitFor();
  const file = join(path, "range.mjs");
  writeFileSync(file, "export const clamp=(n,a,b)=>Math.min(b,Math.max(n,a));");
  const change = await call("graph_update", {
    path,
    changes: [
      { id: "r", version: 1, checkpoint: "范围函数已实现，等待边界测试" },
    ],
  });
  assert.ok(!change.isError);
  await panel.getByText("范围函数已实现，等待边界测试").waitFor();
  const { clamp } = await import(pathToFileURL(file));
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(5, 0, 3), 3);
  await call("graph_update", {
    path,
    changes: [
      { id: "r", version: 2, state: "done", evidence: "上下边界 2 项通过" },
    ],
  });
  await card.getByText("1 / 1").waitFor();
  assert.equal(await card.locator(".running-icon").count(), 0);
  await card.locator(".live-progress").click();
  await card.locator("nav").waitFor();
  await card.getByRole("link", { name: "收起进度图" }).click();
  await card.locator(".live-progress").waitFor();
  assert.deepEqual(errors, []);
  writeFileSync(
    join(env.AGENTGRAPH_HOME, "hosts", "antigravity", "disabled"),
    "",
  );
  assert.ok(
    (
      await call("graph_update", {
        path,
        changes: [{ id: "x", title: "denied" }],
      })
    ).isError,
  );
  unlinkSync(join(env.AGENTGRAPH_HOME, "hosts", "antigravity", "disabled"));
  assert.ok(
    !(
      await call("graph_update", {
        path,
        changes: [{ id: "r", version: 3, checkpoint: "恢复后复核" }],
      })
    ).isError,
  );
  await panel.getByText("任务 1 / 1").waitFor();
  console.log(
    "PASS Antigravity package, independent host, real stdio, sandboxed mock host: directory, graph, live card, collapse, disable",
  );
} finally {
  await browser.close();
  child.stdin.end();
  await once(child, "exit");
}
