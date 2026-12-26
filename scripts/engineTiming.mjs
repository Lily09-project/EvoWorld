import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
if (!process.argv[4]) {
  for (let trial = 1; trial <= 3; trial++)
    for (const count of [120, 500])
      for (const path of [...process.argv.slice(2), "../src/engine.ts"]) {
        execFileSync(
          process.execPath,
          ["--expose-gc", process.argv[1], path, String(trial), String(count)],
          { stdio: "inherit" },
        );
      }
} else {
  const { create, step, defaults, LIMIT } = await import(process.argv[2]);
  const count = Number(process.argv[4]),
    world = create({ ...defaults, brain: false, count });
  const samples = new Float64Array(200000);
  const memory = () => {
    global.gc();
    const m = process.memoryUsage();
    return Math.round((m.heapUsed + m.arrayBuffers) / 1024);
  };
  const initial = memory();
  const hash = createHash("sha256");
  while (
    world.tick < samples.length &&
    world.animals.length &&
    world.animals.length < LIMIT
  ) {
    const start = performance.now();
    step(world);
    samples[world.tick - 1] = performance.now() - start;
    if (world.tick % 200 === 0)
      hash.update(
        JSON.stringify(
          world.animals.map((a) => [a.id, a.x, a.y, a.energy, a.family]),
        ),
      );
  }
  hash.update(
    JSON.stringify([
      world.tick,
      world.births,
      world.deaths,
      Array.from(world.food),
    ]),
  );
  console.log(
    JSON.stringify({
      path: process.argv[2],
      trial: +process.argv[3],
      count,
      tick: world.tick,
      alive: world.animals.length,
      heapKiB: memory() - initial,
      p95: samples.subarray(0, world.tick).sort()[
        Math.ceil(world.tick * 0.95) - 1
      ],
      hash: hash.digest("hex"),
    }),
  );
}
