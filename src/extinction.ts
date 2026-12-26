import { DAY, type Animal } from "./engine.ts";
import type { Species } from "./ecology.ts";

export const causeLabels = {
  energy: "能量耗盡",
  hunted: "遭捕食",
  age: "壽終",
};
export type Cause = keyof typeof causeLabels;
export type Deaths = Record<Cause, number>;
export const speciesLabels = { grazer: "草食者", hunter: "獵手" };
export const lookback = 10 * DAY;
export const causeOf = (a: Pick<Animal, "captured" | "energy">): Cause =>
  a.captured ? "hunted" : a.energy <= 0 ? "energy" : "age";

function count(dead: Animal[]) {
  const deaths: Deaths = { energy: 0, hunted: 0, age: 0 };
  for (const a of dead) deaths[causeOf(a)]++;
  return deaths;
}
const kinds: Species[] = ["grazer", "hunter"];
const aliveAt = (all: Animal[], tick: number) =>
  all.filter((a) => a.born <= tick && (a.died ?? Infinity) > tick).length;

export type Totals = {
  start: number;
  births: number;
  deaths: Deaths;
  alive: number;
  // Days lived by every member together, so rates can be given per animal.
  lived: number;
};
export function totals(all: Animal[], end: number) {
  return Object.fromEntries(
    kinds.map((kind) => {
      const own = all.filter((a) => a.species === kind);
      const dead = own.filter((a) => a.died !== undefined);
      return [
        kind,
        {
          start: own.filter((a) => !a.parent).length,
          births: own.filter((a) => a.parent).length,
          deaths: count(dead),
          alive: own.length - dead.length,
          lived: own.reduce((s, a) => s + (a.died ?? end) - a.born, 0) / DAY,
        },
      ];
    }),
  ) as Record<Species, Totals>;
}

export type Loss = {
  species: Species;
  tick: number;
  last: {
    id: number;
    family: number;
    generation: number;
    born: number;
    cause: Cause;
  };
  // The final ten days, or everything when the species lasted less than that.
  from: number;
  start: number;
  births: number;
  deaths: Deaths;
  lastBirth: number | null;
  // The other species when the final days began and when they ended.
  others: [number, number];
  kills: number;
};
// Describes how each lost species ended, using only recorded births and deaths.
export function losses(all: Animal[]): Loss[] {
  return kinds.flatMap((species) => {
    const own = all.filter((a) => a.species === species);
    if (!own.length || own.some((a) => a.died === undefined)) return [];
    const last = own.reduce((p, a) =>
      a.died! > p.died! || (a.died === p.died && a.id > p.id) ? a : p,
    );
    const tick = last.died!,
      from = Math.max(0, tick - lookback);
    const others = all.filter((a) => a.species !== species);
    const born = own.filter((a) => a.parent).map((a) => a.born);
    return [
      {
        species,
        tick,
        last: {
          id: last.id,
          family: last.family,
          generation: last.generation,
          born: last.born,
          cause: causeOf(last),
        },
        from,
        start: aliveAt(own, from),
        births: born.filter((t) => t > from).length,
        deaths: count(own.filter((a) => a.died! > from)),
        lastBirth: born.length ? Math.max(...born) : null,
        others: [aliveAt(others, from), aliveAt(others, tick)],
        kills: all.filter(
          (a) => a.captured && a.died! > from && a.died! <= tick,
        ).length,
      },
    ];
  });
}

const day = (tick: number) => (tick / DAY).toFixed(1);
export function explain(loss: Loss) {
  const other = loss.species === "hunter" ? "grazer" : "hunter";
  const deaths = (Object.keys(causeLabels) as Cause[])
    .filter((k) => loss.deaths[k])
    .map((k) => loss.deaths[k] + " 隻" + causeLabels[k]);
  return [
    `${speciesLabels[loss.species]}在第 ${day(loss.tick)} 天消失。`,
    `${loss.from ? "最後十天開始時剩" : "一開始有"} ${loss.start} 隻，之後出生 ${loss.births} 隻，${deaths.join("、")}。`,
    loss.lastBirth === null
      ? "全程沒有出生。"
      : `最後一次出生在第 ${day(loss.lastBirth)} 天。`,
    `同期${speciesLabels[other]}從 ${loss.others[0]} 隻變成 ${loss.others[1]} 隻，共 ${loss.kills} 隻草食者遭捕食。`,
    `最後一隻是 #${loss.last.id}（家系 #${loss.last.family}，第 ${loss.last.generation} 代），死因：${causeLabels[loss.last.cause]}。`,
  ].join("");
}
