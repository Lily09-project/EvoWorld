import { DAY, defaults, type Config } from "./engine.ts";
import { fresh } from "./session.ts";

export const challengeEnd = 100 * DAY;
export const levels = {
  easy: { title: "簡單", feeds: 8 },
  normal: { title: "普通", feeds: 5 },
  hard: { title: "困難", feeds: 3 },
} as const;
export type Difficulty = keyof typeof levels;
export const challenges = {
  balance: { title: "生態平衡", habitat: "grass", rain: 0.5 },
  rescue: { title: "瀕危物種救援", habitat: "grass", rain: 0.5 },
  custom: { title: "自訂挑戰", habitat: "grass", rain: 1 },
  drought: { title: "長期乾旱", habitat: "oasis", rain: 0.5 },
  scarcity: { title: "食物短缺", habitat: "sparse", rain: 0 },
  depletion: { title: "資源枯竭", habitat: "grass", rain: 0 },
  extreme: { title: "極端氣候", habitat: "grass", rain: 0.5 },
} as const;
export type Challenge = keyof typeof challenges;

export function todaySeed(date = new Date()) {
  return Number(date.toISOString().slice(0, 10).replaceAll("-", ""));
}
export function challengeLog(id: Challenge, daily?: number) {
  const scenario = challenges[id];
  const config: Config = {
    ...defaults,
    ...(id === "rescue" ? { ecology: true, count: 36 } : {}),
    ...(daily && id === "extreme" ? { seed: daily, daily: true } : {}),
    habitat: scenario.habitat,
    ...(id === "extreme"
      ? { seasonal: true, ecology: true, disasters: true }
      : {}),
  };
  const log = fresh(config);
  log.commands.push({
    side: 0,
    tick: 0,
    kind: "rain",
    x: 0,
    y: 0,
    value: scenario.rain,
  });
  if (id === "depletion")
    for (let x = 10; x < 160; x += 12)
      for (let y = 8; y < 100; y += 12)
        log.commands.push({ side: 0, tick: 0, kind: "clear", value: 1, x, y });
  if (id === "extreme")
    log.commands.push({
      side: 0,
      tick: 0,
      kind: "drought",
      value: 1,
      x: 0,
      y: 0,
    });
  return log;
}

export function challengeResult(tick: number, count: number, capped: boolean) {
  if (!count) return "族群滅絕";
  if (tick >= challengeEnd) return "挑戰成功";
  return capped ? "達族群上限，挑戰提前結束" : "進行中";
}

export function grade(
  tick: number,
  count: number,
  remaining: number,
  level: Difficulty,
  end = challengeEnd,
  success = tick >= end && count > 0,
) {
  const score =
    Math.floor((Math.min(tick, end) / end) * 60) +
    Math.min(30, Math.floor(count / 5)) +
    Math.floor((10 * remaining) / levels[level].feeds);
  const won = success;
  return {
    score,
    rank: won ? (score >= 90 ? "S" : score >= 75 ? "A" : "B") : "C",
  };
}
export function bestScore(id: Challenge, level: Difficulty, score?: number) {
  try {
    const key = "EvoWorld.best.1." + id + "." + level;
    const raw = localStorage.getItem(key);
    const best =
      raw !== null && /^([0-9]{1,2}|100)$/.test(raw) ? Number(raw) : null;
    if (score !== undefined && (best === null || score > best)) {
      localStorage.setItem(key, String(score));
      return score;
    }
    return best;
  } catch {
    return undefined;
  }
}

export type Goal = { days: number; minimum: number; food: number };
export function target(id: Challenge, custom?: Goal): Goal {
  if (id === "custom") {
    if (
      !custom ||
      ![custom.days, custom.minimum, custom.food].every(Number.isInteger) ||
      custom.days < 1 ||
      custom.days > 365 ||
      custom.minimum < 1 ||
      custom.minimum > 500 ||
      custom.food < 0 ||
      custom.food > 1000
    )
      throw Error("目標超出範圍");
    return custom;
  }
  if (id === "balance") return { days: 30, minimum: 50, food: 50 };
  if (id === "rescue") return { days: 20, minimum: 125, food: 0 };
  return { days: 100, minimum: 1, food: 0 };
}
export function verdict(
  id: Challenge,
  g: Goal,
  w: import("./engine.ts").World,
  capped: boolean,
) {
  if (!w.animals.length) return "族群滅絕";
  if (w.tick < g.days * DAY)
    return capped ? "達族群上限，挑戰提前結束" : "進行中";
  if (w.animals.length < g.minimum || w.food.size < g.food)
    return "未達生存目標";
  if (
    id === "balance" &&
    w.history
      .slice(-5)
      .some((r) => r.count < 50 || r.count > 300 || r.food < 50)
  )
    return "最後五天未能平衡";
  if (
    id === "rescue" &&
    (!w.animals.some((a) => a.species === "hunter") ||
      !w.animals.some((a) => a.species === "grazer"))
  )
    return "未能保住兩種生物";
  return "挑戰成功";
}
export function surprise(seed: number): Config {
  return {
    ...defaults,
    seed,
    seasonal: true,
    ecology: true,
    disasters: true,
    habitat: (["grass", "sparse", "oasis"] as const)[seed % 3],
    count: 40 + (Math.floor(seed / 3) % 161),
    mutation: (1 + (Math.floor(seed / 483) % 20)) / 100,
  };
}
