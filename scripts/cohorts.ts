import {
  create,
  defaults,
  advance,
  DAY,
  LIMIT,
  type World,
} from "../src/engine.ts";
import { writeFileSync } from "node:fs";
function quantile(a: number[], q: number) {
  if (!a.length) return null;
  a.sort((x, y) => x - y);
  const i = (a.length - 1) * q,
    f = i % 1;
  return a[Math.floor(i)] * (1 - f) + a[Math.ceil(i)] * f;
}
function stats(w: World) {
  const all = [...w.dead, ...w.animals];
  const parents = new Map(all.map((a) => [a.id, a]));
  const viable = new Map<number, number>();
  for (const a of all) {
    const p = parents.get(a.parent);
    if (p && a.born - p.born <= 10 * DAY && (a.died ?? w.tick) - a.born >= DAY)
      viable.set(p.id, (viable.get(p.id) ?? 0) + 1);
  }
  const cohort = all.filter((a) => a.parent && a.born + 11 * DAY <= w.tick);
  const split = [
    cohort.filter((a) => a.sight < 6),
    cohort.filter((a) => a.sight >= 6),
  ];
  const late = all.filter((a) => a.born > 80 * DAY);
  return {
    status:
      w.animals.length >= LIMIT
        ? "cap"
        : !w.animals.length
          ? "extinct"
          : "complete",
    tick: w.tick,
    population: w.animals.length,
    births: all.length - w.config.count,
    families: new Set(w.animals.map((a) => a.family)).size,
    types: new Set(
      all.map((a) => [a.speed, a.sight, a.threshold, a.turn].join("/")),
    ).size,
    lateSight: quantile(
      late.map((a) => a.sight),
      0.5,
    ),
    parentGap: late.length
      ? late.reduce(
          (s, a) => s + Math.abs(a.sight - parents.get(a.parent)!.sight),
          0,
        ) / late.length
      : null,
    ...Object.fromEntries(
      split.flatMap((g, i) => [
        [i ? "longN" : "shortN", g.length],
        [
          i ? "longOffspring" : "shortOffspring",
          g.reduce((s, a) => s + (viable.get(a.id) ?? 0), 0),
        ],
      ]),
    ),
  };
}
for (const mode of ["drought", "sight", "mutation"]) {
  const rows = [],
    diff: number[] = [];
  for (let seed = 3001; seed <= 3030; seed++) {
    const a = create({
      ...defaults,
      seed,
      clone: mode === "mutation",
      mutation: mode === "mutation" ? 0 : 0.08,
    });
    advance(a, 20 * DAY);
    const b = structuredClone(a);
    if (mode === "mutation") b.config.mutation = 0.08;
    if (mode === "sight") b.config.sightCost = 0.1;
    if (mode === "drought") b.rain = 0.5;
    advance(a, 100 * DAY);
    advance(b, 100 * DAY);
    const [x, y] = [stats(a), stats(b)];
    rows.push({ seed, side: "A", ...x }, { seed, side: "B", ...y });
    const key =
      mode === "sight"
        ? "lateSight"
        : mode === "mutation"
          ? "types"
          : "population";
    const l = x[key],
      r = y[key];
    if (l !== null && r !== null && x.status !== "cap" && y.status !== "cap")
      diff.push(r - l);
  }
  writeFileSync(
    "reports/" + mode + "-cohorts.csv",
    [
      Object.keys(rows[0]).join(","),
      ...rows.map((r) => Object.values(r).join(",")),
    ].join("\n") + "\n",
  );
  console.log(
    mode,
    JSON.stringify({
      pairs: diff.length,
      quartiles: [0.25, 0.5, 0.75].map((q) => quantile(diff, q)),
      positive: diff.filter((n) => n > 0).length,
      negative: diff.filter((n) => n < 0).length,
      extinct: rows.filter((r) => r.status === "extinct").length,
      cap: rows.filter((r) => r.status === "cap").length,
    }),
  );
}
