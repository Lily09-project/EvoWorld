import { FULL, paintScenery } from "./scenery.ts";

// An empty reply means this browser has no 2D context here, so the page draws instead.
try {
  const canvas = new OffscreenCanvas(1, 1);
  paintScenery(canvas, FULL);
  const image = canvas.transferToImageBitmap();
  self.postMessage(image, { transfer: [image] });
} catch {
  self.postMessage(null);
}
