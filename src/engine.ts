import {
  terrain,
  index,
  growth,
  movement,
  clearPath,
  zone,
} from "./terrain.ts";
import { bridge, climate, disaster, type Environment } from "./climate.ts";
import { settle, decide, guide } from "./migration.ts";
import { attach, historyOf } from "./archive.ts";
import {
  initialize,
  editPlants,
  beginStep,
  steer,
  spend,
  graze,
  capture,
  recycle,
  canBreed,
  regrow,
  type Ecology,
  type Species,
} from "./ecology.ts";
export const W = 160,
  H = 100,
  DAY = 200,
  LIMIT = 2000,
  // A crowded world grows food sixteen times as fast, which feeds about 3,700 animals.
  CROWD = { limit: 5000, start: 3000, supply: 16 };
export const clamp = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(x, max));
export type Config = {
  crowd?: boolean;
  ecology?: boolean;
  seasonal?: boolean;
  corridor?: boolean;
  migrate?: boolean;
  disasters?: boolean;
  daily?: boolean;
  seed: number;
  count: number;
  mutation: number;
  brain: boolean;
  habitat?: "grass" | "oasis" | "sparse";
  clone?: boolean;
  sightCost?: number;
};
export const defaults: Config = {
  seed: 2048,
  count: 120,
  mutation: 0.08,
  brain: false,
};
export type Action = {
  tick: number;
  kind: "rain" | "feed" | "clear" | "fire" | "drought" | "corridor";
  value: number;
  x: number;
  y: number;
};
export type Genes = {
  speed: number;
  sight: number;
  threshold: number;
  turn: number;
};
export type Animal = Genes & {
  species?: Species;
  home?: number;
  settled?: number;
  entered?: number;
  goal?: number;
  decided?: number;
  intent?: boolean;
  captured?: boolean;
  id: number;
  family: number;
  parent: number;
  generation: number;
  born: number;
  lastBirth: number;
  x: number;
  y: number;
  angle: number;
  v: number;
  energy: number;
  target: number;
  children: number;
  weights: number[];
  decision?: number[];
  inferred?: number;
  motion?: number;
  blocked?: boolean;
  fleeing?: boolean;
  died?: number;
};
type PlantFlow = {
  added: number;
  eaten: number;
  removed: number;
  recycled: number;
};
const emptyFlow = (): PlantFlow => ({
  added: 0,
  eaten: 0,
  removed: 0,
  recycled: 0,
});
export type RecordRow = Partial<PlantFlow> & {
  hunters?: number;
  temperature?: number;
  rain?: number;
  migrations?: number;
  west?: number;
  east?: number;
  energy?: number;
  day: number;
  count: number;
  births: number;
  deaths: number;
  food: number;
  sight: number;
  speed: number;
};
export const limitOf = (w: { config: Config }) =>
  w.config.crowd ? CROWD.limit : LIMIT;
