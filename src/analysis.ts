import { DAY, type Animal } from "./engine.ts";
import type { Frame } from "./session.ts";
export const forkRain = (rain: number) => (rain === 1 ? 0.5 : 1);
export const chance = (rain: number) => Math.round(rain * 46) + "%";
export function contain(w: number, h: number, width: number, height: number) {
  const scale = Math.min(width / w, height / h);
  return [
    (width - w * scale) / 2,
    (height - h * scale) / 2,
    w * scale,
    h * scale,
  ] as const;
}
export function summary(w: Frame, dead: Animal[]) {
  const living = w.animals;
  const energy = living.reduce((n, a) => n + a.energy, 0);
  const life = dead.reduce((n, a) => n + (a.died! - a.born), 0);
  const starved = dead.filter((a) => a.energy <= 0).length;
  const captured = dead.filter((a) => a.captured).length;
  const families = new Set(living.map((a) => a.family));
  const genes = new Set(
    living.map((a) => [a.speed, a.sight, a.threshold, a.turn].join("/")),
  );
  const mean = (v: number, n: number) => (n ? (v / n).toFixed(2) : "—");
  const last = w.history.at(-1)!,
    start = w.history.at(-2);
  const rate = (v: number) =>
    start?.count ? mean(100 * v, start.count) + "%" : "—";
  return {
    energy: mean(energy, living.length),
    life: mean(life / DAY, dead.length),
    starved,
    ...(w.ecology ? { captured } : {}),
    old: dead.length - starved - captured,
    families: families.size,
    types: genes.size,
    birthRate: rate(last.births),
    deathRate: rate(last.deaths),
  };
}
export function summaryHtml(w: Frame, dead: Animal[]) {
  const s = summary(w, dead);
  return (
    "<p>存活家族 " +
    s.families +
    " · 性狀組合 " +
    s.types +
    " · 平均能量 " +
    s.energy +
    "</p><p>最近完整日出生率 " +
    s.birthRate +
    " · 死亡率 " +
    s.deathRate +
    "</p><p>死亡個體平均壽命 " +
    s.life +
    " 天 · 能量耗盡 " +
    s.starved +
    " · 壽終 " +
    s.old +
    (w.ecology ? " · 遭捕食 " + s.captured : "") +
    "</p>"
  );
}
