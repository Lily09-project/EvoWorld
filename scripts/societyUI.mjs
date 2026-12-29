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
import { experiment } from "../src/society.ts";
import {
  census,
  families,
  firstDifference,
  follow,
} from "../src/societyTrace.ts";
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
const replayTimeout = 120000;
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
  // The seeds listed under a count are the seeds that were counted.
  const table = compare(file.rows.filter((r) => r.habitat === "sparse")).find(
    (t) => t.arm === "evade",
  );
  const listed = (group) =>
    page
      .click(`[data-group="${group}"]`)
      .then(() =>
        page
          .locator("#soSeeds [data-seed]")
          .evaluateAll((l) => l.map((b) => Number(b.dataset.seed))),
      );
  const seeds = (test) =>
    table.pairs
      .filter((p) => test(p.diff))
      .map((p) => p.seed)
      .sort((a, b) => a - b);
  const sorted = (l) => [...l].sort((a, b) => a - b);
  assert.deepEqual(
    sorted(await listed("same")),
    seeds((d) => d === 0),
  );
  const shorter = await listed("shorter");
  assert.deepEqual(
    sorted(shorter),
    seeds((d) => d < 0),
  );
  const target = page.locator("#soSeeds [data-seed]").first();
  const seed = shorter[0];
  const row = mine.find((r) => r.seed === seed);
  assert.equal(
    table.pairs.find((p) => p.seed === seed).diff,
    Math.min(...table.pairs.map((p) => p.diff)),
  );
  await target.click();
  await page.waitForSelector("#societyOutput table", { timeout: replayTimeout });
  const story = await page.locator(".so-loss").last().innerText();
  const loss = row.losses[0];
  assert(
    story.includes("第 " + (loss.tick / 200).toFixed(1) + " 天消失"),
    story,
  );
  assert(story.includes("#" + loss.last.id + "（家系"), story);
  await fits(page);
  await trace(page, seed, loss.last.id);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width, "saved results passed");
}
// Every width checks the same run, and computing it here blocks the other pages.
const known = new Map();
function once(key, compute) {
  if (!known.has(key)) known.set(key, compute());
  return known.get(key);
}
// From the difference to a family, one animal and its events.
async function trace(page, seed, last) {
  const options = { seed, habitat: "sparse", ticks: file.steps };
  const evade = { ...options, enabled: ["evade"] };
  const [before, after] = once("runs" + seed, () =>
    [{ ...options, enabled: [] }, evade].map((o) => {
      const model = experiment(o);
      while (model.w.tick < o.ticks && model.advance()) {}
      return census(model);
    }),
  );
  const words = async (selector) =>
    (await page.locator(selector).innerText()).replace(/\s+/g, " ");
  const first = firstDifference(before, after);
  assert((await words("#soTrace")).includes(`第 ${first.tick} 步`));
  const minus = (n, digits) =>
    (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(digits);
  for (const species of ["hunter", "grazer"])
    for (const [measure, digits] of [
      ["births", 0],
      ["lived", 1],
      ["alive", 0],
    ]) {
      await page.selectOption("#soSpecies", species);
      await page.selectOption("#soMeasure", measure);
      const t = families(before, after, species, measure);
      const lines = await page
        .locator(".so-families tbody tr")
        .evaluateAll((l) => l.map((r) => r.innerText.trim().split(/\s+/)));
      const top = t.rows.filter((r) => r.diff).slice(0, 8);
      const cells = (r) => [
        r.before.toFixed(digits),
        r.after.toFixed(digits),
        minus(r.diff, digits),
      ];
      top.forEach((r, i) =>
        assert.deepEqual(lines[i], ["#" + r.id, ...cells(r)]),
      );
      assert.deepEqual(lines.at(-1), ["全部", ...cells(t)]);
    }
  await page.selectOption("#soSpecies", "hunter");
  await page.selectOption("#soMeasure", "births");
  const family = families(before, after, "hunter", "births").rows[0].id;
  assert.equal(await page.inputValue("#soOther"), String(family));
  const ids = (list) =>
    list.people.filter((p) => p.family === family).map((p) => p.id);
  const drawn = (side) =>
    page
      .locator(`.so-row[data-side="${side}"]`)
      .evaluateAll((l) => l.map((b) => Number(b.dataset.person)));
  assert.deepEqual(await drawn(0), ids(before));
  assert.deepEqual(await drawn(1), ids(after));
  const alive = async (id) => {
    await page.locator("#soEnergy polyline").waitFor({ timeout: replayTimeout });
    assert((await words("#soLife h3")).startsWith(`#${id} ·`));
    const life = once(seed + "#" + id, () => follow(evade, id));
    const major = life.moments.filter((m) =>
      ["born", "child", "kill", "died"].includes(m.kind),
    );
    assert.equal(await page.locator(".so-moments li").count(), major.length);
    assert((await words("#soStory")).includes("核對相符"));
    await fits(page);
    return life;
  };
  // The last hunter, then its prey through the event list.
  await page.locator(`[data-last="${last}"]`).click();
  const life = await alive(last);
  const extra = page.locator(".so-all input");
  if (await extra.count()) {
    await extra.check();
    assert.equal(
      await page.locator(".so-moments li").count(),
      life.moments.length,
    );
    await extra.uncheck();
  }
  const prey = life.moments.find((m) => m.kind === "kill")?.others[0];
  if (prey) {
    await page.locator(`.so-moments [data-person="${prey}"]`).first().click();
    await page.waitForFunction(
      (id) =>
        document
          .querySelector("#soLife h3")
          .textContent.startsWith(`#${id} ·`) &&
        document.querySelector("#soEnergy polyline"),
      prey,
      { timeout: replayTimeout },
    );
    assert(
      (await words("#soLife")).includes(
        `遭 #${after.people[prey - 1].by} 捕食`,
      ),
    );
    assert.equal(await page.inputValue("#soSpecies"), "grazer");
  }
  const lines = (await download(page, "#soPeople")).trim().split("\n");
  assert.equal(lines.length, 1 + before.people.length + after.people.length);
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
  // Each saved-results case runs the same pair of long simulations in workers.
  // Running them together competes for CPU with the reference replay below.
  for (const width of [1440, 320, 375]) await saved(width);
  for (const width of [375, 1440]) await pair(width);
  await offline();
  await own();
} finally {
  await b.close();
  await server?.close();
}
