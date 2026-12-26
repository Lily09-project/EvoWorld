import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { DAY } from "../src/engine.ts";
import { fresh, frame, replay } from "../src/session.ts";

// Large populations: the size choice, drawing with and without WebGL, saving, and staying responsive.
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ??
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
  // Machines without a graphics card still run the same drawing code in software.
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
async function open(webgl) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript((webgl) => {
    const original = HTMLCanvasElement.prototype.getContext;
    window.painters = [];
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      if (kind !== "webgl2") return original.call(this, kind, options);
      if (!webgl) return null;
      const gl = original.call(this, kind, {
        ...options,
        failIfMajorPerformanceCaveat: false,
        preserveDrawingBuffer: true,
      });
      if (gl) window.painters.push(gl);
      return gl;
    };
  }, webgl);
  // The detailed island replaces the rough one after a few seconds, at a different time on each page.
  await page.route(/sceneryWorker/, (r) =>
    r.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.goto(url);
  await page.waitForSelector("#animal");
  return page;
}
const number = async (page, selector) =>
  Number((await page.textContent(selector)).replace(/\D/g, ""));
const log = {
  ...fresh({
    ...fresh().config,
    crowd: true,
    count: 2500,
  }),
  tick: 2 * DAY,
};
const load = async (page, record) => {
  await page.setInputFiles("#file", {
    name: "crowd.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(record)),
  });
  await page.waitForFunction(
    (tick) => document.querySelector("#scrub").max === String(tick),
    record.tick,
  );
};
const map = (page) =>
  page.evaluate(() => {
    const c = document.querySelector("#A");
    return [
      ...c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
    ].filter((_, i) => i % 4 < 3);
  });
const apart = (a, b) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
try {
  const [page, plain] = await Promise.all([open(true), open(false)]);
  await Promise.all([load(page, log), load(plain, log)]);
  const world = frame(replay(log)[0]);
  for (const p of [page, plain])
    assert.equal(
      await number(p, "#stats strong"),
      world.animals.length,
      "same world as outside the browser",
    );
  assert.match(await page.textContent("#seed"), /大型族群/);
  assert.equal(await page.evaluate(() => window.painters.length), 1);
  const drawn = await map(page),
    expected = await map(plain);
  const difference = apart(drawn, expected);
  assert(difference < 3, "WebGL and plain drawing differ by " + difference);

  // Losing the graphics card in the middle must not empty the island.
  await page.evaluate(() =>
    window.painters[0].getExtension("WEBGL_lose_context").loseContext(),
  );
  await page.waitForTimeout(200);
  await page.click("#in");
  await page.click("#reset");
  const recovered = apart(await map(page), expected);
  assert(recovered < 0.5, "After losing WebGL: " + recovered);

  // The dialog offers the size, and only for the model that stays stable.
  await plain.click("#new");
  await plain.selectOption("#model", "seasonal");
  await plain.selectOption("#size", "crowd");
  assert.equal(await plain.inputValue("#model"), "classic");
  assert(await plain.locator("#model").isDisabled());
  assert(await plain.locator("#brain").isDisabled());
  assert(await plain.locator("#seasonOptions").isHidden());
  assert.equal(await plain.getAttribute("#count", "max"), "3000");
  await plain.selectOption("#size", "");
  assert(await plain.locator("#model").isEnabled());
  assert(await plain.locator("#brain").isEnabled());
  assert.equal(await plain.getAttribute("#count", "max"), "500");
  await plain.selectOption("#size", "crowd");
  await plain.fill("#number", "7");
  await plain.fill("#count", "3000");
  await plain.click("#setup .primary");
  await plain.waitForFunction(() =>
    /SEED 7 .*大型族群/.test(document.querySelector("#seed").textContent),
  );

  // Two large islands at full speed are more than one computer can simulate in time.
  await plain.click("#fork");
  await plain.waitForSelector("#B");
  await plain.click('[data-speed="16"]');
  await plain.waitForFunction(
    () => parseInt(document.querySelector("#tick").textContent.slice(2)) > 60,
  );
  const waited = [];
  for (let i = 0; i < 5; i++) {
    await plain.waitForTimeout(400);
    waited.push(
      await plain.evaluate(async () => {
        const play = document.querySelector("#play"),
          running = play.dataset.running,
          start = performance.now();
        play.click();
        while (play.dataset.running === running)
          await new Promise((r) => setTimeout(r, 5));
        return performance.now() - start;
      }),
    );
  }
  waited.sort((a, b) => a - b);
  assert(waited[2] < 700, "Pausing took " + waited.map(Math.round));

  // A saved crowd opens as the same world, and going back does not start from the seed again.
  if ((await plain.getAttribute("#play", "data-running")) === "true")
    await plain.click("#play");
  await plain.waitForFunction(
    () => document.querySelector("#play").dataset.running === "false",
  );
  const download = plain.waitForEvent("download");
  await plain.click("#save");
  const chunks = [];
  for await (const chunk of await (await download).createReadStream())
    chunks.push(chunk);
  const saved = JSON.parse(
    Buffer.concat(chunks).toString("utf8").replace("\ufeff", ""),
  );
  assert.equal(saved.config.crowd, true);
  assert.equal(saved.config.count, 3000);
  const counts = replay(saved).map((w) => w.animals.length);
  assert.deepEqual(
    [await number(plain, "#labelA"), await number(plain, "#labelB")],
    counts,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Large populations passed:",
    world.animals.length + " animals, drawing differs by",
    difference.toFixed(2) + ", pause after",
    waited.map(Math.round).join("/") + " ms",
  );
} finally {
  await browser.close();
  await server?.close();
}
