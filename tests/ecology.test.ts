import assert from "node:assert/strict";
import test from "node:test";
import { apply, create, DAY, defaults, LIMIT, step } from "../src/engine.ts";
import { balance, canBreed, graze, initialize } from "../src/ecology.ts";
import { fresh, replay, validate } from "../src/session.ts";

const config = { ...defaults, ecology: true, mutation: 0 };

test("two hunters only claim one victim, fleeing has a cost, the ledger closes", () => {
  const w = create({ ...config, count: 3 });
  const [a, b, c] = w.animals;
  for (const animal of w.animals)
    Object.assign(animal, { x: 80.5, y: 50.5, speed: 8 });
  a.species = b.species = "hunter";
  c.species = "grazer";
  w.rain = 0;
  w.animals.reverse();
  step(w);
  assert.equal(w.ecology!.kills, 1);
  assert.equal(w.ecology!.escapes, 1);
  assert.equal(w.dead.length, 1);
  assert.equal(w.dead[0].captured, true);
  assert.equal(w.dead[0].species, "grazer");
  assert.ok(a.energy > b.energy);
  assert.ok(w.ecology!.soil > 0);
  assert.ok(Math.abs(balance(w)) < 1e-8);
  assert.throws(() => graze(w, b));
});

test("same-species offspring inherit unmutated genes, with distinct maturity rules", () => {
  const w = create({ ...config, count: 2 });
  w.tick = 5 * DAY;
  for (const a of w.animals) a.energy = 110;
  initialize(w);
  const [grazer, hunter] = w.animals;
  assert.equal(canBreed(hunter, 3 * DAY), false);
  assert.equal(canBreed(grazer, 3 * DAY), true);
  step(w);
  assert.equal(w.animals.length, 4);
  for (const parent of [grazer, hunter]) {
    const child = w.animals.find((a) => a.parent === parent.id)!;
    assert.equal(child.species, parent.species);
    for (const key of ["speed", "sight", "threshold", "turn"] as const)
      assert.equal(child[key], parent[key]);
  }
  assert.ok(Math.abs(balance(w)) < 1e-8);
});

test("manual food edits, nutrient cycling and mutations preserve energy across ten seeds", () => {
  const observations = [];
  let recycled = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w = create({ ...config, seed, mutation: 0.08 });
    for (const kind of ["clear", "feed"] as const) {
      apply(w, { kind, x: 80, y: 50, tick: 0, value: 0 });
      assert.ok(Math.abs(balance(w)) < 1e-8);
    }
    for (
      let i = 0;
      i < DAY * 100 && w.animals.length && w.animals.length < LIMIT;
      i++
    ) {
      step(w);
      assert.ok(Math.abs(balance(w)) < 1e-6);
    }
    for (const a of w.animals) {
      assert.ok(a.sight >= 2 && a.sight <= 12 && a.speed >= 3 && a.speed <= 16);
      assert.ok(
        a.threshold >= 65 && a.threshold <= 115 && a.turn >= 0 && a.turn <= 1,
      );
    }
    recycled += w.ecology!.recycled;
    observations.push({
      seed,
      tick: w.tick,
      population: w.animals.length,
      hunters: w.animals.filter((a) => a.species === "hunter").length,
      kills: w.ecology!.kills,
      recycled: w.ecology!.recycled,
      extinct: !w.animals.length,
      capped: w.animals.length >= LIMIT,
    });
  }
  assert.ok(recycled > 0);
  console.log("Ecology cohorts", JSON.stringify(observations));
});

test("paired ecology replay and legacy model selection are deterministic", () => {
  const log = fresh(config);
  log.tick = DAY * 3;
  log.fork = DAY;
  log.commands.push({ tick: DAY, side: 1, kind: "rain", value: 0, x: 0, y: 0 });
  const pair = replay(log);
  assert.deepEqual(pair, replay(JSON.parse(JSON.stringify(log))));
  assert.notEqual(pair[0].ecology, pair[1].ecology);
  assert.ok(pair.every((w) => Math.abs(balance(w)) < 1e-6));
  assert.equal(replay(fresh(defaults))[0].ecology, undefined);
  assert.throws(() => validate({ ...log, engine: "1.0.0" }));
});
