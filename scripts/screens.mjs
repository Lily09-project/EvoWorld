import { DAY } from "../src/engine.ts";
import { fresh } from "../src/session.ts";

/** Every screen worth looking at: the start page, then each panel. */
export const screens = [
  "",
  "insights",
  "tree",
  "studio",
  "society",
  "data",
  "help",
  "new",
  "history",
  "fork",
  "tour",
  "ending",
  "challenge-review",
  "society-pair",
  "society-life",
];
const load = (page, log) =>
  page.setInputFiles("#file", {
    name: "world.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(log)),
  });
/** Opens one screen with all sections unfolded. The world is loaded paused. */
export async function show(page, url, panel) {
  // The new world dialog suggests a random seed.
  await page.addInitScript(() => (Math.random = () => 0.5));
  // The detailed island takes seconds of computing, so only the start page waits for it.
  // Other screens keep the rough one, which looks the same every time.
  const painted = panel
    ? page.route(/sceneryWorker/, (r) =>
        r.fulfill({ contentType: "text/javascript", body: "" }),
      )
    : new Promise((done) =>
        page.on("worker", (w) => {
          if (/sceneryWorker/.test(w.url())) w.once("close", done);
        }),
      );
  if (panel) await painted;
  await page.goto(url);
  await page.waitForSelector("#animal");
  await painted;
  if (panel === "ending") {
    // Food stops growing at the start, so nobody is left on day 60.
    await load(page, {
      ...fresh(),
      tick: 60 * DAY,
      commands: [{ side: 0, tick: 0, kind: "rain", value: 0, x: 0, y: 0 }],
    });
    await page.locator("#ending").waitFor();
  } else {
    await load(page, { ...fresh(), tick: 5 * DAY });
    await page.waitForFunction(
      () => document.querySelector("#scrub")?.max === "1000",
    );
  }
  if (panel === "challenge-review") {
    await page.click("#challenge-menu");
    await page.click('[data-challenge="drought"]');
    await page.click("#challenge-advance");
    await page.waitForSelector("#challenge-review");
  } else if (panel.startsWith("society-")) {
    await page.click("#society");
    await page.click('[data-view="pair"]');
    await page.click("#runSociety");
    await page.locator("#soFamilies table").waitFor();
    if (panel === "society-life") {
      await page.locator(".so-row").first().click();
      await page.locator("#soEnergy polyline").waitFor();
    }
  } else if (panel && panel !== "ending") {
    await page.click("#" + panel);
    if (panel === "society") await page.locator("#soDetail").waitFor();
    await page.waitForSelector(
      panel === "fork" ? "#B" : panel === "tour" ? "#guide" : "dialog[open]",
    );
    await page.waitForTimeout(500);
  }
  await page.evaluate(() =>
    document.querySelectorAll("details").forEach((d) => (d.open = true)),
  );
}
