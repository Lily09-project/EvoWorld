import { readFileSync } from "node:fs";
import { check, initial, run, jobs } from "../src/study.ts";
const plan = check(
  process.argv[2]
    ? JSON.parse(readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""))
    : initial,
);
for (const { seed, rain, mutation } of jobs(plan)) {
  try {
    console.log(JSON.stringify(run(plan, seed, rain, mutation)));
  } catch (e) {
    console.error({ seed, rain, error: String(e) });
    process.exitCode = 1;
  }
}
