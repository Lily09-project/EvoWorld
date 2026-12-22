import { clamp, coast, random, W, H } from "./engine.ts";
import type { Animal } from "./engine.ts";
import type { Frame } from "./session.ts";
export type View = { x: number; y: number; z: number };
type Pen = CanvasRenderingContext2D;
export const colors = [
  "#f8c651",
  "#e9917c",
  "#e5cef7",
  "#9cdded",
  "#ffead0",
  "#fc9973",
  "#9ae2b8",
];
function oval(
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
function landscape() {
  const canvas = document.createElement("canvas");
  canvas.width = W * 14;
  canvas.height = H * 14;
  const c = canvas.getContext("2d")!;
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
      const x = i / 14,
        y = j / 14;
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
  c.scale(14, 14);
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
  return canvas;
}
let base: HTMLCanvasElement | undefined;
export function creature(c: Pen, a: Animal, s: number, time: number) {
  const color = colors[a.family % colors.length];
  c.save();
  c.scale(s, s);
  const dir = Math.cos(a.angle) < 0 ? -1 : 1;
  c.scale(dir, 1);
  const bob = Math.sin(time * 0.016 + a.id);
  oval(c, 0, 0.71, 1.13, 0.39, "#243e3755");
  const outline = "#263e36";
  const size = 0.42 + a.speed / 22;
  oval(c, -0.95, 0.1 + 0.25 * bob, size, 0.32, outline, 0.4 * bob);
  oval(c, -0.95, 0.1 + 0.25 * bob, size - 0.13, 0.2, color, 0.4 * bob);
  c.lineWidth = 0.105;
  c.strokeStyle = outline;
  for (const sign of [-1, 1]) {
    const x = sign * 0.36,
      end = -0.89 - a.sight * 0.072 + sign * bob * 0.06;
    c.beginPath();
    c.moveTo(x, -0.4);
    c.lineTo(x * 1.7, end);
    c.stroke();
    oval(c, x * 1.7, end, 0.145, 0.145, outline);
  }
  oval(c, 0, 0, 1.15, 0.95, outline);
  oval(c, 0, -0.06, 1.02, 0.79, color);
  oval(c, -0.39, -0.48, 0.34, 0.14, "#ffffff80", -0.4);
  for (const x of [-0.13, 0.62]) {
    oval(c, x, -0.09, 0.25, 0.31, "white");
    oval(c, x + 0.06, -0.07, 0.136, 0.204, outline);
  }
  oval(c, -0.52, 0.2, 0.18, 0.1, "#d1746188");
  c.restore();
}

// Keep the two orientations in the same atlas to avoid a transform per animal.
const atlas = document.createElement("canvas");
const cell = 52;
atlas.width = cell * colors.length * 7;
atlas.height = cell * 11 * 2;
const ready = new Set<number>();
const fruit = document.createElement("canvas");
fruit.width = fruit.height = 48;
const fruitPen = fruit.getContext("2d")!;
fruitPen.translate(24, 24);
fruitPen.scale(30, 30);
oval(fruitPen, 0, 0, 0.47, 0.47, "#366d39");
oval(fruitPen, 0, -0.08, 0.36, 0.36, "#fded73");
oval(fruitPen, 0.19, -0.53, 0.27, 0.13, "#42753f", -0.5);

function miniature(c: Pen, a: Animal, size: number, time: number) {
  const phase = Math.round((Math.sin(time * 0.016 + a.id) + 1) * 3);
  const col = (a.family % colors.length) * 7 + phase;
  const dir = Math.cos(a.angle) < 0 ? -1 : 1;
  const row = (Math.round(a.sight) - 2) * 2 + Number(dir === -1);
  const key = row * colors.length * 7 + col;
  const x = col * cell,
    y = row * cell;
  if (!ready.has(key)) {
    const pen = atlas.getContext("2d")!;
    pen.setTransform(dir, 0, 0, 1, x + 26, y + 26);
    creature(
      pen,
      { ...a, angle: 0, id: 0, speed: 8, sight: Math.round(a.sight) },
      12,
      Math.asin(phase / 3 - 1) / 0.016,
    );
    ready.add(key);
  }
  const r = (size * 26) / 12;
  c.drawImage(atlas, x, y, cell, cell, a.x - r, a.y - r, 2 * r, 2 * r);
}
export function draw(
  canvas: HTMLCanvasElement,
  world: Frame,
  v: View,
  selected: number,
  family: number,
  tool: string,
  pointer: number[] | null,
  time = world.tick * 50,
) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (
    canvas.width !== Math.round(width * ratio) ||
    canvas.height !== Math.round(height * ratio)
  ) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const c = canvas.getContext("2d", { alpha: false })!;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.fillStyle = "#407f9c";
  c.fillRect(0, 0, width, height);
  const scale = unit(canvas, v);
  c.translate(width / 2, height / 2);
  c.scale(scale, scale);
  c.translate(-v.x, -v.y);
  base ??= landscape();
  c.drawImage(base, 0, 0, W, H);
  if (world.rain < 1) {
    c.fillStyle = "#ffae4140";
    c.fillRect(0, 0, W, H);
  }
  const halfWidth = width / scale / 2 + 3,
    halfHeight = height / scale / 2 + 3;
  for (const i of world.food) {
    const x = (i % W) + 0.5,
      y = Math.floor(i / W) + 0.5;
    if (Math.abs(x - v.x) <= halfWidth && Math.abs(y - v.y) <= halfHeight)
      c.drawImage(fruit, x - 0.8, y - 0.8, 1.6, 1.6);
  }
  const focus = world.animals.find((a) => a.id === selected);
  if (focus) {
    c.lineWidth = 1.5 / scale;
    c.strokeStyle = "#ffffff";
    c.setLineDash([3 / scale, 3 / scale]);
    c.beginPath();
    c.arc(focus.x, focus.y, focus.sight, 0, Math.PI * 2);
    c.fillStyle = "#ffffdd2e";
    c.fill();
    c.stroke();
    c.setLineDash([]);
    if (focus.target >= 0) {
      c.beginPath();
      c.moveTo(focus.x, focus.y);
      c.lineTo((focus.target % W) + 0.5, Math.floor(focus.target / W) + 0.5);
      c.stroke();
    }
  }
  for (const a of world.animals) {
    if (Math.abs(a.x - v.x) > halfWidth || Math.abs(a.y - v.y) > halfHeight)
      continue;
    const size = a === focus ? 1.3 : Math.max(0.84, 4 / scale);
    if (a !== focus && scale < 12 && a.family !== family) {
      if (family) c.globalAlpha = 0.25;
      miniature(c, a, size, time);
      if (family) c.globalAlpha = 1;
      continue;
    }
    c.save();
    c.translate(a.x, a.y);
    if (family && a.family !== family) c.globalAlpha = 0.25;
    if (a === focus || a.family === family) {
      c.strokeStyle = "#fff7a6";
      c.lineWidth = 0.32;
      c.beginPath();
      c.arc(0, 0, 2.1, 0, 7);
      c.stroke();
    }
    creature(c, a, size, time);
    c.restore();
  }
  if (tool !== "pick" && pointer) {
    c.beginPath();
    c.arc(pointer[0], pointer[1], 6, 0, 7);
    c.fillStyle = "#ffffff38";
    c.fill();
    c.strokeStyle = "white";
    c.lineWidth = 0.3;
    c.stroke();
  }
}
export function unit(canvas: HTMLCanvasElement, v: View) {
  return Math.min(canvas.clientWidth / W, canvas.clientHeight / H) * v.z;
}
