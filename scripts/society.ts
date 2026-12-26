import { run, labels, type Policy } from "../src/society.ts";
import { writeFileSync } from "node:fs";
const results = [];
const policies = Object.keys(labels) as Policy[];
for (const habitat of ["grass", "sparse", "oasis"] as const) {
  for (let seed = 1; seed <= 30; seed++)
    for (const enabled of [[], ...policies.map((p) => [p]), policies]) {
      const { events, ...r } = run({ seed, habitat, ticks: 1000, enabled });
      results.push(r);
    }
  console.log(habitat, results.length);
}
writeFileSync(".local/society.json", JSON.stringify(results));
