import { clamp, H, W } from "./engine.ts";
import type { View } from "./art.ts";

export type Point = readonly [number, number];
export type Grip = { view: View; points: readonly [Point, Point] };
export const whole = { x: W / 2, y: H / 2, z: 1 };
const middle = ([a, b]: Grip["points"]): Point => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
];
const gap = ([a, b]: Grip["points"]) =>
  Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));

// Zooms and moves the map so the spot between two fingers stays between them.
// cell is the size of one grid cell at zoom 1, center the middle of the canvas.
export function pinch(
  { view, points }: Grip,
  now: Grip["points"],
  cell: number,
  center: Point,
): View {
  const z = clamp((view.z * gap(now)) / gap(points), 1, 7);
  if (z === 1) return { ...whole };
  const from = middle(points),
    to = middle(now);
  const along = (axis: 0 | 1, start: number, limit: number) =>
    clamp(
      start +
        (from[axis] - center[axis]) / (cell * view.z) -
        (to[axis] - center[axis]) / (cell * z),
      0,
      limit,
    );
  return { x: along(0, view.x, W), y: along(1, view.y, H), z };
}
