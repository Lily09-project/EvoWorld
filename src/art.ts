import { Sprites } from "./sprites.ts";
import { W, H } from "./engine.ts";
import { FULL, oval, paintScenery, type Pen } from "./scenery.ts";
import type { Animal } from "./engine.ts";
import type { Frame } from "./session.ts";
export type View = { x: number; y: number; z: number };
export const colors = [
  "#f8c651",
  "#e9917c",
  "#e5cef7",
  "#9cdded",
  "#ffead0",
  "#fc9973",
  "#9ae2b8",
];
let base: CanvasImageSource | undefined,
  refreshed = () => {};
export function onScenery(listener: () => void) {
  refreshed = listener;
}
function paintedCanvas(scale: number) {
  const canvas = document.createElement("canvas");
  paintScenery(canvas, scale);
  return canvas;
}
// The detailed island takes seconds on a slow phone, so begin with a ready-made
// small picture of it. scripts/island.mjs makes the file.
function island() {
  if (base) return base;
  let detailed = false;
  const small = new Image();
  const swap = (image: CanvasImageSource) => {
    detailed = true;
    base = image;
    refreshed();
  };
  small.onload = () => {
    if (!detailed) refreshed();
  };
  small.onerror = () => {
    if (detailed) return;
    base = paintedCanvas(2);
    refreshed();
  };
  small.src = "./island.webp";
  base = small;
  const onPage = () => setTimeout(() => swap(paintedCanvas(FULL)), 200);
  if (typeof OffscreenCanvas === "undefined") onPage();
  else {
    const painter = new Worker(new URL("./sceneryWorker.ts", import.meta.url), {
      type: "module",
    });
    painter.onmessage = ({ data }) => {
      painter.terminate();
      if (data) swap(data);
      else onPage();
    };
    painter.onerror = () => {
      painter.terminate();
      onPage();
    };
  }
  return base;
}
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let still = motion.matches;
motion.addEventListener("change", () => {
  still = motion.matches;
});

