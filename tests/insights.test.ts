import test from "node:test";
import assert from "node:assert/strict";
import {
  create,
  advance,
  defaults,
  DAY,
  type Animal,
  type RecordRow,
} from "../src/engine.ts";
import { historyOf } from "../src/archive.ts";
import { frame, fresh, replay } from "../src/session.ts";
import {
  aggregate,
  contrast,
  familySeries,
  familySuccess,
  profile,
  observation,
} from "../src/insightsModel.ts";
const base = create({ ...defaults, count: 1 }).animals[0];
const member = (id: number, opts: Partial<Animal> = {}): Animal => ({
  ...base,
  id,
  ...opts,
});
test("event rates use total start-of-day exposure, including empty windows", () => {
  const r: RecordRow = {
    day: 1,
    count: 22,
    births: 4,
    deaths: 2,
    sight: 4,
    speed: 5,
    food: 0,
  };
  const stats = aggregate([r]);
  assert.equal(stats.exposure, 20);
  assert.equal(stats.birthRate, 20);
  assert.equal(stats.deathRate, 10);
  assert.equal(aggregate([r, { ...r, day: 2, count: 24 }]).birthRate, 800 / 42);
  assert.equal(aggregate([]).birthRate, null);
  assert.equal(contrast(12, null), null);
  assert.equal(contrast(12, 0), -12);
});
test("four births from two mature parents count as two successes out of five", () => {
  const all = Array.from({ length: 5 }, (_, i) => member(i + 1));
  for (let i = 0; i < 4; i++)
    all.push(member(6 + i, { born: 4 * DAY, parent: 1 + (i % 2) }));
  all.push(member(10, { species: "hunter" }), member(11, { died: 3 * DAY }));
  assert.deepEqual(familySuccess(all, 0, 4 * DAY), {
    success: 2,
    eligible: 5,
    rate: 40,
    observing: 5,
  });
  assert.equal(familySuccess(all, 4 * DAY, 5 * DAY).rate, 0);
});
test("exclusive causes, histogram boundaries, genetic and neural diversity", () => {
  const all = [
    member(1, { died: DAY, captured: true, energy: 0, speed: 6, sight: 6 }),
    member(2, { died: DAY, energy: 0 }),
    member(3, { died: DAY, energy: 1 }),
    member(4, { parent: 1, speed: 16, sight: 12, weights: [1] }),
    member(5, { parent: 1, speed: 6, sight: 2, weights: [1] }),
  ];
  const p = profile(all, 0, DAY);
  assert.deepEqual(
    [p.deaths, p.starved, p.captured, p.aged, p.life],
    [3, 1, 1, 1, 1],
  );
  assert.deepEqual(p.speed, [0, 1, 0, 1]);
  assert.deepEqual(p.sight, [1, 0, 0, 0, 1]);
  assert.equal(p.generations[0].speedDiff, 5);
  assert.equal(p.diversity[0].networks, 1);
  assert.equal(p.diversity[0].types, 2);
});
test("partial extinction leaves known zero and no later rate or energy observations", () => {
  const w = frame(create({ ...defaults, count: 1 }));
  w.animals = [];
  w.done = true;
  w.tick = 40;
  const animals = [member(1, { died: 40 })];
  const rows = familySeries(animals, 0, 2, 0, w);
  assert.deepEqual(
    rows.map((d) => [d.count, d.measured]),
    [
      [1, true],
      [0, false],
      [0, false],
    ],
  );
  const obs = observation(w, animals, 0, 2, 0);
  assert.equal(obs.details.deaths, 1);
  assert.equal(obs.totals.deathRate, null);
  assert.equal(obs.finishedEarly, true);
  w.animals = animals;
  assert.equal(familySeries(animals, 0, 1, 0, w)[1].count, null);
});
for (const rain of [0, 0.5, 1]) {
  test("seed 2048 branch replay and raw archive agree at rain " + rain, () => {
    const log = fresh({
      ...defaults,
      ecology: rain !== 1,
      brain: rain === 0.5,
      mutation: rain === 0 ? 0 : 0.08,
    });
    log.fork = DAY;
    log.tick = 10 * DAY + 5;
    log.commands = [
      { side: 1, tick: DAY, kind: "rain", value: rain, x: 0, y: 0 },
      { side: 0, tick: DAY, kind: "clear", value: 1, x: 60, y: 45 },
    ];
    const result = replay(log);
    const restored = replay(JSON.parse(JSON.stringify(log)));
    result.forEach((world, i) => {
      const all = world.animals.concat(historyOf(world).since());
      const series = familySeries(all, 0, 10, 0, frame(world));
      assert.deepEqual(world.history, restored[i].history);
      for (const [j, r] of world.history.entries()) {
        const d = series[j];
        assert.deepEqual(
          [d.count, d.births, d.deaths],
          [r.count, r.births, r.deaths],
        );
        if (j > 0)
          assert.equal(
            world.history[j - 1].food +
              r.added! +
              r.recycled! -
              r.eaten! -
              r.removed!,
            r.food,
          );
      }
      const obs = observation(frame(world), all, 0, 10, 0);
      assert.equal(obs.details.deaths, obs.totals.deaths);
      assert.equal(obs.details.survivors, series[10].count);
      assert.equal(
        obs.details.survivors,
        obs.details.speed.reduce((a, b) => a + b),
      );
    });
  });
}
test("history excludes future births and filters by founder", () => {
  const world = create(defaults);
  advance(world, DAY);
  const data = [
    member(1, { family: 1 }),
    member(2, { family: 2 }),
    member(3, { family: 1, born: DAY }),
    member(4, { family: 1, born: DAY + 1 }),
  ];
  assert.deepEqual(
    familySeries(data, 0, 1, 1, frame(world)).map((d) => d.count),
    [1, 2],
  );
});
