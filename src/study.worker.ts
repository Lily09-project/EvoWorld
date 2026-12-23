import { check, replay, run, type Plan } from "./study.ts";
type Job = {
  plan: Plan;
  seed: number;
  rain: number;
  target?: number;
  serial?: number;
};
let key = "",
  seek: ReturnType<typeof replay> | undefined;
self.onmessage = ({ data }: MessageEvent<Job>) => {
  const { seed, rain, target, serial } = data;
  try {
    const plan = check(data.plan);
    if (!plan.seeds.includes(seed) || !plan.rain.includes(rain))
      throw Error("條件不在設定中");
    if (target === undefined) self.postMessage({ row: run(plan, seed, rain) });
    else {
      const next = JSON.stringify([plan, seed, rain]);
      if (key !== next || !seek) {
        seek = replay(plan, seed, rain);
        key = next;
      }
      self.postMessage({ world: seek(target), serial });
    }
  } catch (error) {
    self.postMessage({ error: String(error), serial });
  }
};
