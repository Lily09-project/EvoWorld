import { run, type Trial } from "./society.ts";
self.onmessage = ({ data }: MessageEvent<Trial>) => {
  try {
    self.postMessage({ pair: [run({ ...data, enabled: [] }), run(data)] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
