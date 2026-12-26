import { chromium, firefox } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser =
  process.env.BROWSER_CHANNEL === "firefox"
    ? await firefox.launch()
    : await chromium.launch({
        channel:
          process.env.BROWSER_CHANNEL ||
          (process.platform === "win32" ? "chrome" : undefined),
      });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  const q = (s) => page.locator("#" + s);
  const click = (s) => q(s).click();
  const download = async (id) => {
    const pending = page.waitForEvent("download");
    await click(id);
    return (await readFile(await (await pending).path(), "utf8")).replace(
      /^\uFEFF/,
      "",
    );
  };
  await page.goto(url);
  await q("animal").waitFor();
  await click("pick-world");
  await page.keyboard.press("Escape");
  await click("studio");
  await q("srun").waitFor();
  const slots = () => page.evaluate(() => JSON.stringify(localStorage));
  const before = await slots();
  await page.locator("#shelp summary").click();
  await click("srules");
  assert.match(await q("sproposal").innerText(), /12000/);
  assert.equal(await q("soutput").isVisible(), false);
  await click("sapply");
  await page.locator("#shelp summary").click();
  await q("smodel").selectOption("seasonal");
  await page.locator("#seditor>summary").click();
  await q("stbrush").selectOption("個體");
  await click("stpaint");
  assert.match(await q("stedited").innerText(), /121 隻/);
  await click("stundo");
  assert.match(await q("stedited").innerText(), /120 隻/);
  await click("stredo");
  await q("stbrush").selectOption("森林");
  await click("stpaint");
  assert.equal(JSON.parse(await download("sconfig")).edits.length, 2);
  await click("srun");
  await q("sstatus").filter({ hasText: "批次結束" }).waitFor();
  assert.match(await q("sstatus").innerText(), /成功 6，失敗 0/);
  await page.locator("[data-at]").first().click();
  await page
    .locator("#sreplay [role=status]")
    .filter({ hasText: "第 2000 步" })
    .waitFor();
  await q("sttick").fill("0");
  await click("stseek");
  await page
    .locator("#sreplay [role=status]")
    .filter({ hasText: "第 0 步" })
    .waitFor();
  await page.locator("[data-family]").first().click();
  assert.match(await q("stlineage").innerText(), /始祖/);
  await click("ststop");
  const pack = JSON.parse(await download("sbundle"));
  assert.equal(pack.csv.split("\n").length, 7);
  assert.match(pack.markdown, /有效 3\/3/);
  await click("seight");
  await click("srun");
  await page.waitForFunction(
    () => document.querySelector("#study progress").value >= 1,
  );
  await click("scancel");
  assert.match(await q("sstatus").innerText(), /已取消/);
  if (process.env.STUDY_REFERENCE) {
    await click("sresume");
    await q("sstatus")
      .filter({ hasText: "批次結束" })
      .waitFor({ timeout: 600000 });
    assert.match(await q("sstatus").innerText(), /成功 80，失敗 0/);
    const csv = (await download("scsv")).split("\n");
    const fields = csv.shift().split(",");
    const refs = (await readFile(process.env.STUDY_REFERENCE, "utf8"))
      .trim()
      .split(/\r?\n/)
      .map((x) => JSON.parse(x));
    assert.equal(csv.length, 80);
    let max = 0;
    for (const [i, row] of csv.entries())
      for (const [j, v] of row.split(",").entries()) {
        if (j === 2) assert.equal(v, "ok");
        else if (!(fields[j] in refs[i]) || fields[j] === "version") continue;
        else if (v === "") assert.equal(refs[i][fields[j]], null);
        else max = Math.max(max, Math.abs(refs[i][fields[j]] - Number(v)));
      }
    assert(max < 1e-9, "Max difference " + max);
    console.log("80 rows, max difference", max);
  }
  await click("sold");
  await click("srerun");
  for (const width of [1440, 1280, 1024, 900, 768, 540, 414, 375, 320]) {
    await page.setViewportSize({ width, height: 960 });
    assert(
      await page
        .locator("dialog")
        .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "overflow " + width,
    );
    if (process.env.CAPTURE && [1440, 768, 375].includes(width)) {
      await page.locator("dialog").evaluate((d) => (d.scrollTop = 0));
      for (const dark of [false, true]) {
        await page.evaluate(
          (d) => document.documentElement.classList.toggle("dark", d),
          dark,
        );
        await page.screenshot({
          path:
            process.env.CAPTURE +
            "/studio-" +
            width +
            (dark ? "-dark" : "") +
            ".png",
          animations: "disabled",
        });
      }
    }
  }
  await q("sfile").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await q("sstatus").filter({ hasText: "設定未變更" }).waitFor();
  page.once("dialog", (d) => d.accept());
  await q("sfile").setInputFiles({
    name: "good.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pack)),
  });
  await q("sstatus").filter({ hasText: "設定已載入" }).waitFor();
  await page.keyboard.press("Escape");
  await click("studio");
  await q("srun").waitFor();
  assert.equal(await slots(), before);
  assert.deepEqual(errors, []);
  console.log(
    "Batch, edits, export/import, isolation, replay and cancellation passed",
    browser.version(),
  );
} finally {
  await browser.close();
  await server?.close();
}
