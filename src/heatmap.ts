import type { Archive } from "./archive.ts";
import { DAY, H, W } from "./engine.ts";
import type { Frame } from "./session.ts";

export type HeatMode = "animals" | "food" | "deaths";
const size = 10;
const columns = W / size;

export function density(world: Frame, archive: Archive, mode: HeatMode) {
  const bins = new Uint32Array(columns * (H / size));
  const add = (x: number, y: number) => {
    const col = Math.min(columns - 1, Math.max(0, Math.floor(x / size)));
    const row = Math.min(H / size - 1, Math.max(0, Math.floor(y / size)));
    bins[row * columns + col]++;
  };
  if (mode === "food") {
    for (const cell of world.food) add(cell % W, Math.floor(cell / W));
  } else if (mode === "animals") {
    for (const { x, y } of world.animals) add(x, y);
  } else {
    archive.positionsSince(world.tick - DAY, add);
  }
  return bins;
}

export function drawHeat(
  ctx: CanvasRenderingContext2D,
  bins: Uint32Array,
  max: number,
) {
  bins.forEach((n, i) => {
    if (!n) return;
    const intensity = n / max;
    ctx.fillStyle = `hsla(${55 - 52 * intensity} 95% 52% / ${0.32 + 0.5 * intensity})`;
    ctx.fillRect(
      (i % columns) * size,
      Math.floor(i / columns) * size,
      size,
      size,
    );
  });
}
