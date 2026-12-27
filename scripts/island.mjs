// The start page shows public/island.webp until the detailed island is ready.
// Without options this checks that the file still matches src/scenery.ts.
// Run it with --write after changing how the island looks.
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const file = "public/island.webp";
const SCALE = 4;
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
});
try {
  const page = await browser.newPage();
  await page.route("http://island.test/**", async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name) return route.fulfill({ contentType: "text/html", body: "" });
    if (name === "island.webp")
      return route.fulfill({
        contentType: "image/webp",
        body: await readFile(file),
      });
    return route.fulfill({
      contentType: "text/javascript",
      body: stripTypeScriptTypes(await readFile("src/" + name, "utf8")),
    });
  });
  await page.goto("http://island.test/");
  if (process.argv.includes("--write")) {
    const url = await page.evaluate(async (scale) => {
      const { paintScenery } = await import("http://island.test/scenery.ts");
      const canvas = document.createElement("canvas");
      paintScenery(canvas, scale);
      return canvas.toDataURL("image/webp", 0.7);
    }, SCALE);
    assert(url.startsWith("data:image/webp"));
    await writeFile(file, Buffer.from(url.split(",")[1], "base64"));
  }
  const { size, difference } = await page.evaluate(async (scale) => {
    const { paintScenery } = await import("http://island.test/scenery.ts");
    const fresh = document.createElement("canvas");
    paintScenery(fresh, scale);
    const image = new Image();
    image.src = "/island.webp";
    await image.decode();
    const saved = document.createElement("canvas");
    saved.width = fresh.width;
    saved.height = fresh.height;
    saved.getContext("2d").drawImage(image, 0, 0);
    const [a, b] = [fresh, saved].map(
      (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
    );
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return {
      size: [image.naturalWidth, image.naturalHeight],
      difference: sum / a.length,
    };
  }, SCALE);
  const bytes = (await readFile(file)).length;
  console.log("island", size.join("×"), bytes, "bytes, off by", difference);
  assert.deepEqual(size, [640, 400]);
  assert(difference < 6, "island.webp no longer matches src/scenery.ts");
  assert(bytes < 50000);
} finally {
  await browser.close();
}
