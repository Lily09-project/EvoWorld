import test from "node:test";
import assert from "node:assert/strict";
import { advance, coast, create, defaults, land } from "../src/engine.ts";
import { Archive, copyWorld, historyOf } from "../src/archive.ts";
test("coast fast path preserves exact land classification", () => {
  for (let x = 0; x < 160; x += 0.25)
    for (let y = 0; y < 100; y += 0.25)
      assert.equal(
        land(x, y),
        x >= 1 && x < 159 && y >= 1 && y < 99 && coast(x, y) > 0,
      );
});
test("archive preserves neural records and isolates fork tails", () => {
  const a = create({ ...defaults, brain: true, count: 1 }).animals[0];
  const archive = new Archive();
  const records = Array.from({ length: 257 }, (_, i) => ({
    ...a,
    id: i + 1,
    died: 500 + i,
    decision: [1, 2, 3],
  }));
  records.forEach((r) => archive.append(r));
  const copy = archive.copy();
  archive.append({ ...a, died: 800 });
  assert.deepEqual(copy.since(), records);
  assert.deepEqual(copy.find(257), records[256]);
  copy.read(0)!.weights[0] = 99;
  assert.deepEqual(copy.read(0), records[0]);
  const world = create();
  advance(world, 4000);
  const b = copyWorld(world);
  const before = historyOf(b).since();
  advance(world, 8000);
  assert.deepEqual(b.dead, before);
});
