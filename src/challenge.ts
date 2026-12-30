import { DAY, defaults, type Config } from "./engine.ts";
import { fresh } from "./session.ts";

export const challengeEnd = 100 * DAY;
export const feedLimit = 5;
export const challenges = {
  drought: { title: "長期乾旱", habitat: "oasis", rain: 0.5 },
  scarcity: { title: "食物短缺", habitat: "sparse", rain: 0 },
} as const;
export type Challenge = keyof typeof challenges;

export function challengeLog(id: Challenge) {
  const scenario = challenges[id];
  const config: Config = { ...defaults, habitat: scenario.habitat };
  const log = fresh(config);
  log.commands.push({
    side: 0,
    tick: 0,
    kind: "rain",
    x: 0,
    y: 0,
    value: scenario.rain,
  });
  return log;
}

export function challengeResult(tick: number, count: number, capped: boolean) {
  if (!count) return "族群滅絕";
  if (tick >= challengeEnd) return "挑戰成功";
  return capped ? "達族群上限，挑戰提前結束" : "進行中";
}
