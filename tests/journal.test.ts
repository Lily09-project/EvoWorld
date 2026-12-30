import test from "node:test";
import assert from "node:assert/strict";
import { challengeLog, todaySeed } from "../src/challenge.ts";
import { validate, frame } from "../src/session.ts";
import { create, advance, DAY, apply } from "../src/engine.ts";
import { Activity, Journal, populationTotals } from "../src/journal.ts";
test("daily seed and replay", () => {
  const seed = todaySeed(new Date("2026-12-30T23:00Z"));
  assert.equal(seed, 20261230);
  const log = challengeLog("extreme", seed);
  validate(log);
  assert.equal(log.engine, "1.3.0");
  assert.throws(() => validate({ ...log, engine: "1.2.0" }));
  const run = () => {
    const w = create(log.config);
    for (const c of log.commands) apply(w, c);
    advance(w, 21 * DAY);
    return frame(w);
  };
  const result = run();
  assert.deepEqual(result, run());
  assert.match(result.events.join(" "), /疫病/);
  assert.match(result.events.join(" "), /寒流/);
});
test("rolling samples expire and journal stays bounded without storage", () => {
  const w = create(),
    a = new Activity(),
    b = new Journal();
  a.sample(frame(w));
  a.sample(frame(w));
  w.tick = DAY;
  a.sample(frame(w));
  assert.equal(
    a.total.reduce((x, y) => x + y),
    w.animals.length,
  );
  for (let n = 0; n < 40; n++) b.finish("daily", "normal", n, "C");
  assert.equal(b.data.runs.length, 30);
  assert.equal(b.data.runs[0].score, 39);
});

test("cumulative births survive daily counter reset", () => {
  const w = create();
  advance(w, 10 * DAY);
  assert.equal(w.births, 0);
  const deaths = w.history.reduce((n, r) => n + r.deaths, 0);
  const totals = populationTotals(w.config.count, w.animals.length, deaths);
  assert.equal(
    totals.births,
    w.history.reduce((n, r) => n + r.births, 0),
  );
  assert.ok(totals.births > 0);
});
