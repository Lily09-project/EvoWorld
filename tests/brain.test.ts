import { historyOf } from "../src/archive.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { create, defaults, step, network, advance } from "../src/engine.ts";
import { fresh, replay } from "../src/session.ts";
test("network: independent layer arithmetic and indexing", () => {
  const zero = Array(68).fill(0);
  assert.deepEqual(network(Array(8).fill(0), zero).outputs, [0, 0]);
  zero[54] = 0.5;
  assert.equal(network(Array(8).fill(0), zero).outputs[0], Math.tanh(0.5));
  assert.throws(() => network([], []));
  for (let i = 0; i < 100; i++) {
    const x = Array.from({ length: 8 }, (_, j) => Math.sin(i + j)),
      w = Array.from({ length: 68 }, (_, j) => Math.cos(i - j));
    const calc = (a: number[], k: number) =>
      Math.tanh([1, ...a].reduce((n, v, j) => n + v * w[k + j], 0));
    const hidden = Array.from({ length: 6 }, (_, j) => calc(x, 9 * j));
    assert.deepEqual(network(x, w), {
      hidden,
      outputs: [calc(hidden, 54), calc(hidden, 61)],
    });
  }
});
test("network: sample once, retain, refresh on missing target", () => {
  const w = create({ ...defaults, brain: true });
  step(w);
  const a = w.animals[0];
  assert.equal(a.inferred, 1);
  a.target = -1;
  step(w);
  assert.equal(a.inferred, 1);
  a.target = 99999;
  step(w);
  assert.equal(a.inferred, 3);
  advance(w, 6);
  assert.equal(a.inferred, 6);
});
test("brain demo: replay, inheritance, bounds and old trajectory", () => {
  for (const mutation of [0, 0.08]) {
    const config = { ...defaults, brain: true, mutation };
    const w = create(config);
    advance(w, 601);
    const a = w.animals.find((x) => x.id === 121)!,
      b = w.animals.find((x) => x.id === a.parent)!;
    assert.equal(a.parent, 6);
    assert.equal(a.inferred, 601);
    assert.equal(a.weights.length, 68);
    assert.equal(
      a.weights.some((x, i) => x !== b.weights[i]),
      !!mutation,
    );
    assert.ok(
      a.weights.every(
        (x, i) => Math.abs(x) <= 3 && Math.abs(x - b.weights[i]) <= 0.1500001,
      ),
    );
    assert.deepEqual(
      replay({ ...fresh(config), tick: 601 })[0].animals,
      w.animals,
    );
    if (mutation) assert.ok(Math.abs(a.x - 49.81278371617746) < 1e-9);
  }
});

test("density lookup agrees with full scan on the first inference", () => {
  for (const seed of [1, 2048, 99]) {
    const w = create({ ...defaults, seed, brain: true, count: 500 });
    const start = w.animals.map((a) => ({ ...a })),
      food = new Set(w.food);
    step(w);
    for (const a of start) {
      const b =
        w.animals.find((x) => x.id === a.id) ?? historyOf(w).find(a.id)!;
      const count = start.filter(
        (o) =>
          o.id !== a.id && (o.x - a.x) ** 2 + (o.y - a.y) ** 2 <= a.sight ** 2,
      ).length;
      assert.equal(b.decision![6], Math.min(1, count / 6));
      const n = [...food].filter(
        (i) =>
          ((i % 160) + 0.5 - a.x) ** 2 +
            (Math.floor(i / 160) + 0.5 - a.y) ** 2 <=
          a.sight ** 2,
      ).length;
      // One plant may have been supplied before inference.
      assert.ok(
        [n, n + 1].map((v) => Math.min(1, v / 6)).includes(b.decision![5]),
      );
    }
  }
});
