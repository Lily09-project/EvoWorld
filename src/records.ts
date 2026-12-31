import type { Animal } from "./engine.ts";
import { DAY } from "./engine.ts";
type Curve = { score: number; values: number[] };
export function compareRun(key: string, values: number[], score: number) {
  let prior: Curve | undefined;
  try {
    const id = "EvoWorld.curve.1." + key;
    const data = JSON.parse(localStorage.getItem(id) ?? "null");
    if (
      data &&
      Number.isFinite(data.score) &&
      Array.isArray(data.values) &&
      data.values.length <= 366 &&
      data.values.every(Number.isFinite)
    )
      prior = data;
    if (!prior || score > prior.score)
      localStorage.setItem(id, JSON.stringify({ score, values }));
  } catch {}
  return prior;
}
export function plot(out: HTMLCanvasElement, values: number[], prior?: Curve) {
  const c = out.getContext("2d")!;
  const before = prior?.values ?? [],
    max = Math.max(...values, ...before, 1);
  const length = Math.max(2, values.length, before.length);
  c.fillStyle = "#112f35";
  c.fillRect(0, 0, 640, 170);
  c.font = "16px sans-serif";
  c.fillStyle = "#95f2c1";
  c.fillText("本輪 · " + values.at(-1) + " 隻", 16, 24);
  c.fillStyle = "#ffd695";
  c.fillText(
    prior
      ? "先前最佳 " + prior.score + " 分 · " + before.at(-1) + " 隻"
      : "尚無同條件紀錄",
    280,
    24,
  );
  [before, values].forEach((list, i) => {
    c.strokeStyle = i ? "#95f2c1" : "#ffd695";
    c.lineWidth = 3;
    c.setLineDash(i ? [] : [7, 4]);
    c.beginPath();
    list.forEach((v, k) =>
      c.lineTo(16 + (k * 608) / (length - 1), 152 - (110 * v) / max),
    );
    c.stroke();
  });
  out.setAttribute(
    "aria-label",
    "每日族群數，本輪 " +
      values.join("、") +
      (prior ? "，先前最佳 " + before.join("、") : ""),
  );
}
export function legends(pop: Animal[], tick: number) {
  if (!pop.length) return [];
  const metrics = [
    (a: Animal) => ((a.died ?? tick) - a.born) / DAY,
    (a: Animal) => a.children,
    (a: Animal) => a.generation,
  ];
  return metrics.map((metric, i) => {
    const star = pop.reduce((a, b) => (metric(a) >= metric(b) ? a : b));
    return (
      ["最長壽", "最多直系子代", "最高世代"][i] +
      " · #" +
      star.id +
      " ｜ " +
      metric(star).toFixed(i === 0 ? 1 : 0) +
      [" 天", " 隻", " 代"][i]
    );
  });
}
export function card(
  source: HTMLCanvasElement,
  title: string,
  status: string,
  seed: number,
) {
  const out = document.createElement("canvas");
  out.width = 1200;
  out.height = 900;
  const c = out.getContext("2d")!;
  c.fillStyle = "#0c3031";
  c.fillRect(0, 0, 1200, 900);
  c.fillStyle = "#a8edbe";
  c.font = "bold 35px sans-serif";
  c.fillText("EvoWorld   /   挑戰紀念卡", 40, 60);
  const scale = Math.min(1120 / source.width, 625 / source.height);
  c.drawImage(
    source,
    (1200 - source.width * scale) / 2,
    95,
    source.width * scale,
    source.height * scale,
  );
  c.fillStyle = "white";
  c.font = "bold 32px sans-serif";
  c.fillText(title, 40, 774, 1120);
  c.fillStyle = "#ffe0ac";
  c.font = "26px sans-serif";
  c.fillText(status + " ｜ 種子 " + seed, 40, 840, 1120);
  const a = document.createElement("a");
  a.href = out.toDataURL();
  a.download = "EvoWorld-" + seed + ".png";
  a.click();
}
