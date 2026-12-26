import {
  create,
  defaults,
  step,
  DAY,
  LIMIT,
  type Animal,
  type World,
  type StepObserver,
  type ledger,
} from "./engine.ts";
import { balance, spend } from "./ecology.ts";
import { clearPath, zone } from "./terrain.ts";
import { historyOf } from "./archive.ts";
import { losses, totals } from "./extinction.ts";
export const labels = {
  forage: "覓食加速",
  evade: "避敵衝刺",
  migrate: "資源遷徙",
  flock: "同種群聚",
  share: "合作分享",
  defend: "領域防衛",
};
export type Policy = keyof typeof labels;
export type Trial = {
  seed: number;
  habitat: "grass" | "sparse" | "oasis";
  ticks: number;
  enabled: Policy[];
};
const snapshot = (a: Animal) => ({
  id: a.id,
  parent: a.parent,
  family: a.family,
  energy: a.energy,
});
type Entry = {
  tick: number;
  kind: Policy;
  before: ReturnType<typeof snapshot>[];
  after: number[];
};
const bin = (a: Animal) => Math.floor(a.x / 6) + 32 * Math.floor(a.y / 6);
const distance = (a: Animal, b: Animal) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export function neighbors(w: World) {
  const bins = new Map<number, Animal[]>();
  for (const a of w.animals) {
    const key = bin(a);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key)!.push(a);
  }
  return (a: Animal) => {
    const key = bin(a),
      others: Animal[] = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        for (const b of bins.get(key + i * 32 + j) ?? []) {
          if (
            a !== b &&
            a.species === b.species &&
            b.energy > 0 &&
            distance(a, b) <= 36 &&
            (!w.env || clearPath(w, a, b.x, b.y))
          )
            others.push(b);
        }
      }
    return others.sort(
      (p, q) => distance(a, p) - distance(a, q) || p.id - q.id,
    );
  };
}
// Follows one animal. Watching never changes the run.
export type Watch = {
  id: number;
  trace: ReturnType<typeof ledger>;
  paid(kind: Policy, used: number): void;
  shared(change: number): void;
  fled(): void;
  acted(kind: Policy, others: number[]): void;
};
export function experiment(options: Trial, count = 120, watch?: Watch) {
  const active = new Set(options.enabled);
  const w = create({
    ...defaults,
    seed: options.seed,
    count,
    ecology: true,
    seasonal: true,
    corridor: true,
    migrate: active.has("migrate"),
    habitat: options.habitat,
  });
  const events: Entry[] = [];
  const captures: [tick: number, hunter: number, prey: number][] = [];
  const costs = {
    forage: 0,
    evade: 0,
    migrate: 0,
    flock: 0,
    share: 0,
    defend: 0,
  };
  const cooldown = new Map<number, number>(),
    flee = new Set<number>();
  let hunts = 0,
    escapeEnergy = 0,
    path = 0,
    segments = 0,
    maxError = 0,
    shared = 0;
  let lastHunt: number | undefined, lastGrazer: number | undefined;
  const record = (kind: Policy, before: Entry["before"], animals: Animal[]) => {
    events.push({
      tick: w.tick,
      kind,
      before,
      after: animals.map((a) => a.energy),
    });
    if (events.length > 120) events.shift();
    if (watch && animals.some((a) => a.id === watch.id))
      watch.acted(
        kind,
        animals.filter((a) => a.id !== watch.id).map((a) => a.id),
      );
  };
  const pay = (kind: Policy, a: Animal, amount: number) => {
    const used = Math.min(amount, a.energy);
    spend(w, a, used);
    costs[kind] += used;
    if (a.id === watch?.id) watch.paid(kind, used);
    return used;
  };
  let offers: { a: Animal; targets: Animal[] }[] = [];
  const observer: StepObserver = {
    escape(a, cost) {
      flee.add(a.id);
      escapeEnergy += cost;
      if (a.id === watch?.id) watch.fled();
    },
    capture(hunter, prey) {
      captures.push([w.tick, hunter.id, prey.id]);
    },
    forage(_, d) {
      path += d;
      segments++;
    },
    steer(world, attempts) {
      hunts += attempts.length;
      if (!active.size) return;
      const groupTick = w.tick % 20 === 1;
      const nearby =
        groupTick &&
        (active.has("flock") || active.has("share") || active.has("defend"))
          ? neighbors(world)
          : null;
      const pursuing = new Set(attempts.map((h) => h.hunter.id));
      const plans: { a: Animal; kind: Policy; other?: Animal }[] = [];
      for (const a of world.animals) {
        if (a.energy <= 0) continue;
        const peers = nearby?.(a) ?? [];
        if (active.has("share") && a.energy >= 80) {
          const targets = peers
            .filter((b) => distance(a, b) <= 4 && b.energy < 60)
            .slice(0, 2);
          if (targets.length) offers.push({ a, targets });
        }
        if (flee.has(a.id)) {
          if (active.has("evade")) plans.push({ a, kind: "evade" });
          continue;
        }
        const rival =
          active.has("defend") &&
          a.home === zone(a.x) &&
          (cooldown.get(a.id) ?? 0) <= w.tick
            ? peers.find(
                (b) =>
                  b.home !== a.home &&
                  zone(b.x) === a.home &&
                  distance(a, b) <= 9,
              )
            : undefined;
        if (rival) {
          plans.push({ a, kind: "defend", other: rival });
          continue;
        }
        if (pursuing.has(a.id)) continue;
        if (a.goal !== undefined) {
          if (active.has("migrate")) plans.push({ a, kind: "migrate" });
          continue;
        }
        if (a.target >= 0) {
          if (active.has("forage")) plans.push({ a, kind: "forage" });
          continue;
        }
        const friend =
          active.has("flock") && peers.find((b) => distance(a, b) > 4);
        if (friend) plans.push({ a, kind: "flock", other: friend });
      }
      const challenged = new Set<number>();
      for (const { a, kind, other } of plans) {
        if (challenged.has(a.id)) continue;
        if (kind === "evade") {
          a.v = a.speed * 1.5;
          escapeEnergy += pay(kind, a, 2 / DAY);
        }
        if (kind === "forage") {
          a.v = a.speed * 1.25;
          pay(kind, a, 1 / DAY);
        }
        if (kind === "migrate") pay(kind, a, 0.5 / DAY);
        if (!other) continue;
        const participants = [a, other],
          before = participants.map(snapshot);
        if (kind === "defend") {
          if (
            challenged.has(other.id) ||
            flee.has(other.id) ||
            (cooldown.get(other.id) ?? 0) > w.tick
          )
            continue;
          challenged.add(other.id);
          cooldown.set(a.id, w.tick + 200);
          cooldown.set(other.id, w.tick + 200);
          other.angle = Math.atan2(other.y - a.y, other.x - a.x);
          other.target = -1;
          pay(kind, a, 0.3);
          pay(kind, other, 0.15);
        } else {
          a.angle = Math.atan2(other.y - a.y, other.x - a.x);
          pay(kind, a, 0.03);
        }
        record(kind, before, participants);
      }
    },
  };
  function advance() {
    if (!w.animals.length || w.animals.length >= LIMIT) return false;
    if (active.size) w.animals.sort((a, b) => a.id - b.id);
    flee.clear();
    offers = [];
    step(w, watch?.trace, observer);
    // Only surviving individuals settle the offers made before movement.
    const received = new Set<number>();
    for (const { a, targets } of offers as { a: Animal; targets: Animal[] }[]) {
      if (a.died || a.energy < 62.1) continue;
      const valid = targets.filter(
        (b) => !b.died && !received.has(b.id) && b.energy < 119,
      );
      if (!valid.length) continue;
      const participants = [a, ...valid],
        before = participants.map(snapshot);
      for (const b of valid) {
        received.add(b.id);
        a.energy--;
        b.energy++;
        shared++;
        if (a.id === watch?.id) watch.shared(-1);
        if (b.id === watch?.id) watch.shared(1);
      }
      pay("share", a, 0.1);
      record("share", before, participants);
    }
    const error = Math.abs(balance(w));
    if (!(error < 1e-6))
      throw Error(
        "種子 " + options.seed + " 第 " + w.tick + " 步能量誤差 " + error,
      );
    maxError = Math.max(maxError, error);
    if (
      lastHunt === undefined &&
      !w.animals.some((a) => a.species === "hunter")
    )
      lastHunt = w.tick;
    if (
      lastGrazer === undefined &&
      !w.animals.some((a) => a.species === "grazer")
    )
      lastGrazer = w.tick;
    return true;
  }
  function result() {
    const e = w.ecology!,
      env = w.env!,
      everyone = [...historyOf(w).since(), ...w.animals];
    return {
      options,
      activated: active.size && w.tick ? 1 : null,
      tick: w.tick,
      population: w.animals.length,
      outcome:
        w.animals.length >= LIMIT
          ? "上限截斷"
          : !w.animals.length
            ? "全滅"
            : lastHunt
              ? "僅草食"
              : lastGrazer
                ? "僅獵食"
                : "共存",
      hunterExtinct: lastHunt ?? null,
      grazerExtinct: lastGrazer ?? null,
      kills: e.kills,
      hunts,
      path,
      segments,
      escapeEnergy,
      escapes: e.escapes,
      settled: env.total,
      crossings: env.crossings,
      families: new Set(w.animals.map((a) => a.family)).size,
      count,
      meanSpeed: w.animals.length
        ? w.animals.reduce((s, a) => s + a.speed, 0) / w.animals.length
        : null,
      costs,
      shared,
      maxError,
      species: totals(everyone, w.tick),
      losses: losses(everyone),
      // Grazers, hunters and food plants at the end of each day.
      days: w.history.map((r) => {
        const hunters = r.hunters ?? 0;
        return [r.count - hunters, hunters, r.food];
      }),
      events,
    };
  }
  return { w, advance, result, captures };
}
export function run(options: Trial) {
  const model = experiment(options);
  while (model.w.tick < options.ticks && model.advance()) {}
  return model.result();
}
