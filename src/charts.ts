import { contain } from "./analysis.ts";
import { DAY } from "./engine.ts";
import type { Frame } from "./session.ts";
type ChartState = { tick: number; worlds: Frame[]; config: { seed: number } };
const get = (id: string) => document.getElementById(id)!;
const canvas = (id: string) => get(id) as HTMLCanvasElement;
export function chart(
  state: ChartState,
  id: string,
  genes = false,
  range = 400,
) {
  const target = canvas(id),
    width = target.clientWidth,
    height = target.clientHeight;
  target.width = width * 2;
  target.height = height * 2;
  const ctx = target.getContext("2d")!;
  ctx.scale(2, 2);
  const end = state.tick / DAY,
    begin = Math.max(0, end - range);
  const rows = state.worlds.map((w) => w.history.filter((r) => r.day >= begin));
  const sets = state.worlds.map((w, j) => {
    if (genes) {
      const bins = Array(10).fill(0);
      w.animals.forEach((a) => bins[Math.min(9, Math.floor(a.sight - 2))]++);
      return bins;
    }
    return [...rows[j].map((row) => row.count), w.animals.length];
  });
  if (id === "chart" && !genes) {
    const lines = sets.map(
      (v, j) =>
        `${j ? "B" : "A"} 島 · 最低 ${Math.min(...v)} ／ 最高 ${Math.max(...v)} 隻`,
    );
    if (sets.length === 2)
      lines.push(
        "目前相差 " + Math.abs(sets[0].at(-1)! - sets[1].at(-1)!) + " 隻",
      );
    get("range-summary").textContent = lines.join("　");
  }
  const peak = Math.max(1, ...sets.flat());
  ctx.font = "11px system-ui";
  for (const i of [0, 0.5, 1]) {
    const y = height - 20 - i * (height - 30);
    ctx.fillStyle = "#69766b";
    ctx.fillText(String(Math.round(i * peak)), 0, y + 4);
    ctx.fillStyle = "#e8ebe2";
    ctx.fillRect(32, y, width - 35, 1);
  }

  sets.forEach((values, j) => {
    ctx.strokeStyle = ctx.fillStyle = j ? "#da7e40" : "#28765c";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    values.forEach((n, i) => {
      const step = (width - 36) / (genes ? 10 : Math.max(0.005, end - begin));
      const y = height - 20 - (n / peak) * (height - 30);
      if (genes) {
        const bar = step / sets.length;
        ctx.fillRect(32 + i * step + j * bar, y, bar - 2, height - 20 - y);
        if (!j) {
          ctx.fillStyle = "#69766b";
          ctx.fillText(String(i + 2), 32 + i * step, height - 3);
          ctx.fillStyle = "#28765c";
        }
      } else {
        const day = rows[j][i]?.day ?? state.worlds[j].day;
        if (day >= begin) ctx.lineTo(32 + step * (day - begin), y);
      }
    });
    ctx.stroke();
    if (!genes && values.length > 1) {
      for (const n of new Set([Math.min(...values), Math.max(...values)])) {
        const i = values.indexOf(n),
          day = rows[j][i]?.day ?? end;
        ctx.beginPath();
        ctx.arc(
          32 + ((width - 36) * (day - begin)) / Math.max(0.005, end - begin),
          height - 20 - (n / peak) * (height - 30),
          3.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  });
  if (!genes) {
    ctx.fillStyle = "#69766b";
    ctx.fillText("第 " + Math.floor(begin) + " 天", 32, height - 3);
    ctx.fillText("目前", width - 28, height - 3);
  }
}
export function exportCard(state: ChartState, range: number) {
  const blit = (
    source: HTMLCanvasElement,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const [dx, dy, w, h] = contain(source.width, source.height, width, height);
    c.drawImage(source, x + dx, y + dy, w, h);
  };
  const out = document.createElement("canvas");
  out.width = 1200;
  out.height = 790;
  const c = out.getContext("2d")!;
  c.fillStyle = "#fafbf5";
  c.fillRect(0, 0, 1200, 790);
  c.fillStyle = "#154b37";
  c.font = "bold 28px system-ui";
  c.fillText(
    "EvoWorld   /   SEED " +
      state.config.seed +
      "   ·   " +
      get("day").textContent,
    32,
    50,
  );
  const width = 1140 / state.worlds.length;
  state.worlds.forEach((_, i) => {
    c.fillStyle = i ? "#ac5421" : "#28765c";
    c.fillText(get(i ? "labelB" : "labelA").textContent!, 30 + i * width, 102);
    blit(canvas(i ? "B" : "A"), 30 + i * width, 125, width - 4, 360);
  });
  chart(state, "chart", false, range);
  chart(state, "genes", true);
  ["chart", "genes"].forEach((id, i) => {
    c.fillText(i ? "感知半徑（格）" : "存活數（隻）", 32 + i * 580, 535);
    blit(canvas(id), 30 + i * 580, 550, 550, 210);
  });
  const link = document.createElement("a");
  link.download = "EvoWorld.png";
  link.href = out.toDataURL();
  link.click();
}
