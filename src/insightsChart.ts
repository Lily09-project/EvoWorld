import { contrast } from "./insightsModel.ts";
export type Value = number | null | undefined;
export const fmt = (v: Value) =>
  v == null ? "—" : String(Number(v.toFixed(2)));
export function plot(
  canvas: HTMLCanvasElement,
  series: Value[][],
  first: number,
  cursor: number,
  title: string,
  subtitle: string,
  fork: number | null,
) {
  const ctx = canvas.getContext("2d")!;
  const compare = series.length === 2;
  const diff = compare
    ? series[0].map((a, i) => contrast(a, series[1][i]))
    : [];
  const count = series[0].length;
  const x = (i: number) => 65 + (685 * i) / Math.max(1, count - 1);
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = "#fbfcf7";
  ctx.fillRect(0, 0, 800, 400);
  ctx.fillStyle = "#173b36";
  ctx.font = "bold 19px sans-serif";
  ctx.fillText(title, 28, 31, 730);
  ctx.font = "15px sans-serif";
  ctx.fillText(subtitle, 28, 55, 730);
  function segment(
    x: number,
    y: number,
    right: number,
    bottom: number,
    color: string,
    width = 1,
  ) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(right, bottom);
    ctx.stroke();
  }
  const colors = ["#007464", "#a23f18", "#6244ad"];
  function band(
    top: number,
    bottom: number,
    min: number,
    max: number,
    lines: Value[][],
    base: number,
  ) {
    const y = (v: number) =>
      bottom - ((bottom - top) * (v - min)) / (max - min);
    for (const v of [min, (min + max) / 2, max]) {
      segment(65, y(v), 750, y(v), "#c5d3cf");
      ctx.fillStyle = "#405851";
      ctx.textAlign = "right";
      ctx.fillText(fmt(v), 56, y(v) + 5, 49);
    }
    lines.forEach((values, j) => {
      const color = colors[base + j];
      ctx.setLineDash(j ? [7, 4] : []);
      ctx.beginPath();
      let drawing = false;
      values.forEach((v, i) => {
        if (v == null) {
          drawing = false;
          return;
        }
        if (drawing) ctx.lineTo(x(i), y(v));
        else ctx.moveTo(x(i), y(v));
        drawing = true;
      });
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
      values.forEach((v, i) => {
        if (v == null) return;
        const selected = first + i === cursor;
        if (!selected && (values[i - 1] != null || values[i + 1] != null))
          return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x(i), y(v), selected ? 5 : 3, 0, 2 * Math.PI);
        ctx.fill();
      });
    });
  }
  const max = Math.max(1, ...series.flat().map((v) => Math.ceil(v ?? 0)));
  band(110, compare ? 236 : 345, 0, max, series, 0);
  if (compare) {
    const extent = Math.max(1, ...diff.map((v) => Math.ceil(Math.abs(v ?? 0))));
    band(267, 345, -extent, extent, [diff], 2);
  }
  if (fork != null && fork >= first && fork <= first + count - 1) {
    const p = x(fork - first);
    ctx.setLineDash([3, 4]);
    segment(p, 99, p, 346, "#8b600f", 2);
    ctx.setLineDash([]);
  }
  segment(x(cursor - first), 97, x(cursor - first), 348, "#173b36", 1.5);
  ctx.textAlign = "center";
  ctx.fillStyle = "#173b36";
  const step = Math.max(1, Math.ceil((count - 1) / 6));
  for (let i = 0; i < count - 1; i += step)
    if (count - 1 - i >= step / 2) ctx.fillText(String(i + first), x(i), 371);
  ctx.fillText(String(first + count - 1), x(count - 1), 371);
  ctx.fillText("模擬日", 400, 392);
  ctx.textAlign = "left";
  ctx.font = "bold 16px sans-serif";
  [...series, ...(compare ? [diff] : [])].forEach((values, i) => {
    ctx.fillStyle = colors[i];
    ctx.fillText(
      ["━ A", "┄ B", "━ B − A"][i] + "   " + fmt(values[cursor - first]),
      65 + 160 * i,
      85,
    );
  });
  ctx.fillStyle = "#173b36";
  ctx.fillText("第 " + cursor + " 天", 624, 85);
}
