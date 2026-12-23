import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
const errors = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await page.goto("http://127.0.0.1:" + server.httpServer.address().port + "/");
  await page.waitForSelector("#animal,.metric");
  const city = (await page.locator(".metric").count()) > 0;
  for (const [width, height] of [
    [320, 568],
    [375, 812],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const route of city ? ["/", "/compare", "/areas", "/data"] : ["/"]) {
      await page.evaluate((hash) => (location.hash = hash), route);
      await page.waitForTimeout(160);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      if (overflow > 1) errors.push([width, route, overflow]);
    }
  }
  console.log(browser.version(), errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
