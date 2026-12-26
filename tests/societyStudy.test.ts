import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DAY } from "../src/engine.ts";
import { causeOf, lookback, losses } from "../src/extinction.ts";
import { experiment } from "../src/society.ts";
import {
  arms,
  compare,
  csv,
  enabledBy,
  habitats,
  holm,
  lossSummary,
  measure,
  signTest,
  survival,
  together,
  type Arm,
  type Row,
} from "../src/societyStudy.ts";

const kinds = ["grazer", "hunter"] as const;
const file = JSON.parse(
  readFileSync(
    new URL("../docs/experiments/society50.json", import.meta.url),
    "utf8",
  ),
) as { steps: number; seeds: number[]; rows: Row[] };

function fake(seed: number, arm: Arm, lost: number | null, tick = 10000): Row {
  const none = { start: 1, births: 0, alive: 1, lived: 1 };
  const deaths = { energy: 0, hunted: 0, age: 0 };
  return {
    seed,
    arm,
    habitat: "grass",
    ticks: 10000,
    tick,
    outcome: "",
    maxError: 0,
    species: { grazer: { ...none, deaths }, hunter: { ...none, deaths } },
    losses:
      lost === null
        ? []
        : [
            {
              species: "hunter",
              tick: lost,
              last: {
                id: 1,
                family: 1,
                generation: 0,
                born: 0,
                cause: "energy",
              },
              from: Math.max(0, lost - lookback),
              start: 1,
              births: 0,
              deaths: { ...deaths, energy: 1 },
              lastBirth: null,
              others: [1, 1],
              kills: 0,
            },
          ],
  };
}

test("an extinction is explained by the same births and deaths as the run", () => {
  // The hunters of this run disappear within the window.
  const found = file.rows.find(
    (r) => r.losses.length && r.losses[0].tick < 6000,
  )!;
  const model = experiment({ ...found, enabled: enabledBy(found.arm) });
  const daily = [[110, 10]];
  let gone: number | undefined;
  while (model.w.tick < found.ticks && model.advance()) {
    const alive = kinds.map(
      (k) => model.w.animals.filter((a) => a.species === k).length,
    );
    if (model.w.tick % DAY === 0) daily.push(alive);
    if (gone === undefined && alive.includes(0)) gone = model.w.tick;
  }
  const r = model.result();
  assert.equal(together({ ...found, ...r }), gone);
  assert.deepEqual(r.losses, found.losses);
  assert.deepEqual(
    r.days.slice(0, daily.length).map((d) => d.slice(0, 2)),
    daily,
  );
  for (const loss of r.losses) {
    const { energy, hunted, age } = loss.deaths;
    assert.equal(loss.start + loss.births, energy + hunted + age);
    if (loss.from % DAY === 0 && loss.from)
      assert.equal(
        loss.start,
        daily[loss.from / DAY][kinds.indexOf(loss.species)],
      );
    const last = model.w.dead.find((a) => a.id === loss.last.id)!;
    assert.equal(last.died, loss.tick);
    assert.equal(causeOf(last), loss.last.cause);
  }
  for (const k of kinds) {
    const s = r.species[k];
    const died = s.deaths.energy + s.deaths.hunted + s.deaths.age;
    assert.equal(s.start + s.births - died, s.alive);
  }
});
test("a living species has no extinction record", () => {
  const model = experiment({
    seed: 1,
    habitat: "grass",
    ticks: 200,
    enabled: [],
  });
  assert.deepEqual(losses(model.w.animals), []);
});
test("saved results cover every combination and can be recomputed", () => {
  assert.equal(file.rows.length, 720);
  const keys = new Set(file.rows.map((r) => [r.habitat, r.seed, r.arm].join()));
  for (const h of Object.keys(habitats))
    for (const seed of file.seeds)
      for (const arm of arms) assert(keys.has([h, seed, arm].join()));
  assert(file.rows.every((r) => r.maxError < 1e-6 && r.ticks === file.steps));
  for (const i of [7, 251, 602]) {
    const { maxError, ...saved } = file.rows[i];
    const { maxError: now, ...again } = measure(file.rows[i]);
    assert.deepEqual(again, saved);
    assert(Math.abs(now - maxError) < 1e-9);
  }
});
test("a run stopped by the population limit gives no value and no pair", () => {
  assert.equal(together(fake(1, "none", null, 700)), null);
  assert.equal(together(fake(1, "none", 600, 700)), 600);
  assert.equal(together(fake(1, "none", null)), 10000);
  const rows = [
    fake(1, "none", null),
    fake(1, "share", null, 700),
    fake(2, "none", 4000),
    fake(2, "share", 6000),
    fake(3, "share", 6000),
  ];
  const share = compare(rows).find((t) => t.arm === "share")!;
  assert.deepEqual([share.runs, share.known, share.pairs.length], [3, 2, 1]);
  assert.deepEqual([share.longer, share.shorter, share.same], [1, 0, 0]);
  assert.equal(share.difference, 10);
  assert.equal(share.verdict, "few");
});
test("exact sign test and Holm correction match hand-worked values", () => {
  assert.equal(signTest(0, 0), 1);
  assert.equal(signTest(5, 0), 0.0625);
  assert.equal(signTest(1, 9), 22 / 1024);
  assert.equal(signTest(5, 5), 1);
  assert.deepEqual(
    holm([0.01, 0.04, 0.03, 0.5]).map((p) => Number(p.toFixed(6))),
    [0.04, 0.09, 0.09, 0.5],
  );
});
test("a verdict needs enough seeds and a consistent direction", () => {
  const rows = Array.from({ length: 24 }, (_, i) => i + 1).flatMap((seed) => [
    fake(seed, "none", null),
    fake(seed, "evade", 5000),
    fake(seed, "share", seed % 2 ? 9000 : null),
    fake(seed, "flock", seed > 2 ? null : 9000),
  ]);
  const verdicts = Object.fromEntries(
    compare(rows).map((t) => [t.arm, t.verdict]),
  );
  assert.equal(verdicts.evade, "shorter");
  assert.equal(verdicts.share, "shorter");
  assert.equal(verdicts.flock, "unclear");
});
test("survival counts seeds, and summaries follow the runs", () => {
  const rows = [
    fake(1, "all", 1000),
    fake(2, "all", 1001),
    fake(3, "all", null),
    fake(4, "all", null, 900),
  ];
  const line = survival(rows, 10000);
  assert.equal(line.length, 51);
  assert.deepEqual([line[0], line[4], line[5], line[6]], [1, 1, 2 / 3, 1 / 3]);
  assert.equal(line[50], 1 / 3);
  const s = lossSummary(rows, "hunter")!;
  assert.deepEqual([s.count, s.runs, s.childless], [2, 4, 2]);
  assert.equal(s.middle.toFixed(4), "5.0025");
  assert.equal(lossSummary(rows, "grazer"), null);
  const lines = csv(rows).trim().split("\n");
  assert.equal(lines.length, 5);
  assert(
    lines.every((l) => l.split(",").length === lines[0].split(",").length),
  );
});
