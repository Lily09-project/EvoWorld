import { advance, apply, create, defaults, DAY, LIMIT } from "./engine.ts";
import type { Action, Config, World } from "./engine.ts";
export type Log = {
  version: 1;
  config: Config;
  tick: number;
  fork: number | null;
  commands: (Action & { side: number })[];
};
export function validate(input: Log) {
  const int = (n: number, min: number, max: number) =>
    Number.isSafeInteger(n) && n >= min && n <= max;
  if (
    input.version !== 1 ||
    !int(input.tick, 0, 2000000) ||
    !int(input.config.seed, 0, 2147483647) ||
    !int(input.config.count, 1, 500) ||
    typeof input.config.brain !== "boolean" ||
    !Number.isFinite(input.config.mutation) ||
    input.config.mutation < 0 ||
    input.config.mutation > 1 ||
    !(input.fork === null || int(input.fork, 0, input.tick)) ||
    !Array.isArray(input.commands) ||
    input.commands.length > 10000
  )
    throw Error("無效的世界設定");
  let last = 0;
  let firstB: number | null = null;
  for (const c of input.commands) {
    if (
      !int(c.tick, last, input.tick) ||
      !int(c.side, 0, 1) ||
      !["feed", "clear", "rain"].includes(c.kind) ||
      ![0.5, 1].includes(c.value) ||
      ![c.x, c.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 160) ||
      (c.side === 1 && (input.fork === null || c.tick < input.fork))
    )
      throw Error("操作紀錄與時間軸不符");
    last = c.tick;
    if (c.side === 1 && firstB === null) firstB = c.tick;
  }
  if (input.fork !== firstB) throw Error("分岔紀錄不一致");
}
export function fresh(config = defaults): Log {
  return { version: 1, config, tick: 0, fork: null, commands: [] };
}
export function replay(log: Log) {
  validate(log);
  const worlds = [create(log.config)];
  const run = (until: number) => worlds.forEach((w) => advance(w, until));
  // A fork is recorded by the first B intervention, after any same-tick A edits.
  for (const command of log.commands) {
    run(command.tick);
    if (command.side === 1 && !worlds[1])
      worlds.push(structuredClone(worlds[0]));
    apply(worlds[command.side], command);
  }
  run(log.tick);
  return worlds;
}
export function finished(w: World) {
  return w.animals.length === 0 || w.animals.length >= LIMIT;
}
export function frame(w: World) {
  return {
    tick: w.tick,
    rain: w.rain,
    animals: w.animals,
    history: w.history,
    events: w.events,
    food: Array.from(w.food),
    births: w.births,
    deaths: w.deaths,
    done: finished(w),
    day: w.tick / DAY,
  };
}
export type Frame = ReturnType<typeof frame>;
