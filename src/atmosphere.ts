import { DAY, H, W } from "./engine.ts";

export type TrailPoint = { x: number; y: number };
export type Atmosphere = {
  motion: boolean;
  trail: TrailPoint[];
};

export function paintWeather(
  c: CanvasRenderingContext2D,
  tick: number,
  rain: number,
  motion: boolean,
) {
  const daylight = (1 - Math.cos((tick / DAY) * 2 * Math.PI)) / 2;
  c.fillStyle = `rgba(20, 29, 77, ${daylight * 0.3})`;
  c.fillRect(0, 0, W, H);
  if (rain < 0.6) return;
  const drift = motion ? tick * 1.5 : 0;
  c.beginPath();
  c.strokeStyle = "rgba(198, 231, 255, 0.48)";
  c.lineWidth = 0.19;
  for (let i = 0; i < 62; i++) {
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
