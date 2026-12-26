import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { jobs, run } from "../src/study.ts";
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ??
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  const open = async (target = page) => {
    await target.goto(url);
    await target.waitForSelector("#animal");
    if (await target.isVisible("#pick-world"))
      await target.click("#pick-world");
    await target.keyboard.press("Escape");
    await target.click("#studio");
    await target.waitForSelector("#srun");
  };
  const download = async () => {
    const d = page.waitForEvent("download");
    await page.click("#sbundle");
    return JSON.parse(
      (await readFile(await (await d).path(), "utf8")).replace(/^\uFEFF/, ""),
    );
  };
  await open();
  await page.click("#shelp summary");
  await page.fill(
    "#squestion",
    "正常和一半雨量，分別用 4% 和 8% 突變率，比較 30 組種子的期末隻數",
  );
  await page.click("#srules");
  assert.match(await page.innerText("#sproposal"), /請確認步數/);
  assert.equal(await page.isVisible("#soutput"), false);
  await page.click("#sapply");
  await page.fill("#ssteps", "10000");
  await page.check("#spersist");
  for (const n of [1, 60, 119]) {
    await page.evaluate((n) => {
      const observer = new MutationObserver(() => {
        if (document.querySelector("#study progress").value === n) {
          observer.disconnect();
          const start = performance.now();
          document.querySelector("#scancel").click();
          window.elapsed = performance.now() - start;
        }
      });
      observer.observe(document.querySelector("#sstatus"), { childList: true });
    }, n);
    await page.click(n === 1 ? "#srun" : "#sresume");
    await page
      .locator("#sstatus")
      .filter({ hasText: "已取消" })
      .waitFor({ timeout: 600000 });
    const elapsed = await page.evaluate(() => window.elapsed);
    assert(elapsed < 1000);
    await open();
    await page.waitForFunction(
      (n) =>
        document
          .querySelector("#srecords")
          ?.textContent.includes("· " + n + "/120"),
      n,
    );
    await page.click("#sload");
    assert.equal(await page.locator("#sraw tbody tr").count(), n);
    console.log("Resumed", n, "cancel ms", elapsed);
  }
  await page.click("#sresume");
  await page.locator("#sstatus").filter({ hasText: "成功 120" }).waitFor();
  const pack = await download();
  const [head, ...lines] = pack.csv.split("\n");
  const fields = head.split(",");
  const refs = process.env.STUDY_120
    ? (await readFile(process.env.STUDY_120, "utf8"))
        .trim()
        .split(/\r?\n/)
        .map((x) => JSON.parse(x))
    : jobs(pack.plan).map(({ seed, rain, mutation }) =>
        run(pack.plan, seed, rain, mutation),
      );
  assert.equal(lines.length, 120);
  for (const [i, line] of lines.entries()) {
    const values = line.split(",");
    for (const [k, v] of Object.entries(refs[i])) {
      const actual = values[fields.indexOf(k)];
      if (typeof v === "number")
        assert(Math.abs(Number(actual) - v) < 1e-9 && actual !== "", k);
      else assert.equal(actual, v ?? "");
    }
  }
  assert.match(pack.markdown, /交互作用/);
  await page.locator("#sreport [data-at]").first().click();
  await page
    .locator("#sreplay [role=status]")
    .filter({ hasText: "第 10000 步" })
    .waitFor();
  await page.click("#ststop");
  const second = await page.context().newPage();
  await open(second);
  await second.waitForFunction(() =>
    document.querySelector("#srecords")?.textContent.includes("120/120"),
  );
  await second.click("#sload");
  assert.equal(await second.locator("#sraw tbody tr").count(), 120);
  await second.close();
  await page.click("#sdual");
  await page.click("#srun");
  await page.locator("#sstatus").filter({ hasText: "成功 12，" }).waitFor();
  await page.waitForFunction(
    () => document.querySelector("#srecords")?.options.length === 2,
  );
  page.once("dialog", (d) => d.accept());
  await page.click("#sforget");
  await page.waitForFunction(
    () => document.querySelector("#srecords").options.length === 1,
  );
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.click("#sreset");
  await page.click("#srun");
  await page.locator("#sstatus").filter({ hasText: "成功 6，" }).waitFor();
  assert.match(await page.innerText("#sstorage"), /空間/);
  assert.equal((await download()).csv.split("\n").length, 7);
  assert.deepEqual(errors, []);
  console.log(
    "120 rows match, isolated tabs, deletion and export on quota failure passed",
    browser.version(),
  );
} finally {
  await browser.close();
  await server?.close();
}
