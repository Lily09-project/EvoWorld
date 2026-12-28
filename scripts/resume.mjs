import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { fresh } from "../src/session.ts";

const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ??
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ??
    (process.platform === "win32" ? "chrome" : undefined),
});
const errors = [];
const tick = async (page) =>
  Number((await page.innerText("#tick")).match(/\d+/)[0]);
const records = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("evoworld", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result.transaction("worlds").objectStore("worlds");
          const keys = store.getAllKeys(),
            values = store.getAll();
          values.onsuccess = () => {
            open.result.close();
            resolve(
              keys.result.map((key, i) => ({
                key,
                tick: (values.result[i].log ?? values.result[i]).tick,
              })),
            );
          };
        };
      }),
  );
const open = async (context) => {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector("#animal");
  return page;
};
const advance = async (page, target) => {
  await page.click('[data-speed="16"]');
  await page.waitForFunction(
    (n) =>
      Number(document.querySelector("#tick").textContent.match(/\d+/)[0]) > n,
    target,
    { timeout: 90000 },
  );
};
const saved = async (page, check) => {
  for (let i = 0; i < 40; i++) {
    const list = await records(page);
    if (check(list)) return list;
    await page.waitForTimeout(250);
  }
  assert.fail("No matching autosave: " + JSON.stringify(await records(page)));
};
async function reloadAndResume() {
  const context = await browser.newContext();
  let page = await open(context);
  assert.equal(await page.isVisible("#resume-here"), false);
  assert.equal(await page.isVisible("#start-here"), true);
  await page.click("#pick-world");
  await page.keyboard.press("Escape");
  await advance(page, 2000);
  const [old] = await saved(page, (l) => l.some((r) => r.tick > 2000));
  await page.reload();
  await page.waitForSelector("#resume-here:not([hidden])");
  assert.match(await page.innerText("#resume-text"), /種子 \d+ · 第 [\d.]+ 天/);
  // The new world is edited and saved too, without a choice being made.
  await page.click("#rain");
  const both = await saved(page, (l) => l.length === 2);
  const kept = both.find((r) => r.key === old.key);
  assert(kept.tick >= old.tick, "The earlier record was overwritten");
  await page.click("#resume-yes");
  await page.waitForFunction(
    (n) => document.querySelector("#tick").textContent.includes(" " + n + " "),
    kept.tick,
    { timeout: 60000 },
  );
  assert.equal(await page.isVisible("#resume-here"), false);
  await page.click("#step");
  // The continuation replaces the record it came from. The other world stays.
  const after = await saved(
    page,
    (l) => !l.some((r) => r.key === old.key) && l.length === 2,
  );
  assert(after.some((r) => r.tick >= kept.tick));
  await page.reload();
  await page.waitForSelector("#resume-here:not([hidden])");
  await page.click("#resume-no");
  assert.equal(await page.isVisible("#resume-here"), false);
  await page.click("#history");
  await page.waitForSelector("dialog [data-restore], dialog [data-slot]");
  assert.equal(await page.locator("dialog [data-auto]").count(), 2);
  console.log("Reload, resume and decline passed", kept.tick);
  await context.close();
}
async function earlyClick() {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  // Hold back the first world, as a slow phone would.
  await page.addInitScript(() => {
    const Native = Worker;
    const ready = new Promise((resolve) => {
      window.releaseInitialWorld = resolve;
    });
    window.Worker = class extends Native {
      set onmessage(handler) {
        super.onmessage = (event) => void ready.then(() => handler(event));
      }
    };
  });
  await page.goto(url);
  await page.waitForSelector("main[inert]");
  const bounds = await page.locator("#fork").boundingBox();
  assert(bounds);
  await page.mouse.click(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  assert.equal(await page.isVisible("#B"), false);
  await page.evaluate(() => window.releaseInitialWorld());
  await page.waitForSelector("main:not([inert])");
  await page.click("#fork");
  await page.waitForSelector("canvas#B:not([hidden])");
  console.log("Clicks before the world is ready are ignored");
  await context.close();
}
async function twoTabs() {
  const context = await browser.newContext();
  const first = await open(context);
  const second = await open(context);
  await advance(first, 1500);
  await first.click('[data-speed="1"]');
  await advance(second, 1500);
  const list = await saved(first, (l) => l.length === 2);
  assert(list.every((r) => r.tick >= 1000));
  // Both read slot 1 as empty. The later write must not replace the earlier one.
  for (const page of [first, second]) {
    await page.click("#history");
    await page.waitForSelector('dialog [data-slot="slot1"]');
  }
  await first.click('dialog [data-slot="slot1"]');
  await first.getByText("已儲存至此裝置", { exact: true }).waitFor();
  const before = (await records(first)).find((r) => r.key === "slot1");
  await second.click('dialog [data-slot="slot1"]');
  await second.getByText(/剛被其他分頁更新/).waitFor();
  assert.deepEqual(
    (await records(first)).find((r) => r.key === "slot1"),
    before,
  );
  console.log("Two tabs keep separate records");
  await context.close();
}
async function legacy() {
  const context = await browser.newContext();
  const page = await context.newPage();
  const fixture = new URL("resume-fixture", url).href;
  await page.route(fixture, (r) =>
    r.fulfill({ contentType: "text/html", body: "" }),
  );
  await page.goto(fixture);
  // Seed the old and damaged records before the app can write an autosave.
  await page.evaluate(
    (legacyLog) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("evoworld", 1);
        open.onerror = () => reject(open.error);
        open.onupgradeneeded = () => open.result.createObjectStore("worlds");
        open.onsuccess = () => {
          const tx = open.result.transaction("worlds", "readwrite");
          const store = tx.objectStore("worlds");
          store.put(legacyLog, "auto");
          store.put(
            {
              log: { ...legacyLog, tick: 8000, commands: [null] },
              savedAt: Date.now(),
            },
            "auto/damaged",
          );
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    { ...fresh(), tick: 1200 },
  );
  const other = await open(context);
  await page.close();
  await other.waitForSelector("#resume-here:not([hidden])");
  assert.match(await other.locator("#resume-text").innerText(), /第 6\.0 天/);
  await other.click("#resume-yes");
  await other.waitForFunction(
    () =>
      Number(document.querySelector("#tick").textContent.match(/\d+/)[0]) >=
      1000,
  );
  assert((await records(other)).some(({ key }) => key === "auto/damaged"));
  console.log("A damaged recent save is skipped and the legacy save resumes");
  await context.close();
}
async function quotaFailure() {
  const context = await browser.newContext();
  try {
    const page = await open(context);
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("Storage quota reached", "QuotaExceededError");
      };
    });
    await page.click("#history");
    await page.click('dialog [data-slot="slot1"]');
    await page.getByText("無法儲存，請下載 JSON。", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await advance(page, 1000);
    await page.getByText("無法自動存檔，請下載 JSON 保留進度。", { exact: true }).waitFor();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#save").click(),
    ]);
    assert.match(file.suggestedFilename(), /\.json$/);
    assert.deepEqual(await records(page), []);
    console.log("Full storage keeps the world open and JSON export available");
  } finally {
    await context.close();
  }
}
try {
  const results = await Promise.allSettled([
    reloadAndResume(),
    twoTabs(),
    legacy(),
    earlyClick(),
    quotaFailure(),
  ]);
  for (const r of results) if (r.status === "rejected") throw r.reason;
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
