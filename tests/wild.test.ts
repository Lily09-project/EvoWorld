import test from "node:test";
import assert from "node:assert/strict";
import { wild, paint, hazard, advanceWild, flock, rank } from "../src/wild.ts";
import { DAY, apply } from "../src/engine.ts";
test("wildfire also works without an ecology ledger", () => {
  const { world } = wild(2048);
  const before = world.food.size;
  apply(world, { tick: 0, kind: "fire", value: 1, x: 50, y: 50 });
  assert.equal(world.env!.fires[0].lost, before - world.food.size);
  assert.equal(world.flow.removed, before - world.food.size);
});
import { terrain } from "../src/terrain.ts";
test("changing cover is local and flood recedes", () => {
  const s = wild(10),
    original = terrain(10).slice();
  assert(paint(s, 40, 50, 5));
  assert.equal(s.base[8040], 5);
  assert.deepEqual(terrain(10), original);
  hazard(s, "洪水");
  assert.notDeepEqual(s.base, s.world.studioCover);
  advanceWild(s, DAY * 3);
  assert.deepEqual(s.base, s.world.studioCover);
  hazard(s, "熱浪");
  advanceWild(s, 1);
  assert(s.world.rain < 0.2);
});
test("survival escalates and restricts edits", () => {
  const s = wild(10, true);
  assert(!paint(s, 40, 50, 5));
  advanceWild(s, 10 * DAY + 1);
  assert.equal(s.hazard, "熱浪");
});
test("grouping balances cohesion and repulsion", () => {
  const [a, b] = wild(10).world.animals;
  a.x = b.x = 40;
  a.y = 40;
  b.y = 45;
  a.angle = 0;
  flock([a, b]);
  assert(a.angle > 0);
  a.angle = 0;
  b.y = 41;
  flock([a, b]);
  assert(a.angle < 0);
});
test("longest survival first", () => {
  const e = { days: 5, count: 50, seed: 1, hard: false };
  assert.equal(rank([e], { ...e, days: 7 })[0].days, 7);
});
