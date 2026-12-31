import { DAY, H, W, coast, random } from "./engine.ts";

export type TrailPoint = { x: number; y: number };
export type Atmosphere = {
  cues?: { x: number; y: number; tick: number; kind: string }[];
  cold?: boolean;
  motion: boolean;
  trail: TrailPoint[];
};

const coastPoints = Array.from({ length: 1600 }, (_, i) => {
  const x = W * random(9, i, 1, 41),
    y = H * random(9, i, 2, 41);
  return { x, y, v: coast(x, y) };
}).filter((p) => p.v > -0.16 && p.v < 0.11);
export function shoreline(c: CanvasRenderingContext2D, tick: number) {
  c.save();
  for (const { x, y, v } of coastPoints) {
    const phase = Math.sin(tick / 42 + x * 2 + y);
    c.beginPath();
    if (v < -0.03) {
      c.strokeStyle = "rgba(219,255,252," + (0.42 + 0.23 * phase) + ")";
      c.lineWidth = 0.13;
      c.moveTo(x - 1, y);
      c.quadraticCurveTo(x, y - 0.43 - phase * 0.18, x + 1, y);
    } else if (v > 0.055) {
      c.strokeStyle = "#3e744997";
      c.lineWidth = 0.16;
      for (const n of [-1, 0, 1]) {
        c.moveTo(x, y);
        c.lineTo(x + 0.38 * n + phase * 0.12, y - 0.66 + Math.abs(n) * 0.17);
      }
    } else {
      c.strokeStyle = "#fff5d574";
      c.lineWidth = 0.23;
      c.moveTo(x, y);
      c.lineTo(x + 0.48, y - 0.11);
    }
    c.stroke();
  }
  c.restore();
}
export function paintWeather(
  c: CanvasRenderingContext2D,
  tick: number,
  rain: number,
  motion: boolean,
  season?: string,
) {
  const daylight = (1 - Math.cos((tick / DAY) * 2 * Math.PI)) / 2;
  c.fillStyle = `rgba(20, 29, 77, ${daylight * 0.3})`;
  c.fillRect(0, 0, W, H);
  const twilight = Math.sin((tick / DAY) * 2 * Math.PI);
  const glow = c.createLinearGradient(0, 0, W, H);
  glow.addColorStop(
    twilight > 0 ? 0 : 1,
    "rgba(255,155,69," + Math.abs(twilight) * 0.34 + ")",
  );
  glow.addColorStop(0.5, "transparent");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);
  const tint =
    season === "冬"
      ? "#bbddff38"
      : season === "秋"
        ? "#ed8a3530"
        : season === "夏"
          ? "#ffcf5121"
          : season === "春"
            ? "#8bec8c1a"
            : null;
  if (tint) {
    c.fillStyle = tint;
    c.fillRect(0, 0, W, H);
  }
  if (rain < 0.6) {
    c.fillStyle = rain === 0 ? "#aa531526" : "#ffdf9321";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#ffe7ad99";
    for (let i = 0; i < 42; i++)
      c.fillRect(
        (i * 23.74 + (motion ? tick * 0.1 : 0)) % W,
        (i * 39.42) % H,
        0.6,
        0.15,
      );
    return;
  }
  const drift = motion ? tick * 1.5 : 0;
  c.beginPath();
  c.strokeStyle = "rgba(198, 231, 255, 0.48)";
  c.lineWidth = 0.19;
  for (let i = 0; i < Math.min(95, 62 * rain); i++) {
    const x = (i * 47.13 + drift / 3) % W;
    const y = (i * 19.83 + drift) % H;
    c.moveTo(x, y);
    c.lineTo(x - 0.85, y + 2.2);
  }
  c.stroke();
}

export function paintTrail(
  c: CanvasRenderingContext2D,
  trail: TrailPoint[],
  scale: number,
) {
  if (trail.length < 2) return;
  c.save();
  c.lineCap = "round";
  for (let i = 1; i < trail.length; i++) {
    c.beginPath();
    c.strokeStyle = `rgba(255, 244, 169, ${0.18 + 0.72 * (i / trail.length)})`;
    c.lineWidth = 2 / scale;
    c.moveTo(trail[i - 1].x, trail[i - 1].y);
    c.lineTo(trail[i].x, trail[i].y);
    c.stroke();
  }
  c.restore();
}

export function effects(
  c: CanvasRenderingContext2D,
  tick: number,
  weather: Atmosphere,
  env: import("./session.ts").Frame["env"],
  rain: number,
) {
  c.save();
  const time = weather.motion ? tick : 0;
  for (let i = 0; i < 160; i++) {
    const x = random(88, 0, i, 1) * W,
      y = random(88, 0, i, 2) * H;
    if (coast(x, y) < -0.13) {
      const phase = Math.sin(time / 12 + i);
      c.fillStyle = "rgba(242,255,230," + (0.22 + 0.2 * phase) + ")";
      c.fillRect(x + phase * 0.7, y, 1.8 + phase, 0.14);
      if (i % 5 === 0) {
        const r = (time / 45 + i * 0.3) % 2;
        c.strokeStyle = "rgba(200,255,255," + (0.45 - 0.2 * r) + ")";
        c.lineWidth = 0.12;
        c.beginPath();
        c.ellipse(x, y, r, r * 0.44, 0, 0, 7);
        c.stroke();
      }
    } else if (rain < 1) {
      c.strokeStyle = "#90542470";
      c.lineWidth = 0.12;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 0.5, y + 0.8);
      c.lineTo(x + 0.3, y + 1.4);
      c.lineTo(x + 1, y + 2);
      c.stroke();
    }
    if (weather.cold) {
      c.fillStyle = "#ffffffcc";
      c.beginPath();
      c.arc(x + Math.sin(i + time / 12), (y + time * 0.2) % H, 0.22, 0, 7);
      c.fill();
    }
  }
  if (weather.cold) {
    c.fillStyle = "#c7eeff44";
    c.fillRect(0, 0, W, H);
  }
  const fire = env?.latestFire;
  if (fire && tick - fire.tick < DAY * 2) {
    for (let i = 0; i < 18; i++) {
      const rise = (time / 5 + i * 2.6) % 16;
      c.fillStyle = rise < 4 ? "#ff8c3280" : "#493c3650";
      c.beginPath();
      c.arc(
        fire.x + 5 * Math.sin(i) + rise * 0.25,
        fire.y - rise,
        1 + rise * 0.13,
        0,
        7,
      );
      c.fill();
    }
  }
  c.restore();
}
