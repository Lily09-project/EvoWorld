import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  create,
  advance,
  defaults,
  DAY,
  step,
  land,
} from "../src/engine.ts";
import { checkpoint, replay, fresh } from "../src/session.ts";
test("five-day snapshot replay agrees with single steps, including same-tick actions", () => {
  const w = create(),
    l = fresh();
  for (let i = 1; i <= 20; i++) {
    const p = checkpoint([w], w.tick, l.commands.length);
    if (i === 4)
      for (const value of [0, 0.5, 1]) {
        const c = {
          kind: "rain" as const,
          value,
          x: 0,
          y: 0,
          tick: w.tick,
          side: 0,
        };
        apply(w, c);
        l.commands.push(c);
      }
    l.tick = i * 5 * DAY;
    while (w.tick < l.tick) step(w);
    assert.deepEqual(replay(l, p)[0], w);
    const all = w.animals.concat(w.dead);
    assert.equal(new Set(all.map((a) => a.id)).size, w.next - 1);
    assert.ok(
      w.animals.every((a) => land(a.x, a.y) && Number.isFinite(a.energy)),
    );
  }
});
test("extinction preserves fate, parentage and terminal tick", () => {
  const w = create();
  w.rain = 0;
  advance(w, 20000);
  assert.equal(w.animals.length, 0);
  assert.equal(w.dead.at(-1)?.died, w.tick);
  assert.match(w.events[0], /滅絕/);
});
test("habitats, clone inheritance and neural inputs", () => {
  for (const habitat of ["grass", "sparse", "oasis"] as const) {
    const w = create({
      ...defaults,
      habitat,
      clone: true,
      mutation: 0,
      brain: true,
    });
    step(w);
    assert.equal(w.animals[0].decision?.length, 10);
    assert.equal(w.animals[0].weights.length, 68);
    assert.deepEqual(w.animals[0].weights, w.animals[1].weights);
  }
  for (const mutation of [0, 0.08]) {
    const w = create({ ...defaults, clone: true, mutation });
    advance(w, 20 * DAY);
    const a = w.animals.concat(w.dead);
    assert.equal(new Set(a.map((b) => b.sight)).size > 1, mutation > 0);
    assert.ok(
      a.every(
        (b) => b.sight >= 2 && b.sight <= 12 && (!b.parent || b.parent < b.id),
      ),
    );
  }
});
