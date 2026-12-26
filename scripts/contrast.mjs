import { chromium } from "playwright";
import { preview } from "vite";
import { DAY } from "../src/engine.ts";
import { fresh } from "../src/session.ts";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// Runs the full accessibility rules on every panel in both themes, then text contrast with controls hovered.
const server = process.argv[2]
  ? null
  : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url =
  process.argv[2] ??
  "http://127.0.0.1:" + server.httpServer.address().port + "/";
const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
const panels = [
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
  "society-pair",
  "society-life",
];
const problems = new Map();
async function scan(page, label, runOnly) {
  const found = await page.evaluate(async (runOnly) => {
    const result = await axe.run(document, runOnly ? { runOnly } : {});
    return result.violations.flatMap((v) =>
      v.nodes.map((n) => [
        v.id + " " + n.target.join(" "),
        n.any[0]?.message ?? v.help,
      ]),
    );
  }, runOnly);
  for (const [target, message] of found) {
    const key = target + " · " + message;
    problems.set(key, [...(problems.get(key) ?? []), label]);
  }
}
async function hoverAll(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", {
    nodeId: root.nodeId,
    selector: "button, a, summary",
  });
  for (const nodeId of nodeIds)
    await cdp.send("CSS.forcePseudoState", {
      nodeId,
      forcedPseudoClasses: ["hover"],
    });
}
async function check(panel, colorScheme, width) {
  const context = await browser.newContext({
    colorScheme,
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForSelector("#animal");
    if (panel === "ending") {
      // Food stops growing at the start, so nobody is left on day 60.
      const log = {
        ...fresh(),
        tick: 60 * DAY,
        commands: [{ side: 0, tick: 0, kind: "rain", value: 0, x: 0, y: 0 }],
      };
      await page.setInputFiles("#file", {
        name: "extinct.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(log)),
      });
      await page.locator("#ending").waitFor();
    } else if (panel.startsWith("society-")) {
      await page.click("#society");
      await page.click('[data-view="pair"]');
      await page.click("#runSociety");
      await page.locator("#soFamilies table").waitFor();
      if (panel === "society-life") {
        await page.locator(".so-row").first().click();
        await page.locator("#soEnergy polyline").waitFor();
      }
    } else if (panel) {
      await page.click("#" + panel);
      if (panel === "society") await page.locator("#soDetail").waitFor();
      await page.waitForSelector(
        panel === "fork" ? "#B" : panel === "tour" ? "#guide" : "dialog[open]",
      );
      await page.waitForTimeout(500);
    }
    await page.addStyleTag({ content: "*{transition:none!important}" });
    await page.evaluate(() =>
      document.querySelectorAll("details").forEach((d) => (d.open = true)),
    );
    await page.addScriptTag({ path: axe });
    const label = [panel || "home", colorScheme, width].join("/");
    await scan(page, label);
    await hoverAll(page);
    await scan(page, label + "/hover", ["color-contrast"]);
  } finally {
    await context.close();
  }
}
try {
  const jobs = panels.flatMap((panel) =>
    ["light", "dark"].flatMap((scheme) =>
      [390, 1280].map((width) => [panel, scheme, width]),
    ),
  );
  const total = jobs.length;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (jobs.length) await check(...jobs.shift());
    }),
  );
  for (const [key, where] of problems)
    console.log(key, "\n   ", where.join(", "));
  assert.equal(problems.size, 0, "Accessibility problems: " + problems.size);
  console.log(
    "Accessibility and contrast passed on",
    total,
    "panel, theme and width combinations",
  );
} finally {
  await browser.close();
  await server?.close();
}
