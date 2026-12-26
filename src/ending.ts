import { DAY, CROWD, LIMIT, type Animal } from "./engine.ts";
import type { Frame } from "./session.ts";

type Island = Pick<Frame, "tick" | "history" | "done"> & {
  animals: { length: number };
};
const day = (tick: number) => (tick / DAY).toFixed(1);

export function peakOf(w: Island) {
  return w.history.reduce(
    (best, row) => (row.count > best.count ? row : best),
    { day: 0, count: 0 },
  );
}
// Explains why a run stopped. Returns nothing while any island can continue.
export function ending(
  worlds: Island[],
  dead: { length: number; since(): Animal[] }[],
  cause: (a: Animal) => string,
  fork: number | null,
) {
  if (!worlds.length || !worlds.every((w) => w.done)) return;
  const lost = worlds.filter((w) => !w.animals.length);
  const lines = worlds.map((w, i) => {
    const name = worlds.length > 1 ? "AB"[i] + " 島" : "";
    if (w.animals.length)
      return (
        name +
        "第 " +
        day(w.tick) +
        " 天達到 " +
        (w.animals.length < CROWD.limit ? LIMIT : CROWD.limit) +
        " 隻上限，模擬停止。"
      );
    const causes = new Map<string, number>();
    for (const a of dead[i].since())
      causes.set(cause(a), (causes.get(cause(a)) ?? 0) + 1);
    const [reason, count] = [...causes].sort((a, b) => b[1] - a[1])[0] ?? [];
    const peak = peakOf(w);
    return (
      name +
      "第 " +
      day(w.tick) +
      " 天最後一隻離開。共 " +
      dead[i].length +
      " 隻生活過，" +
      (w.history.length > 400 ? "近 400 天" : "") +
      "每日紀錄最多 " +
      peak.count +
      " 隻（第 " +
      peak.day +
      " 天）。" +
      (count
        ? "最常見死因：" +
          reason +
          "，占 " +
          Math.round((count / dead[i].length) * 100) +
          "%。"
        : "")
    );
  });
  // Going back must keep a second island, so never return to before the fork.
  const last = lost.reduce<Island | undefined>(
    (a, b) => (a && a.tick >= b.tick ? a : b),
    undefined,
  );
  const back = Math.max(fork ?? 0, last ? peakOf(last).day * DAY : 0);
  return {
    title: !lost.length
      ? "族群達到上限"
      : lost.length === worlds.length
        ? "族群已滅絕"
        : "AB"[worlds.indexOf(lost[0])] + " 島族群已滅絕",
    lines,
    back,
    backLabel: back ? "回到第 " + day(back) + " 天" : "回到開始",
  };
}
