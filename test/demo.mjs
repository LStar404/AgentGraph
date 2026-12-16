// Synthetic release illustrations. No user projects, Codex account or existing store.
import { mkdtempSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright";
const root = mkdtempSync(join(tmpdir(), "graph-demo-"));
process.env.AGENTGRAPH_HOME = join(root, "data");
process.env.CODEX_HOME = join(root, "profile");
const { open, init, update, snapshot } = await import("../graph.mjs");
const { serve } = await import("../server.mjs");
const db = open(),
  p = init(
    db,
    root,
    "潮汐 · 海岸观测平台",
    "汇聚海岸传感器数据，发布可追溯的潮位预报。",
  );
const batches = [
  [
    "观测数据接入",
    ["站点目录", "数据协议", "离线补传", "异常值隔离"],
    [4, 4, 4, 4],
  ],
  [
    "潮位预报引擎",
    ["时间窗口对齐", "潮汐模型校准", "历史数据回放", "误差评估"],
    [4, 2, 2, 0],
  ],
  [
    "海图与订阅",
    ["图层与标注", "站点详情", "离线海图", "订阅通知"],
    [3, 1, 0, 0],
  ],
  [
    "联调与交付",
    ["跨端联调", "可访问性", "压力测试", "分批上线"],
    [0, 0, 0, 0],
  ],
];
const tasks = [];
for (const [i, [title, groups, counts]] of batches.entries()) {
  const base = String.fromCharCode(65 + i);
  tasks.push({ id: base, title });
  for (const [g, sub] of groups.entries()) {
    const parent = base + (g + 1);
    tasks.push({
      id: parent,
      title: sub,
      parent: base,
      ...(parent === "B4"
        ? { deps: ["B2", "B3"] }
        : i === 3
          ? { deps: ["B", "C"] }
          : {}),
    });
    for (let n = 0; n < 4; n++) {
      const id = parent + "-" + (n + 1),
        done = n < counts[g];
      let t = {
        id,
        parent,
        title:
          sub + " · " + ["定义输入", "实现与回放", "边界验证", "验收记录"][n],
        ...(done
          ? { state: "done", evidence: "演示数据 · 已通过样例验证" }
          : {}),
      };
      if (id === "B2-3")
        Object.assign(t, {
          title: "校准近岸站点的潮位偏差",
          state: "active",
          agent: "建模组",
          priority: "P0",
          description:
            "对比历史潮位和模型输出，分别评估大潮、小潮及风暴增水时段的误差。",
          checkpoint: "已完成 12 个站点回放，2 个浅水站仍需校准。",
          next: "调整浅水站权重，再跑 72 小时回测。",
          acceptance: "各站点的平均绝对误差低于 8 厘米，且无时间窗口泄漏。",
        });
      if (id === "B3-3")
        Object.assign(t, {
          title: "核对夏令时切换样本",
          state: "blocked",
          blocker: "等待补齐两个站点的原始时间戳。",
        });
      tasks.push(t);
    }
  }
}
update(db, p.id, tasks, "Demo");
const server = serve(db);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
try {
  mkdirSync("docs/images", { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1510, height: 1000 },
  });
  const base = "http://127.0.0.1:" + server.address().port + "/?id=" + p.id;
  await page.goto(base);
  await page.locator(".nodebody").first().waitFor();
  await page.waitForTimeout(430);
  await page.screenshot({ path: "docs/images/coast.png" });
  await page.setViewportSize({ width: 440, height: 630 });
  await page.goto(base + "&widget=1");
  await page.locator(".widget").waitFor();
  await page.screenshot({ path: "docs/images/card.png" });
  console.log("Synthetic graph", snapshot(db, p.id).tasks.length);
} finally {
  server.close();
  db.close();
  await browser.close();
}
