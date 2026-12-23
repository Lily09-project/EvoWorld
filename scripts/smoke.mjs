import { chromium } from "playwright";
import { preview } from "vite";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const project = "EvoWorld";
const server = process.argv[2]
  ? null
  : await preview({
      base: "/" + project + "/",
      preview: { port: 0, host: "127.0.0.1", open: false },
    });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/" + project + "/";
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
const errors = [];
mkdirSync(".local", { recursive: true });
const captures = process.env.CAPTURE === "1";
if (captures) mkdirSync("docs/screenshots", { recursive: true });
try {
  for (const [name, width, height] of [
    ["desktop", 1440, 900],
    ["tablet", 768, 1024],
    ["mobile", 375, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      colorScheme: "light",
      isMobile: width < 500,
      hasTouch: width < 500,
    });
    page.on("pageerror", (e) => {
      errors.push(String(e));
      console.log(e.stack);
    });
    page.setDefaultTimeout(12000);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    async function capture() {
      await page.waitForTimeout(900);
      const dest = captures ? "docs/screenshots" : ".local";
      await page.screenshot({ path: dest + "/" + name + ".png" });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "horizontal overflow",
      );
    }
    await page.locator("#animal").waitFor();
    await capture();
    await page.locator("#theme").click();
    assert.equal(await page.locator("html.dark").count(), 1);
    if (captures && name === "desktop")
      await page.screenshot({
        path: "docs/screenshots/dark.png",
        animations: "disabled",
      });
    await page.reload();
    await page.locator("#theme").waitFor();
    assert.equal(await page.locator("html.dark").count(), 1);
    await page.locator("#theme").click();
    assert.equal(await page.locator("html.dark").count(), 0);
    if (name === "desktop") {
      await page.evaluate(() => {
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
          if (message.type === "fork") {
            Worker.prototype.postMessage = post;
            setTimeout(() => post.call(this, message, ...args), 250);
          } else post.call(this, message, ...args);
        };
      });
    }
    await page.locator("#fork").click();
    await page.locator("canvas#B").waitFor();
    await page.locator('[data-speed="16"]').click();
    await page.waitForTimeout(750);
    await page.locator("#step").click();
    await page.locator('#play[data-running="false"]').waitFor();
    const saved = page.waitForEvent("download");
    await page.locator("#save").click();
    const path = await (await saved).path();
    await page.locator("#restart").click();
    await page.locator("#fork").waitFor();
    await page.locator("#file").setInputFiles(path);
    await page.locator("canvas#B").waitFor();
    await page.locator("#history").click();
    await page.locator("dialog [data-archive]").first().click();
    await page.locator("#new").click();
    await page.locator("#number").fill("123");
    await page.locator("#setup button").click();
    await page.getByText(/SEED 123/).waitFor();
    await page.locator("#new").click();
    await page.selectOption("#habitat", "sparse");
    await page.fill("#number", "2048");
    await page.click("#setup button");
    await page.locator("#labelA").filter({ hasText: "乾旱" }).waitFor();
    await page.click("#fork");
    await page.locator("#labelB").filter({ hasText: "正常降雨" }).waitFor();
    await page.click("#step");
    await page.locator('#play[data-running="false"]').waitFor();
    const tick = Number((await page.innerText("#tick")).match(/\d+/)[0]);
    await page.click("#step");
    await page.getByText("第 " + (tick + 1) + " 步", { exact: true }).waitFor();
    await page.selectOption("#period", "7");
    await page.click("#data");
    await page
      .getByText(/平均能量/)
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#tour").click();
    const next = page.locator("#guide .primary");
    await next.click();
    await next.click();
    await next.click();
    await page.getByText("回看第 20 天").waitFor();
    await page.locator('[data-tab="family"]').click();
    await page.locator(".member").first().click();
    await page.locator("#decision").click();
    await page.keyboard.press("Escape");
    for (const button of ["png", "records", "csv"]) {
      const pending = page.waitForEvent("download");
      await page.locator("#" + button).click();
      assert.equal(await (await pending).failure(), null);
    }
    await page.locator("#stop").click();
    await page.getByText(/已偏離標準導覽/).waitFor();
    await next.click();
    await page.getByText("第 20.0 天", { exact: true }).waitFor();
    await page.locator("#stop").click();
    await page.getByText("恢復再生").waitFor();
    await page.click("#history");
    await page.click('[data-slot="slot1"]');
    await page.getByText("已儲存至此裝置", { exact: true }).waitFor();
    if (name === "desktop") {
      for (const n of [2, 3]) {
        await page.click("#history");
        await page.click('[data-slot="slot' + n + '"]');
        await page.click("#history");
        await page.locator('[data-restore="slot' + n + '"]').waitFor();
        page.once("dialog", (dialog) => dialog.dismiss());
        await page.click('[data-slot="slot' + n + '"]');
        assert(await page.locator("dialog[open]").isVisible());
        await page.click('[data-restore="slot' + n + '"]');
        await page.getByText("第 4000 步", { exact: true }).waitFor();
      }
    }
    await page.reload();
    await page.waitForSelector("#animal");
    await page.click("#history");
    await page.click('[data-restore="slot1"]');
    await page.getByText("第 4000 步", { exact: true }).waitFor();
    await page.locator("#B").waitFor();
    console.log(name, "passed");
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
