import { experiment, type Trial } from "./society.ts";
import { measure, type Job } from "./societyStudy.ts";
import { census, follow } from "./societyTrace.ts";

function play(options: Trial) {
  const model = experiment(options);
  while (model.w.tick < options.ticks && model.advance()) {}
  return { result: model.result(), people: census(model) };
}
self.onmessage = ({
  data,
}: MessageEvent<Trial | Job | (Trial & { id: number })>) => {
  try {
    if ("arm" in data) self.postMessage({ row: measure(data) });
    else if ("id" in data) self.postMessage({ life: follow(data, data.id) });
    else {
      const sides = [play({ ...data, enabled: [] }), play(data)];
      self.postMessage({
        pair: sides.map((s) => s.result),
        people: sides.map((s) => s.people),
      });
    }
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
