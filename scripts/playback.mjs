import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
// Space, leaving the tab, the introduction and what happens when everyone dies.
const server = process.argv[2]
  ? null
  : await preview({
      base: "/EvoWorld/",
      preview: { port: 0, host: "127.0.0.1", open: false },
    });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/EvoWorld/";
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
});
const errors = [];
async function open(width = 1280, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator("#animal").waitFor();
  return page;
}
const running = (page, expected) =>
  page.waitForFunction(
    (v) => document.querySelector("#play").dataset.running === String(v),
    expected,
  );
const tick = async (page) =>
  Number((await page.locator("#tick").innerText()).match(/\d+/)[0]);
try {
  {
    const page = await open();
    // The introduction appears once the saved worlds are read, and leaves as soon as someone uses the island.
    await page.locator("#start-here").waitFor();
    await page.locator('[data-speed="16"]').click();
    assert(!(await page.locator("#start-here").isVisible()));
    await running(page, true);
    await page.keyboard.press("Space");
    await running(page, false);
    await page.keyboard.press("Space");
    await running(page, true);
    // A button reached with the keyboard still answers to Space itself.
    await page.locator('[data-speed="4"]').click();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Space");
    await page.locator('[data-speed="1"][aria-pressed="true"]').waitFor();
    await running(page, true);
    await page.reload();
    await page.locator("#animal").waitFor();
    assert(!(await page.locator("#start-here").isVisible()));
    // Leaving the tab pauses. Coming back continues at the same speed.
    const hide = (hidden) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          get: () => h,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await page.locator('[data-speed="16"]').click();
    await running(page, true);
    await hide(true);
    await running(page, false);
    const left = await tick(page);
    await page.waitForTimeout(400);
    assert.equal(await tick(page), left);
    await hide(false);
    await running(page, true);
    await page.getByText("離開時已暫停，現在接著播放。").waitFor();
    // Someone who paused first stays paused.
    await page.keyboard.press("Space");
    await running(page, false);
    await hide(true);
    await hide(false);
    await page.waitForTimeout(300);
    assert.equal(
      await page.locator("#play").getAttribute("data-running"),
      "false",
    );
    await page.close();
    console.log("Space, return and introduction passed");
  }
  for (const [width, height] of [
    [1280, 900],
    [375, 812],
    [320, 640],
  ]) {
    const page = await open(width, height);
    await page.locator("#stop").click();
    await page.locator('[data-speed="16"]').click();
    const ending = page.locator("#ending");
    await ending.waitFor({ timeout: 40000 });
    await running(page, false);
    assert.match(await ending.innerText(), /族群已滅絕/);
    assert.match(
      await ending.innerText(),
      /第 [\d.]+ 天最後一隻離開。共 \d+ 隻生活過，每日紀錄最多 \d+ 隻/,
    );
    assert.match(await ending.innerText(), /最常見死因：能量耗盡，占 \d+%/);
    const fits = await ending.evaluate((e) => {
      const box = e.getBoundingClientRect(),
        field = document.querySelector(".field").getBoundingClientRect();
      return {
        inside: box.top >= field.top && box.bottom <= field.bottom,
        clipped: e.scrollHeight - e.clientHeight,
      };
    });
    assert(fits.inside && fits.clipped <= 1, width + JSON.stringify(fits));
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + "/ending-" + width + ".png",
      });
    const end = await tick(page);
    await page.locator("#ending-close").click();
    assert(!(await ending.isVisible()));
    await page.locator("#play").click();
    assert(await ending.isVisible());
    await page.locator("#ending-stats").click();
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#ending-back").click();
    await ending.waitFor({ state: "hidden" });
    assert((await tick(page)) < end);
    await page.locator("#restart").click();
    await running(page, true);
    assert(!(await ending.isVisible()));
    await page.close();
    console.log(width, "ending passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
