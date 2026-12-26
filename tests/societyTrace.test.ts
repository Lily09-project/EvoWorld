import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY } from "../src/engine.ts";
import { experiment, type Trial } from "../src/society.ts";
import { enabledBy, policies } from "../src/societyStudy.ts";
import {
  census,
  every,
  families,
  firstDifference,
  follow,
  measures,
  type Measure,
} from "../src/societyTrace.ts";

const trial = (enabled: Trial["enabled"], ticks = 5000): Trial => ({
  seed: 20,
  habitat: "sparse",
  ticks,
  enabled,
});
function play(options: Trial) {
  const model = experiment(options);
  const alive: string[] = [];
  while (model.w.tick < options.ticks && model.advance())
    alive.push(model.w.animals.map((a) => a.id).join());
  return { model, alive, people: census(model) };
}
const base = play(trial([])),
  evade = play(trial(["evade"])),
  all = play(trial(policies));

test("everyone is listed once, with the hunter that caught them", () => {
  const { people, captures } = evade.people;
  assert.equal(people.length, evade.model.w.next - 1);
  assert(people.every((p, i) => p.id === i + 1));
  const hunted = people.filter((p) => p.cause === "hunted");
  assert.equal(hunted.length, evade.model.result().kills);
  assert.equal(captures.length, hunted.length);
  for (const [tick, hunter, prey] of captures) {
    const p = people[prey - 1],
      h = people[hunter - 1];
    assert.deepEqual([p.died, p.cause, p.by], [tick, "hunted", hunter]);
    assert.equal(h.species, "hunter");
    assert(h.born < tick && (h.died ?? Infinity) >= tick);
  }
  for (const p of people)
    if (p.parent) {
      const parent = people[p.parent - 1];
      assert.equal(p.family, parent.family);
      assert.equal(p.generation, parent.generation + 1);
      assert(parent.born < p.born && (parent.died ?? Infinity) > p.born);
    }
});
test("family differences add up to the difference between the runs", () => {
  const [a, b] = [base.model.result(), evade.model.result()];
  for (const species of ["hunter", "grazer"] as const) {
    const expected: Record<Measure, number[]> = {
      births: [a.species[species].births, b.species[species].births],
      lived: [a.species[species].lived, b.species[species].lived],
      alive: [a.species[species].alive, b.species[species].alive],
    };
    for (const measure of Object.keys(measures) as Measure[]) {
      const t = families(base.people, evade.people, species, measure);
      const [before, after] = expected[measure];
      assert(Math.abs(t.before - before) < 1e-6, measure);
      assert(Math.abs(t.after - after) < 1e-6, measure);
      assert(Math.abs(t.diff - (after - before)) < 1e-6, measure);
      assert.equal(t.rows.length, a.species[species].start);
      for (let i = 1; i < t.rows.length; i++)
        assert(Math.abs(t.rows[i - 1].diff) >= Math.abs(t.rows[i].diff));
    }
  }
});
test("the first difference is the first step with different survivors", () => {
  const found = firstDifference(base.people, evade.people)!;
  const step = base.alive.findIndex((ids, i) => ids !== evade.alive[i]) + 1;
  assert.equal(found.tick, step);
  assert(found.sides.flat().length > 0);
  assert(found.sides.flat().every((c) => c.tick === step));
  assert.equal(firstDifference(base.people, play(trial([])).people), null);
});
test("a followed life matches the run and its energy adds up", () => {
  for (const { people, options } of [
    { people: evade.people, options: trial(["evade"]) },
    { people: all.people, options: trial(policies) },
  ]) {
    const pick = (test: (p: (typeof people.people)[number]) => boolean) =>
      people.people.find(test)!.id;
    const ids = new Set([
      pick((p) => p.species === "hunter"),
      pick((p) => p.species === "grazer" && p.cause === "energy"),
      pick((p) => p.cause === "hunted" && p.parent > 0),
      pick((p) => p.species === "hunter" && p.parent > 0),
      pick((p) => p.died === undefined),
      people.captures[0][1],
    ]);
    for (const id of ids) {
      const life = follow(options, id),
        p = people.people[id - 1];
      assert(Math.abs(life.error) < 1e-6, id + " " + life.error);
      assert(life.account.escape > -1e-9, id + " " + life.account.escape);
      assert.equal(life.cause, p.cause ?? null);
      assert.equal(life.until, p.died ?? options.ticks);
      const of = (kind: string) => life.moments.filter((m) => m.kind === kind);
      assert.deepEqual(
        of("kill").map((m) => [m.tick, m.others[0]]),
        people.captures.filter((c) => c[1] === id).map((c) => [c[0], c[2]]),
      );
      assert.deepEqual(
        of("child").map((m) => [m.tick, m.others[0]]),
        people.people.filter((c) => c.parent === id).map((c) => [c.born, c.id]),
      );
      assert.deepEqual(
        of("died").map((m) => [m.tick, m.others]),
        p.died === undefined ? [] : [[p.died, p.by ? [p.by] : []]],
      );
      assert.equal(of("born")[0]?.tick, p.parent ? p.born : undefined);
      assert.equal(life.energy.length, Math.floor(life.until / every) + 1);
      assert(life.energy.every((v) => v === null || (v >= 0 && v <= 120)));
      life.energy.forEach((v, i) => {
        const tick = i * every;
        assert.equal(
          v !== null,
          tick >= p.born && tick < (p.died ?? Infinity),
          id + " at " + tick,
        );
      });
    }
  }
});
test("strategy costs and shared energy are kept apart", () => {
  const options = trial(policies, 5 * DAY);
  const { people, model } = play(options);
  assert(model.result().shared > 0);
  let given = 0,
    paid = 0;
  for (const p of people.people.filter((p) => p.id <= 16)) {
    const life = follow(options, p.id);
    assert(Math.abs(life.error) < 1e-6);
    given += life.account.given;
    paid += life.account.strategy;
  }
  assert(given > 0);
  assert(paid > 0);
  assert.throws(() => follow(options, 99999), /沒有 #99999/);
  assert.deepEqual(enabledBy("evade"), ["evade"]);
});