export type World = {
  studioCover?: Uint8Array;
  flow: PlantFlow;
  env?: Environment;
  ecology?: Ecology;
  config: Config;
  tick: number;
  next: number;
  rain: number;
  animals: Animal[];
  dead: Animal[];
  food: Set<number>;
  patches: Set<number>[];
  history: RecordRow[];
  events: string[];
  births: number;
  deaths: number;
};
export function random(
  seed: number,
  step: number,
  id: number,
  channel: number,
) {
  let h =
    seed ^
    Math.imul(step, 0x9e3779b1) ^
    Math.imul(id, 0x85ebca6b) ^
    Math.imul(channel, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function coast(x: number, y: number) {
  const u = (x - 80) / 74,
    v = (y - 50) / 44;
  return (
    1 -
    u * u -
    v * v +
    0.1 * Math.sin(x * 0.16 + y * 0.11) +
    0.065 * Math.cos(y * 0.36 - x * 0.07) +
    0.035 * Math.sin(x * 0.52 - y * 0.39)
  );
}
export function land(x: number, y: number) {
  if (!(x >= 1 && x < W - 1 && y >= 1 && y < H - 1)) return false;
  // The three coastal perturbations sum to at most 0.2 in absolute value.
  const radius = ((x - 80) / 74) ** 2 + ((y - 50) / 44) ** 2;
  if (radius < 0.799999) return true;
  if (radius > 1.200001) return false;
  return coast(x, y) > 0;
}
const cells = Array.from({ length: W * H }, (_, i) => i).filter((i) =>
  land((i % W) + 0.5, Math.floor(i / W) + 0.5),
);
const patch = (x: number, y: number) =>
  Math.floor(x / 10) + Math.floor(y / 10) * 16;
export function setFood(w: World, i: number, on: boolean) {
  const bucket = w.patches[patch(i % W, Math.floor(i / W))];
  if (on) {
    w.food.add(i);
    bucket.add(i);
  } else {
    w.food.delete(i);
    bucket.delete(i);
  }
}
export function nearest(w: World, a: Animal, density?: { food: number }) {
  const radius2 = a.sight * a.sight;
  let food = 0,
    best = radius2,
    target = -1;
  for (
    let by = Math.max(0, Math.floor((a.y - a.sight) / 10));
    by <= Math.min(9, Math.floor((a.y + a.sight) / 10));
    by++
  ) {
    for (
      let bx = Math.max(0, Math.floor((a.x - a.sight) / 10));
      bx <= Math.min(15, Math.floor((a.x + a.sight) / 10));
      bx++
    ) {
      for (const i of w.patches[bx + by * 16]) {
        const d =
          ((i % W) + 0.5 - a.x) ** 2 + (Math.floor(i / W) + 0.5 - a.y) ** 2;
        // Density includes food behind obstacles, even when it cannot be targeted.
        if (density && d <= radius2) food++;
        if (d < best || (d === best && (target < 0 || i < target))) {
          if (w.env && !clearPath(w, a, (i % W) + 0.5, Math.floor(i / W) + 0.5))
            continue;
          best = d;
          target = i;
        }
      }
    }
  }
  if (density) density.food = food;
  return target;
}
function report(w: World) {
  const count = w.animals.length;
  const mean = (key: "speed" | "sight" | "energy") =>
    count ? w.animals.reduce((s, a) => s + a[key], 0) / count : 0;
  w.history.push({
    day: w.tick / DAY,
    ...(w.env
      ? {
          temperature: w.env.temperature,
          rain: w.env.rain,
          migrations: w.env.daySettled,
          west: w.animals.filter((a) => a.settled === 0).length,
          east: w.animals.filter((a) => a.settled === 1).length,
        }
      : {}),
    count,
    births: w.births,
    deaths: w.deaths,
    food: w.food.size,
    ...w.flow,
    hunters: w.animals.filter((a) => a.species === "hunter").length,
    energy: mean("energy"),
    sight: mean("sight"),
    speed: mean("speed"),
  });
  if (w.history.length > 401) w.history.shift();
  if (w.env) w.env.daySettled = 0;
  w.flow = emptyFlow();
  w.births = 0;
  w.deaths = 0;
}
const oasis = cells.filter((i) =>
  [
    [45, 37],
    [84, 68],
    [114, 31],
  ].some(
    ([x, y]) => ((i % W) - x) ** 2 + (Math.floor(i / W) - y) ** 2 < 15 ** 2,
  ),
);
const supply = (c: Config) => (c.habitat === "oasis" ? oasis : cells);
export function create(config: Config = defaults): World {
  const w: World = {
    config: { ...config },
    tick: 0,
    flow: emptyFlow(),
    next: 1,
    rain: config.habitat === "sparse" ? 0.5 : 1,
    animals: [],
    dead: [],
    food: new Set(),
    patches: Array.from({ length: 160 }, () => new Set()),
    history: [],
    events: [],
    births: 0,
    deaths: 0,
  };
  const seed = config.seed;
  const t = config.seasonal ? terrain(seed) : undefined;
  if (t) {
    w.env = {
      season: "春",
      temperature: 16,
      rain: 1,
      corridor: !!config.corridor,
      droughtUntil: 0,
      droughts: [],
      total: 0,
      daySettled: 0,
      migrations: [],
      fires: [],
      crossings: 0,
      exits: 0,
    };
    climate(w);
  }
  const spawn = t ? cells.filter((i) => growth[t[i]]) : cells;
  for (const i of supply(config))
    if (
      random(seed, 0, i, 51) <
      (t ? growth[t[i]] : 1) *
        (config.habitat === "sparse"
          ? 0.009
          : config.habitat === "oasis"
            ? 0.09
            : 0.018)
    )
      setFood(w, i, true);
  for (let j = 0; j < config.count; j++) {
    const id = w.next++,
      g = (n: number) => random(seed, 0, config.clone ? 0 : j % 40, n);
    const cell = spawn[Math.floor(random(seed, 0, id, 54) * spawn.length)];
    w.animals.push({
      id,
      family: id,
      ...(t ? { home: zone(cell % W), settled: zone(cell % W) } : {}),
      parent: 0,
      generation: 1,
      born: 0,
      lastBirth: 0,
      x: (cell % W) + 0.5,
      y: Math.floor(cell / W) + 0.5,
      speed: 6 + 4 * g(1),
      sight: 4 + 4 * g(2),
      threshold: 80 + 15 * g(3),
      turn: 0.1 + 0.3 * g(4),
      angle: random(seed, 0, id, 55) * Math.PI * 2,
      energy: 60,
      target: -1,
      children: 0,
      v: 0,
      weights: config.brain
        ? Array.from({ length: 68 }, (_, i) => g(100 + i) * 2 - 1)
        : [],
    });
  }
  if (config.ecology) initialize(w);
  report(w);
  return attach(w);
}
function event(w: World, label: string) {
  w.events.unshift("第 " + (w.tick / DAY).toFixed(1) + " 天 · " + label);
  w.events.length = Math.min(w.events.length, 60);
}
function fire(w: World, x: number, y: number) {
  const t = w.studioCover ?? terrain(w.config.seed);
  let lost = 0;
  for (const i of w.food) {
    if (
      (t[i] === 1 || t[i] === 2) &&
      ((i % W) + 0.5 - x) ** 2 + (Math.floor(i / W) + 0.5 - y) ** 2 <= 144
    ) {
      setFood(w, i, false);
      lost++;
    }
  }
  w.env!.fires.push({ tick: w.tick, x, y, lost });
  w.flow.removed += lost;
  if (w.ecology) editPlants(w, -lost);
  event(w, "野火 · 損失 " + lost + " 株");
}
export function apply(w: World, action: Action) {
  if (action.kind === "fire") return fire(w, action.x, action.y);
  if (action.kind === "corridor") {
    bridge(w, !!action.value);
    event(w, action.value ? "陸橋開放" : "陸橋關閉");
    return;
  }
  if (action.kind === "drought") {
    w.env!.droughtUntil = action.value ? w.tick + 10 * DAY : 0;
    if (action.value) w.env!.droughts.push(w.tick);
    climate(w);
    event(w, action.value ? "乾旱 10 天" : "乾旱解除");
    return;
  }
  if (action.kind === "rain") {
    w.rain = action.value;
    if (w.env) climate(w);
    event(
      w,
      w.rain === 0
        ? "停止食物再生"
        : w.rain < 1
          ? "乾旱開始，食物再生減半"
          : "降雨恢復",
    );
    return;
  }
  const previousPlants = w.food.size;
  for (const cell of cells) {
    if (w.env && !growth[terrain(w.config.seed)[cell]]) continue;
    if (
      ((cell % W) + 0.5 - action.x) ** 2 +
        (Math.floor(cell / W) + 0.5 - action.y) ** 2 >
      36
    )
      continue;
    if (
      action.kind === "clear" ||
      random(w.config.seed, w.tick, cell, 56) < 0.22
    )
      setFood(w, cell, action.kind === "feed");
  }
  const delta = w.food.size - previousPlants;
  if (delta > 0) w.flow.added += delta;
  else w.flow.removed -= delta;
  if (w.ecology) editPlants(w, delta);
  event(w, action.kind === "feed" ? "補充食物" : "局部枯萎");
}
// Keep variation in browser and Node libm implementations out of the
// seasonal trajectory. Never change the legacy models' numeric precision.
const position = (v: number) => Math.round(v * 1e6) / 1e6;
const heading = (v: number) => Math.round(v * 1e7) / 1e7;
function child(w: World, a: Animal) {
  const rng = (index: number) => random(w.config.seed, w.tick, a.id, index);
  const mutate = (value: number, lo: number, hi: number, n: number) =>
    rng(n) < w.config.mutation
      ? clamp(value + (rng(n + 1) - 0.5) * (hi - lo) * 0.1, lo, hi)
      : value;
  const baby: Animal = {
    ...a,
    id: w.next++,
    decision: undefined,
    ...(w.config.brain
      ? {
          inferred: undefined,
          motion: undefined,
          blocked: false,
          fleeing: false,
        }
      : {}),
    parent: a.id,
    generation: a.generation + 1,
    born: w.tick,
    lastBirth: w.tick,
    angle: rng(60) * Math.PI * 2,
    energy: 40,
    children: 0,
    v: 0,
    target: -1,
    speed: mutate(a.speed, 3, 16, 10),
    sight: mutate(a.sight, 2, 12, 12),
    threshold: mutate(a.threshold, 65, 115, 14),
    turn: mutate(a.turn, 0, 1, 16),
    weights: a.weights.map((v, i) =>
      w.config.mutation > 0 && rng(100 + i) < 0.03
        ? clamp(v + (rng(200 + i) - 0.5) * 0.3, -3, 3)
        : v,
    ),
  };
  let x = a.x + Math.cos(baby.angle),
    y = a.y + Math.sin(baby.angle);
  if (w.env) {
    x = position(x);
    y = position(y);
  }
  if (
    w.env
      ? clearPath(w, a, x, y) && terrain(w.config.seed)[index(x, y)] !== 8
      : land(x, y)
  ) {
    baby.x = x;
    baby.y = y;
  }
  if (w.env) {
    baby.home = baby.settled =
      terrain(w.config.seed)[index(baby.x, baby.y)] === 8
        ? a.settled
        : zone(baby.x);
    delete baby.decided;
    delete baby.goal;
    delete baby.entered;
    delete baby.intent;
  }
  a.children++;
  a.lastBirth = w.tick;
  a.energy -= 45;
  if (w.ecology) w.ecology.heat += 5;
  w.births++;
  if (baby.generation > 1 && w.births === 1)
    event(
      w,
      "#" + a.id + " 誕下 #" + baby.id + "（第 " + baby.generation + " 代）",
    );
  return baby;
}
function neural(
  w: World,
  a: Animal,
  dx: number,
  dy: number,
  nearby: Animal[][],
  food: number,
) {
  const cos = Math.cos(a.angle),
    sin = Math.sin(a.angle);
  const radius2 = a.sight ** 2;
  let neighbors = 0;
  // Neighbor density saturates at six.
  scan: for (
    let by = Math.max(0, Math.floor((a.y - a.sight) / 10));
    by <= Math.min(9, Math.floor((a.y + a.sight) / 10));
    by++
  ) {
    for (
      let bx = Math.max(0, Math.floor((a.x - a.sight) / 10));
      bx <= Math.min(15, Math.floor((a.x + a.sight) / 10));
      bx++
    ) {
      const bucket = bx + 16 * by;
      if (nearby[bucket]) {
        for (const b of nearby[bucket]) {
          if (
            a !== b &&
            (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= radius2 &&
            ++neighbors === 6
          )
            break scan;
        }
      }
    }
  }
  let edge = 0;
  while (edge < a.sight && land(a.x + cos * edge, a.y + sin * edge)) edge++;
  const inputs = [
    a.energy / 120,
    (w.tick - a.born) / (60 * DAY),
    (dx * cos + dy * sin) / a.sight,
    (dy * cos - dx * sin) / a.sight,
    Number(a.target >= 0),
    Math.min(1, food / 6),
    Math.min(1, neighbors / 6),
    Math.min(1, edge / a.sight),
  ];
  const outputs = network(inputs, a.weights).outputs;
  const turn = outputs[0],
    speed = outputs[1];
  a.inferred = w.tick;
  inputs.push(turn, (speed + 1) / 2);
  a.decision = inputs;
  a.angle += turn * 0.55;
  a.v = (a.speed * (speed + 1)) / 2;
}
export function network(inputs: number[], weights: number[]) {
  if (inputs.length !== 8 || weights.length !== 68) throw Error("網路維度錯誤");
  let cursor = 0;
  const layer = (values: number[], size: number) => {
    const result = [];
    for (let i = 0; i < size; i++) {
      let sum = weights[cursor++];
      for (let j = 0; j < values.length; j++)
        sum += weights[cursor++] * values[j];
      result.push(Math.tanh(sum));
    }
    return result;
  };
  const hidden = layer(inputs, 6);
  return { hidden, outputs: layer(hidden, 2) };
}
export const cost = (a: Animal, coefficient = 0.05) =>
  3 + 0.035 * a.v ** 2 + coefficient * a.sight ** 2;
export function ledger(id: number) {
  return {
    id,
    food: 0,
    hunt: 0,
    escape: 0,
    basal: 0,
    move: 0,
    vision: 0,
    birth: 0,
    loss: 0,
  };
}
export type StepObserver = {
  adjustPace?(w:World):void;
  ate?(a:Animal):void;
  escape(a: Animal, cost: number): void;
  steer(w: World, hunts: ReturnType<typeof steer>): void;
  forage(a: Animal, distance: number): void;
  capture?(hunter: Animal, prey: Animal): void;
};
export function step(
  w: World,
  trace?: ReturnType<typeof ledger>,
  observer?: StepObserver,
) {
  if (!w.animals.length || w.animals.length >= limitOf(w)) return;
  const tick = ++w.tick,
    seed = w.config.seed;
  const t = w.env ? (w.studioCover ?? terrain(seed)) : undefined;
  if (w.env) disaster(w, (x, y) => fire(w, x, y));
  const cold = w.config.daily && tick > 12 * DAY && tick <= 15 * DAY;
  const illness = w.config.daily && tick > 20 * DAY && tick <= 24 * DAY;
  if (w.config.daily) {
    if (tick === 5 * DAY) fire(w, 35 + random(seed, tick, 0, 620) * 90, 45);
    if (tick === 12 * DAY + 1) event(w, "寒流 · 全體代謝增加 3 天");
    if (tick === 20 * DAY + 1) event(w, "疫病 · 部分個體代謝增加 4 天");
  }
  const pool = supply(w.config),
    previousPlants = w.food.size;
  for (let n = w.config.crowd ? CROWD.supply : 1; n--; ) {
    const cell = pool[Math.floor(random(seed, tick, n, 1) * pool.length)];
    if (
      random(seed, tick, n, 2) <
      (t ? Math.min(1, 0.46 * w.env!.rain * growth[t[cell]]) : 0.46 * w.rain)
    )
      setFood(w, cell, true);
  }
  w.flow.added += w.food.size - previousPlants;
  if (w.ecology) beginStep(w, w.food.size - previousPlants);
  const claims = new Map<number, { animal: Animal; d: number }>();
  // Positions stay fixed throughout the decision phase. Build at most one
  // spatial index per tick, only when an animal needs neural inference.
  let nearby: Animal[][] | undefined;
  const density = w.config.brain ? { food: 0 } : undefined;
  for (const a of w.animals) {
    if (a.species === "hunter") continue;
    if (w.config.brain) a.fleeing = false;
    if (tick % 5 === 1 || (a.target >= 0 && !w.food.has(a.target))) {
      a.target = nearest(w, a, density);
      const dx = a.target < 0 ? 0 : (a.target % W) + 0.5 - a.x,
        dy = a.target < 0 ? 0 : Math.floor(a.target / W) + 0.5 - a.y;
      if (density) {
        if (!nearby) {
          nearby = [];
          for (const b of w.animals) {
            const cell = Math.floor(b.x / 10) + 16 * Math.floor(b.y / 10);
            (nearby[cell] ??= []).push(b);
          }
        }
        neural(w, a, dx, dy, nearby, density.food);
      } else {
        a.v = a.speed;
        if (a.target >= 0) a.angle = Math.atan2(dy, dx);
        else if (tick % 10 === 1 && random(seed, tick, a.id, 3) < a.turn)
          a.angle += (random(seed, tick, a.id, 4) - 0.5) * 1.6;
      }
    }
  }
  if (w.env) {
    if (tick % 100 === 1) decide(w);
    for (const a of w.animals) if (a.goal !== undefined) guide(w, a);
  }
  observer?.adjustPace?.(w);
  const observed = trace ? w.animals.find((a) => a.id === trace.id) : undefined;
  const initial = observed?.energy;
  const hunt = w.ecology ? steer(w, observer?.escape) : undefined;
  if (hunt) observer?.steer(w, hunt);
  if (trace && observed) trace.escape += initial! - observed.energy;
  for (const a of w.animals) {
    if (t) a.angle = heading(a.angle);
    let x = a.x + (Math.cos(a.angle) * a.v) / DAY,
      y = a.y + (Math.sin(a.angle) * a.v) / DAY;
    if (t) {
      x = position(x);
      y = position(y);
    }
    const pass = t ? clearPath(w, a, x, y) : land(x, y);
    if (w.config.brain && a.species !== "hunter") {
      a.motion = pass ? Math.hypot(x - a.x, y - a.y) : 0;
      a.blocked = !pass;
    }
    if (pass) {
      if (observer && a.target >= 0)
        observer.forage(a, Math.hypot(x - a.x, y - a.y));
      a.x = x;
      a.y = y;
    } else {
      a.angle =
        (t ? a.angle + Math.PI : Math.atan2(50 - a.y, 80 - a.x)) +
        (random(seed, tick, a.id, 5) - 0.5);
      a.target = -1;
    }
    const basal = w.env
      ? 3 +
        (cold
          ? 2
          : illness && random(seed, 20 * DAY, a.id, 621) < 0.3
            ? 3
            : 0) +
        0.035 * Math.abs(w.env.temperature - 20)
      : 3;
    const factor = t ? movement[t[index(a.x, a.y)]] : 1;
    const burn = t
      ? (basal +
          0.035 * a.v ** 2 * factor +
          (w.config.sightCost ?? 0.05) * a.sight ** 2) /
        DAY
      : cost(a, w.config.sightCost) / DAY;
    if (a === observed && trace) {
      const scale = (w.ecology ? Math.min(1, a.energy / burn) : 1) / DAY;
      trace.basal += basal * scale;
      trace.move += 0.035 * a.v ** 2 * factor * scale;
      trace.vision += (w.config.sightCost ?? 0.05) * a.sight ** 2 * scale;
    }
    if (w.ecology) spend(w, a, burn);
    else a.energy -= burn;
    if (a.species === "hunter") continue;
    const i = Math.floor(a.x) + Math.floor(a.y) * W;
    if (!w.food.has(i)) continue;
    const d = ((a.x % 1) - 0.5) ** 2 + ((a.y % 1) - 0.5) ** 2;
    const prior = claims.get(i);
    if (
      d <= 0.45 ** 2 &&
      (!prior ||
        d < prior.d ||
        (d === prior.d &&
          random(seed, tick, a.id, 6) < random(seed, tick, prior.animal.id, 6)))
    )
      claims.set(i, { animal: a, d });
  }
  for (const [i, { animal }] of claims) {
    observer?.ate?.(animal);
    const before = animal.energy;
    if (w.ecology) graze(w, animal);
    else animal.energy = Math.min(120, animal.energy + 18);
    if (trace && animal === observed) trace.food += animal.energy - before;
    w.flow.eaten++;
    setFood(w, i, false);
  }
  const preHunt = observed?.energy;
  if (hunt) capture(w, hunt, observer?.capture);
  if (trace && observed) {
    const delta = observed.energy - preHunt!;
    if (delta > 0) trace.hunt += delta;
    else trace.loss -= delta;
  }
  const next: Animal[] = [];
  for (const a of w.animals) {
    const age = tick - a.born;
    if (a.energy <= 0 || age >= 60 * DAY || a.captured) {
      w.deaths++;
      a.died = tick;
      if (w.ecology) recycle(w, a);
      historyOf(w).append(a);
      if (w.deaths === 1 || w.animals.length < 6)
        event(
          w,
          "#" +
            a.id +
            (a.captured ? " 遭捕食" : a.energy <= 0 ? " 耗盡能量" : " 壽終"),
        );
      continue;
    }
    next.push(a);
    if (
      age >= 3 * DAY &&
      tick - a.lastBirth >= 2 * DAY &&
      a.energy >= a.threshold &&
      (!w.ecology || canBreed(a, age))
    ) {
      next.push(child(w, a));
      if (trace && a === observed) trace.birth += 45;
    }
  }
  w.animals = next;
  if (w.ecology)
    regrow(w, (i) => {
      w.flow.recycled++;
      setFood(w, i, true);
    });
  if (!next.length)
    event(
      w,
      "族群滅絕 · 最後離開 #" + w.dead.at(-1)!.id + " · 第 " + tick + " 步",
    );
  if (w.env) for (const a of next) settle(w, a);
  if (tick % DAY === 0) report(w);
}
export function advance(w: World, target: number) {
  const limit = limitOf(w);
  while (w.tick < target && w.animals.length && w.animals.length < limit)
    step(w);
}
