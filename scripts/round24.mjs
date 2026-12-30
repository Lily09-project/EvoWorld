import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
});
try {
  for (const width of [1280, 375, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(30000);
    const el = (s) => page.locator(s);
    const capture = async (name, target) => {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "overflow " + width + " " + name,
      );
      if (process.env.CAPTURE === "1" && width === 375)
        await el(target)
          .first()
          .screenshot({ path: "docs/screenshots/" + name + ".png" });
    };
    await page.clock.setFixedTime(new Date("2026-12-30T15:59:00Z"));
    await page.goto(url);
    await el("#challenge-menu").click();
    await el("#daily-run").click();
    await el("#challenge-status")
      .filter({ hasText: /每日 20261230/ })
      .waitFor();
    const first = await el("#challenge-status").innerText();
    await el("#atmosphere").check();
    await el("#heatMode").selectOption("activity");
    await el("#heatKey").filter({ hasText: "取樣" }).waitFor();
    for (const n of [10, 20, 30]) {
      await el("#challenge-advance").click();
      await el("#challenge-status")
        .filter({ hasText: n + ".0／100" })
        .waitFor();
    }
    await el("#journal").click();
    await el("#alias").fill("小葉");
    await el("#rename").click();
    assert.match(await el("#nickname").textContent(), /小葉/);
    assert.match(await el("#memories").innerText(), /寒流/);
    assert.match(await el("#memories").innerText(), /疫病/);
    assert((await el("#species p").count()) > 0);
    await el("dialog").evaluate((d) => (d.scrollTop = 0));
    await capture("journal", "dialog");
    await page.keyboard.press("Escape");
    await page.clock.setFixedTime(new Date("2026-12-31T01:00:00Z"));
    await el("#challenge-retry").click();
    await el("#challenge-status").filter({ hasText: first }).waitFor();
    await el("#challenge-menu").click();
    await el("[data-challenge=drought]").click();
    await el("#challenge-status").filter({ hasText: "長期乾旱" }).waitFor();
    for (let n = 10; n <= 100; n += 10) {
      await el("#challenge-advance").click();
      await el("#challenge-status")
        .filter({ hasText: n + ".0／100" })
        .waitFor();
    }
    await el("#journal").click();
    assert.equal(await el("#runs meter").count(), 1);
    assert.match(await el("#badges").innerText(), /百日守望 · 已解鎖/);
    await page.reload();
    await el("#journal").click();
    assert.equal(await el("#runs meter").count(), 1);
    await page.keyboard.press("Escape");
    await el("#challenge-menu").click();
    assert.match(await el("#daily-run").innerText(), /20261231/);
    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
