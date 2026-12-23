import { historyOf, copyWorld } from "./archive.ts";
import {
  create,
  apply,
  step,
  ledger,
  type Animal,
  type World,
} from "./engine.ts";
import { finished, type Snapshot, type Log } from "./session.ts";

// One index per worker world. Checkpoints do not retain this derived data.
const indexes = new WeakMap<World, Pedigree>();
export function indexOfWorld(w: World) {
  let index = indexes.get(w);
  if (!index) {
    index = new Pedigree();
    indexes.set(w, index);
  }
  return index;
}
export type Member = Pick<
  Animal,
  | "id"
  | "parent"
  | "generation"
  | "born"
  | "died"
  | "species"
  | "family"
  | "captured"
  | "energy"
>;
function brief(a: Animal): Member {
  const {
    id,
    parent,
    generation,
    born,
    died,
    species,
    family,
    captured,
    energy,
  } = a;
  return {
    id,
    parent,
    generation,
    born,
    died,
    species,
    family,
    captured,
    energy,
  };
}
class Pedigree {
  private rows: number[][] = [];
  private offset = 0;
  append(deaths: Animal[]) {
    for (const a of deaths) (this.rows[a.family] ??= []).push(this.offset++);
  }
  query(w: World, id: number) {
    const archive = historyOf(w);
    if (this.offset < archive.length) this.append(archive.since(this.offset));
    const roster = Array.from({ length: w.config.count }, (_, i) => ({
      id: i + 1,
      alive: 0,
      total: this.rows[i + 1]?.length ?? 0,
      species: undefined as Animal["species"],
    }));
    for (const f of roster)
      if (f.total) f.species = archive.read(this.rows[f.id][0])!.species;
    for (const a of w.animals) {
      const f = roster[a.family - 1];
      f.alive++;
      f.total++;
      f.species = a.species;
    }
    const selected = w.animals.find((a) => a.id === id) ?? archive.find(id);
    if (!selected) throw Error("unknown id");
    const family = selected.family;
    const members = (this.rows[family] ?? []).map((i) =>
      brief(archive.read(i)!),
    );
    for (const a of w.animals) if (a.family === family) members.push(brief(a));
    members.sort((a, b) => a.id - b.id);
    const parent = selected.parent
      ? (w.animals.find((a) => a.id === selected.parent) ??
        archive.find(selected.parent))
      : undefined;
    return { members, selected, parent, roster, tick: w.tick };
  }
}
export type Tree = ReturnType<Pedigree["query"]>;
export function ancestralPath(members: Member[], id: number) {
  const byId = new Map(members.map((m) => [m.id, m]));
  const path: Member[] = [];
  for (let a = byId.get(id); a; a = byId.get(a.parent)) path.push(a);
  return path.reverse();
}
export async function account(
  log: Log,
  marks: Snapshot[],
  side: number,
  target: Animal,
  until: number,
  progress: (done: number, total: number) => boolean,
) {
  const point = marks.findLast((p) => p.tick <= target.born);
  let branch = side === 1 && point?.worlds[1] ? 1 : 0;
  const w = point ? copyWorld(point.worlds[branch]) : create(log.config);
  const start = w.tick,
    end = target.died ?? until;
  let cursor = point?.offset ?? 0;
  const t = ledger(target.id);
  const route: { tick: number; x: number; y: number }[] = [];
  function record() {
    if (
      !w.env ||
      w.tick < target.born ||
      ((w.tick - target.born) % 20 !== 0 && w.tick !== end)
    )
      return;
    const a =
      w.tick === end ? target : w.animals.find((a) => a.id === target.id);
    if (a) route.push({ tick: w.tick, x: a.x, y: a.y });
  }
  record();
  while (w.tick < end) {
    if (finished(w)) throw Error("incomplete");
    // On B, replay A up to the first B command, preserving same-tick ordering.
    while (
      cursor < log.commands.length &&
      log.commands[cursor].tick === w.tick
    ) {
      const c = log.commands[cursor++];
      if (side === 1 && c.side === 1) branch = 1;
      if (c.side === branch) apply(w, c);
    }
    step(w, w.tick >= target.born ? t : undefined);
    record();
    if ((w.tick - start) % 500 === 0) {
      if (!progress(w.tick - start, end - start)) return;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  const initial = target.parent ? 40 : 60;
  const residual = target.died && log.config.ecology ? target.energy / 2 : 0;
  const error =
    initial +
    t.food +
    t.hunt -
    t.escape -
    t.basal -
    t.move -
    t.vision -
    t.birth -
    t.loss -
    target.energy;
  return {
    ...t,
    route,
    start,
    end,
    initial,
    residual,
    error,
    final: target.energy,
  };
}
export type Account = NonNullable<Awaited<ReturnType<typeof account>>>;
