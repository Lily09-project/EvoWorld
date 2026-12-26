import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({
  build: { outDir: process.env.EVO_DIST || "dist" },
  preview: { host: "127.0.0.1", port: 0 },
});
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const fps = (duration) =>
    p.evaluate(async (duration) => {
      const timing = [],
        draw = [],
        taps = [],
        latency = [],
        ticks = [];
      const originalSend = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (msg, ...args) {
        if (msg.kind === "step" || msg.type === "step")
          taps.push(performance.now());
        return originalSend.call(this, msg, ...args);
      };
      const observer = new MutationObserver(() => {
        const n = document
          .querySelector("#modal small")
          ?.textContent.match(/(\d+) 步/);
        if (n && taps.length) {
          ticks.push(+n[1]);
          const start = taps.shift();
          requestAnimationFrame(() => latency.push(performance.now() - start));
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      let active = true;
      function track(t) {
        timing.push(t);
        if (active) requestAnimationFrame(track);
      }
      requestAnimationFrame(track);
      const original = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function (
        x,
        y,
        w,
        ...args
      ) {
        if (
          this.canvas.id === "A" &&
          x === 0 &&
          y === 0 &&
          w === this.canvas.clientWidth
        )
          draw.push(performance.now());
        return original.call(this, x, y, w, ...args);
      };
      await new Promise((r) => setTimeout(r, duration));
      active = false;
      CanvasRenderingContext2D.prototype.fillRect = original;
      function stats(t) {
        const dt = t
          .slice(1)
          .map((x, i) => x - t[i])
          .sort((a, b) => a - b);
        return {
          frames: t.length,
          hz: 1000 / dt[Math.floor(dt.length / 2)],
          p95: dt[Math.floor(dt.length * 0.95)],
          slowerThan25: dt.filter((x) => x > 25).length,
        };
      }
      observer.disconnect();
      Worker.prototype.postMessage = originalSend;
      const transitions = ticks.slice(1).map((n, i) => n - ticks[i]);
      return {
        inputP95: latency.sort((a, b) => a - b)[
          Math.ceil(0.95 * latency.length) - 1
        ],
        count: ticks.length,
        missed: transitions.filter((n) => n > 1).length,
        duplicate: transitions.filter((n) => n === 0).length,
        timing: stats(timing),
        canvas: stats(draw),
        tick: document.querySelector("#tick")?.textContent,
      };
    }, duration);
  console.log("blank", JSON.stringify(await fps(3000)));
  for (const mode of ["classic", "seasonal", "brain"]) {
    await p.goto("http://127.0.0.1:" + server.httpServer.address().port + "/");
    await p.waitForSelector("#animal");
    if (mode === "brain") {
      await p.click("#pick-world");
      await p.keyboard.press("Escape");
      await p.click("#neuroDemo");
      await p.click("#bStart");
      await p.click("#bAuto");
    } else {
      await p.click("#new");
      await p.fill("#number", "2048");
      await p.fill("#count", mode === "classic" ? "500" : "120");
      await p.selectOption("#model", mode);
      await p.click("#setup button");
    }
    await p.waitForTimeout(10000);
    for (let i = 0; i < 3; i++)
      console.log(mode, i, JSON.stringify(await fps(60000)));
  }
} finally {
  await b.close();
  await server.close();
}
