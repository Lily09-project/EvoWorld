import { test } from "node:test";
import assert from "node:assert/strict";
import {
  check,
  jobs,
  initial,
  run,
  interaction,
  statistics,
  pairs,
  prepare,
  progress,
  replay,
  denominator,
} from "../src/study.ts";
import {
  lookup,
  parseQuestion,
  report,
  toPlan,
  summary,
} from "../src/studyGuide.ts";
import { id } from "../src/studyStore.ts";
import { LIMIT } from "../src/engine.ts";

const q = "正常和一半雨量，分別用 4% 和 8% 突變率，比較 30 組種子的期末隻數";
const dual = check({ ...toPlan(parseQuestion(q)), steps: 10000 });
test("120 combinations and explicit confirmation of missing steps", () => {
  assert.equal(parseQuestion(q).confirmSteps, true);
  assert.equal(jobs(dual).length, 120);
  assert.equal(jobs(dual).length * dual.steps, 1200000);
  for (const invalid of [
    { mutation2: 4 },
    { mutation2: 3 },
    { mutation2: 101 },
    { mutation2: null },
    { version: "study/1" },
    { steps: 50000 },
  ])
    assert.throws(() => check({ ...dual, ...invalid }));
  for (const invalid of [
    q + "，31 組種子",
    q + "，每組 50000 步",
    q.replace("4% 和 ", ""),
    q + "或速度",
  ])
    assert.throws(() => parseQuestion(invalid));
  const old = check({ ...initial, mutation: 4, version: "study/1" });
  assert.equal(old.mutation, 4);
  assert.notEqual(id(old), id({ ...old, version: "study/2" }));
  assert.notEqual(id(dual), id({ ...dual, count: 121 }));
});
test("499/500,599/600,1999/2000 and fertility denominator", () => {
  const at = (steps: number) => run({ ...initial, steps }, 2048, 100);
  assert.equal(at(499).fertility, null);
  assert.equal(at(500).fertility, 0);
  assert.equal(at(599).births, 0);
  assert(at(600).births! > 0);
  assert.equal(at(1999).offspring, null);
  const a = at(2000);
  assert.equal(denominator(a, "offspring"), 120);
  assert(a.offspring! > 0);
  assert.equal(parseQuestion("正常與一半雨量，比較繁殖").metric, "offspring");
  assert.equal(
    parseQuestion("正常與一半雨量，比較 500 步平均子代").metric,
    "fertility",
  );
});
test("difference in differences uses matched cells and retains unaffected pairs", () => {
  const raw = run(dual, 2048, 100);
  const rows = jobs(dual)
    .slice(0, 4)
    .map((v, i) => ({ ...raw, ...v, population: [100, 70, 110, 95][i] }));
  const s = summary(dual, rows, 50, "population", "interaction");
  assert.equal(s.st?.mean, 15);
  assert.equal(s.st?.n, 1);
  assert.match(
    report(dual, rows, "population", "test"),
    /2048 \| -30 \| -15 \| 15/,
  );
  assert.equal(
    interaction(dual, rows.slice(0, 3), 50, "population")[0].diff,
    null,
  );
  assert.equal(pairs(dual, rows.slice(0, 3), 50, "population")[0].diff, -30);
  assert.equal(
    pairs(
      dual,
      rows.map((x) => ({ ...x, version: "study/1" })),
      50,
      "population",
    )[0].diff,
    null,
  );
  assert.equal(
    lookup(
      dual,
      rows,
      "查種子 2048 雨量 50% 突變率 8% 期末隻數",
      '{"metric":"population"}',
    ).value,
    95,
  );
  assert.throws(() =>
    lookup(
      dual,
      rows,
      "查種子 2048 雨量 50% 期末隻數",
      '{"metric":"population"}',
    ),
  );
  const values = Array.from({ length: 20 }, (_, i) => (i % 2 ? -1 : 1));
  const ci = statistics(values)!.ci!;
  assert(ci[0] < 0 && ci[1] > 0);
  ci[0] = 33;
  assert(statistics(values)!.ci![0] < 0);
});
test("extinction preserves cutoff, zero and unknown; cap excludes row", () => {
  const p = check({
    ...initial,
    seeds: [1],
    count: 1,
    steps: 50000,
    rain: [100, 0],
  });
  const row = run(p, 1, 0);
  assert(row.tick < row.end);
  assert.equal(row.population, 0);
  assert.equal(row.speed, null);
  const seek = replay(p, 1, 0);
  assert.deepEqual(seek(row.end), seek(row.tick));
  const w = prepare(p, 1, 0);
  w.animals.length = LIMIT;
  assert.throws(() => progress(w, p, 0, 1000), /上限/);
});
