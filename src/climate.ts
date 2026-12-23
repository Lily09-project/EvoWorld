import { type World, random } from "./engine.ts";
import type { Migration } from "./migration.ts";
import { index, terrain } from "./terrain.ts";
export type Environment = {
  corridor: boolean;
  season: string;
  temperature: number;
  rain: number;
  droughtUntil: number;
  droughts: number[];
  total: number;
  daySettled: number;
  migrations: Migration[];
  fires: { tick: number; x: number; y: number; lost: number }[];
  crossings: number;
  exits: number;
};
export function climate(w: World) {
  const e = w.env!,
    q = (w.tick % 20000) / 5000,
    k = Math.floor(q);
  const blend = (values: number[]) =>
    values[k] + (values[(k + 1) % 4] - values[k]) * (q - k);
  e.season = ["春", "夏", "秋", "冬"][k];
  e.temperature = blend([16, 32, 21, 7]);
  e.rain =
    w.rain *
    blend([1.35, 0.88, 1.15, 0.85]) *
    (w.tick <= e.droughtUntil && e.droughtUntil > 0 ? 0.2 : 1);
}
export function bridge(w: World, open: boolean) {
  const e = w.env!;
  e.corridor = open;
  if (open) return;
  const t = terrain(w.config.seed);
  for (const a of w.animals) {
    delete a.goal;
    if (t[index(a.x, a.y)] !== 8) continue;
    a.x = a.x < 80 ? 76.5 : 83.5;
    if (a.settled !== Number(a.x >= 80)) {
      e.migrations.push({
        id: a.id,
        family: a.family,
        from: a.settled!,
        to: Number(a.x >= 80),
        tick: w.tick,
        entered: w.tick,
        reason: "撤離",
      });
      a.settled = Number(a.x >= 80);
    }
    delete a.entered;
    a.target = -1;
    e.exits++;
  }
}
export function disaster(w: World, burn: (x: number, y: number) => void) {
  const e = w.env!,
    seed = w.config.seed,
    t = w.tick;
  if (w.config.disasters !== false && t % 5000 === 0) {
    if (random(seed, t, 0, 611) < 0.4) {
      e.droughtUntil = Math.max(e.droughtUntil, t + 1999);
      e.droughts.push(t);
    }
    if (random(seed, t, 0, 612) < 0.5)
      burn(
        30 + 100 * random(seed, t, 0, 613),
        30 + 40 * random(seed, t, 0, 614),
      );
  }
  climate(w);
}
