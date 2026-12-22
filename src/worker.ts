import { advance, apply, create, DAY, step } from "./engine.ts";
import { fresh, replay, frame, finished, validate } from "./session.ts";
import type { Log } from "./session.ts";
let log = fresh(),
  worlds = [create(log.config)];
let speed = 1,
  previous = performance.now(),
  fraction = 0;
const archives: Log[] = [];
let lastSent = 0;
function emit(force = false) {
  const now = performance.now();
  if (force || now - lastSent > 43) {
    self.postMessage({
      worlds: worlds.map(frame),
      config: log.config,
      speed,
      tick: log.tick,
      fork: log.fork,
      archives: archives.map((a) => a.tick),
    });
    lastSent = now;
  }
}
function restore(next: Log) {
  const rebuilt = replay(next);
  worlds = rebuilt;
  log = next;
  speed = 0;
  fraction = 0;
}
function saveBranch() {
  archives.push(structuredClone(log));
  if (archives.length > 12) archives.shift();
}
function command(
  side: number,
  kind: "feed" | "rain" | "clear",
  x = 0,
  y = 0,
  value = 1,
) {
  if (!worlds[side] || log.commands.length >= 10000)
    throw Error("無法新增操作，請確認世界或另存新檔");
  const c = { side, tick: log.tick, kind, x, y, value };
  apply(worlds[side], c);
  log.commands.push(c);
}
self.onmessage = ({ data: m }) => {
  try {
    switch (m.type) {
      case "new": {
        const next = fresh(m.config);
        validate(next);
        saveBranch();
        restore(next);
        speed = 1;
        break;
      }
      case "speed":
        speed = m.value;
        break;
      case "step":
        speed = 0;
        worlds.forEach(step);
        log.tick = Math.max(...worlds.map((w) => w.tick));
        break;
      case "fork":
        if (!worlds[1]) {
          log.fork = log.tick;
          worlds.push(structuredClone(worlds[0]));
          command(1, "rain", 0, 0, 0.5);
        }
        break;
      case "edit":
        command(m.side, m.kind, m.x, m.y, m.value);
        break;
      case "seek": {
        const at = Math.min(log.tick, m.tick);
        saveBranch();
        restore({
          ...log,
          tick: at,
          fork: log.fork !== null && log.fork <= at ? log.fork : null,
          commands: log.commands.filter((c) => c.tick <= at),
        });
        break;
      }
      case "branch": {
        const other = archives.splice(m.index, 1)[0];
        if (other) {
          saveBranch();
          restore(other);
        }
        break;
      }
      case "save":
        self.postMessage({ save: log });
        break;
      case "auto":
        self.postMessage({ auto: log });
        break;
      case "load":
        validate(m.log);
        saveBranch();
        restore(m.log);
        break;
    }
    previous = performance.now();
    emit(true);
  } catch {
    self.postMessage({ error: "無法讀取這份紀錄，請確認檔案格式與版本。" });
  }
};
setInterval(() => {
  const now = performance.now();
  fraction += (Math.min(200, now - previous) * speed * DAY) / 10000;
  previous = now;
  const steps = Math.min(Math.floor(fraction), 2000000 - log.tick);
  if (speed && log.tick >= 2000000) {
    speed = 0;
    emit(true);
  }
  if (speed && steps > 0) {
    fraction -= steps;
    for (const world of worlds) advance(world, log.tick + steps);
    log.tick = Math.max(...worlds.map((w) => w.tick));
    if (worlds.every(finished) || log.tick >= 2000000) speed = 0;
    emit(!speed);
  }
}, 16);
emit(true);
