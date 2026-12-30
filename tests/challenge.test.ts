import test from "node:test";
import assert from "node:assert/strict";
import {
  challengeLog,
  grade,
  bestScore,
  challengeEnd,
} from "../src/challenge.ts";
import { DAY } from "../src/engine.ts";
import { fresh, replay } from "../src/session.ts";

test("the two added scenarios survive JSON round trips with different resource rules", () => {
  const depleted = replay(
    JSON.parse(JSON.stringify(challengeLog("depletion"))),
  )[0];
  assert.equal(depleted.rain, 0);
  assert(depleted.food.size < replay(fresh())[0].food.size);
  const extreme = replay(
    JSON.parse(JSON.stringify(challengeLog("extreme"))),
  )[0];
  assert.equal(extreme.env?.droughtUntil, 10 * DAY);
  assert.equal(extreme.config.seasonal, true);
  assert.equal(extreme.config.disasters, true);
});
test("grade boundaries and premature endings", () => {
  assert.deepEqual(grade(challengeEnd, 100, 5, "normal"), {
    score: 90,
    rank: "S",
  });
  assert.deepEqual(grade(challengeEnd, 75, 0, "easy"), {
    score: 75,
    rank: "A",
  });
  assert.equal(grade(challengeEnd, 74, 0, "hard").rank, "B");
  assert.equal(grade(challengeEnd - 1, 500, 8, "easy").rank, "C");
  assert.equal(grade(challengeEnd, 0, 5, "normal").rank, "C");
});
test("local best is isolated by scenario and difficulty and tolerates denied storage", () => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const db = new Map<string, string>();
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => db.get(k) ?? null,
        setItem: (k: string, v: string) => db.set(k, v),
      },
    });
    assert.equal(bestScore("drought", "hard", 95), 95);
    assert.equal(bestScore("drought", "hard", 80), 95);
    assert.equal(bestScore("drought", "easy"), null);
    assert.equal(bestScore("extreme", "hard"), null);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw Error("denied");
      },
    });
    assert.equal(bestScore("drought", "hard", 96), undefined);
  } finally {
    if (prev) Object.defineProperty(globalThis, "localStorage", prev);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
