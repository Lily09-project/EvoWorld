import { test } from "node:test";
import assert from "node:assert/strict";
import { create, defaults, apply, advance, DAY } from "../src/engine.ts";
import { fresh, replay, frame } from "../src/session.ts";
import { summary, contain, forkRain, chance } from "../src/analysis.ts";
test("Fork assigns an actual contrast and replays historical rain instructions", () => {
  for (const rain of [0, 0.5, 1]) {
    const a = create(),
      b = create(),
      log = fresh(defaults);
    const c = {
      kind: "rain" as const,
      value: rain,
      tick: 0,
      x: 0,
      y: 0,
      side: 0,
    };
    const f = { ...c, side: 1, value: forkRain(rain) };
    assert.equal(chance(f.value), rain === 1 ? "23%" : "46%");
    apply(a, c);
    apply(b, c);
    apply(b, f);
    advance(a, DAY);
    advance(b, DAY);
    log.fork = 0;
    log.tick = DAY;
    log.commands = [c, f];
    assert.deepEqual(replay(log), [a, b]);
    f.value = 0.5;
    assert.equal(replay(log)[1].rain, 0.5);
  }
});
test("PNG layout contains all pixels without stretching", () => {
  for (const [w, h] of [
    [375, 812],
    [1440, 900],
    [320, 568],
    [1920, 1080],
  ]) {
    const [x, y, a, b] = contain(w, h, 566, 360);
    assert.ok(Math.abs(a / b - w / h) < 1e-9);
    assert.ok(
      Math.abs(x * 2 + a - 566) < 1e-8 && Math.abs(y * 2 + b - 360) < 1e-8,
    );
  }
});
test("population summary distinguishes absent denominators and zero counts", () => {
  const w = create({ ...defaults, clone: true });
  assert.deepEqual(summary(frame(w), []), {
    energy: "60.00",
    life: "—",
    starved: 0,
    old: 0,
    families: 120,
    types: 1,
    birthRate: "—",
    deathRate: "—",
  });
  w.rain = 0;
  advance(w, 20000);
  const s = summary(frame(w), w.dead);
  assert.equal(s.energy, "—");
  assert.equal(s.starved + s.old, w.dead.length);
  assert.ok(Number(s.life) > 0);
});
