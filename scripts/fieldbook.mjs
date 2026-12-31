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
      if (process.env.CAPTURE === "1" && width === 1280)
        await el(selector)
          .first()
          .screenshot({ path: "docs/screenshots/" + name + ".png" });
    }
    await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
    await page.goto(url);

    await click("#wild");
    await click("#illness");
    await el("#wildPeriod").selectOption("5");
    await click("#dayWild");
    await click("#wildFiles summary");
    const before = await el("#chronicle").innerText();
    await click("#slots button");
    await el("#fileMsg").filter({ hasText: "已儲存" }).waitFor();
    await click("#immerse");
    await click("#leaveWild");
    await page.reload();
    await click("#wild");
    await click("#wildFiles summary");
    page.on("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "續玩", exact: true }).click();
    await el("#fileMsg").filter({ hasText: "已載入" }).waitFor();
    assert.equal(await el("#chronicle").innerText(), before);
    assert.equal(await el("#wildPeriod").inputValue(), "5");
    await click("#dayWild");
    if (width === 1280)
      for (let day=2;day<24;day++) await click("#dayWild");
    await check("chronicle", "#populationLines");
    await click("#slots div:nth-child(2) button");
    await el("#slots img").nth(1).waitFor();
    await click("#slots div:nth-child(2) button:last-child");
    await el("#slots img").nth(1).waitFor({ state: "detached" });

    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
