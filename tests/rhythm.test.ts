import test from "node:test";
import { baselineCsv } from "../src/pairTrend.ts";
test("baseline CSV preserves slot order and reverse time with gaps", () => {
  const a = { day: 2, total: [10, 20], sun: [4, 9], moon: [6, 11] };
  const b = { day: 9, total: [20, 18], sun: [9, 8], moon: [11, 10] };
  const lines = baselineCsv(b, a, [3, 1]).split("\r\n");
  assert.equal(lines.length, 7);
  assert.equal(lines[1], "3,全部,9,2,7,20,10,-10");
  assert.equal(lines[6], "1,夜行,9,2,7,10,11,1");
  assert.match(baselineCsv(a, a, [1, 2]), /1,日行,2,2,0,4,4,0/);
});
import assert from "node:assert/strict";
import { DAY } from "../src/engine.ts";
import {
  largestGap,
  leadChanges,
  extremes,
  baselineChange,
} from "../src/pairTrend.ts";
test("a pinned observation supports both time directions and metric changes", () => {
  const a = { day: 3, total: [10, 20], sun: [4, 9], moon: [6, 11] };
  const b = { day: 9, total: [20, 18], sun: [9, 8], moon: [11, 10] };
  assert.deepEqual(baselineChange(a, b, "total"), [10, -2]);
  assert.deepEqual(baselineChange(b, a, "moon"), [-5, 1]);
  assert.deepEqual(baselineChange(a, a, "sun"), [0, 0]);
});
test("changes compare adjacent observations and keep the earliest tie", () => {
  const rows = [
    [2, 6],
    [6, 3],
    [1, 5],
    [5, 2],
  ].map((total, i) => ({ day: i * 4, total, sun: [1, 1], moon: total }));
  assert.deepEqual(extremes(rows, "total"), [
    { index: 1, delta: 4 },
    { index: 2, delta: -5 },
    { index: 2, delta: 2 },
    { index: 1, delta: -3 },
  ]);
  assert(extremes(rows, "sun").every((r) => r.index === -1));
  assert(extremes(rows.slice(1, 2), "moon").every((r) => r.index === -1));
});
test("lead changes skip ties and use observed indices only", () => {
  const rows = [
    [1, 1],
    [1, 2],
    [2, 2],
    [1, 2],
    [4, 2],
    [1, 1],
    [0, 3],
  ].map((total, i) => ({ total, day: i * 3, sun: [0, 0], moon: total }));
  assert.deepEqual(leadChanges(rows, "total"), {
    left: 1,
    right: 3,
    ties: 3,
    turns: [4, 6],
  });
  assert.deepEqual(leadChanges(rows, "sun"), {
    left: 0,
    right: 0,
    ties: 7,
    turns: [],
  });
  assert.deepEqual(leadChanges(rows.slice(4), "moon").turns, [2]);
});
test("gap uses magnitude, earliest tie and the chosen population", () => {
  const rows = [
    { day: 1, total: [10, 10], sun: [10, 0], moon: [0, 10] },
    { day: 4, total: [9, 5], sun: [4, 4], moon: [5, 1] },
    { day: 7, total: [5, 9], sun: [4, 4], moon: [1, 5] },
  ];
  assert.equal(largestGap(rows, "total"), 1);
  assert.equal(largestGap(rows, "sun"), 0);
  assert.equal(largestGap(rows.slice(2), "moon"), 0);
});
import { wild, advanceWild } from "../src/wild.ts";
import { historyOf } from "../src/archive.ts";
import {
  compareDays,
  summarizeRange,
  rangeCsv,
  shiftRange,
} from "../src/fieldbook.ts";
test("comparison window retains its observation count at either edge", () => {
  assert.deepEqual(shiftRange(12, 18, 19, -1), [5, 11]);
  assert.deepEqual(shiftRange(5, 11, 19, -1), [0, 6]);
  assert.deepEqual(shiftRange(7, 13, 19, 1), [12, 18]);
  assert.deepEqual(shiftRange(0, 0, 1, 1), [0, 0]);
});
test("peak ties use the first shared day and exports retain side order", () => {
  const rows = [
    { day: 0, total: [2, 4], sun: [1, 3], moon: [1, 1] },
    { day: 3, total: [2, 6], sun: [2, 4], moon: [0, 2] },
  ];
  assert.deepEqual(summarizeRange(rows), [
    { change: 0, peak: 2, day: 0 },
    { change: 2, peak: 6, day: 3 },
  ]);
  assert.equal(summarizeRange(rows.slice(1))[1].change, 0);
  assert.deepEqual(summarizeRange([]), []);
  assert.equal(rangeCsv(rows, [3, 1]).split("\r\n")[2], "3,3,1,2,4,0,2,2,6,4");
});
test("slot comparison aligns recorded days without changing either world", () => {
  const a = wild(7),
    b = wild(8);
  a.life.trend = [
    { day: 0, sun: 4, moon: 2 },
    { day: 3, sun: 7, moon: 1 },
  ];
  b.life.trend = [
    { day: 2, sun: 9, moon: 2 },
    { day: 3, sun: 6, moon: 4 },
    { day: 4, sun: 4, moon: 1 },
  ];
  assert.deepEqual(compareDays(a, b), [
    { day: 3, sun: [7, 6], moon: [1, 4], total: [8, 10] },
  ]);
  assert.equal(b.life.trend.length, 3);
  b.life.trend.pop();
  b.life.trend.pop();
  assert.deepEqual(compareDays(a, b), []);
});
import { pace, infect, survey, nocturnal } from "../src/rhythm.ts";
test("activity reverses and competition costs energy", () => {
  const { world: w, life: l } = wild(2048);
  const a = w.animals.find(nocturnal)!,
    b = w.animals.find((x) => !nocturnal(x))!;
  a.x = b.x = 20;
  a.y = b.y = 20;
  const before = a.energy + b.energy;
  pace(w, l);
  assert(a.v < a.speed && b.v > b.speed);
  assert(a.energy + b.energy < before);
  w.tick = DAY / 2;
  pace(w, l);
  assert(a.v > a.speed && b.v < b.speed);
});
test("contacts recover and cannot be reinfected", () => {
  const { world: w, life: l } = wild(2048);
  for (const a of w.animals) a.x = a.y = 20;
  infect(l, w.animals[0], 0);
  survey(w, l);
  assert(l.sick.size > 1);
  w.tick = 2 * DAY;
  survey(w, l);
  infect(l, w.animals[0], w.tick);
  assert(l.immune.has(w.animals[0].id) && !l.sick.has(w.animals[0].id));
});
test("saved world continues from a disaster without divergence", () => {
  const s = wild(2048);
  s.period = 5;
  s.strength = 3;
  advanceWild(s, 5 * DAY + 7);
  assert.equal(s.hazard, "熱浪");
  infect(s.life, s.world.animals[0], s.world.tick);
  const t = structuredClone(s);
  historyOf(t.world);
  for (const state of [s, t]) advanceWild(state, 6 * DAY);
  assert.deepEqual(s, t);
  assert.equal(t.hazard, "洪水");
});
