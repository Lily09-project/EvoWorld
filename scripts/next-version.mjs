import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { create, DAY, defaults } from "../src/engine.ts";
import { frame, fresh, validate } from "../src/session.ts";
import { Archive } from "../src/archive.ts";
import { density } from "../src/heatmap.ts";
import {
  grade,
  challengeEnd,
  challengeLog,
  challengeResult,
} from "../src/challenge.ts";

assert.deepEqual(grade(challengeEnd, 150, 3, "hard"), {
  score: 100,
  rank: "S",
});
assert.equal(grade(0, 0, 8, "easy").rank, "C");
for (const id of ["extreme", "depletion"]) validate(challengeLog(id));
assert.equal(challengeResult(challengeEnd, 1, false), "挑戰成功");
assert.equal(challengeResult(challengeEnd, 0, false), "族群滅絕");
assert.equal(
  challengeResult(challengeEnd - 1, 2000, true),
  "達族群上限，挑戰提前結束",
);
for (const scenario of ["drought", "scarcity"])
  validate(challengeLog(scenario));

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
    await page.locator("#heatMode").selectOption("off");
    const plain = await image();
    await page.locator("#atmosphere").check();
    assert(
      (await image()) !== plain,
      "Rain overlay should change the normal-rain island",
    );
    await page.locator("#challenge-menu").click();
    await dialog.getByRole("button", { name: /長期乾旱/ }).click();
    const status = page.locator("#challenge-status");
    await status.filter({ hasText: /長期乾旱.*剩餘補食 5 次/ }).waitFor();
    const change = page.locator("#challenge-change");
    const food = page.locator("#challenge-food");
    const review = page.locator("#challenge-review");
    const records = review.locator("li");
    assert(await review.isHidden());
    assert.equal(await change.innerText(), "族群與開局相同");
    assert.equal(await food.innerText(), "●●●●●");
    await page.locator("#challenge-advance").click();
    await status.filter({ hasText: /10\.0／100/ }).waitFor();
    const delta =
      Number(await page.locator("#stats strong").first().innerText()) -
      challengeLog("drought").config.count;
    await review.locator("summary").click();
    assert.equal(await records.count(), 1);
    const count = challengeLog("drought").config.count + delta;
    assert.equal(
      await records.first().innerText(),
      `第 10 天 · ${count} 隻（${delta > 0 ? "+" + delta : delta || "持平"}）`,
    );
    assert.equal(
      await change.innerText(),
      delta
        ? `比開局${delta > 0 ? "多" : "少"} ${Math.abs(delta)} 隻`
        : "族群與開局相同",
    );
    assert.equal(await page.locator("#B").isVisible(), false);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#step").click();
    await page.waitForFunction(
      () => document.querySelector("#scrub").max === "2001",
    );
    if (width === 1280) {
      for (let day = 20; day <= 100; day += 10) {
        await page.locator("#challenge-advance").click();
        await page.waitForFunction(
          (step) => document.querySelector("#scrub").max === String(step),
          Math.min(day * DAY + 1, challengeEnd),
        );
      }
      assert.match(await status.innerText(), /100\.0／100.*挑戰成功/);
      assert(await page.locator("#challenge-advance").isDisabled());
      assert.match(await page.innerText("#challenge-score"), /級.*同難度最佳/);
      assert.equal(await records.count(), 10);
      assert.match(await records.last().innerText(), /第 100 天/);
    }
    assert.equal(
      await page.locator("#challenge-progress").evaluate((el) => el.value),
      width === 1280 ? 100 : 10 + 1 / DAY,
    );
    await page.locator("#challenge-retry").click();
    await status
      .filter({ hasText: /長期乾旱 · 0\.0／100 天 · 剩餘補食 5 次/ })
      .waitFor();
    assert.equal(
      await page.locator("#challenge-progress").evaluate((el) => el.value),
      0,
    );
    assert(await review.isHidden());
    assert.equal(await records.count(), 0);
    await page.locator("#challenge-leave").click();
    await status.waitFor({ state: "hidden" });
    await page.locator("#challenge-menu").click();
    await dialog.getByRole("button", { name: /食物短缺/ }).click();
    await status.filter({ hasText: /食物短缺.*0\.0／100/ }).waitFor();
    await page.click('[data-tool="feed"]');
    await page.click("#A");
    await status.filter({ hasText: /剩餘補食 4 次/ }).waitFor();
    assert.equal(await food.innerText(), "●●●●○");
    await page.click("#challenge-retry");
    await status.filter({ hasText: /剩餘補食 5 次/ }).waitFor();
    assert.equal(await food.innerText(), "●●●●●");
    assert.equal(await change.innerText(), "族群與開局相同");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    for (const [id, level, n] of [
      ["depletion", "easy", 8],
      ["extreme", "hard", 3],
    ]) {
      await page.click("#challenge-menu");
      if (width === 1280)
        assert.match(await page.innerText("#best-scores"), /長期乾旱 \d+ 分/);
      await page.selectOption("#difficulty", level);
      await page.click('[data-challenge="' + id + '"]');
      await status.filter({ hasText: "剩餘補食 " + n + " 次" }).waitFor();
      await page.click("#challenge-advance");
      await status.filter({ hasText: "10.0／100" }).waitFor();
      await page.click("#challenge-retry");
      await status.filter({ hasText: / · 0\.0／100/ }).waitFor();
      assert.equal(await food.innerText(), "●".repeat(n));
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      width,
      "timeline, heat layers, survival scenarios and atmosphere passed",
    );
  }
} finally {
  await browser.close();
  await server.close();
}
