import test from "node:test";
import assert from "node:assert/strict";
import { create, defaults, advance, step, apply, DAY } from "../src/engine.ts";
import { balance } from "../src/ecology.ts";
import { climate, bridge } from "../src/climate.ts";
import { settle, regional } from "../src/migration.ts";
import {
  terrain,
  clearPath,
  index,
  growth,
  paths,
  movement,
} from "../src/terrain.ts";
import { fresh, frame, checkpoint, replay, validate } from "../src/session.ts";
import { account } from "../src/pedigree.ts";
const config = { ...defaults, seasonal: true, ecology: true, disasters: false };
test("season boundaries, 10 day manual drought, stop rain and reproducible automatic hazards", () => {
  const w = create(config);
  for (const [i, tick] of [
    0, 4999, 5000, 10000, 15000, 19999, 20000,
  ].entries()) {
    w.tick = tick;
    climate(w);
    assert.equal(w.env!.season, ["春", "春", "夏", "秋", "冬", "冬", "春"][i]);
    assert(w.env!.temperature >= 0 && w.env!.temperature <= 40);
  }
  w.tick = 0;
  apply(w, { kind: "drought", value: 1, tick: 0, x: 0, y: 0 });
  assert.deepEqual(w.env!.droughts, [0]);
  advance(w, 2000);
  assert(w.env!.rain < 0.3);
  step(w);
  assert(w.env!.rain > 0.8);
  apply(w, { kind: "rain", value: 0, tick: w.tick, x: 0, y: 0 });
  advance(w, 2400);
  assert.equal(w.env!.rain, 0);
  assert.equal(w.history.at(-1)!.added, 0);
  assert.equal(w.history.at(-1)!.recycled, 0);
  const log = { ...fresh({ ...config, disasters: true }), tick: 5000 };
  const [a] = replay(log),
    [b] = replay(log);
  assert.deepEqual(a.env, b.env);
  assert(a.env!.fires.length > 0);
  assert.equal(frame(a).env!.fires.length, 0);
  assert.equal(frame(a, true).env!.fires.length, a.env!.fires.length);
});
test("terrain costs, supercover barrier, emergency exit, least-cost routing", () => {
  const w = create(config),
    t = terrain(config.seed);
  assert.equal(new Set(t).size, 9);
  assert.deepEqual(movement, [0, 1, 1.2, 1.4, 0, 0, 0, 1.8, 1]);
  assert(w.animals.every((a) => growth[t[index(a.x, a.y)]]));
  assert([...w.food].every((i) => growth[t[i]]));
  const origin = { x: 76.5, y: 50.5 };
  assert(!clearPath(w, origin, 84, 50.5));
  bridge(w, true);
  assert(clearPath(w, origin, 84, 50.5));
  assert(!clearPath(w, { x: 76.5, y: 45.5 }, 77.5, 46.5));
  assert(!clearPath(w, { x: 76.5, y: 30.5 }, 84, 30.5));
  const a = w.animals[0];
  Object.assign(a, { x: 81, y: 50, settled: 0, home: 0 });
  bridge(w, false);
  assert.equal(a.x, 83.5);
  assert.equal(w.env!.exits, 1);
  assert.equal(regional([a], w.env!.migrations, w.tick).count, 0);
  const map = new Uint8Array(16000);
  map.fill(1, 160, 166);
  map.fill(1, 320, 326);
  map.fill(7, 321, 325);
  const routes = paths(map, 325);
  assert.equal(routes[320], 160);
  map.fill(0, 160, 166);
  assert.equal(paths(map.slice(), 325)[320], 321);
});
test("fire counts exact plant stock, no double loss; seasonal ledger accounts for movement and thermal costs", async () => {
  const w = create(config);
  const t = terrain(config.seed);
  const center = t.findIndex(
    (cell, i) => cell === 2 && i % 160 > 40 && i > 6400,
  );
  const x = (center % 160) + 0.5,
    y = Math.floor(center / 160) + 0.5;
  w.food.clear();
  for (const p of w.patches) p.clear();
  for (let i = 0; i < t.length && w.food.size < 10; i++)
    if (
      t[i] === 2 &&
      Math.hypot((i % 160) + 0.5 - x, Math.floor(i / 160) + 0.5 - y) <= 12
    )
      w.food.add(i);
  const before = balance(w);
  for (let i = 0; i < 2; i++)
    apply(w, { kind: "fire", tick: 0, x, y, value: 1 });
  assert.deepEqual(
    w.env!.fires.map((f) => f.lost),
    [10, 0],
  );
  assert.equal(w.ecology!.removed, 180);
  assert.equal(balance(w), before);
  const log = { ...fresh(config), tick: 1400 };
  const [sim] = replay(log);
  for (const a of [sim.animals[0], sim.dead[0]]) {
    const t = await account(log, [], 0, a, log.tick, () => true);
    assert(t && Math.abs(t.error) < 1e-6 && t.move > 0 && t.route.length > 1);
    assert.equal(t.route.at(-1)!.x, a.x);
  }
});
test("199/200 settlement, distinct individuals, historical residence and interrupted attempts", () => {
  const w = create(config);
  const a = w.animals[0];
  Object.assign(a, { x: 85, y: 50, home: 0, settled: 0 });
  const at = (tick: number, x = 85) => {
    w.tick = tick;
    a.x = x;
    settle(w, a);
  };
  at(1);
  at(10, 75);
  at(11);
  at(210);
  assert.equal(w.env!.total, 0);
  at(211);
  at(220, 75);
  at(420, 75);
  const m = w.env!.migrations;
  const r = regional([a], m, 1211);
  assert.equal(r.count, 2);
  assert.equal(r.individuals, 1);
  assert.equal(r.eligible, 1);
  assert.equal(regional([a], m, 210).groups[0].settled, 0);
  assert.equal(regional([a], m, 211).groups[0].settled, 1);
  assert.equal(regional([a], m, 420).groups[0].settled, 0);
  assert.equal(r.distances[0].distance, null);
});
test("seasonal bridge fork isolated, replay and checkpoint same tick actions agree", () => {
  const log = fresh(config);
  log.tick = 7000;
  log.fork = 4000;
  log.commands = [
    { kind: "corridor", tick: 4000, value: 1, x: 0, y: 0, side: 1 },
    { kind: "fire", tick: 4000, value: 1, x: 41, y: 57, side: 0 },
    { kind: "drought", tick: 6000, value: 1, x: 0, y: 0, side: 1 },
  ];
  const initial = replay({ ...log, tick: 4000, commands: [], fork: null });
  const mark = checkpoint(initial, 4000, 0);
  const worlds = replay(log, mark);
  assert.deepEqual(worlds, replay(JSON.parse(JSON.stringify(log))));
  assert.equal(worlds[0].env!.total, 0);
  assert(worlds[1].env!.total > 0);
  for (const w of worlds) {
    assert.equal(
      w.env!.total,
      w.history.reduce((s, r) => s + r.migrations!, 0),
    );
    assert(Math.abs(balance(w)) < 1e-6);
    assert.equal(w.history.length, 1 + log.tick / DAY);
  }
  assert.throws(() => validate({ ...log, engine: "1.1.0" }));
  assert.throws(() =>
    validate({ ...log, config: { ...config, seasonal: "true" } } as never),
  );
  assert.throws(() =>
    validate({
      ...log,
      config: { ...config, seasonal: false },
      engine: "1.1.0",
    }),
  );
});

test("seed 2048 demo agrees with paired trial and browser", () => {
  const log = fresh({ ...config, corridor: false, migrate: true });
  log.tick = 20000;
  log.fork = 4000;
  log.commands = [
    { kind: "corridor", side: 1, tick: 4000, x: 0, y: 0, value: 1 },
    { kind: "drought", side: 0, tick: 6000, x: 0, y: 0, value: 1 },
    { kind: "drought", side: 1, tick: 6000, x: 0, y: 0, value: 1 },
  ];
  const [a, b] = replay(log);
  assert.deepEqual([a.animals.length, b.animals.length], [181, 123]);
  const r = regional(b.animals.concat(b.dead), b.env!.migrations, b.tick);
  assert.deepEqual(
    [
      a.env!.total,
      b.env!.crossings,
      r.count,
      r.individuals,
      r.eligible,
      r.survived,
    ],
    [0, 238, 166, 131, 151, 53],
  );
});
