import test from "node:test";
import assert from "node:assert/strict";
import { ending } from "../src/ending.ts";
import { historyOf } from "../src/archive.ts";
import { DAY, defaults, LIMIT } from "../src/engine.ts";
import { frame, fresh, replay, type Log } from "../src/session.ts";

const cause = (a: { energy: number }) => (a.energy <= 0 ? "能量耗盡" : "壽終");
const stop = (side: number, tick: number) =>
  ({ side, tick, kind: "rain", value: 0, x: 0, y: 0 }) as const;
function run(change: Partial<Log>) {
  const worlds = replay({ ...fresh({ ...defaults, count: 40 }), ...change });
  return [worlds.map((w) => frame(w)), worlds.map(historyOf)] as const;
}
test("an extinct island is explained from its own records", () => {
  const [worlds, dead] = run({ tick: 60 * DAY, commands: [stop(0, 0)] });
  assert.equal(worlds[0].animals.length, 0);
  const result = ending(worlds, dead, cause, null)!;
  const peak = Math.max(...worlds[0].history.map((r) => r.count));
  const day = worlds[0].history.find((r) => r.count === peak)!.day;
  assert.equal(result.title, "族群已滅絕");
  assert.equal(result.back, day * DAY);
  assert(result.back < worlds[0].tick);
  assert(result.lines[0].includes("共 " + dead[0].length + " 隻生活過"));
  assert(result.lines[0].includes("最多 " + peak + " 隻（第 " + day + " 天）"));
  const starved = dead[0].since().filter((a) => a.energy <= 0).length;
  assert(
    result.lines[0].includes(
      "能量耗盡，占 " + Math.round((starved / dead[0].length) * 100) + "%",
    ),
  );
});
test("nothing is shown while an island continues, and going back keeps the fork", () => {
  const fork = 12 * DAY;
  const [one, some] = run({ tick: 40 * DAY, fork, commands: [stop(1, fork)] });
  assert.equal(one[1].animals.length, 0);
  assert(one[0].animals.length > 0);
  assert.equal(ending(one, some, cause, fork), undefined);
  const [both, dead] = run({
    tick: 60 * DAY,
    fork,
    commands: [stop(0, fork), stop(1, fork)],
  });
  const result = ending(both, dead, cause, fork)!;
  assert.equal(result.title, "族群已滅絕");
  assert.deepEqual(
    result.lines.map((l) => l.slice(0, 4)),
    ["A 島第", "B 島第"],
  );
  assert(result.back >= fork);
});
test("reaching the limit is not called an extinction", () => {
  const island = {
    tick: 900,
    done: true,
    history: [],
    animals: { length: LIMIT },
  };
  const none = { length: 0, since: () => [] };
  const result = ending([island], [none], cause, null)!;
  assert.equal(result.title, "族群達到上限");
  assert.match(result.lines[0], /第 4\.5 天達到 2000 隻上限/);
  assert.equal(result.backLabel, "回到開始");
});
