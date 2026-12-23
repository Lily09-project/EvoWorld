import { DAY, type Animal, type RecordRow } from "./engine.ts";
import type { Frame } from "./session.ts";

export const ratio = (value: number, n: number) => (n ? value / n : null);
const sum = (
  days: RecordRow[],
  key: "births" | "deaths" | "added" | "eaten" | "removed" | "recycled",
) => days.reduce((v, r) => v + (r[key] ?? 0), 0);
function median(values: number[]) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const i = values.length >> 1;
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}
export function aggregate(days: RecordRow[]) {
  const exposure = days.reduce((s, r) => s + r.count - r.births + r.deaths, 0);
  const births = sum(days, "births"),
    deaths = sum(days, "deaths");
  return {
    exposure,
    births,
    deaths,
    birthRate: ratio(100 * births, exposure),
    deathRate: ratio(100 * deaths, exposure),
    added: sum(days, "added"),
    eaten: sum(days, "eaten"),
    removed: sum(days, "removed"),
    recycled: sum(days, "recycled"),
  };
}
export function familySuccess(all: Animal[], start: number, end: number) {
  const parents = new Set(
    all
      .filter((a) => a.parent && a.born > start && a.born <= end)
      .map((a) => a.parent),
  );
  const eligible = all.filter((a) => {
    const mature = a.born + (a.species === "hunter" ? 5 : 3) * DAY;
    return (
      Math.max(start + 1, mature) <= end &&
      (!a.died || a.died > Math.max(start + 1, mature))
    );
  });
  const success = eligible.filter((a) => parents.has(a.id)).length;
  return {
    success,
    eligible: eligible.length,
    rate: ratio(success * 100, eligible.length),
    observing: eligible.filter((a) => !a.died || a.died > end).length,
  };
}
export const speedBins = [3, 6, 9, 12, 16];
export const sightBins = [2, 4, 6, 8, 10, 12];
function histogram(living: Animal[], key: "speed" | "sight", edges: number[]) {
  return edges
    .slice(1)
    .map(
      (hi, i) =>
        living.filter(
          (a) =>
            a[key] >= edges[i] &&
            (a[key] < hi || (i === edges.length - 2 && a[key] === hi)),
        ).length,
    );
}
export function profile(all: Animal[], start: number, end: number) {
  const living = all.filter((a) => a.born <= end && (!a.died || a.died > end));
  const dead = all.filter((a) => a.died && a.died > start && a.died <= end);
  const ageTotal = dead.reduce((n, a) => n + a.died! - a.born, 0);
  const captured = dead.filter((a) => a.captured).length;
  const starved = dead.filter((a) => !a.captured && a.energy <= 0).length;
  const byId = new Map(all.map((a) => [a.id, a]));
  const groups = new Map<string, Animal[]>();
  const species = new Map<string, Animal[]>();
  for (const a of living) {
    const kind =
      a.species === "hunter"
        ? "獵手"
        : a.species === "grazer"
          ? "草食者"
          : "經典";
    const key = kind + " G" + a.generation;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
    if (!species.has(kind)) species.set(kind, []);
    species.get(kind)!.push(a);
  }
  const generations = Array.from(groups, ([name, group]) => {
    function change(key: "speed" | "sight") {
      return median(
        group.flatMap((a) => {
          const parent = byId.get(a.parent);
          return parent ? [a[key] - parent[key]] : [];
        }),
      );
    }
    return {
      name,
      n: group.length,
      speed: median(group.map((a) => a.speed)),
      sight: median(group.map((a) => a.sight)),
      speedDiff: change("speed"),
      sightDiff: change("sight"),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "zh-TW", { numeric: true }));
  const diversity = Array.from(species, ([name, group]) => {
    const types = new Set(
      group.map((a) => [a.speed, a.sight, a.threshold, a.turn].join("/")),
    ).size;
    const neural = group.filter((a) => a.weights.length);
    return {
      name,
      n: group.length,
      types,
      percent: (100 * types) / group.length,
      networks: neural.length
        ? new Set(neural.map((a) => a.weights.join("/"))).size
        : null,
    };
  });
  return {
    survivors: living.length,
    deaths: dead.length,
    captured,
    starved,
    aged: dead.length - starved - captured,
    life: ratio(ageTotal / DAY, dead.length),
    reproduction: familySuccess(all, start, end),
    generations,
    diversity,
    speed: histogram(living, "speed", speedBins),
    sight: histogram(living, "sight", sightBins),
  };
}

export function observation(
  world: Frame,
  all: Animal[],
  first: number,
  last: number,
  family: number,
) {
  const rows = world.history.filter((r) => r.day >= first && r.day <= last);
  const days = rows.filter((r) => r.day > first);
  const finishedEarly = world.done && world.tick < last * DAY;
  const end =
    world.done && world.tick < (last + 1) * DAY
      ? world.tick
      : Math.min(world.tick, last * DAY);
  const start = first * DAY;
  const members = family ? all.filter((a) => a.family === family) : all;
  const details = profile(end < start ? [] : members, start, end);
  return {
    rows,
    details,
    totals: aggregate(days),
    end,
    start,
    finishedEarly,
    known: world.tick >= start || world.animals.length === 0,
  };
}
export function familySeries(
  all: Animal[],
  first: number,
  last: number,
  family: number,
  world: Frame,
) {
  const changes = Array.from({ length: last - first + 1 }, (_, i) => ({
    day: first + i,
    count: 0,
    births: 0,
    deaths: 0,
  }));
  let count = 0;
  for (const a of all) {
    if (family && a.family !== family) continue;
    if (a.born <= first * DAY && (!a.died || a.died > first * DAY)) count++;
    const b = Math.ceil(a.born / DAY) - first;
    const d = Math.ceil((a.died ?? Infinity) / DAY) - first;
    if (b > 0 && changes[b]) changes[b].births++;
    if (d > 0 && changes[d]) changes[d].deaths++;
  }
  return changes.map((r) => {
    const initial = count;
    count += r.births - r.deaths;
    const measured = r.day * DAY <= world.tick;
    return {
      ...r,
      initial,
      count: measured || world.animals.length === 0 ? count : null,
      measured,
    };
  });
}
export function contrast(
  a: number | null | undefined,
  b: number | null | undefined,
) {
  return a == null || b == null ? null : b - a;
}
