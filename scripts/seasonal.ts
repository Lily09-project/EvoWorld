import { create, step, defaults, DAY, LIMIT, apply } from "../src/engine.ts";
import { copyWorld } from "../src/archive.ts";
import { balance } from "../src/ecology.ts";
import { regional } from "../src/migration.ts";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const rows = [
  "seed,corridor,stop_tick,alive,west,east,crossings,settlements,distinct,tracked_5d,survived_5d,grazer_distance,hunter_distance,peak_abs_energy_error",
];
for (const seed of [2048, ...Array.from({ length: 10 }, (_, i) => i + 1)]) {
  const w = create({
    ...defaults,
    ecology: true,
    seasonal: true,
    seed,
    disasters: false,
    corridor: false,
    migrate: true,
  });
  let error = 0;
  function run(world: typeof w, day: number) {
    while (
      world.tick < day * DAY &&
      world.animals.length &&
      world.animals.length < LIMIT
    ) {
      step(world);
      error = Math.max(error, Math.abs(balance(world)));
      assert(error < 1e-6);
    }
  }
  run(w, 20);
  const initialError = error,
    b = copyWorld(w);
  for (const island of [w, b]) {
    error = initialError;
    if (island === b)
      apply(island, {
        tick: island.tick,
        kind: "corridor",
        value: 1,
        x: 0,
        y: 0,
      });
    run(island, 30);
    if (island.tick === 30 * DAY)
      apply(island, {
        tick: island.tick,
        kind: "drought",
        value: 1,
        x: 0,
        y: 0,
      });
    run(island, 100);
    const e = island.env!,
      r = regional(
        island.animals.concat(island.dead),
        e.migrations,
        island.tick,
      );
    if (!e.corridor) assert.equal(r.count, 0);
    assert.equal(e.total, r.count);
    const west = island.animals.filter((a) => a.settled === 0).length;
    rows.push(
      [
        seed,
        +e.corridor,
        island.tick,
        island.animals.length,
        west,
        island.animals.length - west,
        e.crossings,
        r.count,
        r.individuals,
        r.eligible,
        r.survived,
        ...["grazer", "hunter"].map(
          (s) => r.distances.find((d) => d.species === s)?.distance ?? "",
        ),
        error,
      ].join(","),
    );
  }
}
writeFileSync("reports/seasonal.csv", rows.join("\n") + "\n");
console.log(rows.join("\n"));
