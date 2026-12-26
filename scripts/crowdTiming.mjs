import { createServer } from "vite";
import { chromium } from "playwright";
import { cpus } from "node:os";
import { mkdirSync, writeFileSync } from "node:fs";

// Compares both ways of sending and both ways of drawing a crowded world. Takes about a minute.
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  configFile: false,
});
await server.listen();
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
});
const rows = [];
try {
  for (const webgl of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 1300, height: 860 },
    });
    await page.route("**/timing.html", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<canvas style="width:1200px;height:750px"></canvas>',
      }),
    );
    await page.addInitScript((webgl) => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, options) {
        if (kind !== "webgl2") return original.call(this, kind, options);
        const gl = webgl ? original.call(this, kind, options) : null;
        const info = gl?.getExtension("WEBGL_debug_renderer_info");
        window.card =
          info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL).toString();
        return gl;
      };
    }, webgl);
    await page.goto(server.resolvedUrls.local[0] + "timing.html");
    for (const n of [1000, 2000, 3500, 4900]) {
      const row = await page.evaluate(async (n) => {
        const { create, step, defaults } = await import("/src/engine.ts");
        const { frame } = await import("/src/session.ts");
        const { know, pack, unpack } = await import("/src/packed.ts");
        const { draw } = await import("/src/art.ts");
        const world = create({ ...defaults, crowd: true, count: n });
        const canvas = document.querySelector("canvas"),
          view = { x: 80, y: 50, z: 1 };
        const url = URL.createObjectURL(
          new Blob(["onmessage=e=>postMessage(e.data)"], {
            type: "text/javascript",
          }),
        );
        const worker = new Worker(url);
        // There and back, so half of it is what the page waits for.
        const echo = (message, transfer = []) =>
          new Promise((resolve) => {
            worker.onmessage = (e) => resolve(e.data);
            worker.postMessage(message, transfer);
          });
        const times = { update: [], whole: [], packed: [], draw: [], gap: [] };
        const time = async (key, i, work) => {
          const start = performance.now(),
            result = await work();
          if (i >= 0) times[key].push(performance.now() - start);
          return result;
        };
        let page = structuredClone(frame(world));
        const members = new Map(page.animals.map((a) => [a.id, a]));
        for (let i = -5; i < 30; i++) {
          const known = know(world);
          await time("update", i, () => step(world));
          await time("whole", i, () => echo(frame(world)));
          page = await time("packed", i, async () => {
            const p = pack(world, known);
            return unpack(
              await echo(p, [p.moved.buffer, p.food.buffer]),
              page,
              members,
              [],
            );
          });
        }
        let last = 0;
        for (let i = -60; i < 120; i++) {
          const now = await new Promise(requestAnimationFrame);
          if (i > 0) times.gap.push(now - last);
          last = now;
          await time("draw", i, () =>
            draw(canvas, page, view, 0, 0, "pick", null, i * 50, 2048),
          );
        }
        worker.terminate();
        URL.revokeObjectURL(url);
        const middle = (list) =>
          Number(
            list.sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(2),
          );
        const fps =
          (1000 * times.gap.length) / times.gap.reduce((a, b) => a + b);
        return {
          n: world.animals.length,
          card: window.card,
          update: middle(times.update),
          whole: middle(times.whole) / 2,
          packed: middle(times.packed) / 2,
          draw: middle(times.draw),
          fps: Number(fps.toFixed(1)),
        };
      }, n);
      rows.push({ webgl, ...row });
      console.log(JSON.stringify(rows.at(-1)));
    }
    await page.close();
  }
  mkdirSync(".local", { recursive: true });
  writeFileSync(
    ".local/crowd-timing.json",
    JSON.stringify(
      { cpu: cpus()[0].model, browser: browser.version(), rows },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
  await server.close();
}
