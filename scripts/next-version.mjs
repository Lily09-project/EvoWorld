import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { create, DAY, defaults } from "../src/engine.ts";
import { frame, fresh } from "../src/session.ts";
import { Archive } from "../src/archive.ts";
import { density } from "../src/heatmap.ts";

const sample = frame(create(defaults));
sample.tick = DAY * 2;
const archive = new Archive();
archive.append({ ...sample.animals[0], died: DAY, x: 1, y: 1 });
archive.append({ ...sample.animals[1], died: DAY + 1, x: 11, y: 1 });
archive.append({ ...sample.animals[2], died: DAY * 2, x: 12, y: 1 });
const counts = (mode) =>
  density(sample, archive, mode).reduce((a, b) => a + b, 0);
assert.equal(counts("animals"), sample.animals.length);
assert.equal(counts("food"), sample.food.length);
assert.equal(counts("deaths"), 2);
assert.equal(density(sample, archive, "deaths")[1], 2);

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = "http://127.0.0.1:" + server.httpServer.address().port;
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
});
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator("#timeline").waitFor();
    const log = fresh();
    log.tick = 3 * DAY;
    log.fork = DAY;
    log.commands.push({
      tick: DAY,
      side: 1,
      kind: "rain",
      x: 0,
      y: 0,
      value: 0.5,
    });
    const chooser = page.waitForEvent("filechooser");
    await page.locator("#load").click();
    await (
      await chooser
    ).setFiles({
      name: "timeline.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(log)),
    });
    await page.waitForFunction(
      (tick) => document.querySelector("#scrub").max === String(tick),
      log.tick,
    );
    await page.locator("#timeline").click();
    const dialog = page.locator("dialog");
    await dialog.getByRole("heading", { name: "歷史時間軸" }).waitFor();
    await dialog.getByLabel("時間軸島嶼").selectOption("1");
    assert.equal(await dialog.locator("tbody tr").count(), 4);
    assert.match(await dialog.innerText(), /世界分岔.*第 200 步/);
    await dialog.getByRole("button", { name: "選擇第 200 步" }).first().click();
    assert.equal(await dialog.getByLabel("回溯步數").inputValue(), "200");
    await dialog.getByLabel("回溯步數").fill("199");
    await dialog.getByRole("button", { name: "確認回溯" }).click();
    await page.waitForFunction(
      () => document.querySelector("#scrub").max === "199",
    );
    assert.equal(await page.locator("#B").isVisible(), false);
    await page.getByRole("button", { name: "單步", exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector("#scrub").max === "200",
    );
    assert.equal(await page.locator("#B").isVisible(), false);
    const image = () => page.locator("#A").evaluate((el) => el.toDataURL());
    const original = await image();
    for (const mode of ["animals", "food", "deaths"]) {
      await page.locator("#heatMode").selectOption(mode);
      await page.locator("#heatKey").waitFor();
      assert.notEqual(await image(), original);
    }
    await page.locator("#heatMode").selectOption("off");
    await page.locator("#heatKey").waitFor({ state: "hidden" });
    await page.locator("#history").click();
    await dialog.getByRole("button", { name: /分支.*第 3.0 天/ }).click();
    await page.waitForFunction(
      () => document.querySelector("#scrub").max === "600",
    );
    assert.equal(await page.locator("#B").isVisible(), true);
    await page.locator("#heatMode").selectOption("animals");
    assert.match(await page.locator("#heatKey").innerText(), /兩島同尺度/);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, "timeline, rewind, restore, heat layers passed");
  }
} finally {
  await browser.close();
  await server.close();
}
