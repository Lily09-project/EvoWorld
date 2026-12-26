import { chromium, firefox } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const server = process.argv[2]
  ? null
  : await preview({
      build: { outDir: process.env.EVO_DIST || "dist" },
      preview: { host: "127.0.0.1", port: 0 },
    });
const b =
  process.env.BROWSER_CHANNEL === "firefox"
    ? await firefox.launch()
    : await chromium.launch({
        channel:
          process.env.BROWSER_CHANNEL ||
          (process.platform === "win32" ? "chrome" : undefined),
      });
try {
  for (const width of [1440, 375]) {
    const page = await b.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => console.log(e.text()));
    await page.goto(
      process.argv[2] ||
        "http://127.0.0.1:" + server.httpServer.address().port + "/",
    );
    await page.waitForSelector("#animal");
    await page.click("#society");
    await page.click("#runSociety");
    await page
      .waitForSelector("#societyOutput summary", { timeout: 3000 })
      .catch(async (err) => {
        console.log(errors, await page.locator("#modal").innerText());
        throw err;
      });
    await page.click("#societyOutput summary");
    const pending = page.waitForEvent("download");
    await page.click("#saveSociety");
    const [a, c] = JSON.parse(
      (await readFile(await (await pending).path(), "utf8")).replace(
        /^\uFEFF/,
        "",
      ),
    );
    assert.equal(a.tick, 1000);
    assert.equal(c.tick, 1000);
    assert.equal(a.shared, 0);
    assert(c.shared > 0);
    assert.equal(
      await page
        .locator("dialog[open]")
        .evaluate((d) => d.scrollWidth > d.clientWidth + 1),
      false,
    );
    await page.click("#runSociety");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#societyForm", { state: "hidden" });
    assert.deepEqual(errors, []);
    console.log(width, a.population, c.population, c.shared);
    await page.close();
  }
} finally {
  await b.close();
  await server?.close();
}
