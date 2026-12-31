import { copyWorld, historyOf } from "./archive.ts";
import { indexOfWorld, account } from "./pedigree.ts";
let token = 0;
import { forkRain } from "./analysis.ts";
import {
  advance,
  apply,
  create,
  DAY,
  type Action,
  defaults,
} from "./engine.ts";
import {
  checkpoint,
  type Snapshot,
  fresh,
  replay,
  frame,
  finished,
  validate,
} from "./session.ts";
import type { Log } from "./session.ts";
import { canPack, know, pack, type Known } from "./packed.ts";
import {
  target,
  verdict,
  challenges,
  challengeLog,
  levels,
  type Difficulty,
  type Challenge,
} from "./challenge.ts";
let log = fresh(),
  worlds = [create(log.config)];
let speed = 1,
  previous = performance.now(),
  fraction = 0;
const archives: Log[] = [];
let lastSent = 0;
let marks: Snapshot[] = [],
  sent: number[] = [],
  known: Known[] = [];
let level: Difficulty = "normal";
let challenge: Challenge | null = null;
let goal = target("drought");
const outcome = () => verdict(challenge!, goal, worlds[0], finished(worlds[0]));
function mark() {
  if (log.tick && log.tick % (5 * DAY) === 0) {
    marks.push(checkpoint(worlds, log.tick, log.commands.length));
    if (marks.length > 20) marks.shift();
  }
}
// A deadline keeps the worker answering clicks when a large population cannot keep up with the clock.
function progress(to: number, deadline = Infinity) {
  if (challenge) to = Math.min(to, goal.days * DAY);
  while (
    log.tick < to &&
    !worlds.every(finished) &&
    performance.now() < deadline
  ) {
    const end = Math.min(
      to,
      (Math.floor(log.tick / (5 * DAY)) + 1) * 5 * DAY,
      deadline < Infinity ? log.tick + 4 : to,
    );
    worlds.forEach((w) => advance(w, end));
    log.tick = Math.max(...worlds.map((w) => w.tick));
    mark();
  }
}

