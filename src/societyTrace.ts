import { DAY, ledger, type Animal } from "./engine.ts";
import { historyOf } from "./archive.ts";
import { causeOf, type Cause } from "./extinction.ts";
import { experiment, type Policy, type Trial } from "./society.ts";
import type { Species } from "./ecology.ts";

export type Person = Pick<
  Animal,
  | "id"
  | "parent"
  | "family"
  | "generation"
  | "born"
  | "speed"
  | "sight"
  | "threshold"
  | "turn"
> & { species: Species; died?: number; cause?: Cause; by?: number };
export type Census = {
  end: number;
  founders: number;
  people: Person[];
  captures: [tick: number, hunter: number, prey: number][];
};
// Everyone who ever lived in a run, and who caught whom.
export function census(
  model: Pick<ReturnType<typeof experiment>, "w" | "captures">,
): Census {
  const { w, captures } = model;
  const by = new Map(captures.map(([, hunter, prey]) => [prey, hunter]));
  return {
    end: w.tick,
    founders: w.config.count,
    captures,
    people: [...historyOf(w).since(), ...w.animals]
      .sort((a, b) => a.id - b.id)
      .map((a) => ({
        id: a.id,
        parent: a.parent,
        family: a.family,
        generation: a.generation,
        born: a.born,
        speed: a.speed,
        sight: a.sight,
        threshold: a.threshold,
        turn: a.turn,
        species: a.species!,
        ...(a.died === undefined
          ? {}
          : { died: a.died, cause: causeOf(a), by: by.get(a.id) }),
      })),
  };
}

type Change = { tick: number; kind: "born" | "died"; person: Person };
const changes = (c: Census) =>
  c.people.flatMap((person): Change[] => [
    ...(person.parent
      ? [{ tick: person.born, kind: "born" as const, person }]
      : []),
    ...(person.died === undefined
      ? []
      : [{ tick: person.died, kind: "died" as const, person }]),
  ]);
const same = ({ tick, kind, person: p }: Change) =>
  [tick, kind, p.id, p.parent, p.cause, p.by].join();
// The first step at which the two runs differ in a birth or a death.
export function firstDifference(a: Census, b: Census) {
  const sides = [changes(a), changes(b)];
  const seen = sides.map((list) => new Set(list.map(same)));
  const only = sides.map((list, i) =>
    list.filter((c) => !seen[1 - i].has(same(c))),
  );
  const tick = Math.min(...only.flat().map((c) => c.tick));
  return Number.isFinite(tick)
    ? { tick, sides: only.map((list) => list.filter((c) => c.tick === tick)) }
    : null;
}

export const measures = {
  births: "出生數",
  lived: "存活天數總和",
  alive: "期末隻數",
};
export type Measure = keyof typeof measures;
function amount(people: Person[], measure: Measure, end: number) {
  if (measure === "births") return people.filter((p) => p.parent).length;
  if (measure === "alive")
    return people.filter((p) => p.died === undefined).length;
  return people.reduce((s, p) => s + (p.died ?? end) - p.born, 0) / DAY;
}
// Both runs start from the same founders, so family differences add up to the
// difference between the runs.
export function families(
  a: Census,
  b: Census,
  species: Species,
  measure: Measure,
) {
  const sides = [a, b].map((c) => {
    const groups = new Map<number, Person[]>();
    for (const p of c.people)
      if (p.species === species)
        groups.set(p.family, [...(groups.get(p.family) ?? []), p]);
    return groups;
  });
  const rows = [...new Set(sides.flatMap((s) => [...s.keys()]))].map((id) => {
    const [before, after] = sides.map((s, i) =>
      amount(s.get(id) ?? [], measure, [a, b][i].end),
    );
    return { id, before, after, diff: after - before };
  });
  rows.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff) || p.id - q.id);
  const total = (key: "before" | "after" | "diff") =>
    rows.reduce((s, r) => s + r[key], 0);
  return {
    rows,
    before: total("before"),
    after: total("after"),
    diff: total("diff"),
  };
}

export type Moment = {
  tick: number;
  until: number;
  kind: "born" | "child" | "kill" | "fled" | "died" | Policy;
  count: number;
  others: number[];
};
export const every = 20;
// Repeats a run while watching one animal from birth to death.
export function follow(options: Trial, id: number) {
  const trace = ledger(id);
  const moments: Moment[] = [];
  const costs: Partial<Record<Policy, number>> = {};
  let steer = 0,
    given = 0,
    received = 0;
  // Repeated actions close together read as one episode.
  function note(kind: Moment["kind"], others: number[] = [], gap = 0) {
    const last = moments.findLast((m) => m.kind === kind);
    if (last && gap && model.w.tick - last.until <= gap) {
      last.until = model.w.tick;
      last.count++;
      for (const other of others)
        if (!last.others.includes(other)) last.others.push(other);
    } else
      moments.push({
        tick: model.w.tick,
        until: model.w.tick,
        kind,
        count: 1,
        others,
      });
  }
  const model = experiment(options, undefined, {
    id,
    trace,
    paid(kind, used) {
      costs[kind] = (costs[kind] ?? 0) + used;
      if (kind !== "share") steer += used;
      if (kind === "forage" || kind === "evade" || kind === "migrate")
        note(kind, [], 40);
    },
    shared: (change) => (change < 0 ? given++ : received++),
    fled: () => note("fled", [], 40),
    acted: (kind, others) => note(kind, others, 40),
  });
  const energy: (number | null)[] = [];
  let known = model.w.next - 1,
    caught = 0,
    target: Animal | undefined;
  function look() {
    const { w } = model;
    const now = w.animals.find((a) => a.id === id);
    if (!target && now) {
      target = now;
      if (now.parent) note("born", [now.parent]);
    }
    for (const a of w.animals)
      if (a.id > known && a.parent === id) note("child", [a.id]);
    known = w.next - 1;
    for (; caught < model.captures.length; caught++)
      if (model.captures[caught][1] === id)
        note("kill", [model.captures[caught][2]]);
    if (w.tick % every === 0) energy.push(now ? now.energy : null);
    return !target || now !== undefined;
  }
  look();
  while (model.w.tick < options.ticks && model.advance() && look()) {}
  if (!target) throw Error("這一場沒有 #" + id);
  // The living object keeps its final values after it leaves the world.
  const gone = target.died !== undefined;
  if (gone) {
    const killer = model.captures.find(([, , prey]) => prey === id)?.[1];
    note("died", killer ? [killer] : []);
  }
  const paid = Object.values(costs).reduce((s, v) => s + v, 0);
  const initial = target.parent ? 40 : 60;
  const account = {
    initial,
    food: trace.food,
    hunt: trace.hunt,
    received,
    basal: trace.basal,
    move: trace.move,
    vision: trace.vision,
    // The trace measures everything spent while steering, strategies included.
    escape: trace.escape - steer,
    strategy: paid,
    given,
    birth: trace.birth,
    loss: trace.loss,
    final: target.energy,
  };
  const { food, hunt, basal, move, vision, escape, birth, loss } = account;
  return {
    id,
    until: model.w.tick,
    cause: gone ? causeOf(target) : null,
    moments,
    costs,
    energy,
    account,
    error:
      initial +
      food +
      hunt +
      received -
      basal -
      move -
      vision -
      escape -
      paid -
      given -
      birth -
      loss -
      target.energy,
  };
}
export type Life = ReturnType<typeof follow>;
