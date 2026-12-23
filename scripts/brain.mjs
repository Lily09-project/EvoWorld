import { chromium } from "playwright";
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
    ? await (await import("playwright")).firefox.launch()
    : await chromium.launch({
        channel:
          process.env.BROWSER_CHANNEL ||
          (process.platform === "win32" ? "chrome" : undefined),
      });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 1040 } });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  p.setDefaultTimeout(20000);
  await p.goto(url);
  const q = (s) => p.locator(s);
  const click = (s) => q("#" + s).click();
  const capture = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + "/" + name + ".png",
        animations: "disabled",
      });
  };
  const download = async (id) => {
    const pending = p.waitForEvent("download");
    await click(id);
    return readFile(await (await pending).path());
  };
  await q("#animal").waitFor();

  await click("pick-world");
  await p.keyboard.press("Escape");
  await click("neuroDemo");
  await click("bStart");
  await q("#bNode").waitFor();
  assert.match(await q("#modal").innerText(), /#121/);
  assert.match(await q(".bcompare").innerText(), /#6/);
  assert.equal(await q(".brain line").count(), 60);
  for (const width of [1440, 1280, 1024, 900, 768, 540, 414, 375, 320]) {
    await p.setViewportSize({ width, height: 960 });
    assert(
      await q("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "overflow " + width,
    );
    if ([1440, 768, 375].includes(width)) await capture("brain-" + width);
  }
  for (let i = 0; i < 16; i++) await q("#bNode").selectOption(String(i));
  const csv = await download("bCsv"),
    buffer = await download("bJson");
  assert.equal(csv.toString().split("\n").length, 69);
  await click("bNext");
  await q(".bstat").filter({ hasText: "沿用" }).waitFor();
  await click("bAuto");
  await q(".bstat").filter({ hasText: "606" }).waitFor();
  await click("bAuto");
  await p.keyboard.press("Escape");
  await q("#file").setInputFiles({
    name: "brain.json",
    mimeType: "application/json",
    buffer,
  });
  await q("#bCsv").waitFor();
  assert((await download("bCsv")).equals(csv));
  await click("bTree");
  await q(".kin-card").waitFor();
  await q('[data-key="id6"]').first().click();
  await q(".kin-card h3").filter({ hasText: "#6 " }).waitFor();
  await q('[data-key="probe"]').click();
  await q(".bcompare").filter({ hasText: "初始族群" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("brain passed", browser.version(), csv.length);
} finally {
  await browser.close();
  await server?.close();
}
