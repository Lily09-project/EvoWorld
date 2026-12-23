import type { Animal, World } from "./engine.ts";
import { index, zone, terrain, paths } from "./terrain.ts";
export type Migration = {
  id: number;
  family: number;
  from: number;
  to: number;
  entered: number;
  tick: number;
  reason: string;
};
export function decide(w: World) {
  if (!w.env!.corridor || w.config.migrate === false) return;
  const resources = [0, 0],
    population = [0, 0];
  for (const i of w.food) resources[zone(i % 160)]++;
  for (const a of w.animals) population[zone(a.x)]++;
  const density = resources.map((n, i) => n / (population[i] + 1));
  for (const a of w.animals) {
    const side = zone(a.x);
    if (
      a.goal !== undefined ||
      a.entered !== undefined ||
      a.energy > 62 ||
      a.target !== -1 ||
      a.species === "hunter"
    )
      continue;
    if ((a.decided ?? -400) + 400 > w.tick) continue;
    a.decided = w.tick;
    const penalty = 0.05 + Math.hypot(a.x - 80, a.y - 50) / 120;
    if (density[1 - side] > density[side] + penalty) a.goal = 1 - side;
  }
}
export function guide(w: World, a: Animal) {
  const i = index(a.x, a.y),
    t = terrain(w.config.seed);
  const target = 50 * 160 + (a.goal ? 85 : 74);
  const n = paths(t, target)[i];
  if (n < 0) {
    delete a.goal;
    return;
  }
  a.target = -1;
  a.angle = Math.atan2(Math.floor(n / 160) + 0.5 - a.y, (n % 160) + 0.5 - a.x);
  a.v = a.speed;
}
export function settle(w: World, a: Animal) {
  const e = w.env!,
    z = zone(a.x);
  if (terrain(w.config.seed)[index(a.x, a.y)] === 8 || z === a.settled) {
    delete a.entered;
    delete a.intent;
    return;
  }
  if (a.entered === undefined) {
    a.entered = w.tick;
    a.intent = a.goal === z;
    e.crossings++;
  }
  if (w.tick - a.entered < 200) return;
  e.total++;
  e.daySettled++;
  e.migrations.push({
    id: a.id,
    family: a.family,
    from: a.settled!,
    to: z,
    entered: a.entered,
    tick: w.tick,
    reason: a.intent ? "資源短缺" : "自然越界",
  });
  a.settled = z;
  delete a.entered;
  delete a.intent;
  delete a.goal;
}
const traits = ["speed", "sight", "threshold", "turn"] as const;
export function regional(
  all: Animal[],
  migrations: Migration[],
  tick: number,
  start = 0,
) {
  const locations = new Map<number, number>();
  const byId = new Map(all.map((a) => [a.id, a]));
  const events = migrations.filter((m) => {
    if (m.tick > tick) return false;
    locations.set(m.id, m.to);
    return m.tick > start && m.reason !== "撤離";
  });
  const tracked = events.filter((m) => m.tick + 1000 <= tick);
  const parents = new Set(
    all.filter((a) => a.born > start && a.born <= tick).map((a) => a.parent),
  );
  const groups = new Map<
    string,
    {
      species: string;
      home: number;
      settled: number;
      generation: number;
      born: number;
      alive: number;
      eligible: number;
      parents: number;
      speed: number;
      sight: number;
      threshold: number;
      turn: number;
    }
  >();
  const pools = new Map<string, Animal[][]>();
  for (const a of all) {
    if (a.born > tick) continue;
    const species = a.species ?? "grazer",
      home = a.home ?? zone(a.x),
      settled = locations.get(a.id) ?? home,
      generation = a.generation;
    const key = [species, home, settled, generation].join("/");
    const g = groups.get(key) ?? {
      species,
      home,
      settled,
      generation,
      born: 0,
      alive: 0,
      eligible: 0,
      parents: 0,
      speed: 0,
      sight: 0,
      threshold: 0,
      turn: 0,
    };
    groups.set(key, g);
    g.born++;
    const mature = Math.max(
      start + 1,
      a.born + (species === "hunter" ? 1000 : 600),
    );
    if (mature <= tick && (!a.died || a.died > mature)) {
      g.eligible++;
      if (parents.has(a.id)) g.parents++;
    }
    if (!pools.has(species)) pools.set(species, [[], []]);
    if (a.died && a.died <= tick) continue;
    g.alive++;
    pools.get(species)![settled].push(a);
    for (const k of traits) g[k] += a[k];
  }
  const mean = (arr: Animal[], k: (typeof traits)[number]) =>
    arr.reduce((s, a) => s + a[k], 0) / arr.length;
  return {
    count: events.length,
    individuals: new Set(events.map((m) => m.id)).size,
    eligible: tracked.length,
    survived: tracked.filter((m) => {
      const a = byId.get(m.id);
      return a && (!a.died || a.died > m.tick + 1000);
    }).length,
    observing: events.length - tracked.length,
    distances: Array.from(pools, ([species, [a, b]]) => ({
      species,
      west: a.length,
      east: b.length,
      distance:
        a.length && b.length
          ? Math.sqrt(
              traits.reduce(
                (s, k, i) =>
                  s + ((mean(a, k) - mean(b, k)) / [13, 10, 50, 1][i]) ** 2,
                0,
              ) / 4,
            )
          : null,
    })),
    groups: Array.from(groups.values(), (g) => ({
      ...g,
      speed: g.alive ? g.speed / g.alive : null,
      sight: g.alive ? g.sight / g.alive : null,
      threshold: g.alive ? g.threshold / g.alive : null,
      turn: g.alive ? g.turn / g.alive : null,
    })),
  };
}
