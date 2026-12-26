import { test } from "node:test";
import assert from "node:assert/strict";
import { create, step, setFood, LIMIT } from "../src/engine.ts";
import { initialize } from "../src/ecology.ts";
import { experiment, labels, type Trial, type Policy } from "../src/society.ts";
const config: Trial = {
  seed: 2048,
  habitat: "grass",
  ticks: 1000,
  enabled: [],
};
function fixture(enabled: Policy[], energies: number[], food = false) {
  const model = experiment({ ...config, enabled }, energies.length);
  const { w } = model;
  for (const i of w.food) setFood(w, i, false);
  if (food) setFood(w, 50 * 160 + 78, true);
  w.animals.forEach((a, i) =>
    Object.assign(a, {
      x: 78.5,
      y: 50.5,
      home: 0,
      settled: 0,
      energy: energies[i],
    }),
  );
  initialize(w);
  for (const a of w.animals) a.species = "grazer";
  return model;
}
test("disabled observers reproduce baseline across births", () => {
  const model = experiment(config),
    w = create(model.w.config);
  for (let i = 0; i < 1000; i++) {
    step(w);
    model.advance();
  }
  assert.deepEqual(model.w, w);
});
test("all policies use stable ID order after storage reversal", () => {
  const enabled = Object.keys(labels) as Policy[];
  const a = experiment({ ...config, enabled }),
    b = experiment({ ...config, enabled });
  for (let i = 0; i < 700; i++) {
    b.w.animals.reverse();
    a.advance();
    b.advance();
  }
  assert.deepEqual(a.w, b.w);
  assert.deepEqual(a.result(), b.result());
});
test("two competitors only receive one meal", () => {
  const m = fixture(["forage"], [50, 50], true);
  m.advance();
  assert.equal(m.w.flow.eaten, 1);
  assert.equal(m.w.animals.filter((a) => a.energy > 60).length, 1);
});
test("three-way sharing, exclusive claims, no negative transfers", () => {
  const m = fixture(["share"], [95, 50, 45]);
  m.advance();
  const [event] = m.result().events;
  assert.equal(event.before.length, 3);
  assert.equal(m.result().shared, 2);
  assert.deepEqual(
    event.after.slice(1),
    event.before.slice(1).map((a) => a.energy + 1),
  );
  assert.ok(event.after.every((v) => v >= 0));
  const duel = fixture(["share"], [90, 90, 30]);
  duel.advance();
  assert.equal(duel.result().shared, 1);
});
test("two home groups cross each border with a bounded cooldown", () => {
  const m = fixture(["defend"], [80, 80, 80, 80]);
  const [a, b, c, d] = m.w.animals;
  b.home = 1;
  c.x = d.x = 81.5;
  c.home = 1;
  m.advance();
  assert.equal(m.result().events.length, 2);
  assert.deepEqual(
    m.result().events.map((e) => e.before.map((x) => x.id)),
    [
      [a.id, b.id],
      [c.id, d.id],
    ],
  );
  for (let i = 0; i < 20; i++) m.advance();
  assert.equal(m.result().events.length, 2);
});
test("isolation and death prevent transfer, two hunts yield one kill", () => {
  const m = fixture(["flock", "defend", "share"], [95]);
  m.advance();
  assert.deepEqual(m.result().events, []);
  const dead = fixture(["share"], [95, 0.001]);
  dead.advance();
  assert.equal(dead.result().shared, 0);
  assert.equal(dead.w.animals.length, 1);
  const hunt = fixture(["share"], [95, 40, 60, 60]);
  hunt.w.animals[2].species = hunt.w.animals[3].species = "hunter";
  hunt.advance();
  assert.equal(hunt.result().kills, 1);
  assert.equal(hunt.result().shared, 0);
});
test("failure tick and censoring are explicit", () => {
  const m = fixture(["forage"], [90]);
  m.w.ecology!.input++;
  assert.throws(() => m.advance(), /第 1 步/);
  const cap = experiment(config, LIMIT);
  assert.equal(cap.advance(), false);
  assert.equal(cap.result().outcome, "上限截斷");
  const empty = fixture([], [0.001]);
  empty.advance();
  assert.equal(empty.result().outcome, "全滅");
});
