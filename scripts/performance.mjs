import { chromium } from "playwright";
import { preview } from "vite";
import { cpus } from "node:os";
import { create, step, defaults } from "../src/engine.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  args: process.env.SOFTWARE === "1" ? ["--disable-gpu"] : [],
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
try {
  console.log(cpus()[0].model, browser.version());
  for (const [width, height, count] of [
    [1440, 900, 500],
    [375, 844, 120],
  ]) {
    const w = create({ ...defaults, count }),
      durations = [];
    for (let i = 0; i < 700; i++) {
      const t = performance.now();
      step(w);
      if (i >= 100) durations.push(performance.now() - t);
    }
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width < 500,
      hasTouch: width < 500,
    });
    await page.goto(
      "http://127.0.0.1:" + server.httpServer.address().port + "/",
    );
    await page.waitForSelector("#animal");
    await page.click("#new");
    await page.fill("#number", "2048");
    await page.fill("#count", String(count));
    await page.click("#setup button");
    await page.waitForTimeout(5000);
    const fps = await page.evaluate(async () => {
      const frames = [],
        original = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        if (this.canvas.id === "A") frames.push(performance.now());
        return original.apply(this, args);
      };
      await new Promise((r) => setTimeout(r, 30000));
      const dt = frames
        .slice(1)
        .map((t, i) => t - frames[i])
        .sort((a, b) => a - b);
      return [1000 / dt[Math.floor(dt.length / 2)], frames.length / 30];
    });
    console.log({
      width,
      height,
      count,
      stepP95: durations.sort((a, b) => a - b)[569],
      fps,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
