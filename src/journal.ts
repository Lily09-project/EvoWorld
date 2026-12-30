import { DAY, W, H } from "./engine.ts";
import type { Frame } from "./session.ts";
type Run = { title: string; level: string; score: number; rank: string };
const key = "EvoWorld.journal.1";
export function populationTotals(
  initial: number,
  living: number,
  deaths: number,
) {
  return { births: living + deaths - initial, deaths };
}
export class Journal {
  data: {
    items: Record<string, string>;
    names: Record<string, string>;
    runs: Run[];
  } = { items: {}, names: {}, runs: [] };
  saved = true;
  constructor() {
    try {
      const d = JSON.parse(localStorage.getItem(key) || "null");
      if (
        d &&
        d.items &&
        typeof d.items === "object" &&
        d.names &&
        typeof d.names === "object" &&
        Array.isArray(d.runs) &&
        d.runs.every((r: Run) => r && Number.isFinite(r.score))
      )
        this.data = d;
    } catch {
      this.saved = false;
    }
  }
  save() {
    try {
      localStorage.setItem(key, JSON.stringify(this.data));
      this.saved = true;
    } catch {
      this.saved = false;
    }
  }
  finish(title: string, level: string, score: number, rank: string) {
    this.data.runs.unshift({ title, level, score, rank });
    this.data.runs = this.data.runs.slice(0, 30);
    this.save();
  }
  observe(w: Frame, seed: number, births: number) {
    let dirty = false;
    const collect = (tag: string, info = "已解鎖") => {
      if (!this.data.items[tag]) {
        this.data.items[tag] = info;
        dirty = true;
      }
    };
    if (w.day >= 100 && w.animals.length) collect("百日守望");
    if (births >= 50) collect("繁衍五十");
    for (const a of w.animals) {
      if (a.generation >= 5) collect("五代同源");
      const tag =
        a.species === "hunter"
          ? "獵食者"
          : a.speed >= 9.5
            ? "疾行者"
            : a.sight >= 7
              ? "遠望者"
              : a.threshold < 85
                ? "早育者"
                : "草原居民";
      if (!this.data.items[tag])
        collect(
          tag,
          "種子 " +
            seed +
            " · #" +
            a.id +
            " ｜ 速度 " +
            a.speed.toFixed(1) +
            " · 視野 " +
            a.sight.toFixed(1) +
            " · 繁殖門檻 " +
            a.threshold.toFixed(1),
        );
    }
    if (dirty) this.save();
  }
}
export class Activity {
  samples: { tick: number; bins: Uint32Array }[] = [];
  total = new Uint32Array((W * H) / 100);
  sample(w: Frame) {
    const last = this.samples.at(-1);
    if (last && w.tick - last.tick < 10) return;
    const bins = new Uint32Array(this.total.length);
    for (const a of w.animals) {
      const i = Math.floor(a.y / 10) * (W / 10) + Math.floor(a.x / 10);
      bins[i]++;
      this.total[i]++;
    }
    this.samples.push({ tick: w.tick, bins });
    while (this.samples[0].tick <= w.tick - DAY) {
      this.samples.shift()!.bins.forEach((n, i) => (this.total[i] -= n));
    }
  }
}
