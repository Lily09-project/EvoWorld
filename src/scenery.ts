import { clamp, coast, random, W, H } from "./engine.ts";
export type Pen = CanvasRenderingContext2D;
export function oval(
  c: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  angle = 0,
) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  c.fill();
}
// The island looks the same for every seed. FULL is the resolution of the final image.
export const FULL = 14;
export function paintScenery(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  scale: number,
) {
  canvas.width = W * scale;
  canvas.height = H * scale;
  const c = canvas.getContext("2d") as Pen;
  const pixels = c.createImageData(canvas.width, canvas.height);
  const palette = [
    "407f9c",
    "509bb0",
    "6db6c1",
    "8ed0cd",
    "c8eee0",
    "fff0c4",
    "f2d598",
    "b7cc76",
    "a1c568",
    "8dbb65",
    "77ad62",
    "61995a",
  ].map((hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  for (let j = 0; j < canvas.height; j++)
    for (let i = 0; i < canvas.width; i++) {
      const x = i / scale,
        y = j / scale;
      const v = coast(x, y) + 0.009 * Math.sin(x * 3 + y * 4) * Math.cos(x * 5);
      const a =
        Math.sin(x * 0.27 + y * 0.12) +
        Math.sin(y * 0.34 - x * 0.08) +
        0.7 * Math.sin(x * 0.51 + y * 0.35) +
        0.25 * Math.sin(x * 2.1) * Math.cos(y * 2);
      const k =
        v < -0.55
          ? 0
          : v < -0.25
            ? 1
            : v < -0.12
              ? 2
              : v < -0.065
                ? 3
                : v < -0.032
                  ? 4
                  : v < 0
                    ? 5
                    : v < 0.038
                      ? 6
                      : v < 0.09
                        ? 7
                        : a < -1.2
                          ? 8
                          : a < 0.25
                            ? 9
                            : a < 1.4
                              ? 10
                              : 11;
      const n = (j * canvas.width + i) * 4;
      const light =
        (random(78, i, j, 2) - 0.5) * 10 + Math.sin(x * 0.06 + y * 0.02) * 5;
      const fade = clamp(Math.min(x, W - x, y, H - y) / 3, 0, 1);
      for (let b = 0; b < 3; b++)
        pixels.data[n + b] =
          palette[0][b] + (palette[k][b] - palette[0][b] + light) * fade;
      pixels.data[n + 3] = 255;
    }
  c.putImageData(pixels, 0, 0);
  c.scale(scale, scale);
  for (let i = 0; i < 11000; i++) {
    const r = (j: number) => random(151, i, j, 3),
      x = r(1) * W,
      y = r(2) * H,
      v = coast(x, y);
    if (v < -0.05) {
      if (r(3) < 0.17) oval(c, x, y, 0.18 + r(4) * 0.7, 0.04, "#d6ffff66");
    } else if (v < 0.05) {
      if (r(4) < 0.3) oval(c, x, y, 0.07 + r(3) * 0.11, 0.09, "#9f855944");
    } else if (r(3) < 0.045) {
      const size = 0.4 + r(4) * 0.65;
      oval(c, x + 0.2, y + 0.45, size * 1.4, size * 0.82, "#27493942");
      for (let t = 0; t < 4; t++) {
        const u = x + r(t + 6) * 1.6 - 0.8,
          h = y - r(t + 12) * 1.15;
        oval(c, u, h, size * 0.68, size * 0.65, "#417854");
        oval(c, u - 0.03, h - 0.22, size * 0.64, size * 0.57, "#579553");
        oval(c, u - 0.18, h - 0.42, size * 0.41, size * 0.28, "#8bbc5d");
      }
    } else {
      const col = r(4) > 0.5 ? "#355c3044" : "#eaff9566";
      oval(c, x, y, 0.06, 0.16, col, -0.48);
      oval(c, x + 0.18, y, 0.05, 0.14, col, 0.45);
      if (r(5) < 0.05) oval(c, x + 0.1, y - 0.15, 0.09, 0.08, "#fff4be");
    }
  }
}
