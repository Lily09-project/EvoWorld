import { DAY } from "./engine.ts";
import { labels, run, type Policy, type Trial } from "./society.ts";
import type { Deaths, Loss, Totals } from "./extinction.ts";
import type { Species } from "./ecology.ts";

export const version = "society/2";
export const policies = Object.keys(labels) as Policy[];
export type Arm = "none" | Policy | "all";
export const arms: Arm[] = ["none", ...policies, "all"];
export const armLabels: Record<Arm, string> = {
  none: "原始行為",
  ...labels,
  all: "六項全開",
};
export const habitats = { grass: "草地", sparse: "稀疏", oasis: "綠洲" };
export type Habitat = Trial["habitat"];
export const enabledBy = (arm: Arm): Policy[] =>
  arm === "none" ? [] : arm === "all" ? policies : [arm];

export type Row = {
  seed: number;
  habitat: Habitat;
  arm: Arm;
  ticks: number;
  tick: number;
  outcome: string;
  species: Record<Species, Totals>;
  losses: Loss[];
  maxError: number;
};
export type Job = Pick<Row, "seed" | "habitat" | "arm" | "ticks">;
export function measure({ seed, habitat, arm, ticks }: Job): Row {
  const r = run({ seed, habitat, ticks, enabled: enabledBy(arm) });
  return {
    seed,
    habitat,
    arm,
    ticks,
    tick: r.tick,
    outcome: r.outcome,
    species: r.species,
    losses: r.losses,
    maxError: r.maxError,
  };
}
// A seed is finished for every strategy before the next seed starts, so a
// cancelled study still holds complete pairs.
export const jobs = (
  habitat: Habitat,
  seeds: number[],
  chosen: Arm[],
  ticks: number,
): Job[] =>
  seeds.flatMap((seed) => chosen.map((arm) => ({ seed, habitat, arm, ticks })));

// Steps until either species is gone. A run cut short by the population limit
// says nothing about the remaining time, so it has no value.
export function together(row: Row) {
  if (row.losses.length) return Math.min(...row.losses.map((l) => l.tick));
  return row.tick < row.ticks ? null : row.ticks;
}
const mean = (values: number[]) =>
  values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
function median(values: number[]) {
  const xs = values.slice().sort((a, b) => a - b),
    half = xs.length / 2;
  return (xs[Math.ceil(half) - 1] + xs[Math.floor(half)]) / 2;
}
export const lasted = (row: Row) => together(row) === row.ticks;

// Two-sided exact sign test. Ties carry no direction and are left out.
export function signTest(up: number, down: number) {
  const n = up + down;
  let term = 1,
    tail = 0;
  for (let i = 0; i <= Math.min(up, down); i++) {
    tail += term;
    term *= (n - i) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}
// Holm's step-down correction for looking at several strategies at once.
export function holm(values: number[]) {
  const order = values.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const out = Array<number>(values.length);
  let floor = 0;
  order.forEach(([p, i], rank) => {
    floor = Math.max(floor, Math.min(1, p * (values.length - rank)));
    out[i] = floor;
  });
  return out;
}
export type Verdict = "longer" | "shorter" | "unclear" | "few";
export const enough = 20;
export function compare(rows: Row[]) {
  const base = new Map(
    rows.filter((r) => r.arm === "none").map((r) => [r.seed, r]),
  );
  const table = arms.flatMap((arm) => {
    const own = rows.filter((r) => r.arm === arm);
    if (!own.length) return [];
    const known = own.filter((r) => together(r) !== null);
    const pairs = own.flatMap((r) => {
      const other = base.get(r.seed),
        a = other ? together(other) : null,
        b = together(r);
      return arm === "none" || a === null || b === null
        ? []
        : [{ seed: r.seed, a, b, diff: (b - a) / DAY }];
    });
    const longer = pairs.filter((p) => p.diff > 0).length,
      shorter = pairs.filter((p) => p.diff < 0).length;
    return [
      {
        arm,
        runs: own.length,
        known: known.length,
        lasted: known.filter(lasted).length,
        days: mean(known.map((r) => together(r)! / DAY)),
        population:
          own.reduce(
            (s, r) => s + r.species.grazer.alive + r.species.hunter.alive,
            0,
          ) / own.length,
        pairs,
        longer,
        shorter,
        same: pairs.length - longer - shorter,
        difference: mean(pairs.map((p) => p.diff)),
        p: signTest(longer, shorter),
        verdict: "few" as Verdict,
      },
    ];
  });
  const tested = table.filter((t) => t.arm !== "none");
  const adjusted = holm(tested.map((t) => t.p));
  tested.forEach((t, i) => {
    t.p = adjusted[i];
    t.verdict =
      t.pairs.length < enough
        ? "few"
        : t.p >= 0.05
          ? "unclear"
          : t.longer > t.shorter
            ? "longer"
            : "shorter";
  });
  return table;
}
// Share of seeds in which both species are still alive after each day.
export function survival(rows: Row[], ticks: number) {
  const known = rows.map(together).filter((t) => t !== null);
  return Array.from({ length: Math.floor(ticks / DAY) + 1 }, (_, day) =>
    known.length
      ? known.filter((t) => t > day * DAY || t === ticks).length / known.length
      : 0,
  );
}
export function lossSummary(rows: Row[], species: Species) {
  const found = rows.flatMap((r) =>
    r.losses
      .filter((l) => l.species === species)
      .map((l) => ({ ...l, seed: r.seed })),
  );
  if (!found.length) return null;
  const deaths: Deaths = { energy: 0, hunted: 0, age: 0 };
  for (const l of found)
    for (const k of Object.keys(deaths) as (keyof Deaths)[])
      deaths[k] += l.deaths[k];
  const average = (read: (l: Loss) => number) => mean(found.map(read))!;
  return {
    species,
    count: found.length,
    runs: rows.length,
    middle: median(found.map((l) => l.tick / DAY)),
    start: average((l) => l.start),
    births: average((l) => l.births),
    childless: found.filter((l) => !l.births).length,
    others: average((l) => l.others[0]),
    deaths,
    found: found.sort((a, b) => a.tick - b.tick || a.seed - b.seed),
  };
}
const columns = [
  "habitat",
  "seed",
  "arm",
  "ticks",
  "tick",
  "outcome",
  "together",
] as const;
export function csv(rows: Row[]) {
  const kinds: Species[] = ["grazer", "hunter"];
  const head = [
    ...columns,
    ...kinds.flatMap((k) =>
      ["start", "births", "energy", "hunted", "age", "alive", "extinct"].map(
        (c) => k + "_" + c,
      ),
    ),
    "max_error",
  ];
  const lines = rows.map((r) =>
    [
      r.habitat,
      r.seed,
      r.arm,
      r.ticks,
      r.tick,
      r.outcome,
      together(r) ?? "",
      ...kinds.flatMap((k) => {
        const s = r.species[k];
        return [
          s.start,
          s.births,
          s.deaths.energy,
          s.deaths.hunted,
          s.deaths.age,
          s.alive,
          r.losses.find((l) => l.species === k)?.tick ?? "",
        ];
      }),
      r.maxError,
    ].join(),
  );
  return [head.join(), ...lines].join("\n") + "\n";
}
