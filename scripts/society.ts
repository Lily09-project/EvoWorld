// Runs every habitat, strategy and seed, then writes one row per run.
// node scripts/society.ts [output] [steps] [seeds] [threads]
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { arms, habitats, jobs, measure, version } from "../src/societyStudy.ts";
import type { Habitat, Job, Row } from "../src/societyStudy.ts";

if (!isMainThread)
  parentPort!.on("message", (job: Job) =>
    parentPort!.postMessage(measure(job)),
  );
else {
  const [
    output = ".local/society.json",
    steps = "10000",
    count = "30",
    threads = String(Math.max(1, Math.floor(availableParallelism() / 2) - 1)),
  ] = process.argv.slice(2);
  const seeds = Array.from({ length: Number(count) }, (_, i) => i + 1);
  const work = (Object.keys(habitats) as Habitat[]).flatMap((h) =>
    jobs(h, seeds, arms, Number(steps)),
  );
  const rows: Row[] = Array(work.length);
  let next = 0,
    done = 0;
  await Promise.all(
    Array.from(
      { length: Number(threads) },
      () =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url));
          let index = -1;
          const feed = () => {
            if (next >= work.length) {
              worker.terminate();
              return resolve();
            }
            index = next++;
            worker.postMessage(work[index]);
          };
          worker.on("error", reject);
          worker.on("message", (row: Row) => {
            rows[index] = row;
            if (++done % 60 === 0) console.log(done + "/" + work.length);
            feed();
          });
          feed();
        }),
    ),
  );
  writeFileSync(
    output,
    JSON.stringify({ version, steps: Number(steps), seeds }).slice(0, -1) +
      ',"rows":[\n' +
      rows.map((r) => JSON.stringify(r)).join(",\n") +
      "\n]}\n",
  );
}
