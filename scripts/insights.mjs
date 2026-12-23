import { chromium } from "playwright";
import { preview } from "vite";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { replay } from "../src/session.ts";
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
const dir = process.env.CAPTURE === "1" ? "docs/screenshots" : ".local";
mkdirSync(dir, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.setDefaultTimeout(18000);
  await page.goto(url);
  await page.locator("#animal").waitFor();
  await page.locator("#tour").click();
  for (const label of ["跟隨個體", "建立降雨對照", "算到第 100 天"])
    await page.locator("#guide button").filter({ hasText: label }).click();
  await page
    .locator("#guide button")
    .filter({ hasText: "回看第 20 天" })
    .waitFor();
  await page.locator("#insights").click();
  await page.locator("#in-day").waitFor();
  const read = () => page.locator("#in-readout").textContent();
  assert.match(await read(), /第 100 天 .*B − A/);
  await page.locator("#in-day").press("Home");
  assert.match(await read(), /第 70 天/);
  await page.locator("#in-day").press("End");
  const save = async (key) => {
    const pending = page.waitForEvent("download");
    await page.locator("#in-" + key).click();
    const download = await pending;
    return readFileSync(await download.path());
  };
  const buffer = await save("json");
  const worlds = replay(JSON.parse(buffer.toString()));
  const expected = worlds.map((w) => w.animals.length);
  const diff = expected[1] - expected[0];
  assert((await read()).includes("B − A " + diff));
  const png = await save("png");
  assert.equal(png.readUInt32BE(16), 1600);
  const csv = (await save("csv")).toString();
  assert(csv.includes(",100,存活數," + diff + ","));
  assert(csv.includes(",B-A,4000,20000,30,70,100,全島,"));
  await page.locator("#in-window").selectOption("100");
  for (const width of [1440, 1280, 1024, 900, 768, 540, 414, 375, 320]) {
    await page.setViewportSize({ width, height: width >= 768 ? 1050 : 844 });
    assert(
      await page
        .locator("dialog[open]")
        .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "overflow " + width,
    );
    if (width === 1440 || width === 375)
      await page.screenshot({
        path: dir + "/insights-" + width + ".png",
        animations: "disabled",
      });
  }
  await page.locator("#in-family").selectOption("1");
  await page.locator("#in-metric").selectOption("3");
  assert((await save("csv")).toString().includes(",家族 #1,出生率 (%),"));
  await page.keyboard.press("Escape");
  await page.locator("#scrub").press("Home");
  await page.locator("#tick").filter({ hasText: "第 0 步" }).waitFor();
  await page
    .locator("#file")
    .setInputFiles({
      name: "replay.json",
      mimeType: "application/json",
      buffer,
    });
  await page.locator("#tick").filter({ hasText: "第 20000 步" }).waitFor();
  await page.locator("#insights").click();
  await page
    .locator("#in-readout")
    .filter({ hasText: "B − A " + diff })
    .waitFor();
  assert.equal((await save("csv")).toString(), csv);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      url,
      expected,
      diff,
      viewports: 9,
      csv: csv.length,
      png: png.length,
      errors,
    }),
  );
} finally {
  await browser.close();
  await server?.close();
}
