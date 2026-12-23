import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  check,
  prepare,
  progress,
  run,
  statistics,
  groups,
  replay,
  pairs,
  templates,
  type Plan,
} from "../src/study.ts";
import {
  report,
  parseQuestion,
  draft,
  summary,
  toPlan,
} from "../src/studyGuide.ts";
import { terrain } from "../src/terrain.ts";
const seed = 2048;
const plant = { cell: 8070, tool: "森林" };
const gene = { cell: 8070, tool: "個體", gene: templates[0] };
const seasonal = check({
  ...initial,
  model: "seasonal",
  edits: [plant, gene],
  switchAt: 700,
});
test("study schema rejects malformed batches before launch", () => {
  for (const fields of [
    { version: "unknown" },
    { extra: true },
    { steps: -1 },
    { rain: [0, 0] },
    { seeds: [1, 1] },
    { count: Infinity },
    { rain: [0, 201] },
    { model: "other" },
    { switchAt: 2000 },
    { mutation: 100.1 },
    { count: 500, edits: [gene] },
    { edits: [plant] },
    { edits: [gene, { ...gene, gene: { ...gene.gene, sight: 2 } }] },
    { edits: [{ ...gene, gene: { speed: 1 } }] },
    { seeds: Array.from({ length: 60 }, (_, i) => i + 1), steps: 100000 },
  ]) {
    assert.throws(() => check({ ...initial, ...fields }));
  }
  for (const cell of [-1, 0, 159, 15840, 15999, 16000, 4.3])
    assert.throws(() => check({ ...seasonal, edits: [{ ...plant, cell }] }));
  assert.throws(() =>
    prepare(
      check({ ...seasonal, edits: [{ ...plant, cell: 8080 }] }),
      seed,
      100,
    ),
  );
});
test("world edits keep terrain, food and editable templates isolated", () => {
  const before = terrain(seed).slice(),
    p = check({
      ...seasonal,
      edits: [...seasonal.edits, { tool: "食物", cell: 8070 }],
    });
  const w = prepare(p, seed, 50);
  assert.equal(w.studioCover![8070], 2);
  assert.equal(w.animals.at(-1)!.speed, 12);
  assert.equal(w.food.has(8070), true);
  assert.equal(w.animals.length, 121);
  assert.equal(w.history[0].count, 121);
  assert.deepEqual(before, terrain(seed));
  progress(w, p, 50, 699);
  assert.equal(w.rain, 1);
  progress(w, p, 50, 700);
  assert.equal(w.rain, 0.5);
  const clear = prepare(
    check({ ...p, edits: [...p.edits, { tool: "移除", cell: 8070 }] }),
    seed,
    50,
  );
  assert.equal(clear.food.has(8070), false);
});
test("twenty checkpoint seeks per seed match from-scratch history", () => {
  for (const s of seasonal.seeds) {
    const seek = replay(seasonal, s, 50),
      end = seek(seasonal.steps);
    const ticks = [
      0,
      699,
      700,
      701,
      seasonal.steps,
      ...[...end.dead, ...end.animals]
        .map((a) => a.born)
        .filter(Boolean)
        .slice(0, 15),
    ];
    assert.equal(ticks.length, 20);
    for (const t of ticks.reverse()) {
      const start = prepare(seasonal, s, 50);
      progress(start, seasonal, 50, t);
      assert.deepEqual(seek(t), start);
    }
  }
});
test("cohorts keep early deaths and exclude incomplete windows", () => {
  const people = [0, 1, 2, 5].map((_, i) => ({
    id: i + 1,
    parent: 0,
    born: 0,
    died: i < 2 ? 300 : undefined,
    family: i + 1,
    speed: 8,
    generation: 1,
    sight: 6,
  }));
  let id = 5;
  for (const [i, n] of [0, 1, 2, 5].entries()) {
    for (let j = 0; j < n; j++)
      people.push({
        ...people[i],
        parent: i + 1,
        id: id++,
        born: 200,
        died: undefined,
        generation: 2,
      });
  }
  const bins = groups(people, 500);
  assert.equal(bins[0].n, 4);
  assert.equal(bins[0].fertility, 2);
  assert.equal(bins[0].survival, 0.5);
  assert.equal(bins[0].partial, 8);
  assert.equal(
    bins
      .filter((b) => b.key.startsWith("家系"))
      .reduce((n, b) => n + b.children, 0),
    8,
  );
  assert.equal(groups(people, 499)[0].survival, null);
});
test("paired differences use seeded bootstrap only with enough independent pairs", () => {
  assert.equal(statistics([]), null);
  assert.deepEqual(statistics([2, -2, 0]), {
    mean: 0,
    n: 3,
    sd: 2,
    q1: -1,
    median: 0,
    q3: 1,
    ci: null,
  });
  assert.equal(statistics([3])!.sd, null);
  assert.deepEqual(statistics(Array(20).fill(0))!.ci, [0, 0]);
  const v = Array.from({ length: 30 }, (_, i) => i * 1000);
  assert.deepEqual(statistics(v), statistics(v.reverse()));
  const rows = [run(initial, seed, 100), run(initial, seed, 50)];
  assert.deepEqual(
    pairs(initial, rows, 50, "population").map((p) => p.diff),
    [-79, null, null],
  );
  assert.match(
    report(initial, rows, "population", "手動"),
    /2048 \| 251 \| 172 \| -79/,
  );
  assert.match(summary(initial, rows, 50, "population").limitation, /尚有缺列/);
});
test("draft validation rejects unsupported fields and never runs a job", () => {
  const d = parseQuestion(
    "正常與 50%、150% 雨量，30 組種子，各 10,000 步，觀察存活率",
  );
  const p = toPlan(d);
  assert.equal(p.rain.length * p.seeds.length * p.steps, 900000);
  assert.equal(d.metric, "survival");
  for (const bad of [
    { ...d, run: true },
    { ...d, seeds: 0 },
    { ...d, seeds: 9999 },
    { ...d, metric: "__proto__" },
    { ...d, steps: 0 },
    { ...d, rain: [1, "5"] },
  ])
    assert.throws(() => draft(JSON.stringify(bad)));
  for (const bad of [
    "比較雨量",
    "執行命令",
    "溫度 50% 和 80%",
    "正常與 50% 增加視野",
  ])
    assert.throws(() => parseQuestion(bad));
});
