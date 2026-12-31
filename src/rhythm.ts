import { DAY, random, type Animal, type World } from "./engine.ts";
export const nocturnal = (a: Animal) => a.family % 2 === 0;
export const night = (tick: number) => tick % DAY >= DAY / 2;
export function census(w: World) {
  const dark = w.animals.filter(nocturnal).length;
  return {
    day: Math.floor(w.tick / DAY),
    sun: w.animals.length - dark,
    moon: dark,
  };
}
export function life(w: World) {
  return {
    sick: new Map<number, number>(),
    immune: new Set<number>(),
    ate: new Map<number, number>(),
    territory: new Map<number, number>(),
    encounters: 0,
    cases: 0,
    recovered: 0,
    trend: [census(w)],
  };
}
export type Life = ReturnType<typeof life>;
export function infect(l: Life, a: Animal, tick: number) {
  if (l.sick.has(a.id) || l.immune.has(a.id)) return;
  l.sick.set(a.id, tick + DAY * 2);
  l.cases++;
}
export function survey(w: World, l: Life) {
  const live = new Set(w.animals.map((a) => a.id));
  for (const id of l.immune) if (!live.has(id)) l.immune.delete(id);
  for (const [id, t] of l.sick) {
    if (!live.has(id)) l.sick.delete(id);
    else if (t <= w.tick) {
      l.sick.delete(id);
      l.immune.add(id);
      l.recovered++;
    }
  }
  for (const [id, t] of l.ate) if (t + 30 < w.tick) l.ate.delete(id);
  const carriers = w.animals.filter((a) => l.sick.has(a.id));
  l.territory.clear();
  for (const a of w.animals) {
    const zone = Math.floor(a.x / 12) + 14 * Math.floor(a.y / 12);
    const owner = l.territory.get(zone);
    if (owner === undefined) l.territory.set(zone, a.family);
    else if (owner !== a.family) {
      a.energy -= 0.12;
      l.encounters++;
    }
    if (
      !l.sick.has(a.id) &&
      !l.immune.has(a.id) &&
      carriers.some((b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= 16) &&
      random(w.config.seed, w.tick, a.id, 836) < 0.35
    )
      infect(l, a, w.tick);
  }
}
export function pace(w: World, l: Life) {
  if (w.tick % 20 === 0) survey(w, l);
  for (const a of w.animals) {
    const ill = l.sick.has(a.id);
    if (ill) a.energy -= 2 / DAY;
    // Recompute from inherited speed, never compound last tick's multiplier.
    a.v =
      a.speed *
      (night(w.tick) === nocturnal(a) ? 1.12 : 0.74) *
      (ill ? 0.7 : 1);
  }
}
export function describe(w: World, l: Life) {
  const now = census(w),
    peak = Math.max(...l.trend.map((d) => d.sun + d.moon), w.animals.length);
  return (
    "第 " +
    (w.tick / DAY).toFixed(1) +
    " 天 · 日行種 " +
    now.sun +
    " 隻、夜行種 " +
    now.moon +
    " 隻。每日取樣與當前最高 " +
    peak +
    " 隻，出生 " +
    w.births +
    "、死亡 " +
    w.deaths +
    "。累計感染 " +
    l.cases +
    "、康復 " +
    l.recovered +
    "，領域競爭 " +
    l.encounters +
    " 次。"
  );
}
