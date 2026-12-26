import { chromium } from "playwright";
import { preview } from "vite";
import { readFileSync } from "node:fs";

// Draws the picture shown when a link to the site is pasted into a chat. Run after a build.
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
try {
  const site = "http://127.0.0.1:" + server.httpServer.address().port + "/";
  const page = await browser.newPage({
    viewport: { width: 900, height: 1000 },
    colorScheme: "light",
    deviceScaleFactor: 2,
  });
  await page.goto(site);
  await page.locator("#animal").waitFor({ state: "attached" });
  await page.waitForTimeout(4000);
  const shot = await page.locator("#A").screenshot();
  const icon = readFileSync("public/favicon.svg", "utf8");
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<!doctype html><style>
    * { box-sizing: border-box; margin: 0 }
    body { width: 1200px; height: 630px; overflow: hidden; position: relative;
      font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      background: #eef5ec; color: #12352b }
    .words { position: absolute; left: 64px; top: 92px; width: 440px }
    .words svg { width: 84px; height: 84px }
    h1 { font-size: 72px; line-height: 1.1; margin: 22px 0 14px; letter-spacing: -1px }
    h2 { font-size: 33px; line-height: 1.4; font-weight: 700 }
    p { font-size: 25px; line-height: 1.65; margin-top: 22px; color: #3f5b50 }
    img { position: absolute; left: 548px; top: 64px; width: 760px; border-radius: 18px;
      box-shadow: 0 18px 50px #0b253b38 }
  </style>
  <div class="words">${icon}<h1>EvoWorld</h1><h2>人工生命演化模擬器</h2><p>看族群如何覓食、遺傳與滅絕，<br>再分岔世界做對照實驗。</p></div>
  <img src="data:image/png;base64,${shot.toString("base64")}">`);
  await page.evaluate(() => document.fonts.ready);
  const small = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  const full = await page.screenshot();
  await small.setContent(
    `<style>body{margin:0}img{width:1200px;display:block}</style><img src="data:image/png;base64,${full.toString("base64")}">`,
  );
  await small.screenshot({
    path: "public/share.jpg",
    type: "jpeg",
    quality: 86,
  });
} finally {
  await browser.close();
  await server.close();
}
