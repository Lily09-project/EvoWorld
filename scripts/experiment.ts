import { create, advance, defaults, DAY, LIMIT } from "../src/engine.ts";
import { writeFileSync, mkdirSync } from "node:fs";
const rows = [];
for (let seed = 3001; seed <= 3030; seed++) {
  const a = create({ ...defaults, seed });
  advance(a, 20 * DAY);
  const start = a.animals.length;
  const b = structuredClone(a);
  b.rain = 0.5;
  advance(a, 100 * DAY);
  advance(b, 100 * DAY);
  if (a.animals.length >= LIMIT || b.animals.length >= LIMIT)
    throw Error("population cap reached: " + seed);
  rows.push({
    seed,
    start,
    normal: a.animals.length,
    drought: b.animals.length,
    difference: b.animals.length - a.animals.length,
    endTickA: a.tick,
    endTickB: b.tick,
  });
}
mkdirSync("reports", { recursive: true });
writeFileSync(
  "reports/drought.csv",
  [
    Object.keys(rows[0]).join(","),
    ...rows.map((r) => Object.values(r).join(",")),
  ].join("\n") + "\n",
);
function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (values[14] + values[15]) / 2;
}
console.log({
  normal: median(rows.map((r) => r.normal)),
  drought: median(rows.map((r) => r.drought)),
  difference: median(rows.map((r) => r.difference)),
  negative: rows.filter((r) => r.difference < 0).length,
  extinct: rows.filter((r) => !r.normal || !r.drought).length,
});
