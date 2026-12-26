import { check, levels, replay, run, type Plan } from "./study.ts";
type Job = {
  plan: Plan;
  seed: number;
  rain: number;
  mutation?: number;
  target?: number;
  serial?: number;
};
let key = "",
  seek: ReturnType<typeof replay> | undefined;
self.onmessage = ({ data }: MessageEvent<Job>) => {
  const { seed, rain, target, serial } = data;
  try {
    const plan = check(data.plan);
    const mutation = data.mutation ?? plan.mutation;
    if (
      !levels(plan).includes(mutation) ||
      !plan.seeds.includes(seed) ||
      !plan.rain.includes(rain)
    )
      throw Error("條件不在設定中");
    if (target === undefined)
      self.postMessage({ row: run(plan, seed, rain, mutation) });
    else {
      const next = JSON.stringify([plan, seed, rain, mutation]);
      if (key !== next || !seek) {
        seek = replay({ ...plan, mutation }, seed, rain);
        key = next;
      }
      self.postMessage({ world: seek(target), serial });
    }
  } catch (error) {
    self.postMessage({ error: String(error), serial });
  }
};
