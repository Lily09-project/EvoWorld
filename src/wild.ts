import {
  create,
  defaults,
  step,
  DAY,
  W,
  setFood,
  type Animal,
} from "./engine.ts";
import { terrain, index } from "./terrain.ts";
import { climate } from "./climate.ts";
import { life, pace, census } from "./rhythm.ts";
export type Hazard = "洪水" | "熱浪";
export function wild(seed: number, hard = false) {
  const world = create({ ...defaults, seed, seasonal: true, corridor: true });
  const base = terrain(seed).slice();
  world.studioCover = base.slice();
  return {
    world,
    life: life(world),
    period: hard ? 10 : 0,
    strength: 2,
    base,
    hard,
    herd: true,
    hazard: "" as Hazard | "",
    until: 0,
    events: [] as {
      day: number;
      text: string;
      count: number;
      x: number;
      y: number;
    }[],
    revision: 0,
  };
}
export type Wild = ReturnType<typeof wild>;
function record(s: Wild, text: string, x = 80, y = 50) {
  s.events.unshift({
    text,
    day: s.world.tick / DAY,
    count: s.world.animals.length,
    x,
    y,
  });
  if (s.events.length > 100) s.events.pop();
}
function refresh(s: Wild) {
  const w = s.world,
    t = w.studioCover!;
  t.set(s.base);
  if (s.hazard === "洪水") {
    const occupied = new Set(w.animals.map((a) => index(a.x, a.y)));
    for (let i = 0; i < t.length; i++)
      if (
        t[i] &&
        Math.abs((i % W) - 80) < 5 + 4 * s.strength &&
        !occupied.has(i)
      ) {
        t[i] = 5;
        setFood(w, i, false);
      }
  }
  s.revision++;
}
export function paint(s: Wild, x: number, y: number, kind: 1 | 2 | 5) {
  if (s.hard || s.hazard) return false;
  const w = s.world,
    occupied = new Set(w.animals.map((a) => index(a.x, a.y)));
  let changed = false;
  for (let v = Math.max(0, y - 5); v <= Math.min(99, y + 5); v++)
    for (let u = Math.max(0, x - 5); u <= Math.min(159, x + 5); u++) {
      const i = index(u, v);
      if (
        !s.base[i] ||
        s.base[i] === kind ||
        (u - x) ** 2 + (v - y) ** 2 > 25 ||
        (kind === 5 && occupied.has(i))
      )
        continue;
      s.base[i] = kind;
      changed = true;
      if (kind === 5) setFood(w, i, false);
    }
  if (changed) {
    refresh(s);
    record(s, "改造" + { 1: "草地", 2: "森林", 5: "水域" }[kind], x, y);
  }
  return changed;
}
export function hazard(s: Wild, h: Hazard) {
  if (s.hazard) return;
  s.hazard = h;
  s.until = s.world.tick + DAY * 3;
  refresh(s);
  record(s, h);
}
export function flock(pop: Animal[]) {
  const groups: Animal[][] = [];
  for (const a of pop)
    (groups[Math.floor(a.x / 10) + 16 * Math.floor(a.y / 10)] ??= []).push(a);
  for (const a of pop) {
    let dx = 0,
      dy = 0,
      n = 0;
    for (
      let y = Math.max(0, Math.floor(a.y / 10) - 1);
      y <= Math.min(9, Math.floor(a.y / 10) + 1);
      y++
    )
      for (
        let x = Math.max(0, Math.floor(a.x / 10) - 1);
        x <= Math.min(15, Math.floor(a.x / 10) + 1);
        x++
      ) {
        const group = groups[x + y * 16];
        if (!group) continue;
        for (const b of group) {
          const u = b.x - a.x,
            v = b.y - a.y,
            d = u * u + v * v;
          if (!d || d > 81) continue;
          const k = d < 4 ? -3 : 0.12;
          dx += u * k;
          dy += v * k;
          n++;
        }
      }
    if (n)
      a.angle = Math.atan2(
        Math.sin(a.angle) + dy / n,
        Math.cos(a.angle) + dx / n,
      );
  }
}
export function advanceWild(s: Wild, ticks: number) {
  const w = s.world;
  const observer = {
    escape() {},
    steer() {},
    forage() {},
    adjustPace() {
      pace(w, s.life);
    },
    ate(a: Animal) {
      s.life.ate.set(a.id, w.tick);
    },
  };
  while (ticks-- > 0 && w.animals.length && w.animals.length < 2000) {
    const day = w.tick / DAY;
    w.rain =
      (s.hard ? Math.max(0.2, 1 - Math.floor(day / 10) * 0.1) : 1) *
      (s.hazard === "熱浪" ? [1, 0.5, 0.15, 0.05][s.strength] : 1);
    if (s.herd && w.tick % 5 === 1) flock(w.animals);
    step(w, undefined, observer);
    const fire = w.env!.fires.at(-1);
    if (fire?.tick === w.tick)
      record(s, "野火 · 損失 " + fire.lost + " 株", fire.x, fire.y);
    if (s.hazard && w.tick >= s.until) {
      record(s, s.hazard + "結束");
      s.hazard = "";
      refresh(s);
      w.rain = s.hard
        ? Math.max(0.2, 1 - Math.floor(w.tick / (10 * DAY)) * 0.1)
        : 1;
      climate(w);
    }
    if (s.period && w.tick % (s.period * DAY) === 0)
      hazard(s, w.tick % (2 * s.period * DAY) ? "熱浪" : "洪水");
    if (w.tick % DAY === 0) s.life.trend.push(census(w));
    if (w.tick % DAY === 0)
      record(s, w.env!.season + "季 · 食物 " + w.food.size);
  }
}
export type Entry = {
  seed: number;
  days: number;
  count: number;
  hard: boolean;
};
export function rank(rows: Entry[], entry: Entry) {
  return [...rows, entry]
    .sort((a, b) => b.days - a.days || b.count - a.count)
    .slice(0, 10);
}
