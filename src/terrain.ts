import { land, random, type Animal, type World } from "./engine.ts";
export const growth = [0, 1, 1.3, 0.4, 0, 0, 0, 0.7, 0];
export const movement = [0, 1, 1.2, 1.4, 0, 0, 0, 1.8, 1];
export const index = (x: number, y: number) =>
  Math.floor(x) + Math.floor(y) * 160;
export const zone = (x: number) => (x < 80 ? 0 : 1);
let current = -1,
  raster: Uint8Array;
export function terrain(seed: number) {
  if (current === seed) return raster;
  const t = new Uint8Array(16000);
  const dx = Math.floor(12 * random(seed, 0, 0, 601)) - 6;
  const dy = Math.floor(10 * random(seed, 0, 0, 602)) - 5;
  for (let i = 0; i < t.length; i++) {
    const x = i % 160,
      y = Math.floor(i / 160);
    if (!land(x + 0.5, y + 0.5)) continue;
    const cover = Math.sin((x + dx) / 7) + Math.cos((y + dy) / 6);
    t[i] =
      x >= 77 && x <= 82
        ? y >= 46 && y <= 53
          ? 8
          : 4
        : (x - 48 - dx) ** 2 + (y - 33 - dy) ** 2 < 64
          ? 5
          : Math.abs(x - 101 - dx) <= 2 && y > 30 && y < 77
            ? y >= 47 && y <= 52
              ? 7
              : 6
            : cover < -0.85
              ? 3
              : cover > 0.55
                ? 2
                : 1;
  }
  current = seed;
  raster = t;
  return t;
}
// Supercover traversal, checking both orthogonal cells at a corner.
export function clearPath(
  w: World,
  a: Pick<Animal, "x" | "y">,
  x: number,
  y: number,
) {
  const t = w.studioCover ?? terrain(w.config.seed);
  const pass = (i: number) =>
    movement[t[i]] > 0 && (t[i] !== 8 || w.env!.corridor);
  let u = Math.floor(a.x),
    v = Math.floor(a.y);
  const tx = Math.floor(x),
    ty = Math.floor(y);
  if (x < 0 || x >= 160 || y < 0 || y >= 100 || !pass(tx + 160 * ty))
    return false;
  if (u === tx && v === ty) return true;
  const dx = x - a.x,
    dy = y - a.y,
    sx = Math.sign(dx),
    sy = Math.sign(dy);
  while (u !== tx || v !== ty) {
    const nextX = u === tx ? Infinity : (u + (sx > 0 ? 1 : 0) - a.x) / dx;
    const nextY = v === ty ? Infinity : (v + (sy > 0 ? 1 : 0) - a.y) / dy;
    if (nextX <= nextY) {
      if (!pass(u + sx + v * 160)) return false;
    }
    if (nextY <= nextX) {
      if (!pass(u + (v + sy) * 160)) return false;
      v += sy;
    }
    if (nextX <= nextY) u += sx;
    if (!pass(u + v * 160)) return false;
  }
  return true;
}
// Reverse Dijkstra shared by all migrants heading for a given bank.
const fields = new WeakMap<Uint8Array, Map<number, Int32Array>>();
export function paths(t: Uint8Array, destination: number) {
  const cache = fields.get(t) ?? new Map<number, Int32Array>();
  const hit = cache.get(destination);
  if (hit) return hit;
  const route = new Int32Array(t.length).fill(-1);
  const distance = new Float64Array(t.length).fill(Infinity);
  const buckets: number[][] = [[destination]];
  distance[destination] = 0;
  for (let d = 0; d < buckets.length; d++) {
    for (const u of buckets[d] ?? []) {
      if (d !== distance[u]) continue;
      for (const v of [u - 160, u + 160, u - 1, u + 1]) {
        if (!movement[t[v]] || Math.abs((v % 160) - (u % 160)) > 1) continue;
        const next = d + Math.round(10 * movement[t[u]]);
        if (distance[v] <= next) continue;
        distance[v] = next;
        route[v] = u;
        (buckets[next] ??= []).push(v);
      }
    }
  }
  cache.set(destination, route);
  fields.set(t, cache);
  return route;
}
