import { copyWorld } from "./archive.ts";
import {
  advance,
  apply,
  create,
  CROWD,
  defaults,
  DAY,
  limitOf,
} from "./engine.ts";
import type { Action, Config, World } from "./engine.ts";
export type Log = {
  version: 1;
  engine?: string;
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
    ![undefined, true].includes(input.config.daily) ||
    (input.config.daily && !input.config.seasonal) ||
    ![undefined, true, false].includes(input.config.ecology) ||
    ![
      input.config.seasonal,
      input.config.corridor,
      input.config.disasters,
      input.config.migrate,
    ].every((v) => v === undefined || typeof v === "boolean") ||
    (input.config.seasonal && (!input.config.ecology || input.config.brain)) ||
    (input.config.ecology
      ? input.engine !==
          (input.config.daily
            ? "1.3.0"
            : input.config.seasonal
              ? "1.2.0"
              : "1.1.0") || input.config.count < 2
      : input.engine !== undefined && input.engine !== "1.0.0") ||
    ![undefined, "grass", "sparse", "oasis"].includes(input.config.habitat) ||
    ![undefined, true, false].includes(input.config.clone) ||
    ![undefined, 0.05, 0.1].includes(input.config.sightCost) ||
    !int(input.tick, 0, 2000000) ||
    !int(input.config.seed, 0, 2147483647) ||
    ![undefined, true, false].includes(input.config.crowd) ||
    (input.config.crowd && (input.config.ecology || input.config.brain)) ||
    !int(input.config.count, 1, input.config.crowd ? CROWD.start : 500) ||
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
      !(
        input.config.seasonal
          ? ["feed", "clear", "rain", "corridor", "fire", "drought"]
          : ["feed", "clear", "rain"]
      ).includes(c.kind) ||
      (["corridor", "drought", "fire"].includes(c.kind) && c.value === 0.5) ||
      (c.kind === "fire" && c.value !== 1) ||
      ![0, 0.5, 1].includes(c.value) ||
      c.y > 100 ||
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
  return {
    version: 1,
    engine: config.daily
      ? "1.3.0"
      : config.seasonal
        ? "1.2.0"
        : config.ecology
          ? "1.1.0"
          : "1.0.0",
    config,
    tick: 0,
    fork: null,
    commands: [],
  };
}
export type Snapshot = { tick: number; offset: number; worlds: World[] };
export function checkpoint(
  worlds: World[],
  tick: number,
  offset: number,
): Snapshot {
  return {
    tick,
    offset,
    worlds: worlds.map(copyWorld),
  };
}
/** Rebuilds a log from its seed or from a checkpoint. `passed` is called after every simulated day. */
export function replay(
  log: Log,
  point?: Snapshot,
  passed?: (worlds: World[], tick: number, offset: number) => void,
) {
  validate(log);
  const worlds = point
    ? checkpoint(point.worlds, point.tick, point.offset).worlds
    : [create(log.config)];
  let at = point?.tick ?? 0,
    used = point?.offset ?? 0;
  const run = (until: number) => {
    while (at < until) {
      at = passed ? Math.min(until, (Math.floor(at / DAY) + 1) * DAY) : until;
      worlds.forEach((w) => advance(w, at));
      passed?.(worlds, at, used);
    }
  };
  // A fork is recorded by the first B intervention, after any same-tick A edits.
  for (const command of log.commands.slice(point?.offset ?? 0)) {
    run(command.tick);
    if (command.side === 1 && !worlds[1]) worlds.push(copyWorld(worlds[0]));
    apply(worlds[command.side], command);
    used++;
  }
  run(log.tick);
  return worlds;
}
export function finished(w: World) {
  return w.animals.length === 0 || w.animals.length >= limitOf(w);
}
export function frame(w: World, detail = false) {
  const e = w.env;
  return {
    env: e
      ? {
          ...e,
          total: e.total,
          latestFire: e.fires.at(-1),
          last: e.migrations.findLast((m) => m.reason !== "撤離"),
          migrations: detail ? e.migrations : [],
          fires: detail ? e.fires : [],
          droughts: detail ? e.droughts : [],
        }
      : undefined,
    ecology: w.ecology,
    tick: w.tick,
    rain: w.rain,
    animals: w.animals,
    history: w.history,
    events: w.events,
    food: Uint16Array.from(w.food),
    births: w.births,
    deaths: w.deaths,
    done: finished(w),
    day: w.tick / DAY,
  };
}
export type Frame = ReturnType<typeof frame>;
