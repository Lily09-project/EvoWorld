import { chromium, firefox } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  armLabels,
  compare,
  habitats,
  measure,
  survival,
  together,
} from "../src/societyStudy.ts";
const server = process.argv[2]
  ? null
  : await preview({
      build: { outDir: process.env.EVO_DIST || "dist" },
      preview: { host: "127.0.0.1", port: 0 },
    });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const b =
  process.env.BROWSER_CHANNEL === "firefox"
    ? await firefox.launch()
    : await chromium.launch({
        channel:
          process.env.BROWSER_CHANNEL ||
          (process.platform === "win32" ? "chrome" : undefined),
      });
const file = JSON.parse(
  await readFile(
    new URL("../docs/experiments/society50.json", import.meta.url),
    "utf8",
  ),
);
async function open(width, prepare) {
  const page = await b.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await prepare?.(page);
  await page.goto(url);
  await page.waitForSelector("#animal");
  await page.click("#society");
  await page.waitForSelector("#soForm", { state: "attached" });
  return { page, errors };
}
const fits = async (page) =>
  assert.equal(
    await page
      .locator("dialog[open]")
      .evaluate((d) => d.scrollWidth > d.clientWidth + 1),
    false,
    "The dialog scrolls sideways",
  );
async function download(page, button) {
  const pending = page.waitForEvent("download");
  await page.click(button);
  const text = await readFile(await (await pending).path(), "utf8");
  return text.replace(/^\uFEFF/, "");
}
// What the table shows must follow from the rows.
async function checkTable(page, rows) {
  const shown = await page
    .locator(".so-table tbody tr")
    .evaluateAll((list) => list.map((r) => r.innerText.replace(/\s+/g, " ")));
  const table = compare(rows);
  assert.equal(shown.length, table.length);
  table.forEach((t, i) => {
    assert(shown[i].includes(armLabels[t.arm]), shown[i]);
    assert(shown[i].includes(t.lasted + " / " + t.known), shown[i]);
    if (t.arm === "none") return;
    assert(
      shown[i].includes(`較久 ${t.longer} 較短 ${t.shorter} 相同 ${t.same}`),
      shown[i],
    );
    const verdict = {
      shorter: "較早失去物種",
      longer: "共存較久",
      unclear: "看不出差別",
      few: "不判讀",
    }[t.verdict];
    assert(shown[i].includes(verdict), shown[i]);
  });
}

// Saved results: every habitat, the curve, and replaying one seed.
async function saved(width) {
  const { page, errors } = await open(width);
  await page.waitForSelector("#soDetail");
  for (const habitat of Object.keys(habitats)) {
    await page.selectOption("#soHabitat", habitat);
    await checkTable(
      page,
      file.rows.filter((r) => r.habitat === habitat),
    );
    await fits(page);
  }
  await page.selectOption("#soHabitat", "sparse");
  await page.click('[data-arm="evade"]');
  const mine = file.rows.filter(
    (r) => r.habitat === "sparse" && r.arm === "evade",
  );
  const plot = page.locator("#soCurve .lc-plot");
  await plot.focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowRight");
  const share = Math.round(survival(mine, file.steps)[30] * 100) + "%";
  const tip = await page.locator("#soCurve .lc-tip").innerText();
  assert(tip.includes("第 30 天") && tip.includes(share + " 避敵衝刺"), tip);
  await page.locator("#soDetail summary").click();
  const target = page.locator("#soDetail [data-seed]").first();
  const seed = Number(await target.getAttribute("data-seed"));
  const row = mine.find((r) => r.seed === seed);
  assert.equal(together(row), Math.min(...mine.map(together)));
  await target.click();
  await page.waitForSelector("#societyOutput table", { timeout: 60000 });
  const story = await page.locator(".so-loss").last().innerText();
  const loss = row.losses[0];
  assert(
    story.includes("第 " + (loss.tick / 200).toFixed(1) + " 天消失"),
    story,
  );
  assert(story.includes("#" + loss.last.id + "（家系"), story);
  await fits(page);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width, "saved results passed");
}
// Own seeds: the same numbers as the command line, and a clean stop.
async function own() {
  const { page, errors } = await open(1280);
  await page.click("#soRun summary");
  await page.fill('#soForm [name="seed"]', "501");
  await page.selectOption('#soForm [name="count"]', "5");
  await page.selectOption('#soForm [name="ticks"]', "1000");
  for (const arm of ["forage", "migrate", "flock", "defend", "all"])
    await page.uncheck(`#soForm [value="${arm}"]`);
  await page.click("#soStart");
  await page
    .locator("#soStatus")
    .filter({ hasText: "完成 15 場" })
    .waitFor({ timeout: 60000 });
  const expected = [501, 502, 503, 504, 505].flatMap((seed) =>
    ["none", "evade", "share"].map((arm) =>
      measure({ seed, habitat: "grass", arm, ticks: 1000 }),
    ),
  );
  await checkTable(page, expected);
  const lines = (await download(page, "#soCsv")).trim().split("\n").slice(1);
  assert.deepEqual(
    lines.map((l) => l.split(",").slice(0, 21).join()),
    expected.map((r) => {
      const s = (k) => {
        const { start, births, deaths: d, alive } = r.species[k];
        const lost = r.losses.find((l) => l.species === k);
        return [
          start,
          births,
          d.energy,
          d.hunted,
          d.age,
          alive,
          lost?.tick ?? "",
        ];
      };
      return [
        r.habitat,
        r.seed,
        r.arm,
        r.ticks,
        r.tick,
        r.outcome,
        together(r) ?? "",
        ...s("grazer"),
        ...s("hunter"),
      ].join();
    }),
  );
  await page.selectOption('#soForm [name="ticks"]', "4000");
  await page.selectOption('#soForm [name="count"]', "30");
  await page.click("#soStart");
  await page.waitForFunction(
    () => document.querySelector("#soForm progress").value > 0.2,
    null,
    { timeout: 60000 },
  );
  await page.click("#soStop");
  const text = await page.locator("#soStatus").innerText();
  const kept = Number(text.match(/保留 (\d+) 個完整/)?.[1]);
  assert(kept > 0 && kept < 30, text);
  for (const cell of await page
    .locator(".so-table td:nth-child(2)")
    .allInnerTexts())
    assert(cell.includes("/ " + kept), cell);
  assert(await page.isVisible("#soStart"));
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Own seeds passed, stopped with", kept);
}
async function offline() {
  const { page } = await open(1280, (p) =>
    p.route("**/society50*.json", (r) => r.abort()),
  );
  await page
    .locator("#soStatus")
    .filter({ hasText: "載入失敗，仍可用自己的種子重算" })
    .waitFor();
  await page.close();
  console.log("Missing results passed");
}
async function pair(width) {
  const { page, errors } = await open(width);
  await page.click('[data-view="pair"]');
  await page.click("#runSociety");
  await page.waitForSelector("#societyOutput summary", { timeout: 20000 });
  await page.click("#societyOutput summary");
  const [a, c] = JSON.parse(await download(page, "#saveSociety"));
  assert.equal(a.tick, 1000);
  assert.equal(c.tick, 1000);
  assert.equal(a.shared, 0);
  assert(c.shared > 0);
  assert.equal(a.days.length, 6);
  await fits(page);
  await page.click("#runSociety");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#societyForm", { state: "hidden" });
  assert.deepEqual(errors, []);
  console.log(width, a.population, c.population, c.shared);
  await page.close();
}
try {
  await Promise.all([saved(1440), saved(320), pair(375)]);
  await Promise.all([saved(375), pair(1440), offline()]);
  await own();
} finally {
  await b.close();
  await server?.close();
}
