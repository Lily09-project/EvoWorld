import { terrain, movement } from "./terrain.ts";
import type { Frame } from "./session.ts";
const atlas = new Map<string, HTMLCanvasElement>();
export const tones = [
  "#407f9c",
  "#b8d883",
  "#559568",
  "#e6b873",
  "#458faf",
  "#327c94",
  "#837a75",
  "#d0ae85",
  "#f8d086",
];
export function paintHabitat(
  c: CanvasRenderingContext2D,
  w: Frame,
  seed: number,
  mode: string,
) {
  const e = w.env!;
  const key = [seed, e.corridor, mode].join("/");
  let sheet = atlas.get(key);
  if (!sheet) {
    sheet = document.createElement("canvas");
    sheet.width = 1280;
    sheet.height = 800;
    const g = sheet.getContext("2d")!,
      cells = terrain(seed);
    for (let i = 0; i < cells.length; i++) {
      const x = (i % 160) * 8,
        y = Math.floor(i / 160) * 8;
      const code = cells[i] === 8 && !e.corridor ? 4 : cells[i];
      const noise = (((i + 1) * 2654435761) >>> 0) % 101;
      g.fillStyle =
        mode === "paths"
          ? movement[code]
            ? "#c0e2ac"
            : "#304f62"
          : mode === "food" && movement[code]
            ? "#466c50"
            : tones[code];
      g.fillRect(x, y, 8, 8);
      if (mode === "paths" && !movement[code]) {
        g.fillStyle = "#ffffff33";
        g.fillRect(x + 3, y + 3, 2, 2);
      } else if (code === 8) {
        g.fillStyle = "#a66b40";
        g.fillRect(x, y, 1, 8);
      } else if (noise < 36 && code !== 1) {
        g.fillStyle =
          code === 2 ? "#265d4388" : code === 6 ? "#fff5e4aa" : "#ffffff33";
        if (code === 2 || code === 6) {
          g.beginPath();
          g.moveTo(x + 4, y);
          g.lineTo(x + 8, y + 7);
          g.lineTo(x, y + 7);
          g.fill();
        } else g.fillRect(x + 1, y + 3, 6, 1);
      }
    }
    if (atlas.size >= 8) atlas.clear();
    atlas.set(key, sheet);
  }
  c.drawImage(sheet, 0, 0, 160, 100);
  if (mode === "food") {
    c.fillStyle = "#ffe27585";
    for (const i of w.food)
      c.fillRect((i % 160) - 1, Math.floor(i / 160) - 1, 3, 3);
  }
  if (mode === "flow") {
    c.save();
    c.font = "bold 3px sans-serif";
    c.textAlign = "center";
    c.fillStyle = "#123d3ee0";
    c.beginPath();
    c.roundRect(58, 38, 44, 6, 2);
    c.fill();
    c.fillStyle = "white";
    c.fillText(
      !e.corridor
        ? "陸橋關閉"
        : !e.last
          ? "尚無定居"
          : e.last.to
            ? "西岸  ⟶  東岸"
            : "西岸  ⟵  東岸",
      80,
      42,
    );
    c.restore();
  }
}
