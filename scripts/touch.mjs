import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
// Real touch input on a phone-sized page: scrolling, pinching and target sizes.
const server = process.argv[2]
  ? null
  : await preview({
      base: "/EvoWorld/",
      preview: { port: 0, host: "127.0.0.1", open: false },
    });
const url =
  process.argv[2] ||
  "http://127.0.0.1:" + server.httpServer.address().port + "/EvoWorld/";
const browser = await chromium.launch({
  channel:
    process.env.BROWSER_CHANNEL ||
    (process.platform === "win32" ? "chrome" : undefined),
});
const errors = [];
try {
  for (const width of [320, 375, 430]) {
    const context = await browser.newContext({
      viewport: { width, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator("#animal").waitFor();
    await page.locator("#dismiss-start").click();
    const cdp = await context.newCDPSession(page);
    const look = () =>
      page.evaluate(() => ({
        y: Math.round(scrollY),
        zoomed: document.querySelector(".worlds").matches(".zoomed"),
        selected: document.querySelector("#inspect h2").textContent,
      }));
    const box = async () => {
      const b = await page.locator("canvas#A").boundingBox();
      return { ...b, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    };
    const small = await page.evaluate(() =>
      [...document.querySelectorAll(".actions button")]
        .map((b) => [b.innerText.trim(), b.offsetWidth, b.offsetHeight])
        .filter(([text, w, h]) => w < 44 || h < 44 || !text),
    );
    assert.deepEqual(small, [], width + " header buttons");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    // One finger over the full map scrolls the page and selects nothing.
    const before = await look();
    let b = await box();
    const finger = (type, points) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    async function swipe(dy) {
      const { cx, cy } = await box();
      await finger("touchStart", [[cx, cy]]);
      for (let i = 1; i <= 10; i++) {
        await finger("touchMove", [[cx, cy + (dy * i) / 10]]);
        await page.waitForTimeout(16);
      }
      await finger("touchEnd", []);
      await page.waitForTimeout(200);
    }
    await swipe(-200);
    const scrolled = await look();
    assert(scrolled.y > before.y + 120, width + " scroll " + scrolled.y);
    assert.equal(scrolled.selected, before.selected);
    await page.evaluate(() => scrollTo(0, 0));
    // Two fingers zoom the map, not the page.
    b = await box();
    const fingers = (d) => [
      [b.cx - d, b.cy],
      [b.cx + d, b.cy],
    ];
    async function pinch(from, to) {
      await finger("touchStart", fingers(from));
      for (let i = 1; i <= 6; i++)
        await finger("touchMove", fingers(from + ((to - from) * i) / 6));
      await finger("touchEnd", []);
      await page.waitForTimeout(60);
    }
    await pinch(20, 90);
    const zoomed = await look();
    assert(zoomed.zoomed, width + " pinch");
    assert.equal(zoomed.y, 0);
    assert.equal(zoomed.selected, before.selected);
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
    // Zoomed in, one finger moves the map instead of the page.
    await swipe(-120);
    assert.equal((await look()).y, 0);
    await pinch(110, 12);
    assert(!(await look()).zoomed, width + " full view again");
    await swipe(-200);
    assert((await look()).y > 100);
    await context.close();
    console.log(width, "passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
