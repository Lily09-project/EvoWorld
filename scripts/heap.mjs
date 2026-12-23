import { chromium } from "playwright";
import { preview } from "vite";
import { fresh } from "../src/session.ts";
import { defaults } from "../src/engine.ts";
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "chrome" : undefined,
});
try {
  const seasonal = process.argv.includes("--seasonal");
  for (const [ecology, count, seed] of seasonal
    ? [
        [true, 120, 2048],
        [true, 500, 2048],
      ]
    : [
        [false, 120, 2048],
        [false, 500, 2048],
        [true, 120, 2048],
        [true, 500, 2048],
        [true, 500, 4],
      ]) {
    const page = await browser.newPage();
    await page.goto(
      "http://127.0.0.1:" + server.httpServer.address().port + "/",
    );
    await page.locator("#animal").waitFor();
    const session = await page.context().newCDPSession(page);
    const worker = (await session.send("Target.getTargets")).targetInfos.find(
      (x) => x.type === "worker" && x.url === page.workers()[0].url(),
    );
    const { sessionId } = await session.send("Target.attachToTarget", {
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
            session.off("Target.receivedMessageFromTarget", receive);
            resolve(m.result);
          }
        }
        session.on("Target.receivedMessageFromTarget", receive);
      });
      await session.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ method, id }),
      });
      return reply;
    }
    async function memory() {
      await session.send("HeapProfiler.collectGarbage");
      await call("HeapProfiler.collectGarbage");
      const size = (r) =>
        Math.round((r.usedSize + r.backingStorageSize) / 1024);
      return [
        size(await session.send("Runtime.getHeapUsage")),
        size(await call("Runtime.getHeapUsage")),
      ];
    }
    const before = await memory();
    const log = {
      ...fresh({
        ...defaults,
        ecology,
        count,
        seed,
        ...(seasonal ? { seasonal: true, corridor: true } : {}),
      }),
      tick: 200000,
    };
    await page.locator("#file").setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(log)),
    });
    await page
      .locator("#tick")
      .filter({ hasText: "200000" })
      .waitFor({ timeout: 90000 });
    console.log(
      JSON.stringify({ ecology, count, seed, before, after: await memory() }),
    );
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
