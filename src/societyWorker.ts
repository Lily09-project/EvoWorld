import { run, type Trial } from "./society.ts";
import { measure, type Job } from "./societyStudy.ts";
self.onmessage = ({ data }: MessageEvent<Trial | Job>) => {
  try {
    self.postMessage(
      "arm" in data
        ? { row: measure(data) }
        : { pair: [run({ ...data, enabled: [] }), run(data)] },
    );
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
