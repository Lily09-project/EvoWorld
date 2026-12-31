import test from "node:test";
import assert from "node:assert/strict";
import { target, challengeLog, surprise, verdict } from "../src/challenge.ts";
import { fresh, replay, validate } from "../src/session.ts";
import { create, DAY, defaults, step } from "../src/engine.ts";

test("neural density agrees with a full scan before movement", () => {
  const w = create({ ...defaults, seed: 2048, count: 500, brain: true });
  for (let tick = 0; tick < 16; tick++) {
    const before = w.animals.map(({ x, y }) => ({ x, y }));
    const animals = w.animals.slice();
    step(w);
    animals.forEach((a, i) => {
      if (a.inferred !== w.tick) return;
      const count = before.filter(
        (b, j) =>
          i !== j &&
          (before[i].x - b.x) ** 2 + (before[i].y - b.y) ** 2 <= a.sight ** 2,
      ).length;
      assert.equal(a.decision?.[6], Math.min(count, 6) / 6);
    });
  }
});

for (const id of ["balance", "rescue"] as const)
  test(id + " can be won with three feeds", () => {
    const goal = target(id),
      log = challengeLog(id);
    log.tick = goal.days * DAY;
    assert.notEqual(verdict(id, goal, replay(log)[0], false), "挑戰成功");
    for (const n of id === "balance" ? [26, 28, 29] : [8, 10, 13])
      log.commands.push({
        tick: n * DAY - 1,
        kind: "feed",
        value: 1,
        side: 0,
        x: 30,
        y: 50,
      });
    assert.equal(verdict(id, goal, replay(log)[0], false), "挑戰成功");
  });
test("custom bounds and random worlds", () => {
  assert.throws(() => target("custom", { days: 366, minimum: 20, food: 0 }));
  for (const n of [0, 10, 99, 2147483647]) validate(fresh(surprise(n)));
});
