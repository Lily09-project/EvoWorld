import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { screens, show } from "./screens.mjs";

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
    await show(page, url, panel);
    await page.addStyleTag({ content: "*{transition:none!important}" });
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
  const jobs = [...screens, "journal"].flatMap((panel) =>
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