function emit(force = false, analysis = false, environment = false) {
  const now = performance.now();
  if (force || now - lastSent > 43) {
    const blocks: ArrayBuffer[] = [];
    const message = {
      worlds: worlds.map((w, i) => {
        const dead = historyOf(w).since(sent[i] ?? 0);
        indexOfWorld(w).append(dead);
        const reset = sent[i] === undefined;
        const view =
          force || reset || !canPack(w)
            ? frame(w, environment)
            : pack(w, known[i]);
        blocks.push(view.food.buffer);
        if ("moved" in view) blocks.push(view.moved.buffer);
        return { ...view, reset, dead };
      }),
      config: log.config,
      ...(environment ? { environment: log } : {}),
      ...(analysis ? { commands: log.commands, engine: log.engine } : {}),
      speed,
      tick: log.tick,
      fork: log.fork,
      edits: log.commands.length - Number(log.fork !== null),
      archives: archives.map((a) => a.tick),
      challenge: challenge && {
        id: challenge,
        goal,
        daily: log.config.daily ? log.config.seed : undefined,
        level,
        remaining:
          levels[level].feeds -
          log.commands.filter((c) => c.kind === "feed").length,
        result: outcome(),
      },
    };
    self.postMessage(message, { transfer: blocks });
    sent = worlds.map((w) => historyOf(w).length);
    known = worlds.map(know);
    lastSent = now;
  }
}
function restore(next: Log, seek = false) {
  const kept = seek ? marks.filter((p) => p.tick <= next.tick) : [];
  let shown = performance.now();
  const rebuilt = replay(next, kept.at(-1), (w, tick, offset) => {
    // Going back after opening a save should not start from the seed again.
    if (tick % (5 * DAY) === 0 && tick > next.tick - 100 * DAY) {
      kept.push(checkpoint(w, tick, offset));
      if (kept.length > 20) kept.shift();
    }
    if (performance.now() - shown > 300) {
      shown = performance.now();
      self.postMessage({ replaying: tick, of: next.tick });
    }
  });
  sent = [];
  marks = kept;
  worlds = rebuilt;
  log = next;
  challenge = null;
  speed = 0;
  fraction = 0;
}
// Tells the page when a different world took over, so its autosave starts a new record.
let world = 0;
function saveBranch(rewind = false) {
  self.postMessage({ auto: log, world });
  if (!rewind) world++;
  archives.push(structuredClone(log));
  if (archives.length > 12) archives.shift();
}
function command(side: number, kind: Action["kind"], x = 0, y = 0, value = 1) {
  if (!worlds[side] || log.commands.length >= 10000)
    throw Error("無法新增操作，請確認世界或另存新檔");
  const c = { side, tick: log.tick, kind, x, y, value };
  apply(worlds[side], c);
  log.commands.push(c);
}
self.onmessage = ({ data: m }) => {
  try {
    if (m.type !== "auto" && m.type !== "save") token++;
    switch (m.type) {
      case "challenge": {
        if (!Object.hasOwn(challenges, m.id)) return;
        saveBranch();
        goal = target(m.id, m.goal);
        restore(challengeLog(m.id, m.daily));
        challenge = m.id;
        level = Object.hasOwn(levels, m.level) ? m.level : "normal";
        break;
      }
      case "leaveChallenge":
        challenge = null;
        speed = 0;
        break;
      case "challengeAdvance":
        if (challenge && outcome() === "進行中") {
          speed = 0;
          progress(log.tick + 10 * DAY);
        }
        break;
      case "cancel":
        return;
      case "neuroDemo": {
        saveBranch();
        restore(fresh({ ...defaults, brain: true }));
        speed = 0;
        progress(601);
        emit(true);
        self.postMessage({ demoBrain: true });
        return;
      }
      case "probe": {
        speed = 0;
        emit(true);
        const w = worlds[m.side];
        const find = (id: number) =>
          w.animals.find((a) => a.id === id) ?? historyOf(w).find(id);
        const animal = find(m.id);
        self.postMessage({
          probe: m.probe,
          requestedId: m.id,
          animal,
          parent: animal?.parent ? find(animal.parent) : undefined,
          log,
          side: m.side,
          tick: w.tick,
        });
        return;
      }
      case "tree": {
        speed = 0;
        emit(true);
        const w = worlds[m.side];
        self.postMessage({
          request: m.request,
          tree: indexOfWorld(w).query(w, m.id),
        });
        return;
      }
      case "ledger": {
        const w = worlds[m.side],
          key = token,
          request = m.request;
        const target =
          w.animals.find((a) => a.id === m.id) ?? historyOf(w).find(m.id);
        if (!target) throw Error();
        account(log, marks, m.side, target, w.tick, (done, total) => {
          if (key !== token) return false;
          self.postMessage({
            request,
            percent: Math.floor((done * 100) / total),
          });
          return true;
        })
          .then((balance) => {
            if (key === token) self.postMessage({ request, balance });
          })
          .catch(() => {
            if (key === token) self.postMessage({ request, incomplete: true });
          });
        return;
      }
      case "environment":
        speed = 0;
        emit(true, false, true);
        return;
      case "expedition": {
        const next = fresh({
          ...defaults,
          ecology: true,
          seasonal: true,
          disasters: false,
          corridor: false,
          migrate: true,
        });
        next.tick = 100 * DAY;
        next.fork = 20 * DAY;
        next.commands = [
          { side: 1, tick: 20 * DAY, kind: "corridor", value: 1, x: 0, y: 0 },
          { side: 0, tick: 30 * DAY, kind: "drought", value: 1, x: 0, y: 0 },
          { side: 1, tick: 30 * DAY, kind: "drought", value: 1, x: 0, y: 0 },
        ];
        validate(next);
        saveBranch();
        restore(next);
        break;
      }
      case "insights":
        speed = 0;
        emit(true, true);
        return;
      case "tour": {
        saveBranch();
        restore(fresh());
        progress(20 * DAY);
        break;
      }
      case "finish": {
        speed = 0;
        progress(100 * DAY);
        break;
      }
      case "new": {
        const next = fresh(m.config);
        validate(next);
        saveBranch();
        restore(next);
        speed = 1;
        break;
      }
      case "speed":
        speed = challenge && outcome() !== "進行中" ? 0 : m.value;
        break;
      case "step":
        speed = 0;
        progress(Math.min(2000000, log.tick + 1));
        break;
      case "fork":
        if (challenge) {
          self.postMessage({ error: "結束挑戰後即可分岔。" });
          return;
        }
        if (log.commands.length >= 10000) {
          self.postMessage({ error: "操作已達上限，請另存紀錄並建立新世界。" });
          return;
        }
        if (!worlds[1]) {
          log.fork = log.tick;
          worlds.push(copyWorld(worlds[0]));
          if (log.config.seasonal && m.corridor)
            command(
              1,
              "corridor",
              0,
              0,
              Number(!frame(worlds[0]).env?.corridor),
            );
          else command(1, "rain", 0, 0, forkRain(worlds[0].rain));
        }
        break;
      case "edit":
        if (
          challenge &&
          (outcome() !== "進行中" ||
            m.kind !== "feed" ||
            log.commands.filter((c) => c.kind === "feed").length >=
              levels[level].feeds)
        ) {
          self.postMessage({ error: "挑戰中只能使用剩餘的補食次數。" });
          return;
        }
        command(m.side, m.kind, m.x, m.y, m.value);
        break;
      case "seek": {
        if (!Number.isSafeInteger(m.tick) || m.tick < 0 || m.tick > log.tick)
          throw Error("無效的回溯步數");
        const at = m.tick;
        if (at === log.tick) break;
        saveBranch(!m.timeline);
        restore(
          {
            ...log,
            tick: at,
            fork: log.fork !== null && log.fork <= at ? log.fork : null,
            commands: log.commands.filter((c) => c.tick <= at),
          },
          true,
        );
        break;
      }
      case "timeline":
        speed = 0;
        emit(true);
        self.postMessage({
          timeline: {
            fork: log.fork,
            commands: log.commands.slice(-30),
          },
        });
        return;
      case "branch": {
        const other = archives.splice(m.index, 1)[0];
        if (other) {
          saveBranch();
          restore(other);
        }
        break;
      }
      case "events":
        self.postMessage({
          events: {
            log,
            islands: worlds.map((w) => ({
              tick: w.tick,
              events: w.events,
              count: w.animals.length,
            })),
          },
        });
        break;
      case "save":
        self.postMessage({ save: log, slot: m.slot });
        break;
      case "auto":
        self.postMessage({ auto: log, world });
        break;
      case "load":
        validate(m.log);
        saveBranch();
        const { selection, ...plain } = m.log;
        restore(plain);
        if (
          m.log.selection &&
          [0, 1].includes(m.log.selection.side) &&
          worlds[m.log.selection.side] &&
          Number.isSafeInteger(m.log.selection.id)
        ) {
          speed = 0;
          emit(true);
          self.postMessage({ positionBrain: m.log.selection });
          return;
        }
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
    const from = log.tick;
    progress(from + steps, now + 40);
    // Time that could not be simulated is dropped, so a slow computer runs slower instead of falling behind.
    fraction = log.tick - from < steps ? 0 : fraction - steps;
    if (
      worlds.every(finished) ||
      log.tick >= 2000000 ||
      (challenge && outcome() !== "進行中")
    )
      speed = 0;
    emit(!speed);
  }
}, 16);
emit(true);
