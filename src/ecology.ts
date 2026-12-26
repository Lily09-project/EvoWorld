import { terrain, growth, clearPath } from "./terrain.ts";
import { DAY, W, H, land, random } from "./engine.ts";
import type { Animal, World } from "./engine.ts";

export type Species = "grazer" | "hunter";
export type Ecology = {
  initial: number;
  input: number;
  removed: number;
  heat: number;
  compensation: number;
  soil: number;
  recycled: number;
  kills: number;
  escapes: number;
};
const PLANT = 18;
const stock = (w: World) =>
  w.animals.reduce((sum, a) => sum + a.energy, PLANT * w.food.size);

export function initialize(w: World) {
  w.ecology = {
    initial: stock(w),
    input: 0,
    removed: 0,
    heat: 0,
    compensation: 0,
    soil: 0,
    recycled: 0,
    kills: 0,
    escapes: 0,
  };
  // Interleave founders instead of assigning one contiguous genetic cohort.
  const hunters =
    w.animals.length < 2 ? 0 : Math.max(1, Math.round(w.animals.length / 12));
  w.animals.forEach((a, i) => {
    a.species =
      Math.floor(((i + 1) * hunters) / w.animals.length) >
      Math.floor((i * hunters) / w.animals.length)
        ? "hunter"
        : "grazer";
  });
}
export function balance(w: World) {
  const e = w.ecology!;
  return e.initial + e.input - e.removed - e.heat - e.soil - stock(w);
}
export function editPlants(w: World, delta: number) {
  if (delta > 0) w.ecology!.input += delta * PLANT;
  else w.ecology!.removed -= delta * PLANT;
}
export const beginStep = editPlants;
// Repeated tiny movement costs otherwise drift after millions of updates.
function dissipate(e: Ecology, cost: number) {
  const delta = cost - e.compensation;
  const total = e.heat + delta;
  e.compensation = total - e.heat - delta;
  e.heat = total;
}
export function spend(w: World, a: Animal, amount: number) {
  const burn = Math.min(a.energy, amount);
  dissipate(w.ecology!, burn);
  a.energy -= burn;
}
export function graze(w: World, a: Animal) {
  if (a.species !== "grazer") throw Error("Only grazers can eat plants");
  const gain = Math.min(120 - a.energy, PLANT);
  a.energy += gain;
  dissipate(w.ecology!, PLANT - gain);
}
export function canBreed(a: Animal, age: number) {
  return (
    a.energy >= a.threshold &&
    (a.species === "hunter"
      ? age >= 5 * DAY && a.energy >= 92
      : a.species === "grazer" && age >= 3 * DAY)
  );
}

type Chase = { hunter: Animal; prey: Animal; d: number };
const distance = (a: Animal, b: Animal) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
// Sensor radius is at most 12. Each hunt therefore needs only nine bins.
export function steer(w: World, onEscape?: (a: Animal, cost: number) => void) {
  const bins = new Map<number, Animal[]>();
  const bin = (a: Animal) => Math.floor(a.x / 12) + 16 * Math.floor(a.y / 12);
  for (const a of w.animals)
    if (a.species === "grazer") {
      const key = bin(a);
      const group = bins.get(key);
      if (group) group.push(a);
      else bins.set(key, [a]);
    }
  const hunts: Chase[] = [];
  const danger = new Map<Animal, Chase>();
  for (const hunter of w.animals) {
    if (hunter.species !== "hunter") continue;
    hunter.target = -1;
    hunter.v = hunter.speed * 0.65;
    let prey: Animal | undefined;
    let d = hunter.sight ** 2;
    const key = bin(hunter);
    if (hunter.energy < 96) {
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const animals = bins.get(key + y * 16 + x);
          if (!animals) continue;
          for (const b of animals) {
            const r = distance(hunter, b);
            if (r < d || (r === d && (!prey || b.id < prey.id))) {
              if (w.env && !clearPath(w, hunter, b.x, b.y)) continue;
              prey = b;
              d = r;
            }
          }
        }
    }
    if (!prey) {
      if (
        w.tick % 10 === 1 &&
        random(w.config.seed, w.tick, hunter.id, 301) < hunter.turn
      )
        hunter.angle +=
          (random(w.config.seed, w.tick, hunter.id, 302) - 0.5) * 1.6;
      continue;
    }
    hunter.angle = Math.atan2(prey.y - hunter.y, prey.x - hunter.x);
    hunter.v = hunter.speed * 1.35;
    const hunt = { hunter, prey, d };
    hunts.push(hunt);
    const prior = danger.get(prey);
    if (
      d <= (prey.sight * 0.55) ** 2 &&
      (!prior || d < prior.d || (d === prior.d && hunter.id < prior.hunter.id))
    )
      danger.set(prey, hunt);
  }
  for (const [a, { hunter }] of danger) {
    if (w.config.brain) a.fleeing = true;
    a.angle = Math.atan2(a.y - hunter.y, a.x - hunter.x);
    a.v = a.speed * 1.1;
    a.target = -1;
    onEscape?.(a, Math.min(a.energy, 2 / DAY));
    spend(w, a, 2 / DAY);
    w.ecology!.escapes++;
  }
  return hunts;
}

export function capture(
  w: World,
  hunts: Chase[],
  onCapture?: (hunter: Animal, prey: Animal) => void,
) {
  // Re-measure after movement. Equal distances go to the lower stable ID.
  const winners = new Map<Animal, Chase>();
  for (const hunt of hunts) {
    const { hunter, prey } = hunt;
    if (hunter.energy <= 0 || prey.energy <= 0 || prey.captured) continue;
    const d = distance(hunter, prey);
    if (d > 0.52 ** 2 || (w.env && !clearPath(w, hunter, prey.x, prey.y)))
      continue;
    const prior = winners.get(prey);
    if (!prior || d < prior.d || (d === prior.d && hunter.id < prior.hunter.id))
      winners.set(prey, { hunter, prey, d });
  }
  for (const [prey, { hunter }] of winners) {
    const gain = Math.min(120 - hunter.energy, prey.energy * 0.65);
    hunter.energy += gain;
    prey.energy -= gain;
    prey.captured = true;
    w.ecology!.kills++;
    onCapture?.(hunter, prey);
  }
}
export function recycle(w: World, a: Animal) {
  // Dead animals retain terminal energy for the archive, but leave live stock.
  const residual = a.energy * 0.5;
  w.ecology!.soil += residual;
  dissipate(w.ecology!, a.energy - residual);
}
export function regrow(w: World, add: (cell: number) => void) {
  const e = w.ecology!;
  if (e.soil < PLANT || w.rain <= 0) return;
  const i = Math.floor(random(w.config.seed, w.tick, 0, 303) * W * H);
  if (w.food.has(i) || !land((i % W) + 0.5, Math.floor(i / W) + 0.5)) return;
  if (w.env && !growth[terrain(w.config.seed)[i]]) return;
  add(i);
  e.soil -= PLANT;
  e.recycled++;
}
