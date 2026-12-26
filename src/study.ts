import {
  create,
  advance,
  land,
  setFood,
  random,
  LIMIT,
  type World,
  type Animal,
  type Genes,
} from "./engine.ts";
import { climate } from "./climate.ts";
import { terrain, zone } from "./terrain.ts";
import { copyWorld } from "./archive.ts";

export const version = "study/2";
export type Brush = "草地" | "森林" | "乾地" | "食物" | "移除" | "個體";
export type Template = Genes & { name: string };
export type Edit = { cell: number; tool: Brush; gene?: Template };
export type Plan = {
  version: typeof version | "study/1";
  mutation2?: number;
  model: "classic" | "seasonal" | "neural";
  seeds: number[];
  rain: number[];
  steps: number;
  count: number;
  mutation: number;
  edits: Edit[];
  switchAt: number;
};
export const initial: Plan = {
  version,
  model: "classic",
  seeds: [2048, 2049, 2050],
  rain: [100, 50],
  steps: 2000,
  count: 120,
  mutation: 8,
  edits: [],
  switchAt: 0,
};
export const metrics = {
  population: "期末隻數",
  births: "出生數",
  extinct: "滅絕比例",
  speed: "期末平均速度性狀",
  survival: "500 步存活率",
  fertility: "歷史 · 500 步平均子代（最早 600 步繁殖）",
  offspring: "2,000 步平均子代",
  fast: "快速組存活率",
  slow: "慢速組存活率",
};
export type Metric = keyof typeof metrics;
export const engineVersion = "evo/1.6";
export function levels(p: Plan) {
  return p.mutation2 === undefined ? [p.mutation] : [p.mutation, p.mutation2];
}
export function jobs(p: Plan) {
  return p.seeds.flatMap((seed) =>
    levels(p).flatMap((mutation) =>
      p.rain.map((rain) => ({ seed, rain, mutation })),
    ),
  );
}
export const windows: Record<Metric, string> = {
  population: "期末 · 每次實驗",
  births: "全程累計 · 每次實驗",
  extinct: "期末 · 每次實驗",
  speed: "期末 · 存活個體",
  survival: "出生後 500 步 · 完整觀察個體",
  fertility: "出生後 500 步 · 完整觀察個體",
  offspring: "出生後 2,000 步 · 完整觀察個體",
  fast: "出生後 500 步 · 速度 ≥ 8",
  slow: "出生後 500 步 · 速度 < 8",
};
export function denominator(row: Row, m: Metric) {
  switch (m) {
    case "speed":
      return row.population;
    case "survival":
    case "fertility":
      return row.n500;
    case "offspring":
      return row.n2000;
    case "fast":
      return row.nFast;
    case "slow":
      return row.nSlow;
    default:
      return 1;
  }
}
export const templates: Template[] = [
  { name: "迅捷", speed: 12, sight: 4, threshold: 80, turn: 0.3 },
  { name: "遠視", speed: 6, sight: 10, threshold: 86, turn: 0.2 },
];
const cover = { 草地: 1, 森林: 2, 乾地: 3 };
function ensure(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
const bounded = (x: number, min: number, max: number, integer = true) =>
  Number.isFinite(x) &&
  (!integer || Number.isInteger(x)) &&
  x >= min &&
  x <= max;
export function check(input: unknown): Plan {
  const p = input as Plan;
  ensure(
    (p?.version === version || p?.version === "study/1") &&
      Object.keys(p).sort().join() ===
        Object.keys(
          p.version === version && p.mutation2 !== undefined
            ? { ...initial, mutation2: 0 }
            : initial,
        )
          .sort()
          .join(),
    "設定版本或欄位不符",
  );
  ensure(["classic", "seasonal", "neural"].includes(p.model), "未知模型");
  for (const [a, lo, hi, max, min] of [
    [p.seeds, 1, 2147483647, 60, 1],
    [p.rain, 0, 200, 8, 2],
  ] as const) {
    ensure(
      Array.isArray(a) &&
        a.length >= min &&
        a.length <= max &&
        a.every((x) => bounded(x, lo, hi)) &&
        new Set(a).size === a.length,
      "種子需 1～60 個，雨量需 2～8 組（0～200%），兩者皆為不重複整數",
    );
  }
  ensure(
    bounded(p.steps, 1, 100000) &&
      bounded(p.count, 1, 500) &&
      bounded(p.mutation, 0, 100) &&
      bounded(p.switchAt, 0, p.steps - 1),
    "步數 1～100000、族群 1～500、突變率 0～100%，干預步須小於總步數",
  );
  ensure(
    p.mutation2 === undefined ||
      (bounded(p.mutation2, 0, 100) && p.mutation2 > p.mutation),
    "第二突變率須為 0～100 的整數，且高於第一突變率",
  );
  ensure(p.steps * jobs(p).length <= 5000000, "總工作量上限 500 萬步");
  ensure(Array.isArray(p.edits) && p.edits.length <= 512, "最多 512 次編輯");
  const names = new Map<string, string>();
  let count = p.count;
  for (const e of p.edits) {
    ensure(
      e &&
        bounded(e.cell, 0, 15999) &&
        land((e.cell % 160) + 0.5, Math.floor(e.cell / 160) + 0.5),
      "位置超出陸地",
    );
    ensure(
      Object.keys(e).sort().join() ===
        (e.tool === "個體" ? "cell,gene,tool" : "cell,tool"),
      "編輯欄位不符",
    );
    ensure(
      ["食物", "移除", "個體"].includes(e.tool) ||
        (p.model === "seasonal" && Object.hasOwn(cover, e.tool)),
      "地貌僅限季節模型",
    );
    if (e.tool === "個體") {
      const g = e.gene;
      ensure(
        ++count <= 500 &&
          g &&
          Object.keys(g).sort().join() === "name,sight,speed,threshold,turn" &&
          typeof g.name === "string" &&
          /^[\p{L}\p{N}_-]{1,16}$/u.test(g.name) &&
          bounded(g.speed, 3, 16, false) &&
          bounded(g.sight, 2, 12, false) &&
          bounded(g.threshold, 65, 115, false) &&
          bounded(g.turn, 0, 1, false),
        "模板名稱 1～16 字，速度 3～16，視野 2～12，門檻 65～115，轉向 0～1，含新增個體最多 500 隻",
      );
      const values = [g.speed, g.sight, g.threshold, g.turn].join();
      ensure(
        !names.has(g.name) || names.get(g.name) === values,
        "相同模板名不能有不同參數",
      );
      names.set(g.name, values);
    }
  }
  return p;
}
export function prepare(p: Plan, seed: number, rain: number) {
  const w = create({
    seed,
    count: p.count,
    mutation: p.mutation / 100,
    brain: p.model === "neural",
    seasonal: p.model === "seasonal",
  });
  if (w.env) w.studioCover = terrain(seed).slice();
  for (const e of p.edits) {
    const i = e.cell,
      x = (i % 160) + 0.5,
      y = Math.floor(i / 160) + 0.5;
    if (w.studioCover)
      ensure(
        [1, 2, 3].includes(w.studioCover[i]),
        "種子 " + seed + " 的格 " + i + " 位於水域、通道或障礙",
      );
    if (e.tool === "個體") {
      const { name: _, ...genes } = e.gene!,
        id = w.next++;
      w.animals.push({
        ...structuredClone(w.animals[0]),
        ...genes,
        id,
        family: id,
        x,
        y,
        ...(w.env ? { home: zone(x), settled: zone(x) } : {}),
      });
    } else if (e.tool === "食物" || e.tool === "移除")
      setFood(w, i, e.tool === "食物");
    else w.studioCover![i] = cover[e.tool];
  }
  if (!p.switchAt) {
    w.rain = rain / 100;
    if (w.env) climate(w);
  }
  const first = w.history[0];
  first.count = w.animals.length;
  first.food = w.food.size;
  for (const k of ["speed", "sight"] as const)
    first[k] = w.animals.reduce((s, a) => s + a[k], 0) / first.count;
  if (w.env) first.rain = w.env.rain;
  return w;
}
export function progress(w: World, p: Plan, rain: number, to: number) {
  if (p.switchAt && w.tick < p.switchAt && to >= p.switchAt) {
    advance(w, p.switchAt);
    if (w.tick === p.switchAt) {
      w.rain = rain / 100;
      if (w.env) climate(w);
    }
  }
  advance(w, to);
  ensure(w.animals.length < LIMIT, "達族群上限，排除該列");
}
type RecordAnimal = Pick<
  Animal,
  | "id"
  | "parent"
  | "born"
  | "died"
  | "speed"
  | "generation"
  | "family"
  | "sight"
>;
export function groups(
  all: RecordAnimal[],
  end: number,
  split = 0,
  window = 500,
) {
  const births = new Map<number, number>(),
    parents = new Map(all.map((a) => [a.id, a]));
  for (const a of all) {
    const mother = parents.get(a.parent);
    if (mother && a.born - mother.born <= window)
      births.set(a.parent, (births.get(a.parent) ?? 0) + 1);
  }
  const bins = new Map<
    string,
    {
      n: number;
      survived: number;
      children: number;
      partial: number;
      alive: number;
    }
  >();
  for (const a of all) {
    for (const key of [
      "全部",
      a.speed >= 8 ? "快速" : "慢速",
      "第 " + a.generation + " 代",
      "家系 " + a.family,
      ...(split
        ? [
            a.born >= split
              ? "干預後出生"
              : a.born + window <= split
                ? "干預前完整"
                : "跨干預窗",
          ]
        : []),
    ]) {
      const b = bins.get(key) ?? {
        n: 0,
        survived: 0,
        children: 0,
        partial: 0,
        alive: 0,
      };
      if (a.died === undefined) b.alive++;
      if (a.born + window <= end) {
        b.n++;
        if (a.died === undefined || a.died - a.born >= window) b.survived++;
        b.children += births.get(a.id) ?? 0;
      } else b.partial++;
      bins.set(key, b);
    }
  }
  return Array.from(bins, ([key, v]) => ({
    key,
    ...v,
    survival: v.n ? v.survived / v.n : null,
    fertility: v.n ? v.children / v.n : null,
  }));
}
export type Row = {
  version: Plan["version"];
  mutation: number;
  n500: number;
  n2000: number;
  nFast: number;
  nSlow: number;
  end: number;
  seed: number;
  rain: number;
  tick: number;
  partial: number;
} & Record<Metric, number | null>;
export function run(
  p: Plan,
  seed: number,
  rain: number,
  mutation = p.mutation,
): Row {
  ensure(levels(p).includes(mutation), "突變率不在設定中");
  const w = prepare({ ...p, mutation }, seed, rain),
    initialCount = w.animals.length;
  progress(w, p, rain, p.steps);
  const all = [...w.animals, ...w.dead],
    population = w.animals.length;
  const list = groups(all, p.steps, p.switchAt);
  const { partial, survival, fertility } = list[0];
  const long = groups(all, p.steps, p.switchAt, 2000)[0];
  return {
    version: p.version,
    mutation,
    n500: list[0].n,
    n2000: long.n,
    nFast: list.find((b) => b.key === "快速")?.n ?? 0,
    nSlow: list.find((b) => b.key === "慢速")?.n ?? 0,
    end: p.steps,
    seed,
    rain,
    tick: w.tick,
    population,
    births: all.length - initialCount,
    partial,
    extinct: Number(!population),
    speed: population
      ? w.animals.reduce((s, a) => s + a.speed, 0) / population
      : null,
    survival,
    fertility,
    offspring: long.fertility,
    fast: list.find((b) => b.key === "快速")?.survival ?? null,
    slow: list.find((b) => b.key === "慢速")?.survival ?? null,
  };
}
export function pairs(
  p: Plan,
  rows: Row[],
  r: number,
  m: Metric,
  mutation = p.mutation,
) {
  return p.seeds.map((seed) => {
    const value = (rain: number) =>
      rows.find(
        (a) =>
          a.version === p.version &&
          a.mutation === mutation &&
          a.seed === seed &&
          a.rain === rain,
      )?.[m] ?? null;
    const a = value(p.rain[0]),
      b = value(r);
    return { seed, a, b, diff: a === null || b === null ? null : b - a };
  });
}
export function interaction(p: Plan, rows: Row[], r: number, m: Metric) {
  ensure(p.mutation2 !== undefined, "交互作用需兩種突變率");
  const high = pairs(p, rows, r, m, p.mutation2);
  return pairs(p, rows, r, m).map(({ seed, diff: a }, i) => {
    const b = high[i].diff;
    return { seed, a, b, diff: a === null || b === null ? null : b - a };
  });
}
const intervals = new Map<string, number[]>();
function quantile(xs: number[], q: number) {
  const pos = (xs.length - 1) * q,
    i = Math.floor(pos);
  return xs[i] + (xs[Math.ceil(pos)] - xs[i]) * (pos - i);
}
export function statistics(values: number[]) {
  const xs = values.slice().sort((a, b) => a - b),
    n = xs.length;
  if (!n) return null;
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd =
    n > 1
      ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1))
      : null;
  let ci: number[] | null = null;
  const key = JSON.stringify(xs);
  if (n >= 20 && intervals.has(key)) ci = intervals.get(key)!.slice();
  else if (n >= 20) {
    const means = Array.from({ length: 10000 }, (_, i) => {
      let sum = 0;
      for (let j = 0; j < n; j++)
        sum += xs[Math.floor(random(2048, i, j, 119) * n)];
      return sum / n;
    }).sort((a, b) => a - b);
    ci = [quantile(means, 0.025), quantile(means, 0.975)];
    if (intervals.size >= 128) intervals.delete(intervals.keys().next().value!);
    intervals.set(key, ci.slice());
  }
  return {
    mean,
    n,
    sd,
    q1: quantile(xs, 0.25),
    median: quantile(xs, 0.5),
    q3: quantile(xs, 0.75),
    ci,
  };
}
export function replay(p: Plan, seed: number, rain: number) {
  const cache = new Map<number, World>();
  return (target: number) => {
    ensure(bounded(target, 0, p.steps), "時間超出範圍");
    const nearest = Math.max(
      0,
      ...Array.from(cache.keys()).filter((t) => t <= target),
    );
    const w = nearest ? copyWorld(cache.get(nearest)!) : prepare(p, seed, rain);
    const interval = Math.ceil(p.steps / 8);
    while (w.tick < target && w.animals.length) {
      const next = Math.min(target, w.tick + interval - (w.tick % interval));
      progress(w, p, rain, next);
      if (w.tick % interval === 0 && !cache.has(w.tick))
        cache.set(w.tick, copyWorld(w));
    }
    return w;
  };
}
