import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = process.argv[2]
  ? null
  : await preview({
      build: { outDir: process.env.EVO_DIST || "dist" },
      preview: { host: "127.0.0.1", port: 0 },
    });
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
});
try {
  for (let round = 1; round <= 3; round++) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(8000);
    const cdp = await page.context().newCDPSession(page);
    await page.goto(
      process.argv[2] || "http://127.0.0.1:" + server.httpServer.address().port,
    );
    const click = (id) => page.locator("#" + id).click();
    await page.waitForSelector("#animal");
    const worker = (await cdp.send("Target.getTargets")).targetInfos.find(
      (x) => x.type === "worker" && x.url === page.workers()[0].url(),
    );
    const { sessionId } = await cdp.send("Target.attachToTarget", {
      targetId: worker.targetId,
      flatten: false,
    });
    let next = 0;
    async function call(method) {
      const id = ++next;
      const reply = new Promise((resolve) => {
        function receive(e) {
          const m = JSON.parse(e.message);
          if (m.id === id) {
            cdp.off("Target.receivedMessageFromTarget", receive);
            resolve(m.result);
          }
        }
        cdp.on("Target.receivedMessageFromTarget", receive);
      });
      await cdp.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ method, id }),
      });
      return reply;
    }
    async function memory() {
      await cdp.send("HeapProfiler.collectGarbage");
      await call("HeapProfiler.collectGarbage");
      const size = (r) =>
        Math.round((r.usedSize + r.backingStorageSize) / 1024);
      return [
        size(await cdp.send("Runtime.getHeapUsage")),
        size(await call("Runtime.getHeapUsage")),
      ];
    }

    const sample = async () => {
      const [usedSize, workerKiB] = await memory();
      const { nodes, jsEventListeners } = await cdp.send(
        "Memory.getDOMCounters",
      );
      return { usedSize, workerKiB, nodes, jsEventListeners };
    };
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
      samples = [];
    for (let i = -10; i < 50; i++) {
      const result = await page.evaluate(async () => {
        const start = performance.now();
        document.getElementById("decision").click();
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(Error("probe timeout")),
            4000,
          );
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
      if ((i + 1) % 10 === 0) samples.push(await sample());
    }

    await click("decision");
    await click("bTree");
    await page.waitForSelector(".kin-card");
    const switches = await page.evaluate(async () => {
      const durations = [];
      for (let i = -10; i < 50; i++) {
        const id = i % 2 === 0 ? 6 : 121;
        const selector = "[data-key=id" + id + "]";
        const button = document.querySelector(selector);
        if (!button) throw Error("missing " + selector);
        const start = performance.now();
        button.click();
        await new Promise((res, rej) => {
          const loop = () => {
            if (
              document
                .querySelector(".kin-card h3")
                ?.textContent.startsWith("#" + id + " ")
            )
              return res();
            if (performance.now() - start > 5000)
              return rej(Error("switch timeout"));
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
        });
        if (i >= 0) durations.push(performance.now() - start);
      }
      return durations;
    });
    const openP95 = latency.sort((a, b) => a - b)[47];
    const switchP95 = switches.sort((a, b) => a - b)[47];
    const growth = samples.at(-1).usedSize / samples[0].usedSize - 1;
    console.log(
      JSON.stringify({ openP95, switchP95, growth, samples, errors }),
    );
    assert.deepEqual(errors, []);
    assert(openP95 <= 200 && switchP95 <= 200 && growth <= 0.1);
    assert(samples.at(-1).jsEventListeners <= samples[0].jsEventListeners);
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}
