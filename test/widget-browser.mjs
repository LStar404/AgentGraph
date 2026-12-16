// Run after npm run build. Fixtures live in an isolated, short-lived local database.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
const temp = mkdtempSync(join(import.meta.dirname, ".widget-test-"));
process.env.AGENTGRAPH_HOME = temp;
const { open, init, update } = await import("../graph.mjs");
const { serve } = await import("../server.mjs");
const db = open(),
  server = serve(db);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const host = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: process.env.CHANNEL || "chrome" });
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const project = page.getByLabel("切换项目");
  const url = host + "/?widget=1";
  await page.goto(url);
  await page.getByLabel("独立项目名称").waitFor();
  const main = init(db, temp, "跨会话验证示例项目 · 一个很长的项目名称");
  const other = await fetch(host + "/api/projects", {
    method: "POST",
    headers: { Origin: host, "Content-Type": "application/json" },
    body: JSON.stringify({ name: "空项目", sample: false }),
  });
  assert.equal(other.status, 200);
  const p = await other.json();
  update(db, main.id, [
    {
      id: "archive",
      title: "规划档案",
      state: "done",
      evidence: "文档提交",
      module: "规划档案",
    },
    { id: "root", title: "交付阶段" },
    {
      id: "running",
      title: "跨平台回归验证",
      state: "active",
      checkpoint: "已验证第一组输入",
      parent: "root",
    },
    {
      id: "blocked",
      title: "等待样本数据",
      state: "blocked",
      blocker: "缺少样本标注",
      parent: "root",
    },
    {
      id: "doc",
      title: "交付说明",
      state: "done",
      evidence: "使用手册",
      parent: "root",
    },
    ...Array.from({ length: 5 }, (_, i) => ({
      id: "next" + i,
      title: "下一项工作 " + i + " " + "文档".repeat(22),
      parent: "root",
    })),
  ]);
  await page.goto(url + "&id=" + main.id);
  const widget = page.getByRole("main", { name: "进度卡" });
  await widget.waitFor();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(
    await widget
      .locator(".status.active svg")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    "agentgraph-spin",
  );
  assert.match(await widget.innerText(), /交付完成 1 \/ 8 项/);
  assert.match(await widget.innerText(), /规划归档 1 项/);
  assert.equal(
    await page
      .getByRole("region", { name: "下一步" })
      .getByRole("button")
      .count(),
    3,
  );
  assert.equal(await page.locator("nav").count(), 0);
  await widget.getByText("缺少样本标注").waitFor();
  await widget.getByText("已验证第一组输入").waitFor();
  await page.keyboard.press("Tab");
  assert.equal(
    await project.evaluate((el) => el === document.activeElement),
    true,
  );
  async function fits() {
    const overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "body,header,main,nav,.widget-footer,.widget-count,.station-link,.details",
        ),
      ]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName),
    );
    assert.deepEqual(overflow, []);
  }
  for (const width of [320, 430, 900]) {
    await page.setViewportSize({ width, height: 670 });
    for (const theme of ["dark", "light"]) {
      await page.getByLabel("外观").selectOption(theme);
      await page.locator("html[data-theme=" + theme + "]").waitFor();
      await fits();
      assert.ok(await widget.evaluate((el) => el.clientWidth <= 540));
    }
    await widget.getByText("跨平台回归验证").click();
    await page.locator("aside h2").getByText("跨平台回归验证").waitFor();
    await page.locator(".node.chosen").getByText("跨平台回归验证").waitFor();
    await fits();
    await button("返回进度卡").click();
    await widget.waitFor();
    console.log("widget", width, "light/dark, task and return passed");
  }
  await button("完整看板").click();
  await page.locator("nav").waitFor();
  await button("返回进度卡").click();
  update(db, main.id, [
    { id: "running", version: 1, checkpoint: "同步更新已完成" },
  ]);
  await widget.getByText("同步更新已完成").waitFor();
  await project.selectOption(p.id);
  await page.waitForURL(
    (u) =>
      u.searchParams.get("id") === p.id && u.searchParams.get("widget") === "1",
  );
  await widget.getByText(/还没有任务/).waitFor();
  update(db, p.id, [
    { id: "review", state: "review", title: "复核交付" },
    { id: "wait", title: "后续工作", deps: ["review"] },
  ]);
  await widget.getByText(/1 项待验证 · 1 项等待依赖/).waitFor();
  update(db, p.id, [
    { id: "review", version: 1, state: "done", evidence: "已核对" },
    { id: "wait", version: 1, state: "done", evidence: "已复核" },
  ]);
  await widget.getByText(/均已完成/).waitFor();
  await page.context().setOffline(true);
  await page.getByText("离线重连中").waitFor();
  await page.context().setOffline(false);
  await page.getByText("本地已连接").waitFor();
  await page.goto(host + "/?id=" + main.id);
  await page.locator("nav").waitFor();
  assert.equal(await button("返回进度卡").count(), 0);
  assert.equal(await widget.count(), 0);
  assert.equal(await page.title(), main.name + " · 进度图");
  await project.selectOption(p.id);
  await page.waitForURL(host + "/?id=" + p.id);
  await page.reload();
  await page.locator("nav").waitFor();
  assert.equal(await project.inputValue(), p.id);
  assert.equal(await page.title(), "空项目 · 进度图");
  await page.goto(host + "/?id=" + main.id);
  await page.locator("nav").waitFor();
  assert.equal(await project.inputValue(), main.id);
  assert.deepEqual(errors, []);
  console.log(
    "Tab, archive, limits, sync, switch, empty, waiting/review, done, reconnect and dashboard passed",
  );
} finally {
  await browser?.close();
  server.close();
  db.close();
  rmSync(temp, { recursive: true, force: true });
}
