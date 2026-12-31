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

    await click("#wild");
    await el("#vista").waitFor();
    await check("wild", "#modal .wildScene");
    await click("#herd");
    await el("#brush").selectOption("5");
    await el("#vista").click({
      position: {
        x: Math.floor((await el("#vista").boundingBox()).width * 0.35),
        y: Math.floor((await el("#vista").boundingBox()).height * 0.5),
      },
    });
    assert.match(await el("#wildMsg").innerText(), /改造/);
    await click("#flood");
    assert.match(await el("#wildStats").innerText(), /洪水/);
    await click("#trackWild");
    await click("#overview");
    await click("#dayWild");
    assert.match(await el("#wildLog").innerText(), /1.0 天/);
    await click("#hardWild");
    assert(await el("#brush").isDisabled());
    assert.equal(await el("#wildRanks li").count(), 1);
    await click("#playWild");
    await el("#wildLog button").first().waitFor();
    await click("#playWild");
    await page.keyboard.press("Escape");
    await el("#vista").waitFor({ state: "detached" });
    await click("#wild");
    await el("#wildRanks li").nth(1).waitFor();

    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
