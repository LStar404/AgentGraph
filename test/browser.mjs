import { chromium } from "playwright";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strict as assert } from "node:assert";
const folder = mkdtempSync(join(tmpdir(), "agentgraph-browser-"));
process.env.AGENTGRAPH_HOME = folder;
const { open, init, update, snapshot } = await import("../graph.mjs");
const { serve } = await import("../server.mjs");
const db = open(),
  p = init(db, folder, "千节点测试");
const tasks = Array.from({ length: 1000 }, (_, i) => ({
  id: "T" + i,
  title: "验证模块 " + i,
  parent: i ? "T" + Math.floor((i - 1) / 5) : "",
  deps: i > 1 && i % 5 === 0 ? ["T" + (i - 1)] : [],
}));
update(db, p.id, tasks);
const server = serve(db);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  const start = performance.now();
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.locator(".nodebody").first().waitFor();
  console.log("firstPaintMs", Math.round(performance.now() - start));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const search = page.getByRole("searchbox");
  await search.fill("验证模块 999");
  await search.press("Enter");
  await page.locator("aside h2").getByText("验证模块 999").waitFor();
  await button("新增任务").click();
  await page.locator("input[name=title]").fill("新发现");
  await page.locator("select[name=state]").selectOption("done");
  await button("保存任务").click();
  await page.getByRole("alert").filter({ hasText: "验收证据" }).waitFor();
  await page.locator("textarea[name=evidence]").fill("fixture");
  await button("保存任务").click();
  await page.locator("aside h2").getByText("新发现").waitFor();
  let added = snapshot(db, p.id).tasks.at(-1);
  assert.equal(added.status, "done");
  await page.getByTitle("编辑任务", { exact: true }).click();
  await page.locator("select[name=state]").selectOption("active");
  await button("保存任务").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(snapshot(db, p.id).tasks.at(-1).status, "active");
  update(db, p.id, [{ id: added.id, version: 2, title: "远端变更" }], "tester");
  await page.locator("aside h2").getByText("远端变更").waitFor();
  for (let view of [
    "任务树",
    "依赖图",
    "未完成",
    "Agent",
    "活动记录",
    "进度图",
  ]) {
    const then = performance.now();
    await page.locator("nav").getByText(view, { exact: true }).click();
    if (view === "任务树") await button("展开全部").click();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    console.log(view, Math.round(performance.now() - then), "ms");
  }
  await page.setViewportSize({ width: 900, height: 650 });
  assert.equal(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  assert.deepEqual(errors, []);
  console.log("浏览器交互通过");
} finally {
  await browser.close();
  server.close();
  db.close();
}
