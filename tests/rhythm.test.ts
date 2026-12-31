import test from "node:test";
import assert from "node:assert/strict";
import { DAY } from "../src/engine.ts";
import { wild, advanceWild } from "../src/wild.ts";
import { historyOf } from "../src/archive.ts";
import { pace, infect, survey, nocturnal } from "../src/rhythm.ts";
test("activity reverses and competition costs energy", () => {
  const { world: w, life: l } = wild(2048);
  const a = w.animals.find(nocturnal)!,
    b = w.animals.find((x) => !nocturnal(x))!;
  a.x = b.x = 20;
  a.y = b.y = 20;
  const before = a.energy + b.energy;
  pace(w, l);
  assert(a.v < a.speed && b.v > b.speed);
  assert(a.energy + b.energy < before);
  w.tick = DAY / 2;
  pace(w, l);
  assert(a.v > a.speed && b.v < b.speed);
});
test("contacts recover and cannot be reinfected", () => {
  const { world: w, life: l } = wild(2048);
  for (const a of w.animals) a.x = a.y = 20;
  infect(l, w.animals[0], 0);
  survey(w, l);
  assert(l.sick.size > 1);
  w.tick = 2 * DAY;
  survey(w, l);
  infect(l, w.animals[0], w.tick);
  assert(l.immune.has(w.animals[0].id) && !l.sick.has(w.animals[0].id));
});
test("saved world continues from a disaster without divergence", () => {
  const s = wild(2048);
  s.period = 5;
  s.strength = 3;
  advanceWild(s, 5 * DAY + 7);
  assert.equal(s.hazard, "熱浪");
  infect(s.life, s.world.animals[0], s.world.tick);
  const t = structuredClone(s);
  historyOf(t.world);
  for (const state of [s, t]) advanceWild(state, 6 * DAY);
  assert.deepEqual(s, t);
  assert.equal(t.hazard, "洪水");
});
