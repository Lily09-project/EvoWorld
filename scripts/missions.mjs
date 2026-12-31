import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { createRequire } from "node:module";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
try {
  for (const width of [1280, 375, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      colorScheme: width === 320 ? "dark" : "light",
    });
    page.setDefaultTimeout(18000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const el = (s) => page.locator(s),
      click = async (s) => el(s).first().click();
    async function check(name, selector) {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " overflow " + width,
      );
      await page.addScriptTag({
        path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
      });
      const issues = await page.evaluate(async () =>
        (await axe.run()).violations.map((x) => [
          x.id,
          x.nodes.slice(0, 2).map((n) => n.target),
        ]),
      );
      if (issues.length) errors.push([name, ...issues]);
      if (process.env.CAPTURE === "1" && width === 375)
        await el(selector)
          .first()
          .screenshot({ path: "docs/screenshots/" + name + ".png" });
    }
    await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
    await page.goto(url);
    await click("#surprise");
    await el("#seed").waitFor();
    await click("#cinema");
    await el("#exit-film").waitFor();
    assert((await el("#A").boundingBox()).height > 300);
    await page.keyboard.press("Tab");
    assert(
      await el("#exit-film").evaluate((b) => document.activeElement === b),
    );
    assert(!(await el("#challenge-menu").isVisible()));
    await page.keyboard.press("Escape");
    await el("#exit-film").waitFor({ state: "hidden" });
    for (const id of ["balance", "rescue", "custom"]) {
      await click("#challenge-menu");
      await click(".missions summary");
      if (id === "custom") {
        await el("#days").fill("3");
        await el("#minimum").fill("1");
        await el("#plants").fill("0");
        await check("mission-settings", "#goals");
        await click("#goals button");
      } else await click("[data-challenge=" + id + "]");
      const days = id === "balance" ? 30 : id === "rescue" ? 20 : 3;
      await el("#challenge-status")
        .filter({ hasText: "／" + days + " 天" })
        .waitFor();
      for (let n = 0; n < days; n += 10) {
        await click("#challenge-advance");
        await el("#challenge-status")
          .filter({ hasText: Math.min(n + 10, days) + ".0／" })
          .waitFor();
      }
      await el("#share-run").waitFor();
    }
    await click("#challenge-retry");
    await el("#challenge-status").filter({ hasText: "0.0／3" }).waitFor();
    await click("#challenge-advance");
    await el("#share-run").waitFor();
    assert.match(await el("#run-plot").getAttribute("aria-label"), /先前最佳/);
    await check("mission-score", "#challenge-panel");
    const download = page.waitForEvent("download");
    await click("#share-run");
    assert.match((await download).suggestedFilename(), /png$/);
    await click("#journal");
    assert.equal(await el("#legends p").count(), 3);
    assert.match(await el("#badges").innerText(), /自給自足 · 已解鎖/);
    await check("legends", "dialog");
    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
