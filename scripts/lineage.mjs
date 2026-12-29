import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { fresh, replay } from "../src/session.ts";
import { defaults } from "../src/engine.ts";
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
  args: ["--enable-precise-memory-info"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto(url);
  await page.locator("#animal").waitFor();
  const log = {
    ...fresh({ ...defaults, ecology: true }),
    tick: 4000,
    fork: 800,
    commands: [{ tick: 800, kind: "rain", value: 0.5, side: 1, x: 0, y: 0 }],
  };
  const w = replay(log)[0];
  const a = w.animals
    .filter((a) => a.parent)
    .sort((a, b) => b.generation - a.generation)[0];
  await page
    .locator("#file")
    .setInputFiles({
      name: "history.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(log)),
    });
  await page.locator("canvas#B").waitFor({ timeout: 60000 });
  const island = page.locator(".kin h2");
  const click = (k) =>
    page
      .locator('.kin [data-key="' + k + '"]')
      .first()
      .click();
  await page.locator('[data-tab="family"]').click();
  await page.locator("#openTree").click();
  await island.waitFor();
  await page.locator("#kinSpecies").selectOption("hunter");
  await page.locator(".kin-card h3").filter({ hasText: "獵手" }).waitFor();
  await page.locator("#kinSpecies").selectOption("");
  await page.locator(".kin-card h3").filter({ hasText: /#1 ·/ }).waitFor();
  await page.locator("#kinFamily").selectOption(String(a.family));
  await page
    .locator(".kin-card h3")
    .filter({ hasText: "#" + a.family + " ·" })
    .waitFor();
  await page.locator("#kinGen").selectOption(String(a.generation));
  await page.locator(".leaf[data-key=id" + a.id + "]").press("Enter");
  await page
    .locator(".kin-card h3")
    .filter({ hasText: "#" + a.id + " ·" })
    .waitFor();
  const times = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    await page
      .locator(".kin-node [aria-expanded]")
      .first()
      .evaluate((b) => b.click());
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    times.push(performance.now() - start);
  }
  await click("center");
  for (const width of [1440, 1280, 1024, 900, 768, 540, 414, 375, 320]) {
    await page.setViewportSize({ width, height: 940 });
    if (width === 540) await click("view");
    assert(
      await page
        .locator("dialog")
        .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "overflow " + width,
    );
    if (process.env.CAPTURE === "1" && [1440, 375].includes(width))
      await page.screenshot({
        path: "docs/screenshots/lineage-" + width + ".png",
      });
  }
  await click("energy");
  await page.locator("#statement").filter({ hasText: "核對相符" }).waitFor();
  await page.locator(".kin-path button").first().click();
  await page
    .locator(".kin-card h3")
    .filter({ hasText: "#" + a.family + " ·" })
    .waitFor();
  await click("switch");
  await island.filter({ hasText: "B 島" }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#scrub").press("Home");
  await page.locator("#tick").filter({ hasText: "第 0 步" }).waitFor();
  await page.locator("#tree").click();
  await island.filter({ hasText: "第 0 步" }).waitFor();
  assert.equal(await page.locator(".leaf").count(), 1);
  assert.equal(await page.locator(".kin [data-key=switch]").count(), 0);
  await click("follow");
  await page.locator("dialog").waitFor({ state: "hidden" });
  const p95 = times.sort((a, b) => a - b)[28];
  console.log({
    url,
    ancestor: a.family,
    child: a.id,
    p95,
    heap: await page.evaluate(() => performance.memory?.usedJSHeapSize),
    errors,
  });
  assert.deepEqual(errors, []);
  assert(p95 < 200);
} finally {
  await browser.close();
  await server?.close();
}
