import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
try {
  for (const width of [1440, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 375 ? 812 : 900 },
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    await page.locator("#pick-world").click();
    await page.locator("#model").selectOption("ecology");
    await page.locator("#number").fill("1");
    await page.locator("#setup button").click();
    await page.locator("#ecology-status").waitFor();
    assert.match(
      await page.locator("#ecology-status").innerText(),
      /草食者.*獵手.*捕食/,
    );
    await page.locator("#fork").click();
    await page.locator("canvas#B").waitFor();
    if (process.env.CAPTURE)
      await page.screenshot({
        path: "docs/screenshots/ecology-" + width + ".png",
      });
    const saved = page.waitForEvent("download");
    await page.locator("#save").click();
    const path = await (await saved).path();
    const log = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
    assert.equal(log.engine, "1.1.0");
    assert.equal(log.config.ecology, true);
    assert.equal(typeof log.fork, "number");
    await page.reload();
    await page.waitForSelector("#animal");
    await page.locator("#file").setInputFiles(path);
    await page.locator("canvas#B").waitFor();
    await page.locator("#ecology-status").waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "ecology replay passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
