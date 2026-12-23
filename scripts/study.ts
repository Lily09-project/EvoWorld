import { readFileSync } from "node:fs";
import { check, initial, run } from "../src/study.ts";
const plan = check(
  process.argv[2]
    ? JSON.parse(readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""))
    : initial,
);
for (const seed of plan.seeds)
  for (const rain of plan.rain) {
    try {
      console.log(JSON.stringify(run(plan, seed, rain)));
    } catch (e) {
      console.error({ seed, rain, error: String(e) });
      process.exitCode = 1;
    }
  }
