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
    const blankHz = await page.evaluate(async () => {
      let n = 0;
      const start = performance.now();
      return new Promise((resolve) =>
        requestAnimationFrame(function sample() {
          const dt = performance.now() - start;
          n++;
          if (dt >= 2000) resolve((n * 1000) / dt);
          else requestAnimationFrame(sample);
        }),
      );
    });
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.costs = [];
      window.requestAnimationFrame = (fn) =>
        raf((t) => {
          const start = performance.now();
          fn(t);
          if (window.drew) {
            window.costs.push(performance.now() - start);
            window.drew = false;
          }
        });
    });
    await page.goto(
      "http://127.0.0.1:" + server.httpServer.address().port + "/",
    );
    await page.waitForSelector("#animal");
    await page.click("#new");
    await page.fill("#number", "2048");
    await page.fill("#count", String(count));
    await page.click("#setup button");
    await page.waitForFunction(
      (n) => Number(document.querySelector("#stats strong")?.textContent) === n,
      count,
    );
    await page.waitForTimeout(5000);
    const fps = await page.evaluate(async () => {
      const frames = [],
        original = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (...args) {
        if (
          this.canvas.id === "A" &&
          args[0] === 0 &&
          args[1] === 0 &&
          args[2] === this.canvas.clientWidth
        ) {
          frames.push(performance.now());
          window.drew = true;
        }
        return original.apply(this, args);
      };
      await new Promise((r) => setTimeout(r, 30000));
      const dt = frames
        .slice(1)
        .map((t, i) => t - frames[i])
        .sort((a, b) => a - b);
      const costs = window.costs.sort((a, b) => a - b);
      if (!costs.length || !dt.length) throw Error("No canvas frames");
      return {
        median: 1000 / dt[Math.floor(dt.length / 2)],
        mean: frames.length / 30,
        drawMedianMs: costs[Math.floor(costs.length / 2)],
        drawP95Ms: costs[Math.floor(costs.length * 0.95)],
      };
    });
    const stepP95 = durations.sort((a, b) => a - b)[569];
    console.log({
      blankHz,
      width,
      height,
      count,
      stepP95,
      fps,
    });
    if (fps.median < (count === 500 ? 50 : 30))
      console.warn(
        "::warning::Frame rate below target. Compare blankHz and drawP95Ms.",
      );
    if (stepP95 >= 20) throw Error("Simulation step P95 exceeds 20 ms");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
