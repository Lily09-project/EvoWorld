import { create, step, defaults, DAY, LIMIT } from "../src/engine.ts";
import assert from "node:assert/strict";

if (!global.gc) throw Error("Run node --expose-gc scripts/endurance.mjs");
for (const count of [120, 500].filter(
  (n) => !process.argv[2] || n === Number(process.argv[2]),
)) {
  const world = create({ ...defaults, count });
  const durations = new Float64Array(DAY * 1000);
  const heap = [];
  function sample() {
    global.gc();
    heap.push([
      world.tick / DAY,
      Math.round(process.memoryUsage().heapUsed / 1024),
      Math.round(process.memoryUsage().arrayBuffers / 1024),
    ]);
  }
  sample();
  while (
    world.tick < durations.length &&
    world.animals.length &&
    world.animals.length < LIMIT
  ) {
    const tick = world.tick;
    const start = performance.now();
    step(world);
    durations[tick] = performance.now() - start;
    assert.equal(world.tick, tick + 1);
    if (world.tick % (100 * DAY) === 0) sample();
  }
  if (world.tick % (100 * DAY)) sample();
  const times = durations.subarray(0, world.tick).sort();
  console.log(
    JSON.stringify({
      count,
      seed: defaults.seed,
      days: world.tick / DAY,
      remaining: world.animals.length,
      p95ms: times[Math.ceil(times.length * 0.95) - 1],
      dayAndHeapKiB: heap,
    }),
  );
}
