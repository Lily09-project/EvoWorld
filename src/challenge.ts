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
) {
  const score =
    Math.floor((Math.min(tick, challengeEnd) / challengeEnd) * 60) +
    Math.min(30, Math.floor(count / 5)) +
    Math.floor((10 * remaining) / levels[level].feeds);
  const won = tick >= challengeEnd && count > 0;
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
