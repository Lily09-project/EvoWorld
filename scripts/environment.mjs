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
const browser = await chromium.launch({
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
  await q("#model").selectOption("seasonal");
  await q("#number").fill("2048");
  await q("#setup button").click();
  await q("#seasonBar").waitFor();
  await click("bridge");
  await q("#bridge").filter({ hasText: "關閉" }).waitFor();
  await click("dry");
  await q("#dry").filter({ hasText: "結束" }).waitFor();
  await click("burn");
  await click("envReport");
  assert((await download("ecoCSV")).toString().includes("野火"));
  await p.keyboard.press("Escape");
  await click("splitBridge");
  await q("#B").waitFor();
  await click("expedition");
  await click("runExperiment");
  await q("#tick").filter({ hasText: "20000" }).waitFor();
  for (const mode of ["food", "paths", "flow", "terrain"])
    await q("#fieldMode").selectOption(mode);
  await p.evaluate(() => scrollTo(0, 0));
  await capture("season-world");
  await click("envReport");
  await q("[data-kin]").first().waitFor();
  const counts = await q(".envPair strong").allTextContents();
  assert.equal(counts[0], "0 次");
  assert.equal(counts[1], "166 次");
  const csv = await download("ecoCSV"),
    png = await download("ecoPNG"),
    buffer = await download("ecoJSON");
  assert.equal(png.readUInt32BE(16), 1600);
  assert.equal(JSON.parse(buffer).engine, "1.2.0");
  await q("#ecoCursor").press("Home");
  assert.equal(await q("[data-kin]").count(), 0);
  await q("#ecoCursor").press("End");
  await q("#destination").selectOption("1");
  await q("#source").selectOption("1");
  await q("#ecoWindow").selectOption("30");
  assert.equal(await q(".envPair article").count(), 1);
  await q("#source").selectOption("-1");
  await q("#ecoWindow").selectOption("100");
  await q("#destination").selectOption("-1");
  await q("[data-kin]").first().click();
  await q(".kin-card").waitFor();
  await q("[data-key=energy]").click();
  await q("#statement").filter({ hasText: "核對相符" }).waitFor();
  await q("#statement svg").waitFor();
  await p.keyboard.press("Escape");
  await q("#ecoCursor").waitFor();
  for (const width of [1440, 1280, 1024, 900, 768, 540, 414, 375, 320]) {
    await p.setViewportSize({ width, height: width > 600 ? 1040 : 844 });
    assert(
      await q("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      "overflow " + width,
    );
    if ([1440, 375].includes(width)) await capture("season-" + width);
  }
  await p.keyboard.press("Escape");
  await q("#scrub").press("Home");
  await q("#tick").filter({ hasText: "第 0 步" }).waitFor();
  await q("#file").setInputFiles({
    name: "session.json",
    mimeType: "application/json",
    buffer,
  });
  await q("#tick").filter({ hasText: "20000" }).waitFor();
  await click("envReport");
  assert.equal((await download("ecoCSV")).equals(csv), true);
  assert.deepEqual(errors, []);
  console.log({ url, counts, bytes: csv.length, errors });
} finally {
  await browser.close();
  await server?.close();
}
