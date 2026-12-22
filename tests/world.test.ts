import test from "node:test";
import assert from "node:assert/strict";
import {
  create,
  advance,
  defaults,
  step,
  nearest,
  land,
  cost,
  DAY,
  W,
} from "../src/engine.ts";
import { fresh, replay, validate } from "../src/session.ts";
import type { Log } from "../src/session.ts";
test("energy, age, single claim, death before birth", () => {
  const w = create({ ...defaults, count: 2 });
  const i = Array.from(w.food)[0];
  for (const a of w.animals)
    Object.assign(a, {
      x: (i % W) + 0.5,
      y: Math.floor(i / W) + 0.5,
      speed: 8,
      v: 8,
      sight: 6,
    });
  assert.equal(cost(w.animals[0]), 7.04);
  step(w);
  assert.equal(w.animals.filter((a) => a.energy > 60).length, 1);
  const a = w.animals[0];
  a.born = -60 * DAY;
  a.energy = 119;
  w.tick = 4 * DAY;
  step(w);
  assert.equal(w.animals.length, 1);
});
test("newborn copies genes when mutation is disabled", () => {
  const w = create({ ...defaults, count: 1, mutation: 0, brain: true });
  const parent = w.animals[0];
  w.tick = 3 * DAY;
  parent.energy = 119;
  step(w);
  const baby = w.animals[1];
  assert.equal(baby.parent, parent.id);
  for (const k of ["speed", "sight", "threshold", "turn", "weights"] as const)
    assert.deepEqual(baby[k], parent[k]);
  assert.equal(baby.weights.length, 68);
  assert.equal(baby.energy, 40);
});
test("spatial index agrees with full scan", () => {
  const w = create();
  for (const a of w.animals) {
    const dist = (i: number) =>
      (a.x - (i % W) - 0.5) ** 2 + (a.y - Math.floor(i / W) - 0.5) ** 2;
    const expected =
      [...w.food]
        .filter((i) => dist(i) <= a.sight ** 2)
        .sort((a, b) => dist(a) - dist(b) || a - b)[0] ?? -1;
    assert.equal(nearest(w, a), expected);
  }
});
test("100 days repeatable from checkpoints, no population drift", () => {
  const a = create();
  advance(a, 4000);
  const b = structuredClone(a);
  for (let t = 5000; t <= 20000; t += 1000) {
    advance(a, t);
    while (b.tick < t) step(b);
    assert.deepEqual(a, b);
    assert.equal(new Set(a.animals.map((a) => a.id)).size, a.animals.length);
    assert(
      a.animals.every((a) => land(a.x, a.y) && a.energy > 0 && a.id > a.parent),
    );
  }
  for (const [i, r] of a.history.entries())
    if (i) assert.equal(r.count, a.history[i - 1].count + r.births - r.deaths);
});
test("branch and replay are isolated and invalid logs rejected", () => {
  const log: Log = {
    ...fresh(),
    tick: 2400,
    fork: 800,
    commands: [{ side: 1, tick: 800, kind: "rain", value: 0.5, x: 0, y: 0 }],
  };
  const [a, b] = replay(log);
  const plain = create();
  advance(plain, 2400);
  assert.deepEqual(a, plain);
  assert.notDeepEqual(a, b);
  assert.deepEqual(replay(JSON.parse(JSON.stringify(log)))[1], b);
  assert.throws(() => validate({ ...log, fork: 700 }));
  assert.throws(() => validate({ ...log, tick: -1 }));
});
