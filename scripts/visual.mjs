import { chromium } from "playwright";
import { preview } from "vite";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { screens, show } from "./screens.mjs";

// Opens two builds side by side and reports every screen that looks different.
// node scripts/visual.mjs <folder before> <folder after> [report folder]
const [before, after, out = ".local/visual"] = process.argv.slice(2);
if (!before || !after) throw Error("Two build folders are needed");
const folder = resolve(out);
// The report folder is emptied first, so only accept one made for this.
if (!/^visual/.test(basename(folder)))
  throw Error("The report folder name must start with visual");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const serve = (outDir) =>
  preview({
    base: "/EvoWorld/",
    build: { outDir },
    preview: { host: "127.0.0.1", port: 0 },
  });
const servers = [await serve(before), await serve(after)];
const urls = servers.map(
  (s) => "http://127.0.0.1:" + s.httpServer.address().port + "/EvoWorld/",
);
const browser = await chromium.launch({
  channel:
    process.platform === "win32" ? "chrome" : process.env.BROWSER_CHANNEL,
});
/** Pictures of one screen in both themes. Opening a page takes the longest, so it is opened once. */
async function shoot(url, screen, width) {
  const context = await browser.newContext({
    colorScheme: "light",
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await show(page, url, screen);
    await page.addStyleTag({
      content:
        "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}",
    });
    // How long the last calculation took is different every time.
    await page
      .locator("details", { hasText: "上次計算時間" })
      .evaluateAll((l) => l.forEach((d) => (d.open = false)));
    const shot = () =>
      page.screenshot({ fullPage: true, animations: "disabled" });
    const light = await shot();
    await page.evaluate(() => document.querySelector("#theme").click());
    await page.waitForTimeout(100);
    return { light, dark: await shot() };
  } finally {
    await context.close();
  }
}
/** Share of differing pixels and a picture that marks them. */
async function compare(page, images) {
  return page.evaluate(
    async (data) => {
      const [a, b] = await Promise.all(
        data.map(async (d) => {
          const image = new Image();
          image.src = "data:image/png;base64," + d;
          await image.decode();
          return image;
        }),
      );
      const width = Math.max(a.width, b.width),
        height = Math.max(a.height, b.height);
      const read = (image) => {
        const canvas = new OffscreenCanvas(width, height),
          pen = canvas.getContext("2d", { willReadFrequently: true });
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, width, height);
      };
      const one = read(a),
        two = read(b);
      let changed = 0;
      for (let i = 0; i < one.data.length; i += 4) {
        // Small steps come from text smoothing and are not visible.
        const far =
          Math.max(
            Math.abs(one.data[i] - two.data[i]),
            Math.abs(one.data[i + 1] - two.data[i + 1]),
            Math.abs(one.data[i + 2] - two.data[i + 2]),
            Math.abs(one.data[i + 3] - two.data[i + 3]),
          ) > 24;
        if (far) {
          changed++;
          two.data.set([226, 32, 72, 255], i);
        } else two.data[i + 3] = 70;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").putImageData(two, 0, 0);
      return {
        share: changed / (width * height),
        size: [a.width, a.height, b.width, b.height],
        marked: canvas.toDataURL("image/png").split(",")[1],
      };
    },
    images.map((i) => i.toString("base64")),
  );
}
const rows = [];
try {
  const jobs = screens.flatMap((s) => [390, 1280].map((w) => [s, w]));
  const total = jobs.length * 2;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      const page = await browser.newPage();
      while (jobs.length) {
        const [screen, width] = jobs.shift();
        const title = (screen || "home") + "-" + width;
        let open = ["light", "dark"];
        // A map can settle one pixel apart, so only a repeated difference counts.
        for (const last of [false, true]) {
          // The newer build must always open. The older one may lack the screen.
          const [past, now] = await Promise.all([
            shoot(urls[0], screen, width).catch((error) => {
              console.log(title, String(error).split("\n")[0]);
              return null;
            }),
            shoot(urls[1], screen, width),
          ]);
          const left = [];
          for (const theme of open) {
            const name = title + "-" + theme;
            if (!past) {
              rows.push([name, "合併前打不開", ""]);
              writeFileSync(`${folder}/${name}-after.png`, now[theme]);
              continue;
            }
            const result = await compare(page, [past[theme], now[theme]]);
            const { share, size, marked } = result;
            if (share < 0.0001 && size[0] === size[2] && size[1] === size[3])
              continue;
            left.push(theme);
            if (!last) continue;
            rows.push([
              name,
              (share * 100).toFixed(2) + "%",
              size[1] === size[3] ? "相同" : size[1] + " → " + size[3],
            ]);
            writeFileSync(`${folder}/${name}-before.png`, past[theme]);
            writeFileSync(`${folder}/${name}-after.png`, now[theme]);
            writeFileSync(
              `${folder}/${name}-marked.png`,
              Buffer.from(marked, "base64"),
            );
          }
          open = left;
          if (!open.length) break;
        }
      }
    }),
  );
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  const report = [
    "## 畫面比對",
    "",
    rows.length
      ? `${total} 種畫面中有 ${rows.length} 種和合併前不同，請確認都是預期的改動。前後對照與標記圖在本次執行的 visual-changes 附件。`
      : `${total} 種畫面都和合併前相同。`,
    "",
    ...(rows.length
      ? [
          "| 畫面 | 不同的像素 | 頁面高度 |",
          "| --- | ---: | --- |",
          ...rows.map((r) => "| " + r.join(" | ") + " |"),
        ]
      : []),
    "",
  ].join("\n");
  writeFileSync(folder + "/report.md", report);
  console.log(report);
} finally {
  await browser.close();
  await Promise.all(servers.map((s) => s.close()));
}
