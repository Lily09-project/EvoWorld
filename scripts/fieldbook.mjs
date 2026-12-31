import { readFile } from "node:fs/promises";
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
      if (process.env.CAPTURE === "1" && width === 1280) {
        if (selector === ".pairTrend")
          await page.setViewportSize({ width, height: 1500 });
        await el(selector)
          .first()
          .screenshot({ path: "docs/screenshots/" + name + ".png" });
        if (selector === ".pairTrend")
          await page.setViewportSize({ width, height: 900 });
      }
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
      for (let day = 2; day < 24; day++) await click("#dayWild");
    await check("chronicle", "#populationLines");
    await click("#slots div:nth-child(2) button");
    await el("#slots img").nth(1).waitFor();
    assert.equal(await el("#compareSaves output").innerText(), "第 1 天");
    await el("#compareSaves select").first().selectOption("2");
    assert.equal(await el("#compareSaves select").nth(1).inputValue(), "1");
    await el(".saveRange input").press("End");
    const tools = el(".rangeTools button");
    await tools.nth(5).click();
    assert.equal(await el("#compareSaves select").first().inputValue(), "1");
    await tools.nth(5).click();
    assert(await el(".pairTrend > button").nth(1).isDisabled());
    assert.equal(await el(".trendJumps button:disabled").count(), 4);
    assert.match(await el(".pairTrend p").innerText(), /區間首筆/);
    assert.match(await el(".leadCounts").innerText(), /換邊 0 次/);
    assert.match(await el(".saveRange p").innerText(), /第 1～1 天/);
    await el("#compareSaves input").first().press("Home");
    assert.equal(await el("#compareSaves output").innerText(), "第 0 天");
    assert.equal(await el(".saveRange input").inputValue(), "0");
    await el("#compareSaves input").first().press("End");
    const saving = page.waitForEvent("download");
    await click(".saveRange button");
    const file = await saving;
    assert.equal(file.suggestedFilename(), "EvoWorld-2-1-days-0-1.csv");
    const lines = (await readFile(await file.path(), "utf8")).split("\r\n");
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^0,2,1,/);
    await check("save-range", ".saveRange");
    await el(".pairTrend select").selectOption("moon");
    await el(".pairTrend input").press("End");
    assert.match(await el(".pairTrend p").innerText(), /第 1 天/);
    await click(".pairTrend > button");
    const png = page.waitForEvent("download");
    await el(".pairTrend > button").nth(2).click();
    const image = await png;
    assert.equal(image.suggestedFilename(), "EvoWorld-2-1-moon-0-1.png");
    const bytes = await readFile(await image.path());
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 680);
    if (width === 1280) {
      await click("#resetWild");
      for (let i = 0; i < 18; i++) await click("#dayWild");
      await click("#slots div:nth-child(3) button");
      await el("#slots img").nth(2).waitFor();
      await el("#compareSaves select").first().selectOption("2");
      await el("#compareSaves select").nth(1).selectOption("3");
      assert.equal(await el(".pairTrend input").getAttribute("max"), "18");
      await tools.first().click();
      assert.match(await el(".saveRange p").innerText(), /第 12～18 天/);
      await tools.nth(3).click();
      const original = await el("#compareSaves tbody tr")
        .first()
        .locator("td")
        .allTextContents();
      await tools.nth(5).click();
      assert.match(await el(".saveRange p").innerText(), /第 5～11 天/);
      const swapped = page.waitForEvent("download");
      await click(".saveRange button");
      const exported = await swapped;
      assert.equal(exported.suggestedFilename(), "EvoWorld-3-2-days-5-11.csv");
      const records = (await readFile(await exported.path(), "utf8")).split(
        "\r\n",
      );
      assert.equal(records.length, 8);
      assert.deepEqual(records.at(-1).split(",").slice(-3).map(Number), [
        +original[1],
        +original[0],
        Number(original[0]) - Number(original[1]),
      ]);
      await tools.nth(5).click();
      await tools.nth(4).click();
      assert(await tools.nth(4).isDisabled());
      await tools.nth(1).click();
      assert.match(await el(".saveRange p").innerText(), /第 0～18 天/);
      await tools.nth(2).click();
    }
    await check("range-tools", ".rangeTools");
    await check("pair-trend", ".pairTrend");
    await check("trend-jumps", ".trendJumps");
    if (width === 1280) {
      const available = el(".trendJumps button:enabled");
      assert((await available.count()) > 0);
      for (const button of await available.all()) {
        const day = (await button.innerText()).match(/第 (\d+) 天/)[1];
        await button.click();
        assert.equal(
          await el(".pairTrend input").getAttribute("aria-valuetext"),
          "第 " + day + " 天",
        );
        assert.match(await el(".pairTrend p").innerText(), /相比/);
      }
    }
    const pointer = el(".pairTrend input");
    await pointer.press("Home");
    await click(".trendPin button");
    await el(".pairTrend select").selectOption("sun");
    await pointer.press("End");
    assert.match(await el(".trendPin div").innerText(), /基準第 0 天/);
    await check("trend-pin", ".pairTrend");
    const end = width === 1280 ? 18 : 1;
    const swap = el(".trendPin button").nth(1);
    await swap.click();
    assert.equal(await pointer.inputValue(), "0");
    assert(
      (await el(".trendPin div").innerText()).includes("相隔 " + end + " 天"),
    );
    const savingPair = page.waitForEvent("download");
    await click(".trendPin a");
    const pairFile = await savingPair;
    const pairLines = (await readFile(await pairFile.path(), "utf8")).split(
      "\r\n",
    );
    assert.equal(pairLines.length, 7);
    assert(pairLines[1].startsWith("2,全部," + end + ",0," + end + ","));
    await swap.click();
    assert.equal(await pointer.inputValue(), String(end));
    const pinned = page.waitForEvent("download");
    await el(".pairTrend > button").nth(2).click();
    const snapshot = await pinned;
    const data = await el(".pairTrend canvas").evaluate(
      (c) => c.toDataURL().split(",")[1],
    );
    assert(
      (await readFile(await snapshot.path())).equals(
        Buffer.from(data, "base64"),
      ),
    );
    await tools.nth(5).click();
    assert.match(await el(".trendPin div").innerText(), /基準第 0 天/);
    await el(".trendPin button").last().click();
    assert(await el(".trendPin a").isHidden());
    assert(await el(".trendPin button").last().isDisabled());
    await pointer.press("Home");
    await click(".trendPin button");
    await el(".saveRange input").press("End");
    assert(await el(".trendPin button").last().isDisabled());
    await tools.nth(2).click();
    await tools.nth(5).click();
    const turns = el(".pairTrend > button").nth(1);
    if (await turns.isEnabled()) {
      await el(".pairTrend input").press("End");
      await turns.click();
      assert(Number(await el(".pairTrend input").inputValue()) > 0);
    }
    if (width === 1280) {
      await click("#slots div:nth-child(3) button:last-child");
      await el("#slots img").nth(2).waitFor({ state: "detached" });
    }
    await click("#slots div:nth-child(2) button:last-child");
    await el("#slots img").nth(1).waitFor({ state: "detached" });
    assert.equal(await el("#compareSaves").count(), 0);

    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
