import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
if (!process.argv[4]) {
  for (let trial = 1; trial <= 3; trial++)
    for (const spec of [
      "0,120,2048",
      "0,500,2048",
      "1,120,2048",
      "1,500,2048",
      "1,500,4",
      "2,120,2048",
      "2,500,2048",
      "2,500,4",
    ])
      for (const source of process.argv.length > 2
        ? process.argv.slice(2)
        : ["../src/engine.ts"]) {
        if (spec.startsWith("2,") && source !== "../src/engine.ts") continue;
        execFileSync(
          process.execPath,
          ["--expose-gc", process.argv[1], source, trial, spec],
          { stdio: "inherit" },
        );
      }
  process.exit();
}
const { defaults, create, step, DAY, LIMIT } = await import(
  process.argv[2] || "../src/engine.ts"
);
{
  const [eco, count, seed] = process.argv[4].split(",").map(Number),
    ecology = !!eco,
    trial = Number(process.argv[3]);
  const w = create({
    ...defaults,
    count,
    ecology,
    seed,
    ...(eco === 2 ? { seasonal: true, corridor: true } : {}),
  });
  const times = new Float64Array(DAY * 1000);
  function memory() {
    global.gc();
    const { heapUsed, arrayBuffers } = process.memoryUsage();
    return Math.round((heapUsed + arrayBuffers) / 1024);
  }
  const start = memory();
  while (
    w.tick < times.length &&
    w.animals.length &&
    w.animals.length < LIMIT
  ) {
    const t = performance.now();
    step(w);
    times[w.tick - 1] = performance.now() - t;
  }
  const delta = memory() - start;
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        w.animals,
        w.dead,
        w.ecology,
        [...w.food],
        w.history.map(({ day, count, births, deaths, food, sight, speed }) => [
          day,
          count,
          births,
          deaths,
          food,
          sight,
          speed,
        ]),
      ]),
    )
    .digest("hex");
  console.log(
    JSON.stringify({
      source: process.argv[2],
      seed,
      trial,
      eco,
      ecology,
      count,
      tick: w.tick,
      alive: w.animals.length,
      p95: times.subarray(0, w.tick).sort()[Math.ceil(w.tick * 0.95) - 1],
      delta,
      digest,
    }),
  );
}
