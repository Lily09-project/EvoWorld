import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { create, step, defaults } from "../src/engine.ts";
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(8000);
  const cdp = await page.context().newCDPSession(page);
  const sample = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
    return { usedSize, nodes, jsEventListeners };
  };
  await page.goto(
    process.argv[2] || "http://127.0.0.1:" + server.httpServer.address().port,
  );
  const click = (id) => page.locator("#" + id).click();
  await page.waitForSelector("#animal");
  await click("pick-world");
  await page.keyboard.press("Escape");
  await click("neuroDemo");
  await click("bStart");
  await page.waitForSelector("#bNode");
  await click("bAuto");
  await page.locator(".bstat").filter({ hasText: "606" }).waitFor();
  await click("bAuto");
  const close = async () => {
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("#bNode"));
  };
  await close();
  const latency = [],
    memory = [];
  for (let i = -10; i < 50; i++) {
    const result = await page.evaluate(async () => {
      const start = performance.now();
      document.getElementById("decision").click();
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error("probe timeout")), 4000);
        const observer = new MutationObserver(() => {
          if (document.querySelector("#bNode")) {
            clearTimeout(timeout);
            observer.disconnect();
            resolve();
          }
        });
        observer.observe(document.querySelector("#modal"), {
          childList: true,
          subtree: true,
        });
      });
      return {
        ms: performance.now() - start,
        head: document.querySelector("#modal").textContent.slice(0, 80),
      };
    });
    if (i === -10) globalThis.initial = result.head;
    assert.equal(result.head, globalThis.initial);
    if (i >= 0) latency.push(result.ms);
    await close();
    if ((i + 1) % 10 === 0) memory.push(await sample());
  }
  const steps = [];
  for (const count of [120, 500]) {
    const w = create({ ...defaults, count, seed: 2048, brain: true });
    const d = [];
    for (let i = 0; i < 1200; i++) {
      const t = performance.now();
      step(w);
      if (i >= 200) d.push(performance.now() - t);
    }
    steps.push({ count, p95: d.sort((a, b) => a - b)[949] });
  }
  const openP95 = latency.sort((a, b) => a - b)[47];
  const growth = memory.at(-1).usedSize / memory[0].usedSize - 1;
  console.log(
    JSON.stringify({
      browser: browser.version(),
      openP95,
      growth,
      memory,
      steps,
      errors,
    }),
  );
  assert.deepEqual(errors, []);
  assert(openP95 <= 200 && growth <= 0.1 && steps.every((s) => s.p95 <= 5));
  assert(memory.at(-1).jsEventListeners <= memory[0].jsEventListeners + 2);
} finally {
  await browser.close();
  await server?.close();
}
