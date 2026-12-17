// Test the shipped DSH server and UI against a minimal host lifecycle.
// Desktop forwards requests without two browser headers. Web keeps them.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const base = mkdtempSync(join(tmpdir(), "ag-dsh-test-"));
process.env.AGENTGRAPH_HOME = join(base, "store");
const folder = join(base, "sample");
mkdirSync(folder);
execFileSync("tar", ["-xzf", resolve("output/AgentGraph-DeepSeek.tgz")], {
  cwd: base,
  windowsHide: true,
});
const tools = join(base, "node_modules/@deepseek-ai/dsh-tools");
mkdirSync(tools, { recursive: true });
writeFileSync(
  join(tools, "package.json"),
  JSON.stringify({ type: "module", main: "index.js" }),
);
writeFileSync(
  join(tools, "index.js"),
  "export const defineTool = definition => definition;",
);
const { apply } = await import(pathToFileURL(join(base, "package/index.js")));
let route;
function mount() {
  const dispose = [];
  let tool;
  apply({
    effect: (fn) => dispose.push(fn()),
    tools: {
      register: (definition) => {
        tool = definition;
      },
    },
    webServer: {
      register: (r) => {
        route = r;
        return () => {
          route = null;
        };
      },
    },
    workspaceRegistry: { list: () => [{ path: folder, title: "海岸样例" }] },
    workingDirectory: { get: () => folder },
  });
  const staleRoute = route;
  return {
    preview: (targets) =>
      tool.execute(
        {
          view: "check",
          candidates: JSON.stringify(["a"]),
          targets: JSON.stringify(targets),
        },
        {
          agent: { session: {}, id: "fixture" },
          signal: new AbortController().signal,
        },
      ),
    write: (changes, expectedCount) =>
      tool.execute(
        { changes: JSON.stringify(changes), expectedCount },
        {
          agent: { session: {}, id: "fixture" },
          signal: new AbortController().signal,
        },
      ),
    shutdown: () => {
      for (const stop of dispose.reverse()) stop();
    },
    staleRoute,
  };
}
let desktop = true;
const server = createServer((req, res) => {
  if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end('<iframe src="/api/agentgraph/board"></iframe>');
    return;
  }
  if (!route) {
    res.writeHead(503);
    res.end();
    return;
  }
  if (desktop) {
    delete req.headers.origin;
    delete req.headers["sec-fetch-site"];
  }
  route.handler(req, res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = "http://127.0.0.1:" + server.address().port + "/api/agentgraph";
let app = mount();
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  const host = await browser.newPage();
  host.setDefaultTimeout(10000);
  await host.goto(new URL(url).origin);
  const page = host.frameLocator("iframe");
  await page.getByText("海岸样例").waitFor();
  await app.write([{ id: "a", title: "潮位校准", state: "active" }]);
  await page.getByText("潮位校准").waitFor();
  assert.deepEqual(JSON.parse(await app.preview()).eligible, ["a"]);
  assert.deepEqual(JSON.parse(await app.preview([])).eligible, []);
  await assert.rejects(
    app.write([{ id: "a", version: 1, checkpoint: "omission" }], 2),
    /独立 ID/,
  );
  await page.getByText("交付 0 / 1").waitFor();
  writeFileSync(join(folder, "PROGRESS.md"), "new local activity");
  await page.locator(".overview-row").first().click();
  // Keep the default 300 x 150 embed. A wrapping activity message once put
  // the review action behind the bottom navigation on Linux.
  assert.deepEqual(
    await page.locator("body").evaluate(() => [innerWidth, innerHeight]),
    [300, 150],
  );
  await page.locator(".review-open").click();
  await page.locator(".review-action").first().click();
  await page.getByRole("button", { name: "撤销标记" }).click();
  await page.getByRole("button", { name: "关闭核对" }).click();
  await host.locator("iframe").evaluate((frame) => {
    frame.width = "430";
    frame.height = "680";
  });
  await page.locator(".review-open").click();
  await page.getByRole("button", { name: "关闭核对" }).click();
  await page.getByRole("link", { name: "返回总览" }).click();
  await app.write([{ id: "a", version: 1, checkpoint: "实现完成，等待校验" }]);
  await page.getByText("实现完成，等待校验").waitFor();
  await app.write([{ id: "a", version: 2, state: "done", evidence: "test" }]);
  await page.getByText("交付 1 / 1").waitFor();
  app.shutdown();
  await assert.rejects(app.write([{ id: "blocked", title: "停用时" }]), /停用/);
  await app.staleRoute.handler(
    {},
    {
      writeHead: (status) => assert.equal(status, 400),
      end: (body) => assert.match(JSON.parse(body).error, /停用/),
    },
  );
  await page.getByText("离线重连中").waitFor();
  desktop = false;
  app = mount();
  await page.getByText("本地已连接").waitFor();
  await page.getByText("交付 1 / 1").waitFor();
  await host.reload();
  await page.getByText("交付 1 / 1").waitFor();
  await app.write([{ id: "b", title: "恢复后新增", state: "active" }]);
  await page.getByText("交付 1 / 2").waitFor();
  console.log(
    "PASS DSH desktop forwarding, Web, live UI, stale tool and handler, resume",
  );
} finally {
  await browser.close();
  if (route) app.shutdown();
  server.close();
}
