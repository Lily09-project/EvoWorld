import { createServer } from "vite";
import { chromium } from "playwright";
import { cpus } from "node:os";
import { writeFileSync } from "node:fs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  configFile: false,
});
await server.listen();
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
  args: ["--enable-precise-memory-info"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1300, height: 860 },
    deviceScaleFactor: 1,
  });
  await page.route("**/capacity.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<canvas style="width:1200px;height:750px"></canvas>',
    }),
  );
  await page.goto(server.resolvedUrls.local[0] + "capacity.html");
  const env = { cpu: cpus()[0].model, browser: browser.version() };
  console.log(env);
  const rows = [];
  for (const n of [120, 500, 1000, 2000, 5000]) {
    for (let round = 1; round <= 3; round++) {
      const result = await page.evaluate(async (n) => {
        const { create, step, defaults, LIMIT } =
          await import("/src/engine.ts");
        const { frame } = await import("/src/session.ts");
        const { neighbors } = await import("/src/society.ts");
        const { draw, unit } = await import("/src/art.ts");
        const world = create({
          ...defaults,
          ecology: true,
          seasonal: true,
          count: n,
        });
        const canvas = document.querySelector("canvas");
        const v = { x: 80, y: 50, z: 1.5 };
        const scale = unit(canvas, v);
        const fixed = structuredClone(frame(world));
        const visible = fixed.animals.filter(
          (a) =>
            Math.abs(a.x - v.x) <= 600 / scale + 3 &&
            Math.abs(a.y - v.y) <= 375 / scale + 3,
        );
        const url = URL.createObjectURL(
          new Blob(["onmessage=e=>postMessage(e.data.animals.length)"], {
            type: "text/javascript",
          }),
        );
        const worker = new Worker(url);
        let peak = 0,
          stalls = 0,
          queryHits = 0;
        const samples = {
          update: [],
          query: [],
          send: [],
          draw: [],
          batch: [],
          interval: [],
        };
        const bench = (key, i, fn) => {
          const t = performance.now();
          fn();
          if (i >= 0) samples[key].push(performance.now() - t);
        };
        let prev = performance.now();
        for (let i = -10; i < 50; i++) {
          await new Promise(requestAnimationFrame);
          const now = performance.now();
          if (i >= 0) {
            if (now - prev > 33.4) stalls++;
            samples.interval.push(now - prev);
          }
          prev = now;
          if (n < LIMIT) {
            bench("update", i, () => step(world));
            bench("query", i, () => {
              const lookup = neighbors(world);
              for (const a of world.animals) queryHits += lookup(a).length;
            });
          }
          const t = performance.now();
          await new Promise((resolve) => {
            worker.onmessage = resolve;
            worker.postMessage(frame(world));
          });
          if (i >= 0) samples.send.push(performance.now() - t);
          bench("draw", i, () =>
            draw(canvas, fixed, v, 0, 0, "pick", null, 0, defaults.seed),
          );
          peak = Math.max(peak, performance.memory.usedJSHeapSize);
        }
        // Separate, simplified batch to gauge the ceiling from reducing sprite detail.
        const ctx = canvas.getContext("2d");
        for (let i = -10; i < 50; i++) {
          await new Promise(requestAnimationFrame);
          bench("batch", i, () => {
            ctx.beginPath();
            for (const a of visible) {
              ctx.moveTo(a.x + 0.6, a.y);
              ctx.arc(a.x, a.y, 0.6, 0, Math.PI * 2);
            }
            ctx.fill();
          });
        }
        worker.terminate();
        URL.revokeObjectURL(url);
        function stats(arr) {
          arr.sort((a, b) => a - b);
          return arr.length
            ? [0.5, 0.95].map((p) =>
                Number(arr[Math.ceil(arr.length * p) - 1].toFixed(3)),
              )
            : null;
        }
        return {
          n,
          visible: visible.length,
          tick: world.tick,
          queryHits,
          stalls,
          peakMiB: Math.ceil(peak / 1048576),
          ...Object.fromEntries(
            Object.entries(samples).map(([k, v]) => [k, stats(v)]),
          ),
        };
      }, n);
      rows.push({ round, ...result });
      console.log(JSON.stringify(result));
    }
  }
  writeFileSync(".local/capacity.json", JSON.stringify({ env, rows }, null, 2));
} finally {
  await browser.close();
  await server.close();
}
