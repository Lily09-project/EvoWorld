import { chromium } from "playwright";
import { preview } from "vite";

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

try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  await page.goto(url);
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
  await page.close();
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
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    await page.goto(url);
    await page.locator("#animal").waitFor();
    const fit = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        String(width),
      );
    await fit();
    for (const id of ["details", "lab", "playback"]) {
      const button = page.locator('[aria-controls="' + id + '"]');
      await button.press("Enter");
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      assert(await page.locator("#" + id).isHidden());
      await fit();
      await button.press("Space");
      assert(await page.locator("#" + id).isVisible());
      assert.equal(await button.getAttribute("aria-expanded"), "true");
    }
    if (width === 1440 || width === 320) {
      if (width === 320)
        await page.evaluate(() => {
          document.documentElement.requestFullscreen = () =>
            Promise.reject(new Error("Unavailable"));
        });
      await page.locator("#fullscreen").click();
      await page.locator("html.immersive").waitFor();
      assert.equal(
        await page.evaluate(() => !!document.fullscreenElement),
        width === 1440,
      );
      await fit();
      if (width === 320) await page.keyboard.press("Escape");
      else await page.locator("#fullscreen").click();
      await page.locator("html.immersive").waitFor({ state: "detached" });
    }
    await page.locator("#fork").click();
    await page.locator("canvas#B").waitFor();
    await fit();
    await page.close();
    console.log(width, height, "OK");
  }
  console.log(browser.version(), errors);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
