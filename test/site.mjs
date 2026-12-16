import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const base =
  process.env.AG_DEMO_URL || pathToFileURL(resolve("docs/index.html")).href;
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
});
const capture = process.argv.includes("--capture");
try {
  for (const lang of ["zh", "en"]) {
    const page = await browser.newPage({
      locale: lang === "zh" ? "en-US" : "zh-CN",
      viewport: { width: 1366, height: 768 },
    });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status());
    });
    await page.goto(base + "?lang=" + lang);
    await page.locator("#demo").waitFor();
    assert.equal(
      await page.locator("html").getAttribute("lang"),
      lang === "zh" ? "zh-CN" : "en",
    );
    if (capture) {
      mkdirSync("output/launch", { recursive: true });
      await page.setViewportSize({ width: 1366, height: 920 });
      await page.screenshot({ path: "output/launch/" + lang + ".png" });
      // A fixed viewport keeps all four recorded states aligned in the GIF.
      await page.addStyleTag({ content: ".canvas { min-height: 440px }" });
    }
    const activity = page.locator("#activity");
    assert.equal(await activity.getAttribute("data-stale"), "false");
    const count = await page.locator("#progress").innerText();
    await page.locator("#commit").click();
    assert.equal(await activity.getAttribute("data-stale"), "true");
    assert.equal(await page.locator("#progress").innerText(), count);
    for (let i = 1; i <= 4; i++) {
      assert.equal(await activity.getAttribute("data-stale"), String(i === 1));
      await page.waitForTimeout(220);
      assert.match(
        await page.locator("#progress").innerText(),
        new RegExp(i + "\\s*/\\s*4"),
      );
      if (capture)
        await page
          .locator("#demo")
          .screenshot({ path: "output/launch/" + lang + i + ".png" });
      if (i < 4) await page.locator("#action").click();
    }
    assert.match(
      await page.locator("#fields").innerText(),
      /Verification summary|验收摘要/,
    );
    await page.locator("#commit").click();
    await page.locator("#reset").click();
    assert.equal(await activity.getAttribute("data-stale"), "false");
    await page.locator("#lang").click();
    assert.match(await page.locator("#progress").innerText(), /1\s*\/\s*4/);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const tab of await page.getByRole("tab").all()) {
        await tab.click();
        assert.equal(await page.getByRole("tabpanel").count(), 1);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "PASS",
      lang,
      "stale commit, dependencies, evidence, reset, responsive installation guide",
    );
  }
} finally {
  await browser.close();
}