function triangle(
  c: Pen,
  x: number,
  y: number,
  dx: number,
  dy: number,
  color: string,
) {
  c.beginPath();
  c.moveTo(x - dx, y);
  c.lineTo(x, y + dy);
  c.lineTo(x + dx, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function hunter(c: Pen, a: Animal, color: string, bob: number) {
  const fur = "#2e2448";
  const ear = 0.65 + a.sight * 0.052;
  // Pointed ears encode sight, the banded tail length encodes speed.
  const tip = -0.97 - a.speed / 30;
  oval(c, tip, 0.12 + bob * 0.14, 0.53, 0.25, fur, -0.38 + 0.3 * bob);
  oval(c, tip - 0.18, 0.18 + bob * 0.1, 0.12, 0.22, color, -0.3);
  for (const sign of [-1, 1]) {
    triangle(c, sign * 0.63, -0.48, 0.49, -ear, fur);
    triangle(c, sign * 0.63, -0.57, 0.23, -0.58 * ear, color);
  }
  oval(c, 0, 0, 1.22, 0.94, fur);
  oval(c, 0.08, 0.18, 1.02, 0.66, color);
  oval(c, 0.08, -0.16, 1.05, 0.57, fur);
  for (const sign of [-1, 1]) {
    const x = 0.1 + sign * 0.47;
    oval(c, x, -0.1, 0.32, 0.21, "#ffedac", -0.4 * sign);
    oval(c, x + 0.035, -0.1, 0.065, 0.18, fur);
    triangle(c, 0.11 + sign * 0.31, 0.36, 0.13, 0.37, "#fffbe6");
  }
  triangle(c, 0.11, 0.38, 0.15, 0.12, fur);
}

export function creature(c: Pen, a: Animal, s: number, time: number) {
  const color = colors[a.family % colors.length];
  c.save();
  c.scale(s * (1 + (a.threshold - 90) / 240), s * (1 + (a.speed - 8) / 65));
  const dir = Math.cos(a.angle) < 0 ? -1 : 1;
  c.scale(dir, 1);
  const bob = still ? 0 : Math.sin(time * 0.016 + a.id);
  oval(c, 0, 0.71, 1.13, 0.39, "#243e3755");
  if (a.species === "hunter") {
    hunter(c, a, color, bob);
    c.restore();
    return;
  }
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
// Keep the original single-species texture cost until a hunter is visible.
let predators: HTMLCanvasElement | undefined;
const fruit = document.createElement("canvas");
fruit.width = fruit.height = 48;
const fruitPen = fruit.getContext("2d")!;
fruitPen.translate(24, 24);
fruitPen.scale(30, 30);
oval(fruitPen, 0, 0, 0.47, 0.47, "#366d39");
oval(fruitPen, 0, -0.08, 0.36, 0.36, "#fded73");
oval(fruitPen, 0.19, -0.53, 0.27, 0.13, "#42753f", -0.5);

// Drawing this many one by one no longer fits in a frame.
const CROWDED = 800;
let batch: Sprites | null | undefined;
function crowdPainter() {
  if (batch === undefined)
    try {
      batch = new Sprites(atlas, cell);
    } catch {
      batch = null;
    }
  return batch?.lost ? null : batch;
}
/** Finds the ready-made picture for an animal, painting it on first use. */
function picture(a: Animal, time: number) {
  const predator = a.species === "hunter";
  const steps = predator ? 1 : 3;
  const phase = still
    ? steps
    : Math.round((Math.sin(time * 0.016 + a.id) + 1) * steps);
  const col = (a.family % colors.length) * (steps * 2 + 1) + phase;
  const dir = Math.cos(a.angle) < 0 ? -1 : 1;
  const row = (Math.round(a.sight) - 2) * 2 + Number(dir === -1);
  const key = (predator ? 2048 : 0) + row * colors.length * 7 + col;
  if (predator && !predators) {
    predators = document.createElement("canvas");
    predators.width = cell * colors.length * 3;
    predators.height = atlas.height;
  }
  const sheet = predator ? predators! : atlas;
  const x = col * cell,
    y = row * cell;
  if (!ready.has(key)) {
    const pen = sheet.getContext("2d")!;
    pen.setTransform(dir, 0, 0, 1, x + 26, y + 26);
    creature(
      pen,
      {
        ...a,
        angle: 0,
        id: 0,
        speed: 8,
        threshold: 90,
        sight: Math.round(a.sight),
      },
      12,
      Math.asin(phase / steps - 1) / 0.016,
    );
    ready.add(key);
    if (batch && !predator) batch.dirty = true;
  }
  return { sheet, x, y };
}
const radius = (size: number) => (size * 26) / 12;
function miniature(c: Pen, a: Animal, size: number, time: number) {
  const { sheet, x, y } = picture(a, time),
    r = radius(size);
  c.drawImage(sheet, x, y, cell, cell, a.x - r, a.y - r, 2 * r, 2 * r);
}
import { paintHabitat } from "./habitat.ts";
import { drawHeat } from "./heatmap.ts";
import {
  shoreline,
  paintTrail,
  paintWeather,
  effects,
  type Atmosphere,
} from "./atmosphere.ts";
const growthFrames = new WeakMap<
  HTMLCanvasElement,
  { tick: number; seed: number; plants: Map<number, number> }
>();
export function draw(
  canvas: HTMLCanvasElement,
  world: Frame,
  v: View,
  selected: number,
  family: number,
  tool: string,
  pointer: number[] | null,
  time = world.tick * 50,
  seed = 0,
  mode = "terrain",
  heat?: { bins: Uint32Array; max: number },
  atmosphere?: Atmosphere,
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
  if (world.env) paintHabitat(c, world, seed, mode);
  else {
    const picture = island();
    // Drawing a picture that failed to load would throw.
    if (!(picture instanceof Image) || picture.naturalWidth)
      c.drawImage(picture, 0, 0, W, H);
  }
  if ((world.env?.rain ?? world.rain) < 1) {
    c.fillStyle = "#ffae4140";
    c.fillRect(0, 0, W, H);
  }
  if (heat) {
    drawHeat(c, heat.bins, heat.max);
    return;
  }
  if (atmosphere) {
    if (!world.env) shoreline(c, atmosphere.motion ? time / 50 : 0);
    paintWeather(
      c,
      atmosphere.motion ? time / 50 : world.tick,
      world.env?.rain ?? world.rain,
      atmosphere.motion,
      world.env?.season,
    );
    effects(
      c,
      world.tick,
      atmosphere,
      world.env,
      world.env?.rain ?? world.rain,
    );
    paintTrail(c, atmosphere.trail, scale);
    c.save();
    for (const cue of atmosphere.cues ?? []) {
      const elapsed = world.tick - cue.tick;
      if (elapsed >= 18) continue;
      const t = atmosphere.motion ? elapsed / 18 : 0.35;
      c.globalAlpha = 1 - t;
      c.fillStyle = cue.kind === "meal" ? "#baff77" : "#fff4ea";
      c.font = "bold 3px sans-serif";
      c.fillText(cue.kind === "meal" ? "+" : "◇", cue.x - 1, cue.y - 1 - 3 * t);
    }
    c.restore();
  }
  const halfWidth = width / scale / 2 + 3,
    halfHeight = height / scale / 2 + 3;
  let plants = growthFrames.get(canvas);
  if (!atmosphere?.motion) {
    plants = undefined;
    growthFrames.delete(canvas);
  } else if (!plants || plants.tick > world.tick || plants.seed !== seed) {
    plants = {
      tick: world.tick,
      seed,
      plants: new Map(Array.from(world.food, (i) => [i, world.tick - 60])),
    };
    growthFrames.set(canvas, plants);
  } else if (plants.tick !== world.tick) {
    plants.tick = world.tick;
    const present = new Set(world.food);
    for (const i of plants.plants.keys())
      if (!present.has(i)) plants.plants.delete(i);
    for (const i of present)
      if (!plants.plants.has(i)) plants.plants.set(i, world.tick);
  }
  for (const i of world.food) {
    const x = (i % W) + 0.5,
      y = Math.floor(i / W) + 0.5;
    if (Math.abs(x - v.x) <= halfWidth && Math.abs(y - v.y) <= halfHeight) {
      const age = plants
        ? world.tick - (plants.plants.get(i) ?? world.tick)
        : 60;
      const dry = atmosphere && (world.env?.rain ?? world.rain) < 1 && age > 45;
      const radius = Math.min(0.8, 0.25 + age * 0.018) * (dry ? 0.74 : 1);
      c.drawImage(fruit, x - radius, y - radius, 2 * radius, 2 * radius);
      if (dry) {
        c.fillStyle = "#b16e2780";
        c.beginPath();
        c.ellipse(x, y, 0.58, 0.31, 0.5, 0, 7);
        c.fill();
      }
    }
  }
  const focus = world.animals.find((a) => a.id === selected);
  if (focus) {
    c.lineWidth = 1.5 / scale;
    const hunting = focus.species === "hunter";
    c.strokeStyle = hunting ? "#441736" : "#ffffff";
    c.setLineDash(hunting ? [8 / scale, 2 / scale] : [3 / scale, 3 / scale]);
    c.beginPath();
    c.arc(focus.x, focus.y, focus.sight, 0, Math.PI * 2);
    c.fillStyle = hunting ? "#fa756f33" : "#ffffdd2e";
    c.fill();
    c.stroke();
    c.setLineDash([]);
    if (!hunting && focus.target >= 0) {
      c.beginPath();
      c.moveTo(focus.x, focus.y);
      c.lineTo((focus.target % W) + 0.5, Math.floor(focus.target / W) + 0.5);
      c.stroke();
    }
  }
  const hidden = (a: Animal) =>
    Math.abs(a.x - v.x) > halfWidth || Math.abs(a.y - v.y) > halfHeight;
  const small = (a: Animal) => a !== focus && scale < 12 && a.family !== family;
  const base = Math.max(0.84, 4 / scale);
  // Seconds after birth an animal is still growing to full size.
  const growth = (a: Animal) => {
    const age = world.tick - a.born;
    return !still && a.born > 0 && age >= 0 && age < 16
      ? 1 - 0.42 * (1 - age / 16) ** 3
      : 1;
  };
  const crowd =
    world.animals.length > CROWDED && scale < 12 ? crowdPainter() : null;
  if (crowd) {
    const zoom = scale * ratio;
    for (const a of world.animals) {
      if (a.species === "hunter" || !small(a) || hidden(a)) continue;
      const { x, y } = picture(a, time);
      crowd.add(
        (a.x - v.x) * zoom + canvas.width / 2,
        (a.y - v.y) * zoom + canvas.height / 2,
        radius(base * growth(a)) * zoom,
        family ? 0.25 : 1,
        x,
        y,
      );
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(crowd.flush(canvas.width, canvas.height), 0, 0);
    c.restore();
  }
  // Paint every missing picture before the first one is used. Reading the sheet
  // right after changing it makes the browser copy all of it, once per animal.
  for (const a of world.animals)
    if ((!crowd || a.species === "hunter") && small(a) && !hidden(a))
      picture(a, time);
  for (const a of world.animals) {
    if (hidden(a)) continue;
    const size = (a === focus ? 1.3 : base) * growth(a);
    const age = world.tick - a.born;
    if (a.born > 0 && age >= 0 && age < 16) {
      // Tied to simulation time so pause and replay preserve the birth cue.
      const t = still ? 0.5 : age / 16;
      c.globalAlpha = (family && a.family !== family ? 0.25 : 1) * (1 - t);
      c.strokeStyle = "#fffac8";
      c.lineWidth = 2 / scale;
      c.beginPath();
      c.arc(
        a.x,
        a.y,
        (a === focus ? 1.3 : base) * (1.5 + 1.45 * t),
        0,
        2 * Math.PI,
      );
      c.stroke();
      if (atmosphere) {
        c.beginPath();
        c.arc(a.x, a.y, base * (1 + t), 0, 2 * Math.PI);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (small(a)) {
      if (crowd && a.species !== "hunter") continue;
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
